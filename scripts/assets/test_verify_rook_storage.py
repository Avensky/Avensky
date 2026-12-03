import contextlib
import hashlib
import io
import json
from pathlib import Path
import struct
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import Mock, patch

import verify_rook_storage as verifier


def synthetic_glb():
    payload = b'{"asset":{"version":"2.0"}}'
    payload += b" " * (-len(payload) % 4)
    chunk = struct.pack("<I4s", len(payload), b"JSON") + payload
    return struct.pack("<4sII", b"glTF", 2, 12 + len(chunk)) + chunk


def release_for(data):
    return verifier.Release(hashlib.sha256(data).hexdigest(), len(data))


class Stream(io.BytesIO):
    def __init__(self, data, fragment=None, fail_at=None):
        super().__init__(data)
        self.read_limits = []
        self.fragment = fragment
        self.fail_at = fail_at

    def read(self, limit=-1):
        if limit <= 0:
            raise AssertionError("Unbounded or empty read")
        self.read_limits.append(limit)
        if self.fail_at is not None and self.tell() >= self.fail_at:
            raise TimeoutError("SECRET https://private.invalid/?credential=hidden")
        return super().read(min(limit, self.fragment) if self.fragment else limit)


class StorageError(Exception):
    def __init__(self, code):
        super().__init__("SECRET https://private.invalid/?credential=hidden")
        self.response = {"Error": {"Code": code, "Message": str(self)}}


class ReadOnlyStore:
    """Only GetObject exists: unexpected HEAD, writes, or list operations fail."""

    def __init__(self, data, *, response=None, error=None, fragment=None, fail_at=None):
        self.body = Stream(data, fragment, fail_at)
        self.response = {"ResponseMetadata": {"HTTPStatusCode": 200},
                         "ContentLength": len(data), "Body": self.body}
        self.response.update(response or {})
        self.error = error
        self.calls = []

    def get_object(self, **kwargs):
        self.calls.append(kwargs)
        if self.error is not None:
            raise self.error
        return self.response


