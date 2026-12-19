"""Offline contract tests. No delivery recipient, real key, SDK or storage access."""
import copy
import hashlib
import io
import json
from contextlib import redirect_stdout
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit

import loft_delivery as loft
from wardrobe_delivery import HOST, checksum


class FakeSigner:
    def __init__(self):
        self.calls = []

    def generate_presigned_url(self, action, *, ExpiresIn, Params):
        self.calls.append((action, ExpiresIn, Params))
        return f"https://{HOST}/{Params['Key']}?mock-grant={action}"


class Reply(io.BytesIO):
    status = 200

    def __init__(self, data):
        super().__init__(data)
        self.headers = {"Content-Length": str(len(data))}


class FakeStorage:
    def __init__(self, corrupt_get=None, fail_get=None):
        self.objects = {}
        self.calls = []
        self.reads = 0
        self.corrupt_get = corrupt_get
        self.fail_get = fail_get

    def open(self, request, timeout):
        if isinstance(request, str):
            self.calls.append("GET")
            self.reads += 1
            if self.reads == self.fail_get:
                raise URLError("do not print https://private.example/?secret=mock")
            data = self.objects[urlsplit(request).path]
            if self.reads == self.corrupt_get:
                data = data[:-1] + bytes([data[-1] ^ 1])
            return Reply(data)
        self.calls.append(request.get_method())
        assert request.get_method() == "PUT"
        assert request.get_header("If-none-match") == "*"
        assert request.get_header("X-amz-acl") == "bucket-owner-full-control"
        assert request.get_header("X-amz-checksum-sha256") == checksum(hashlib.sha256(request.data).hexdigest())
        path = urlsplit(request.full_url).path
        if path in self.objects:
            raise HTTPError(request.full_url, 412, "PreconditionFailed", {}, io.BytesIO(b""))
        self.objects[path] = request.data
        return Reply(b"")


class LoftDeliveryTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.source = self.root / "exports"; self.source.mkdir()
        self.tickets = self.root / "tickets"; self.tickets.mkdir()
        self.catalog = self.root / "catalog.json"
        self.receipt = self.root / "receipt.json"
        self.key = self.root / "never-generated-private-key.pem"
        self.cert = self.root / "reviewed-certificate-placeholder.pem"
        self.commit = "a" * 40
        self.request_id = "offline-fixture"
        self.sealed = {}

    def fixture(self):
        entries = []
        for index, name in enumerate(sorted(loft.REVIEWED_NAMES)):
            filename = "loft13-" + name + ".glb"
            data = b"glTF" + (2).to_bytes(4, "little") + (20).to_bytes(4, "little") + index.to_bytes(8, "little")
            (self.source / filename).write_bytes(data)
            entries.append({"url": loft.PREFIX + filename, "sha256": hashlib.sha256(data).hexdigest(), "size": len(data)})
        self.catalog.write_text(json.dumps(entries))
        canonical = {row["url"]: {"sha256": row["sha256"], "size": row["size"]} for row in entries}
        digest = hashlib.sha256(json.dumps(canonical, sort_keys=True, separators=(",", ":")).encode()).hexdigest()
        for name, value in [("REVIEWED_CATALOG_SHA256", digest), ("REVIEWED_BYTES", 14 * 20)]:
            mocked = patch.object(loft, name, value); mocked.start(); self.addCleanup(mocked.stop)
        self.plan, self.batches = loft.load_plan(self.catalog)
        return entries

    def seal(self):
        signer = FakeSigner()
        def encrypted(command, **kwargs):
            self.assertEqual(command[:3], ["openssl", "cms", "-encrypt"])
            self.assertIn("-aes-256-gcm", command)
            output = Path(command[command.index("-out") + 1])
            self.sealed[output.name] = json.loads(kwargs["input"])
        with patch.object(loft, "check_certificate"), patch.object(loft.subprocess, "run", side_effect=encrypted):
            for batch, rows in self.batches.items():
                metadata = loft.binding(self.plan, batch, self.request_id, self.commit, self.plan["catalogSha256"])
                loft.seal_batch(signer, rows, self.cert, self.tickets / f"{batch}.cms", metadata)
        return signer

    def send(self, storage, **overrides):
        with patch.object(loft, "load_plan", return_value=(self.plan, self.batches)), \
                patch.object(loft, "open_ticket", side_effect=lambda key, path: copy.deepcopy(self.sealed[path.name])), \
                redirect_stdout(io.StringIO()):
            return loft.send(self.source, self.tickets, self.key, self.receipt,
                             overrides.get("request_id", self.request_id), overrides.get("commit", self.commit),
                             overrides.get("digest", self.plan["catalogSha256"]), opener=storage)

    def test_committed_plan_is_exactly_current_reviewed_manifest_and_eight_plus_six(self):
        with patch.object(loft, "storage_client", side_effect=AssertionError("No credentials")), \
                patch.object(loft, "build_opener", side_effect=AssertionError("No network")):
            plan, batches = loft.load_plan()
        self.assertEqual(plan["assetCount"], 14)
        self.assertEqual(plan["bytes"], 29_039_800)
        self.assertEqual(plan["catalogSha256"], "abc30b8b4d6f3dcdf06839bddea036405c8631b5096e6c43391ec5dafb4289d3")
        self.assertEqual([len(batch) for batch in batches.values()], [8, 6])
        self.assertEqual(plan["destination"], "s3://caring-vegan/staging/objects/")
        all_keys = set()
        for rows in batches.values():
            policy = loft.policy(rows)
            self.assertLessEqual(len(policy.encode()), 2048)
            for statement in json.loads(policy)["Statement"]:
                expected = {"arn:aws:s3:::caring-vegan/" + loft.object_key(row) for row in rows}
                self.assertEqual(set(statement["Resource"]), expected)
                self.assertFalse(any("*" in path for path in statement["Resource"]))
            all_keys.update(loft.object_key(row) for row in rows)
        self.assertEqual(len(all_keys), 14)

    def test_unknown_duplicate_changed_or_malformed_manifest_rejected_without_echoing_input(self):
        entries = self.fixture()
        variants = [entries[:-1], entries + [entries[0]], [entries[0]] + entries[:-1]]
        for field, value in [("url", "/models/private.glb?secret=do-not-print"), ("url", []),
                             ("sha256", "b" * 64), ("size", True), ("size", 15), ("extra", "unsupported")]:
            changed = copy.deepcopy(entries); changed[0][field] = value; variants.append(changed)
        for variant in variants:
            self.catalog.write_text(json.dumps(variant))
            with self.assertRaises(loft.AssetError) as raised:
                loft.load_plan(self.catalog)
            self.assertNotIn("secret", str(raised.exception))
        self.catalog.write_text(json.dumps(entries).replace('"size": 20', '"size": 20, "size": 20', 1))
        with self.assertRaises(loft.AssetError):
            loft.load_plan(self.catalog)

    def test_all_local_sources_and_both_tickets_preflight_before_any_request(self):
        self.fixture(); self.seal()
        (self.source / self.batches["01"][-1]["label"]).write_bytes(b"bad")
        storage = FakeStorage()
        with self.assertRaises(loft.AssetError): self.send(storage)
        self.assertFalse(storage.calls); self.assertFalse(self.receipt.exists())

    def test_wrong_second_batch_or_request_binding_rejected_before_transfer(self):
        self.fixture(); self.seal()
        storage = FakeStorage()
        for change in [{"request_id": "other"}, {"commit": "b" * 40}, {"digest": "0" * 64}]:
            with self.subTest(change=change), self.assertRaises(loft.AssetError): self.send(storage, **change)
        self.sealed["01.cms"] = copy.deepcopy(self.sealed["00.cms"])
        with self.assertRaises(loft.AssetError): self.send(storage)
        self.assertFalse(storage.calls); self.assertFalse(self.receipt.exists())

    def test_other_destination_or_extra_object_grant_rejected_before_transfer(self):
        self.fixture(); self.seal()
        original = copy.deepcopy(self.sealed)
        first = next(iter(self.sealed["00.cms"]["grants"]))
        self.sealed["00.cms"]["grants"][first]["put"] = "https://wrong.invalid/" + first + "?secret=redacted"
        storage = FakeStorage()
        with self.assertRaises(loft.AssetError): self.send(storage)
        self.sealed = original
        self.sealed["01.cms"]["grants"]["staging/objects/" + "f" * 64] = {}
        with self.assertRaises(loft.AssetError): self.send(storage)
        self.assertFalse(storage.calls)

    def test_sealed_metadata_and_conditional_full_readbacks_are_exact(self):
        self.fixture(); signer = self.seal()
        self.assertEqual(len(signer.calls), 28)
        for action, expires, params in signer.calls:
            self.assertEqual(expires, 900)
            self.assertEqual(params["Bucket"], "caring-vegan")
            self.assertRegex(params["Key"], r"^staging/objects/[0-9a-f]{64}$")
            if action == "put_object":
                self.assertEqual(params["IfNoneMatch"], "*")
                self.assertEqual(params["ACL"], "bucket-owner-full-control")
                self.assertEqual(params["ContentLength"], 20)
                self.assertEqual(params["ChecksumSHA256"], checksum(params["Key"].split("/")[-1]))
        storage = FakeStorage(); receipt = self.send(storage)
        self.assertTrue(receipt["complete"])
        self.assertEqual(storage.calls, ["PUT", "GET"] * 14)
        self.assertEqual(len(receipt["verifiedObjects"]), 14)
        self.assertNotIn("mock-grant", self.receipt.read_text())
        # Existing immutable keys still require complete readback, not a skipped success.
        storage.calls.clear(); self.send(storage)
        self.assertEqual(storage.calls, ["PUT", "GET"] * 14)
        for row in receipt["verifiedObjects"]:
            self.assertEqual(row["expectedBytes"], row["observedBytes"])
            self.assertEqual(row["expectedSha256"], row["observedSha256"])

    def test_corrupt_readback_keeps_verified_prefix_and_stops(self):
        self.fixture(); self.seal()
        storage = FakeStorage(corrupt_get=2)
        with self.assertRaisesRegex(loft.AssetError, "incomplete"): self.send(storage)
        receipt = json.loads(self.receipt.read_text())
        self.assertFalse(receipt["complete"])
        self.assertEqual(len(receipt["verifiedObjects"]), 1)
        self.assertEqual(storage.calls, ["PUT", "GET", "PUT", "GET"])
        self.assertNotIn("mock-grant", self.receipt.read_text())

    def test_network_failure_never_logs_signed_url_or_claims_completion(self):
        self.fixture(); self.seal()
        with self.assertRaisesRegex(loft.AssetError, "incomplete"):
            self.send(FakeStorage(fail_get=1))
        receipt = self.receipt.read_text()
        self.assertNotIn("secret", receipt); self.assertNotIn("private.example", receipt)
        self.assertFalse(json.loads(receipt)["complete"])

    def test_certificate_input_is_supplied_and_never_generated(self):
        with patch.dict(loft.os.environ, {"LOFT_RECIPIENT": "%%%"}), \
                patch.object(loft.subprocess, "run", side_effect=AssertionError("No key generation")):
            with self.assertRaises(loft.AssetError): loft.supplied_certificate(self.cert)
        self.assertFalse(self.key.exists())
        self.assertNotIn("make_recipient", Path(loft.__file__).read_text())

    def test_issuer_sdk_failure_is_redacted_before_reaching_cli_diagnostics(self):
        self.fixture()
        argv = ["loft_delivery.py", "issue", "00", str(self.cert), str(self.tickets / "00.cms"),
                "--request-id", self.request_id, "--source-commit", self.commit,
                "--catalog-sha256", self.plan["catalogSha256"]]
        with patch.object(loft.sys, "argv", argv), \
                patch.object(loft, "load_plan", return_value=(self.plan, self.batches)), \
                patch.object(loft, "check_certificate"), \
                patch.object(loft, "storage_client", side_effect=RuntimeError("https://private.example/?credential=do-not-print")):
            with self.assertRaisesRegex(loft.AssetError, "Could not issue encrypted Loft grants") as raised:
                loft.main()
        self.assertNotIn("credential", str(raised.exception))
        self.assertFalse((self.tickets / "00.cms").exists())

    def test_authorization_workflow_is_manual_main_and_explicit_destination_only(self):
        workflow = (loft.ROOT / ".github/workflows/loft-upload.yml").read_text()
        self.assertIn("on:\n  workflow_dispatch:", workflow)
        self.assertNotRegex(workflow, r"(?m)^  (push|pull_request|schedule):")
        self.assertIn("default: false", workflow)
        self.assertEqual(workflow.count("github.event_name == 'workflow_dispatch' && github.ref == 'refs/heads/main' && inputs.destination_approved"), 3)
        self.assertIn('--source-commit "$GITHUB_SHA"', workflow)
        self.assertIn("path: ${{ runner.temp }}/${{ matrix.batch }}.cms", workflow)
        self.assertNotIn("private.pem", workflow)


if __name__ == "__main__":
    unittest.main()
