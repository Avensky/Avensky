import hashlib
import io
import json
from contextlib import redirect_stdout
from pathlib import Path
import tempfile
import unittest

import pier_delivery as p
from wardrobe_delivery import HOST


class FakeSigner:
    def __init__(self):
        self.calls = []

    def generate_presigned_url(self, action, *, ExpiresIn, Params):
        self.calls.append((action, ExpiresIn, Params))
        return f"https://{HOST}/{Params['Key']}?signed=test"


class Reply(io.BytesIO):
    status = 200

    def __init__(self, data):
        super().__init__(data)
        self.headers = {"Content-Length": str(len(data))}


class FakeStorage:
    def __init__(self, corrupt=False):
        self.objects = {}
        self.calls = []
        self.corrupt = corrupt

    def open(self, req, timeout):
        if isinstance(req, str):
            self.calls.append("GET")
            data = self.objects[req]
            return Reply(data[:-1] + bytes([data[-1] ^ 1]) if self.corrupt else data)
        self.calls.append(req.get_method())
        assert req.get_header("If-none-match") == "*"
        assert req.get_header("X-amz-acl") == "bucket-owner-full-control"
        self.objects[req.full_url] = req.data
        return Reply(b"")


class PierDeliveryTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.receiver = tempfile.TemporaryDirectory()
        cls.key, _ = p.recipient(Path(cls.receiver.name) / "receiver")
        cls.cert = cls.key.parent / "recipient.pem"

    @classmethod
    def tearDownClass(cls):
        cls.receiver.cleanup()

    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.source = self.root / "exports"
        self.source.mkdir()
        self.tickets = self.root / "tickets"
        self.tickets.mkdir()
        self.catalog = self.root / "catalog.json"
        self.request = self.root / "request.json"
        self.receipt = self.root / "receipt.json"
        self.commit = "a" * 40

    def fixture(self, count=2):
        rows = {}
        for i in range(count):
            name = f"lsp-test-{i:03d}-lod0.glb"
            data = b"glTF" + (2).to_bytes(4, "little") + (20).to_bytes(4, "little") + i.to_bytes(8, "little")
            (self.source / name).write_bytes(data)
            rows[p.PREFIX + name] = {"sha256": hashlib.sha256(data).hexdigest(), "size": len(data)}
        self.catalog.write_text(json.dumps(rows))
        _, digest, _ = p.load_catalog(self.catalog)
        self.request.write_text(json.dumps({"requestId": "unit-fixture", "catalogSha256": digest}))
        return rows

    def seal(self):
        plan, batches = p.load_plan(self.catalog, self.request)
        signer = FakeSigner()
        for batch, rows in batches.items():
            p.seal_batch(signer, rows, self.cert, self.tickets / f"{batch}.cms",
                         p.ticket_metadata(plan, batch, self.commit))
        return signer

    def send(self, storage):
        with redirect_stdout(io.StringIO()):
            return p.send(self.source, self.tickets, self.key, self.receipt, self.commit,
                          catalog=self.catalog, request=self.request, workers=1,
                          opener_factory=lambda: storage)

    def test_new_collection_size_batches_exact_keys_with_existing_policy(self):
        self.fixture(9)
        plan, batches = p.load_plan(self.catalog, self.request)
        self.assertEqual(plan["batches"], ["00", "01"])
        self.assertEqual([len(rows) for rows in batches.values()], [8, 1])
        selected = set()
        for rows in batches.values():
            encoded = p.policy(rows)
            self.assertLessEqual(len(encoded.encode()), 2048)
            get, put = json.loads(encoded)["Statement"]
            expected = {"arn:aws:s3:::caring-vegan/" + p.object_key(row) for row in rows}
            self.assertEqual(set(get["Resource"]), expected)
            self.assertEqual(set(put["Resource"]), expected)
            self.assertEqual(put["Condition"], {"StringEquals": {"s3:x-amz-acl": "bucket-owner-full-control"}})
            self.assertFalse(selected & expected)
            selected |= expected
        self.assertEqual(len(selected), 9)

    def test_rejects_other_collections_unsafe_paths_and_duplicate_json_keys(self):
        rows = self.fixture(1)
        url, entry = next(iter(rows.items()))
        for invalid in ["/models/characters/unauthorized.glb", p.PREFIX + "../bad.glb", p.PREFIX + "name.glb?secret=x"]:
            self.catalog.write_text(json.dumps({invalid: entry}))
            with self.subTest(path=invalid), self.assertRaises(p.AssetError):
                p.load_catalog(self.catalog)
        encoded = json.dumps(entry)
        self.catalog.write_text('{"' + url + '":' + encoded + ',"' + url + '":' + encoded + '}')
        with self.assertRaises(p.AssetError):
            p.load_catalog(self.catalog)

    def test_catalog_change_requires_new_pinned_request(self):
        rows = self.fixture(1)
        rows[next(iter(rows))]["sha256"] = "b" * 64
        self.catalog.write_text(json.dumps(rows))
        with self.assertRaisesRegex(p.AssetError, "pin the current catalog"):
            p.load_plan(self.catalog, self.request)

    def test_last_invalid_source_stops_before_any_transfer(self):
        self.fixture(2)
        self.seal()
        (self.source / "lsp-test-001-lod0.glb").write_bytes(b"invalid")
        storage = FakeStorage()
        with self.assertRaises(p.AssetError):
            self.send(storage)
        self.assertFalse(storage.calls)
        self.assertFalse(self.receipt.exists())

    def test_wrong_later_batch_stops_before_first_transfer(self):
        self.fixture(9)
        self.seal()
        (self.tickets / "01.cms").write_bytes((self.tickets / "00.cms").read_bytes())
        storage = FakeStorage()
        with self.assertRaises(p.AssetError):
            self.send(storage)
        self.assertFalse(storage.calls)

    def test_source_commit_mismatch_stops_before_transfer(self):
        self.fixture(1)
        self.seal()
        self.commit = "b" * 40
        storage = FakeStorage()
        with self.assertRaisesRegex(p.AssetError, "source commit"):
            self.send(storage)
        self.assertFalse(storage.calls)

    def test_encrypted_transport_uses_bound_conditional_digest_keys_and_full_receipt(self):
        self.fixture(2)
        signer = self.seal()
        for action, expiry, params in signer.calls:
            self.assertEqual(expiry, 900)
            self.assertRegex(params["Key"], r"^staging/objects/[0-9a-f]{64}$")
            if action == "put_object":
                self.assertEqual(params["ContentLength"], 20)
                self.assertEqual(params["IfNoneMatch"], "*")
                self.assertEqual(params["ACL"], "bucket-owner-full-control")
        storage = FakeStorage()
        receipt = self.send(storage)
        self.assertTrue(receipt["complete"])
        self.assertEqual(storage.calls, ["PUT", "GET", "PUT", "GET"])
        self.assertEqual(len(receipt["verifiedObjects"]), 2)
        self.assertEqual(json.loads(self.receipt.read_text()), receipt)
        self.assertNotIn("signed=test", self.receipt.read_text())
        for item in receipt["verifiedObjects"]:
            self.assertEqual(item["expectedSha256"], item["observedSha256"])
            self.assertEqual(item["expectedBytes"], item["observedBytes"])

    def test_corrupt_full_readback_never_reports_success_or_leaks_grants(self):
        self.fixture(1)
        self.seal()
        storage = FakeStorage(corrupt=True)
        with self.assertRaisesRegex(p.AssetError, "incomplete"):
            self.send(storage)
        receipt = json.loads(self.receipt.read_text())
        self.assertFalse(receipt["complete"])
        self.assertEqual(receipt["verifiedObjects"], [])
        self.assertIn("checksum", receipt["unconfirmedObjects"][0]["reason"])
        self.assertNotIn("signed=test", self.receipt.read_text())


if __name__ == "__main__":
    unittest.main()