class VerifyRookStorageTests(unittest.TestCase):
    def setUp(self):
        self.data = synthetic_glb()
        self.release = release_for(self.data)
        temporary = TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name)
        self.catalog = self.root / verifier.CATALOG_PATH
        self.catalog.parent.mkdir(parents=True)
        self.catalog.write_text(json.dumps({verifier.MODEL_URL: {
            "sha256": self.release.sha256, "size": self.release.size}}))
        request = self.root / verifier.REQUEST_PATH
        request.parent.mkdir(parents=True)
        request.write_text('{"requestId":"synthetic-review-1"}')
        self.receipt_path = self.root / "receipt.json"

    def run_command(self, command, store=None, factory=None):
        stdout = io.StringIO()
        factory = factory if factory is not None else Mock(return_value=store)
        with patch.object(verifier, "ROOT", self.root), contextlib.redirect_stdout(stdout):
            status = verifier.main([
                command, "--receipt", str(self.receipt_path),
                "--commit", "a" * 40, "--run-id", "12345",
            ], client_factory=factory)
        return status, json.loads(self.receipt_path.read_text()), stdout.getvalue(), factory

    def test_complete_fragmented_read_verifies_exact_object_and_closes_stream(self):
        store = ReadOnlyStore(self.data, fragment=3)
        result = verifier.verify_object(store, self.release)
        self.assertEqual(result, {
            "status": "verified", "found": True, "verified": True,
            "observed": {"size": len(self.data), "sha256": self.release.sha256},
        })
        self.assertEqual(store.calls, [{"Bucket": "caring-vegan", "Key": self.release.key}])
        self.assertEqual(store.body.read_limits[-1], 1)  # Read EOF after all expected bytes.
        self.assertTrue(store.body.closed)

    def test_policy_grants_only_the_one_validated_object_read(self):
        release = verifier.load_release(self.catalog)
        self.assertEqual(verifier.read_policy(release), {
            "Version": "2012-10-17", "Statement": [{
                "Effect": "Allow", "Action": "s3:GetObject",
                "Resource": f"arn:aws:s3:::caring-vegan/staging/objects/{release.sha256}",
            }],
        })

    def test_explicit_missing_object_writes_receipt_and_exits_nonzero(self):
        for code in ("NoSuchKey", "NotFound", "404"):
            with self.subTest(code=code):
                status, receipt, output, _ = self.run_command(
                    "verify", ReadOnlyStore(self.data, error=StorageError(code)))
                self.assertEqual(status, 2)
                self.assertEqual(receipt["status"], "missing")
                self.assertIs(receipt["found"], False)
                self.assertIs(receipt["verified"], False)
                self.assertEqual(receipt["errorCode"], "object_missing")
                self.assertNotIn("SECRET", output)
                self.assertNotIn("https://", output)

    def test_access_failure_never_claims_object_is_missing(self):
        for code in ("AccessDenied", "403", "NoSuchBucket", "ExpiredToken"):
            with self.subTest(code=code):
                status, receipt, output, _ = self.run_command(
                    "verify", ReadOnlyStore(self.data, error=StorageError(code)))
                self.assertEqual(status, 1)
                self.assertEqual(receipt["status"], "error")
                self.assertIsNone(receipt["found"])
                self.assertFalse(receipt["verified"])
                self.assertNotIn("SECRET", output)
                self.assertNotIn("credential", output)

    def test_partial_response_and_wrong_content_length_fail_without_reading(self):
        cases = [
            ({"ResponseMetadata": {"HTTPStatusCode": 206}}, "incomplete_object_response"),
            ({"ContentRange": "bytes 0-55/56"}, "incomplete_object_response"),
            ({"ResponseMetadata": {"HTTPStatusCode": 200, "HTTPHeaders": {
                "content-range": "bytes 0-55/56"}}}, "incomplete_object_response"),
            *[({"ContentLength": value}, "content_length_mismatch")
              for value in (None, True, "56", len(self.data) - 1, len(self.data) + 1)],
        ]
        for response, code in cases:
            with self.subTest(response=response):
                store = ReadOnlyStore(self.data, response=response)
                result = verifier.verify_object(store, self.release)
                self.assertTrue(result["found"])
                self.assertFalse(result["verified"])
                self.assertEqual(result["errorCode"], code)
                self.assertEqual(store.body.read_limits, [])
                self.assertTrue(store.body.closed)

    def test_actual_short_and_oversized_streams_fail_with_a_bounded_read(self):
        for data in (self.data[:-1], self.data + b"EXTRA TRAILING PRIVATE CONTENT"):
            with self.subTest(size=len(data)):
                store = ReadOnlyStore(data, response={"ContentLength": self.release.size})
                result = verifier.verify_object(store, self.release)
                self.assertEqual(result["errorCode"], "object_size_mismatch")
                self.assertFalse(result["verified"])
                self.assertLessEqual(result["observed"]["size"], self.release.size + 1)
                self.assertTrue(all(0 < n <= self.release.size + 1 for n in store.body.read_limits))
                self.assertTrue(store.body.closed)

    def test_wrong_sha256_fails_after_complete_read(self):
        corrupted = self.data[:-1] + bytes([self.data[-1] ^ 1])
        store = ReadOnlyStore(corrupted, fragment=7)
        status, receipt, _, _ = self.run_command("verify", store)
        self.assertEqual(status, 1)
        self.assertTrue(receipt["found"])
        self.assertFalse(receipt["verified"])
        self.assertEqual(receipt["errorCode"], "object_sha256_mismatch")
        self.assertEqual(receipt["observed"]["sha256"], hashlib.sha256(corrupted).hexdigest())
        self.assertEqual(store.body.read_limits[-1], 1)
        self.assertTrue(store.body.closed)

    def test_invalid_glb_header_fails_even_when_manifest_digest_matches(self):
        for data in (
            b"nope" + self.data[4:],
            self.data[:4] + struct.pack("<I", 1) + self.data[8:],
            self.data[:8] + struct.pack("<I", len(self.data) + 4) + self.data[12:],
        ):
            with self.subTest(header=data[:12]):
                store = ReadOnlyStore(data)
                result = verifier.verify_object(store, release_for(data))
                self.assertEqual(result["errorCode"], "invalid_glb_header")
                self.assertFalse(result["verified"])
                self.assertTrue(store.body.closed)

    def test_stream_timeout_is_sanitized_and_body_is_closed(self):
        store = ReadOnlyStore(self.data, fragment=4, fail_at=8)
        status, receipt, output, _ = self.run_command("verify", store)
        self.assertEqual(status, 1)
        self.assertTrue(receipt["found"])
        self.assertFalse(receipt["verified"])
        self.assertEqual(receipt["observed"]["size"], 8)
        self.assertEqual(receipt["errorCode"], "storage_read_failed")
        self.assertNotIn("SECRET", output)
        self.assertNotIn("private.invalid", self.receipt_path.read_text())
        self.assertTrue(store.body.closed)

    def test_prepare_never_claims_verification_or_requests_storage_credentials(self):
        factory = Mock(side_effect=AssertionError("Prepare must not contact storage"))
        status, receipt, output, factory = self.run_command("prepare", factory=factory)
        self.assertEqual(status, 0)
        self.assertFalse(receipt["verified"])
        self.assertIsNone(receipt["found"])
        self.assertEqual(receipt["errorCode"], "verification_not_completed")
        self.assertEqual(json.loads(output), verifier.read_policy(self.release))
        factory.assert_not_called()

    def test_success_overwrites_prepare_receipt_with_only_safe_evidence(self):
        self.run_command("prepare")
        status, receipt, output, _ = self.run_command("verify", ReadOnlyStore(self.data))
        self.assertEqual(status, 0)
        self.assertEqual(receipt["status"], "verified")
        self.assertTrue(receipt["verified"])
        self.assertNotIn("errorCode", receipt)
        self.assertEqual(receipt["sourceCommit"], "a" * 40)
        self.assertEqual(receipt["workflowRunId"], "12345")
        self.assertEqual(receipt["requestId"], "synthetic-review-1")
        self.assertEqual(receipt["asset"], verifier.MODEL_URL)
        self.assertEqual(receipt["catalog"], verifier.CATALOG_PATH)
        self.assertEqual(receipt["key"], self.release.key)
        self.assertEqual(receipt["expected"], receipt["observed"])
        self.assertEqual(json.loads(output), receipt)
        self.assertLess(self.receipt_path.stat().st_size, 2048)

    def test_client_setup_failure_leaves_unverified_safe_receipt(self):
        factory = Mock(side_effect=RuntimeError("SECRET credential provider details"))
        status, receipt, output, _ = self.run_command("verify", factory=factory)
        self.assertEqual(status, 1)
        self.assertFalse(receipt["verified"])
        self.assertIsNone(receipt["found"])
        self.assertEqual(receipt["errorCode"], "storage_client_unavailable")
        self.assertNotIn("SECRET", output)

    def test_catalog_rejects_arbitrary_scope_and_invalid_metadata_before_storage(self):
        valid = {"sha256": self.release.sha256, "size": self.release.size}
        invalid_catalogs = [[], {}, {"/models/other.glb": valid},
                            {verifier.MODEL_URL: valid, "/models/other.glb": valid}]
        invalid_rows = [None, [], {}, {**valid, "key": "other/key"},
                        *[{**valid, "sha256": v} for v in (None, "A" * 64, "z" * 64, "a" * 63)],
                        *[{**valid, "size": v} for v in (True, 0, -1, 11, 56.0, "56",
                                                       verifier.MAX_ASSET_BYTES + 1)]]
        invalid_catalogs += [{verifier.MODEL_URL: row} for row in invalid_rows]
        for catalog in invalid_catalogs:
            with self.subTest(catalog=catalog):
                self.catalog.write_text(json.dumps(catalog))
                status, receipt, _, factory = self.run_command("verify")
                self.assertEqual(status, 1)
                self.assertFalse(receipt["verified"])
                self.assertEqual(receipt["errorCode"], "invalid_rook_catalog")
                factory.assert_not_called()

    def test_duplicate_catalog_keys_and_private_malformed_input_are_rejected(self):
        row = json.dumps({"sha256": self.release.sha256, "size": self.release.size})
        for contents in (
            f'{{"{verifier.MODEL_URL}":{row},"{verifier.MODEL_URL}":{row}}}',
            f'{{"{verifier.MODEL_URL}":{{"sha256":"{"a" * 64}","size":56,"size":60}}}}',
            "SECRET malformed JSON credential value", "x" * 4097,
        ):
            with self.subTest(contents=contents[:40]):
                self.catalog.write_text(contents)
                status, receipt, output, factory = self.run_command("prepare")
                self.assertEqual(status, 1)
                self.assertEqual(receipt["errorCode"], "invalid_rook_catalog")
                self.assertNotIn("SECRET", output)
                factory.assert_not_called()

    def test_request_metadata_cannot_supply_source_or_storage_coordinates(self):
        request_path = self.root / verifier.REQUEST_PATH
        for contents in (
            '{"requestId":"ok","sourceUrl":"https://private.invalid"}',
            '{"requestId":"ok","requestId":"other"}',
            '{"requestId":"bad\\nvalue"}', '{"requestId":true}',
        ):
            with self.subTest(contents=contents):
                request_path.write_text(contents)
                status, receipt, output, factory = self.run_command("prepare")
                self.assertEqual(status, 1)
                self.assertEqual(receipt["errorCode"], "invalid_verification_request")
                self.assertNotIn("https://", output)
                factory.assert_not_called()

    def test_committed_active_catalog_is_registered_and_is_the_only_default_input(self):
        self.assertEqual(verifier.CATALOG_PATH, "frontend/scripts/staging-rook-character.json")
        actual = verifier.load_release(verifier.ROOT / verifier.CATALOG_PATH)
        self.assertEqual(actual.size, 18382468)
        self.assertEqual(actual.sha256, "7d861d0898b603142fcb61c706d65895e1226aaff623f2e1bf9c658b414241ed")
        registry = json.loads((verifier.ROOT / "frontend/scripts/staging-private-asset-catalogs.json").read_text())
        self.assertEqual(registry.count(verifier.CATALOG_PATH), 1)
        pending_path = "frontend/scripts/pending-rook-character.json"
        self.assertNotIn(pending_path, registry)
        self.assertFalse((verifier.ROOT / pending_path).exists())

    def test_missing_active_catalog_does_not_fall_back_to_a_pending_copy(self):
        self.catalog.rename(self.catalog.with_name("pending-rook-character.json"))
        status, receipt, _, factory = self.run_command("verify")
        self.assertEqual(status, 1)
        self.assertFalse(receipt["verified"])
        self.assertEqual(receipt["catalog"], verifier.CATALOG_PATH)
        self.assertEqual(receipt["errorCode"], "invalid_rook_catalog")
        factory.assert_not_called()


if __name__ == "__main__":
    unittest.main()
