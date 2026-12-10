import contextlib
import copy
import io
import json
from pathlib import Path
import shutil
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import Mock, patch

import regional_payload_delivery as delivery


class StorageError(Exception):
    def __init__(self, code):
        super().__init__("SECRET https://private.invalid/?credential=hidden")
        self.response = {"Error": {"Code": code, "Message": str(self)}}


class Stream(io.BytesIO):
    def read(self, limit=-1):
        if limit <= 0:
            raise AssertionError("Unbounded read")
        return super().read(min(limit, 7))


class Store:
    def __init__(self, payload, *, existing=False, data=None, response=None, put_error=None):
        self.payload, self.existing, self.put_error = payload, existing, put_error
        self.body = Stream(payload.data if data is None else data)
        self.response = {"ResponseMetadata": {"HTTPStatusCode": 200},
                         "ContentLength": payload.size, "Body": self.body}
        self.response.update(response or {})
        self.calls = []

    def put_object(self, **kwargs):
        self.calls.append(("put", kwargs))
        if self.put_error:
            raise StorageError(self.put_error)
        if self.existing:
            raise StorageError("PreconditionFailed")
        return {"ResponseMetadata": {"HTTPStatusCode": 200}}

    def get_object(self, **kwargs):
        self.calls.append(("get", kwargs))
        return self.response


