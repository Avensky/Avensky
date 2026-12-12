from contextlib import redirect_stdout
import hashlib
import io
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
from urllib.error import HTTPError

import shopping_mall_delivery as m
from wardrobe_delivery import HOST, OWNER_ACL, checksum, issue


def glb():
    return b"glTF" + (2).to_bytes(4, "little") + (24).to_bytes(4, "little") + \
        (4).to_bytes(4, "little") + b"JSON" + b"{}  "


def metadata(url, data):
    return {"url": url, "sha256": hashlib.sha256(data).hexdigest(), "size": len(data)}


def grant(row):
    key = "staging/objects/" + row["sha256"]
    url = f"https://{HOST}/{key}?signed=test"
    return key, {"get": url, "put": url, "acl": OWNER_ACL}


class Reply(io.BytesIO):
    status = 200

    def __init__(self, data):
        super().__init__(data)
        self.headers = {"Content-Length": str(len(data))}


class Storage:
    def __init__(self, corrupt=False):
        self.objects = {}
        self.calls = []
        self.corrupt = corrupt

    def open(self, request, timeout):
        if isinstance(request, str):
            self.calls.append("GET")
            data = self.objects[request]
            if self.corrupt:
                data = b"!" + data[1:]
            return Reply(data)
        self.calls.append(request.get_method())
        assert request.get_header("If-none-match") == "*"
        assert request.get_header("X-amz-acl") == OWNER_ACL
        expected = request.full_url.split("/objects/", 1)[1].split("?", 1)[0]
        assert request.get_header("X-amz-checksum-sha256") == checksum(expected)
        if request.full_url in self.objects:
            raise HTTPError(request.full_url, 412, "exists", {}, io.BytesIO(b""))
        self.objects[request.full_url] = request.data
        return Reply(b"")


class FakeSigner:
    def __init__(self):
        self.calls = []

    def generate_presigned_url(self, action, *, ExpiresIn, Params):
        self.calls.append((action, ExpiresIn, Params))
        return f"https://{HOST}/{Params['Key']}?signed=test"


class MallDeliveryTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.catalog = self.root / "catalog.json"
        self.source = self.root / "exports"
        self.source.mkdir()
        self.records = [metadata(m.PREFIX + "shell.glb", glb()),
                        metadata(m.PREFIX + "shopping-mall-colliders.v1.bin", b'{"version":1}')]
        for row, data in zip(self.records, [glb(), b'{"version":1}']):
            (self.source / Path(row["url"]).name).write_bytes(data)
        self.catalog.write_text(json.dumps(self.records))
        self.rows = m.catalog_rows(self.catalog)

    def test_catalog_rejects_wrong_scope_paths_duplicate_keys_and_unbounded_sizes(self):
        bads = [
            [{**self.records[0], "url": "/models/characters/private.glb"}],
            [{**self.records[0], "url": m.PREFIX + "../private.glb"}],
            [{**self.records[0], "url": m.PREFIX + "script.py"}],
            [{**self.records[0], "size": True}],
            [{**self.records[0], "size": m.MAX_ASSET_BYTES + 1}],
            [self.records[0], self.records[0]],
            [{**self.records[0], "sha256": "bad"}],
            [],
        ]
        for entries in bads:
            self.catalog.write_text(json.dumps(entries))
            with self.subTest(entries=entries), self.assertRaises(m.AssetError):
                m.catalog_rows(self.catalog)
        url = self.records[0]["url"]
        self.catalog.write_text('{"' + url + '":{},"' + url + '":{}}')
        with self.assertRaises(m.AssetError):
            m.catalog_rows(self.catalog)

    def test_catalog_mapping_and_digest_aliases_resolve_once(self):
        row = self.records[0]
        self.catalog.write_text(json.dumps({row["url"]: {k: row[k] for k in ("sha256", "size")}}))
        original = m.catalog_rows(self.catalog)
        alias = {**original[0], "url": m.PREFIX + "alias.glb"}
        self.assertEqual(len(m.batches_for(original + [alias])["0"]), 1)

    def test_external_textures_fit_the_bounded_catalog_without_widening_batches(self):
        textures = [{"url": m.PREFIX + f"texture-{i:064x}.jpg", "sha256": f"{i:064x}", "size": 16}
                    for i in range(m.MAX_ASSETS - len(self.records))]
        self.catalog.write_text(json.dumps(self.records + textures))
        rows = m.catalog_rows(self.catalog)
        self.assertEqual(len(rows), 512)
        batches = m.batches_for(rows)
        self.assertEqual(len(batches), 64)
        self.assertTrue(all(len(group) <= 8 and len(m.policy(group).encode()) <= 2048
                            for group in batches.values()))
        self.catalog.write_text(json.dumps(self.records + textures + [
            {**textures[0], "url": m.PREFIX + "extra.jpg"}]))
        with self.assertRaises(m.AssetError):
            m.catalog_rows(self.catalog)

    def test_policy_batches_are_exact_scoped_and_byte_bounded(self):
        rows = [{**self.rows[0], "sha256": f"{i:064x}"} for i in range(19)]
        batches = m.batches_for(rows)
        self.assertEqual([len(r) for r in batches.values()], [8, 8, 3])
        for group in batches.values():
            encoded = m.policy(group)
            self.assertLessEqual(len(encoded.encode()), 2048)
            read, write = json.loads(encoded)["Statement"]
            expected = {"arn:aws:s3:::caring-vegan/staging/objects/" + row["sha256"] for row in group}
            self.assertEqual(set(read["Resource"]), expected)
            self.assertEqual(set(write["Resource"]), expected)
            self.assertEqual(write["Condition"], {"StringEquals": {"s3:x-amz-acl": OWNER_ACL}})
            self.assertEqual(read["Action"], "s3:GetObject")
            self.assertEqual(set(write["Action"]), {"s3:PutObject", "s3:PutObjectAcl"})
        rows[0]["size"] = m.BATCH_BYTES
        self.assertEqual(len(m.batches_for(rows)["0"]), 1)
        for selection in [[], ["bad"], ["0", "0"]]:
            with self.subTest(selection=selection), self.assertRaises(m.AssetError):
                m.selected_batches(rows, selection)

    def test_every_source_and_ticket_is_checked_before_writing(self):
        bound = dict(grant(row) for row in self.rows)
        invalid = {**bound, "staging/objects/" + "f" * 64: next(iter(bound.values()))}
        for ticket in [invalid, {}, {key: {**value, "acl": "public-read"} for key, value in bound.items()}]:
            fake = Storage()
            with patch.object(m, "open_ticket", return_value=ticket), self.assertRaises(m.AssetError):
                m.send(self.source, self.root / "key", self.root, self.rows, opener=fake)
            self.assertFalse(fake.calls)
        (self.source / "shell.glb").write_bytes(b"corrupt")
        fake = Storage()
        with patch.object(m, "open_ticket", return_value=bound), self.assertRaises(m.AssetError):
            m.send(self.source, self.root / "key", self.root, self.rows, opener=fake)
        self.assertFalse(fake.calls)

    def test_export_symlink_cannot_leave_private_source(self):
        (self.source / "shell.glb").unlink()
        outside = self.root / "outside.glb"
        outside.write_bytes(glb())
        (self.source / "shell.glb").symlink_to(outside)
        with self.assertRaises(m.AssetError):
            m.source_files(self.source, self.rows)

    def test_encrypted_roundtrip_includes_bin_and_fully_reads_existing_objects(self):
        key, _ = m.recipient(self.root / "recipient")
        signer = FakeSigner()
        issue(signer, self.rows, key.parent / "recipient.pem", self.root / "batch-0.cms", content_only=True)
        for action, lifetime, params in signer.calls:
            self.assertEqual(lifetime, 900)
            self.assertRegex(params["Key"], r"^staging/objects/[a-f0-9]{64}$")
            if action == "put_object":
                self.assertEqual(params["IfNoneMatch"], "*")
                self.assertEqual(params["ACL"], OWNER_ACL)
                self.assertEqual(params["ChecksumSHA256"], checksum(params["Key"].split("/")[-1]))
        fake = Storage()
        receipt = self.root / "receipt.json"
        with redirect_stdout(io.StringIO()):
            result = m.send(self.source, key, self.root, self.rows, opener=fake, receipt=receipt)
            m.send(self.source, key, self.root, self.rows, opener=fake)
        self.assertTrue(result["verified"])
        self.assertEqual(fake.calls, ["PUT", "GET"] * 4)
        self.assertTrue(json.loads(receipt.read_text())["verified"])
        self.assertNotIn("signed=test", receipt.read_text())

    def test_corrupt_remote_bytes_fail_and_leave_an_unverified_receipt(self):
        fake = Storage(corrupt=True)
        bound = dict(grant(row) for row in self.rows)
        receipt = self.root / "receipt.json"
        with patch.object(m, "open_ticket", return_value=bound), self.assertRaises(m.AssetError):
            m.send(self.source, self.root / "key", self.root, self.rows, opener=fake, receipt=receipt)
        result = json.loads(receipt.read_text())
        self.assertFalse(result["verified"])
        self.assertEqual(result["status"], "failed")
        self.assertFalse(result["objects"])


if __name__ == "__main__":
    unittest.main()
