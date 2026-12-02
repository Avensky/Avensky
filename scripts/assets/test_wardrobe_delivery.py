import base64
import hashlib
import io
import json
from unittest.mock import patch
from pathlib import Path
import tempfile
from types import SimpleNamespace
import unittest
from urllib.error import HTTPError
from urllib.parse import urlsplit
from zipfile import ZipFile

from staging_upload import AssetError
import wardrobe_delivery as delivery
import wardrobe_pack as pack_builder
from wardrobe_pack import pack_rows


class Response(io.BytesIO):
    status = 200

    def __init__(self, data):
        super().__init__(data)
        self.headers = {"Content-Length": str(len(data))}


class Store:
    def __init__(self):
        self.objects = {}
        self.requests = []

    def open(self, request, timeout):
        if isinstance(request, str):
            return Response(self.objects[urlsplit(request).path])
        path = urlsplit(request.full_url).path
        self.requests.append(path)
        assert request.get_header("X-amz-acl") == "bucket-owner-full-control"
        assert request.get_header("If-none-match") == "*"
        assert request.get_header("X-amz-checksum-sha256") == base64.b64encode(hashlib.sha256(request.data).digest()).decode()
        if path in self.objects:
            raise HTTPError(request.full_url, 412, "exists", {}, None)
        self.objects[path] = request.data
        return Response(b"")


class Signer:
    def generate_presigned_url(self, action, *, ExpiresIn, Params):
        assert ExpiresIn == 900 and Params["Bucket"] == delivery.BUCKET
        if action == "put_object":
            assert Params["ACL"] == "bucket-owner-full-control"
            assert Params["IfNoneMatch"] == "*" and Params["ChecksumSHA256"] and Params["ContentLength"]
        return "https://" + delivery.HOST + "/" + Params["Key"] + "?signature=test"


class CatalogSelectionTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.catalog = self.root / "catalog"
        self.catalog.mkdir()
        for name in ("fitted-hair.json", "pack7-top-exports.json", "trouser-exports.json"):
            (self.catalog / name).write_bytes((pack_builder.CATALOG / name).read_bytes())
        self.hair = json.loads((self.catalog / "fitted-hair.json").read_text())
        self.tops = json.loads((self.catalog / "pack7-top-exports.json").read_text())
        for target in ("wardrobe_pack.CATALOG", "wardrobe_delivery.CATALOG"):
            patched = patch(target, self.catalog)
            patched.start()
            self.addCleanup(patched.stop)

    def test_default_pack_keeps_new_styles_and_tops_only(self):
        expected = {row["id"] for row in self.hair if row.get("previewFromFile")}
        expected.update(row["id"] for row in self.tops)
        self.assertEqual({row["id"] for row in pack_rows()}, expected)
        self.assertNotIn("Space_Buns", expected)

    def test_scoped_trouser_ticket_omits_unselected_and_pending_models(self):
        current = pack_rows(["pants-01-garage"])[0]
        other = pack_rows(["Space_Buns"])[0]
        (self.catalog / "pending-wardrobe.json").write_text(json.dumps({
            other["url"]: {"sha256": "a" * 64, "size": 128}}))
        modules = {
            "boto3": SimpleNamespace(client=lambda *args, **kwargs: Signer()),
            "botocore.config": SimpleNamespace(Config=lambda **kwargs: kwargs),
        }
        with patch.dict("sys.modules", modules), patch("sys.argv", [
                "wardrobe_delivery.py", "issue", "recipient.pem", "ticket.cms", "--only", current["id"]]), \
                patch("wardrobe_delivery.issue") as issue:
            delivery.main()
        self.assertEqual(issue.call_args.args[1], [current])

    def test_explicit_installed_style_uses_exact_current_metadata(self):
        expected = next(row for row in self.hair if row["id"] == "Space_Buns")
        row, = pack_rows(["Space_Buns"])
        self.assertEqual({key: row[key] for key in ("id", "label", "url", "sha256", "size")},
                         {key: expected[key] for key in ("id", "label", "url", "sha256", "size")})
        self.assertEqual(row["browsePath"],
                         "hairstyles/space-buns-loose-waves--" + expected["sha256"][:12] + ".glb")
        with self.assertRaisesRegex(AssetError, "Unknown wardrobe ID: absent-item"):
            pack_rows(["Space_Buns", "absent-item"])

    def test_single_installed_pack_verifies_bytes_without_other_exports(self):
        data = b"glTF\x02\0\0\0\x10\0\0\0{}  "
        digest = hashlib.sha256(data).hexdigest()
        hair = next(row for row in self.hair if row["id"] == "Space_Buns")
        hair.update(sha256=digest, size=len(data))
        (self.catalog / "fitted-hair.json").write_text(json.dumps(self.hair))
        exports = self.root / "exports"
        exports.mkdir()
        model = exports / Path(hair["url"]).name
        model.write_bytes(data)
        output = self.root / "selected.zip"
        self.assertEqual(pack_builder.build(exports, output, only=["Space_Buns"]), 1)
        with ZipFile(output) as archive:
            self.assertEqual(archive.read("objects/" + digest), data)
            self.assertEqual([row["id"] for row in json.loads(archive.read("catalog.json"))], ["Space_Buns"])
        original = output.read_bytes()
        model.write_bytes(data[:-1] + b"x")
        with self.assertRaisesRegex(AssetError, "SHA-256 or size differs"):
            pack_builder.build(exports, output, only=["Space_Buns"])
        self.assertEqual(output.read_bytes(), original)

    def test_pending_installed_revision_keeps_runtime_catalog_unchanged(self):
        current = pack_rows(["Space_Buns"])[0]
        before = (self.catalog / "fitted-hair.json").read_bytes()
        (self.catalog / "pending-wardrobe.json").write_text(json.dumps({
            current["url"]: {"sha256": "a" * 64, "size": 128},
        }))
        row, = pack_rows(["Space_Buns"], pending=True)
        self.assertEqual((row["id"], row["url"], row["sha256"], row["size"]),
                         ("Space_Buns", current["url"], "a" * 64, 128))
        self.assertEqual(row["browsePath"], "hairstyles/space-buns-loose-waves--aaaaaaaaaaaa.glb")
        self.assertEqual(pack_rows(pending=True), [row])
        self.assertEqual(pack_rows(["Space_Buns"]), [current])
        self.assertEqual((self.catalog / "fitted-hair.json").read_bytes(), before)

    def test_ticket_command_covers_current_catalog_and_pending_installed_revision(self):
        current = pack_rows(["Space_Buns"])[0]
        (self.catalog / "pending-wardrobe.json").write_text(json.dumps({
            current["url"]: {"sha256": "a" * 64, "size": 128},
        }))
        modules = {
            "boto3": SimpleNamespace(client=lambda *args, **kwargs: Signer()),
            "botocore.config": SimpleNamespace(Config=lambda **kwargs: kwargs),
        }
        with patch.dict("sys.modules", modules), patch("sys.argv", [
                "wardrobe_delivery.py", "issue", "recipient.pem", "ticket.cms"]), \
                patch("wardrobe_delivery.issue") as issue:
            delivery.main()
        rows = issue.call_args.args[1]
        expected = {row["id"] for row in self.hair + self.tops}
        self.assertEqual({row["id"] for row in rows}, expected)
        self.assertEqual(len(rows), len(self.hair) + len(self.tops) + 1)
        self.assertIn(current, rows)
        self.assertIn(pack_rows(["Space_Buns"], pending=True)[0], rows)


class DeliveryTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        data = b"glTF\x02\0\0\0\x10\0\0\0{}  "
        digest = hashlib.sha256(data).hexdigest()
        self.row = {"label": "Top 05", "sha256": digest, "size": len(data), "browsePath": f"tops/top-05--{digest[:12]}.glb"}
        self.data = data
        self.store = Store()
        self.pack = self.root / "pack.zip"
        self.ticket = self.root / "ticket.cms"
        self.key, cert = delivery.make_recipient(self.root / "private")
        delivery.issue(Signer(), [self.row], cert, self.ticket)
        self.assertNotIn(b"signature=test", self.ticket.read_bytes())

    def test_named_and_original_packs_rerun_and_mismatch(self):
        for member in ["objects/" + self.row["sha256"], self.row["browsePath"]]:
            with ZipFile(self.pack, "w") as z:
                z.writestr(member, self.data)
            delivery.send(self.pack, self.key, self.ticket, [self.row], self.store)
        expected = {"/" + k for k in delivery.keys(self.row)}
        self.assertEqual(set(self.store.objects), expected)
        self.assertEqual(len(self.store.requests), 4)
        self.store.objects["/" + delivery.keys(self.row)[1]] = b"x" * len(self.data)
        with self.assertRaisesRegex(AssetError, "Remote checksum"):
            delivery.send(self.pack, self.key, self.ticket, [self.row], self.store)

    def test_wrong_local_bytes_and_recipient_transfer_nothing(self):
        with ZipFile(self.pack, "w") as z:
            z.writestr(self.row["browsePath"], b"x" * len(self.data))
        with self.assertRaisesRegex(AssetError, "differs"):
            delivery.send(self.pack, self.key, self.ticket, [self.row], self.store)
        other_key, _ = delivery.make_recipient(self.root / "another")
        with self.assertRaisesRegex(AssetError, "private key"):
            delivery.send(self.pack, other_key, self.ticket, [self.row], self.store)
        self.assertFalse(self.store.requests)

    def test_publish_only_requested_catalog_items(self):
        selected = pack_rows(["top-05", "Iris_01"])
        self.assertEqual({row["id"] for row in selected}, {"top-05", "Iris_01"})
        with self.assertRaisesRegex(AssetError, "Unknown wardrobe ID"):
            pack_rows(["Iris_01", "absent-item"])

    def test_pending_revision_is_scoped_to_a_known_runtime_url(self):
        from wardrobe_pack import CATALOG
        real = pack_rows(["top-05"])[0]
        for name in ("fitted-hair.json", "pack7-top-exports.json", "trouser-exports.json"):
            (self.root / name).write_bytes((CATALOG / name).read_bytes())
        pending = self.root / "pending-wardrobe.json"
        replacement = {"sha256": "a"*64, "size": 128}
        with patch("wardrobe_pack.CATALOG", self.root):
            pending.write_text(json.dumps({real["url"]: replacement}))
            self.assertEqual(pack_rows(["top-05"])[0], real)
            row, = pack_rows(pending=True)
            self.assertEqual((row["url"], row["size"], row["browsePath"]), (real["url"], 128, "tops/top-05--aaaaaaaaaaaa.glb"))
            pending.write_text(json.dumps({"/models/unknown.glb": replacement}))
            with self.assertRaisesRegex(AssetError, "Unknown pending"):
                pack_rows(pending=True)

    def test_catalog_names_and_destination(self):
        rows = pack_rows()
        self.assertTrue(any(row["browsePath"].startswith("hairstyles/braided-high-ponytail--") for row in rows))
        self.assertTrue(any(row["browsePath"].startswith("tops/top-05--") for row in rows))
        for row in rows:
            name = row["browsePath"]
            self.assertRegex(name, r"^(hairstyles|tops)/[a-z0-9-]+--[0-9a-f]{12}\.glb$")
            self.assertIn(row["sha256"][:12], name)
        for url in ["https://example.com/x?sig=y", f"https://{delivery.HOST}/other?sig=y"]:
            with self.assertRaises(AssetError):
                delivery.checked_url(url, "staging/objects/key")