class RegionalPayloadDeliveryTests(unittest.TestCase):
    def setUp(self):
        self.payloads = delivery.load_payloads()
        self.payload = self.payloads[0]

    def test_fixed_generated_source_and_session_scope(self):
        self.assertEqual({p.sector for p in self.payloads}, {"u4-east", "u4-west"})
        policy = delivery.session_policy(self.payloads)["Statement"]
        self.assertEqual(len(policy), 1)
        self.assertEqual(set(policy[0]["Action"]), {"s3:GetObject", "s3:PutObject", "s3:PutObjectAcl"})
        self.assertEqual(policy[0]["Resource"], [f"arn:aws:s3:::caring-vegan/staging/objects/{p.sha256}"
                                                    for p in self.payloads])
        self.assertNotIn("*", json.dumps(policy))

    def test_new_and_existing_objects_require_full_fragmented_readback(self):
        for existing in (False, True):
            with self.subTest(existing=existing):
                store = Store(self.payload, existing=existing)
                result = delivery.publish_object(store, self.payload)
                self.assertTrue(result["verified"])
                self.assertEqual(result["created"], not existing)
                self.assertEqual(result["observed"], {"sha256": self.payload.sha256, "size": self.payload.size})
                self.assertEqual([name for name, _ in store.calls], ["put", "get"])
                put, get = [args for _, args in store.calls]
                self.assertEqual(put["IfNoneMatch"], "*")
                self.assertEqual(put["Body"], self.payload.data)
                self.assertEqual(put["ACL"], "bucket-owner-full-control")
                self.assertEqual(get, {"Bucket": "caring-vegan", "Key": self.payload.key})
                self.assertTrue(store.body.closed)

    def test_mismatched_missing_truncated_oversized_and_partial_reads_fail_closed(self):
        cases = [
            ({"data": bytes([self.payload.data[0] ^ 1]) + self.payload.data[1:]}, "object_sha256_mismatch"),
            ({"data": self.payload.data[:-1]}, "object_size_mismatch"),
            ({"data": self.payload.data + b"x"}, "object_size_mismatch"),
            ({"response": {"ContentLength": self.payload.size - 1}}, "content_length_mismatch"),
            ({"response": {"ContentRange": "bytes 0-3/100"}}, "incomplete_object_response"),
            ({"response": {"ResponseMetadata": {"HTTPStatusCode": 206}}}, "incomplete_object_response"),
            ({"response": {"ContentEncoding": "gzip"}}, "encoded_object_response"),
            ({"response": {"ResponseMetadata": {"HTTPStatusCode": 200,
                "HTTPHeaders": {"content-encoding": "identity"}}}}, "encoded_object_response"),
            ({"response": {"Body": None}}, "missing_response_body"),
        ]
        for kwargs, code in cases:
            with self.subTest(code=code, kwargs=list(kwargs)):
                store = Store(self.payload, existing=True, **kwargs)
                with self.assertRaisesRegex(delivery.VerificationError, "^" + code + "$"):
                    delivery.publish_object(store, self.payload)
                self.assertEqual(len(store.calls), 2)  # No overwrite or recursive retries.
                if store.response["Body"] is not None:
                    self.assertTrue(store.body.closed)

    def test_access_denied_and_concurrent_write_never_overwrite_or_leak_sdk_messages(self):
        for error in ("AccessDenied", "ConditionalRequestConflict"):
            store = Store(self.payload, put_error=error)
            with self.assertRaises(delivery.VerificationError) as raised:
                delivery.publish_object(store, self.payload)
            self.assertNotIn("SECRET", str(raised.exception))
            self.assertNotIn("https:", str(raised.exception))
            self.assertEqual(len(store.calls), 1)

    def test_read_timeout_and_close_error_cannot_report_success(self):
        for method, code in (("read", "storage_read_failed"), ("close", "storage_close_failed")):
            store = Store(self.payload)
            with patch.object(store.body, method, side_effect=TimeoutError("SECRET")):
                with self.assertRaisesRegex(delivery.VerificationError, "^" + code + "$"):
                    delivery.publish_object(store, self.payload)

    def test_prepare_and_invalid_local_source_do_not_request_credentials(self):
        with TemporaryDirectory() as directory:
            root = Path(directory)
            for relative in (delivery.CATALOG, delivery.FIXTURE):
                target = root / relative
                target.parent.mkdir(parents=True, exist_ok=True)
                shutil.copyfile(delivery.ROOT / relative, target)
            shutil.copytree(delivery.ROOT / delivery.PAYLOADS, root / delivery.PAYLOADS)
            receipt = root / "receipt.json"
            factory = Mock(side_effect=AssertionError("No credentials before validation"))
            args = ["prepare", "--receipt", str(receipt), "--commit", "a" * 40, "--run-id", "123"]
            with patch.object(delivery, "ROOT", root), contextlib.redirect_stdout(io.StringIO()):
                self.assertEqual(delivery.main(args, client_factory=factory), 0)
                self.assertFalse(json.loads(receipt.read_text())["verified"])
                path = root / delivery.PAYLOADS / self.payload.url.rsplit("/", 1)[1]
                path.write_bytes(self.payload.data[:-1])
                self.assertEqual(delivery.main(["publish", *args[1:]], client_factory=factory), 1)
                self.assertEqual(json.loads(receipt.read_text())["errorCode"], "local_payload_mismatch")
            factory.assert_not_called()

    def test_local_catalog_is_fixed_and_cannot_duplicate_or_escape_sectors(self):
        with TemporaryDirectory() as directory:
            root = Path(directory)
            for relative in (delivery.CATALOG, delivery.FIXTURE):
                target = root / relative
                target.parent.mkdir(parents=True, exist_ok=True)
                shutil.copyfile(delivery.ROOT / relative, target)
            shutil.copytree(delivery.ROOT / delivery.PAYLOADS, root / delivery.PAYLOADS)
            catalog_path = root / delivery.CATALOG
            original = json.loads(catalog_path.read_text())
            for change in (lambda c: c.__setitem__(1, c[0]),
                           lambda c: c[0].__setitem__("url", "https://elsewhere.invalid/payload.bin"),
                           lambda c: c[0].__setitem__("size", True)):
                catalog = copy.deepcopy(original)
                change(catalog)
                catalog_path.write_text(json.dumps(catalog))
                with self.assertRaises(delivery.VerificationError):
                    delivery.load_payloads(root)

    def test_receipt_binds_both_complete_reads_to_exact_commit_run_and_staging_catalog(self):
        receipt = delivery.initial_receipt("a" * 40, "123", self.payloads)
        receipt.update(status="verified", verified=True)
        receipt.pop("errorCode")
        receipt["payloads"] = [delivery.publish_object(Store(p), p) for p in self.payloads]
        bundle = {"environment": "staging", "commit": "a" * 40, "assetRelease": "b" * 64}
        release = {"environment": "staging", "version": 1, "id": "b" * 64,
                   "assets": {p.url: {"sha256": p.sha256, "size": p.size} for p in self.payloads}}
        delivery.check_receipt(receipt, self.payloads, "a" * 40, "123", bundle, release)
        for change in (
            lambda r, b, a: r.__setitem__("sourceCommit", "c" * 40),
            lambda r, b, a: r.__setitem__("workflowRunId", "124"),
            lambda r, b, a: r["payloads"][0].__setitem__("verified", False),
            lambda r, b, a: r["payloads"].pop(),
            lambda r, b, a: r["payloads"][0]["observed"].__setitem__("size", 1),
            lambda r, b, a: a["assets"].pop(self.payload.url),
            lambda r, b, a: b.__setitem__("assetRelease", "d" * 64),
            lambda r, b, a: b.__setitem__("commit", "c" * 40),
        ):
            r, b, a = copy.deepcopy((receipt, bundle, release))
            change(r, b, a)
            with self.assertRaises(delivery.VerificationError):
                delivery.check_receipt(r, self.payloads, "a" * 40, "123", b, a)

    def test_second_object_failure_preserves_first_receipt_and_prevents_activation(self):
        first, second = self.payloads
        stores = {first.key: Store(first), second.key: Store(second, data=second.data[:-1])}
        client = Mock()
        client.put_object.side_effect = lambda **kwargs: stores[kwargs["Key"]].put_object(**kwargs)
        client.get_object.side_effect = lambda **kwargs: stores[kwargs["Key"]].get_object(**kwargs)
        with TemporaryDirectory() as directory, contextlib.redirect_stdout(io.StringIO()):
            receipt_path = Path(directory) / "receipt.json"
            result = delivery.main(["publish", "--receipt", str(receipt_path),
                                    "--commit", "a" * 40, "--run-id", "123"],
                                   client_factory=lambda: client)
            receipt = json.loads(receipt_path.read_text())
        self.assertEqual(result, 1)
        self.assertFalse(receipt["verified"])
        self.assertTrue(receipt["payloads"][0]["verified"])
        self.assertFalse(receipt["payloads"][1]["verified"])
        self.assertEqual(receipt["errorCode"], "object_size_mismatch")
        with self.assertRaisesRegex(delivery.VerificationError, "unverified_publication_receipt"):
            delivery.check_receipt(receipt, self.payloads, "a" * 40, "123", {}, {})

    def test_staging_activation_requires_same_run_receipt_before_receiver(self):
        workflow = (delivery.ROOT / ".github/workflows/deploy-staging.yml").read_text()
        publisher = (delivery.ROOT / ".github/workflows/publish-regional-payloads.yml").read_text()
        publish_job = workflow.split("\n  publish-staging:", 1)[1]
        self.assertRegex(publish_job, r"needs: \[[^\]]*publish-regional-payloads[^\]]*\]")
        self.assertLess(publish_job.index("name: regional-payload-publication"),
                        publish_job.index("regional_payload_delivery.py check-receipt"))
        self.assertLess(publish_job.index("regional_payload_delivery.py check-receipt"),
                        publish_job.index("bash deploy/frontend/ssh-publish.sh"))
        self.assertIn('--commit "$GITHUB_SHA" --run-id "$GITHUB_RUN_ID"', publish_job)
        self.assertIn('if: github.ref == \'refs/heads/main\'', publisher)
        self.assertLess(publisher.index("build-regional-contract.mjs --check"),
                        publisher.index("aws-actions/configure-aws-credentials@"))
        self.assertIn("output-env-credentials: false", publisher)


if __name__ == "__main__":
    unittest.main()
