import base64
import copy
import hashlib
import io
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
import unittest
from unittest.mock import patch
from urllib.error import HTTPError
from urllib.parse import urlsplit

from staging_upload import AssetError
import uri_character_delivery as delivery
from wardrobe_delivery import HOST, OWNER_ACL, REGION, keys


def synthetic_glb():
    payload = json.dumps({"asset": {"version": "2.0"}}).encode()
    payload += b" " * (-len(payload) % 4)
    chunk = len(payload).to_bytes(4, "little") + b"JSON" + payload
    return b"glTF\x02\x00\x00\x00" + (12 + len(chunk)).to_bytes(4, "little") + chunk


def release_row(data):
    digest = hashlib.sha256(data).hexdigest()
    return {"sha256": digest, "size": len(data),
            "browsePath": f"characters/uri/uri-dorian--{digest[:12]}.glb"}


def upload_grants(row):
    return {key: {"acl": OWNER_ACL,
                  **{method: f"https://{HOST}/{key}?signature=fixture" for method in ("put", "get")}}
            for key in keys(row)}


class Response(io.BytesIO):
    status = 200

    def __init__(self, data):
        super().__init__(data)
        self.headers = {"Content-Length": str(len(data))}


class Store:
    def __init__(self):
        self.objects = {}
        self.puts = []
        self.readbacks = []

    def open(self, request, timeout):
        if isinstance(request, str):
            path = urlsplit(request).path
            self.readbacks.append(path)
            return Response(self.objects[path])
        path = urlsplit(request.full_url).path
        self.puts.append(request)
        if path in self.objects:
            raise HTTPError(request.full_url, 412, "exists", {}, None)
        self.objects[path] = request.data
        return Response(b"")


class UriCharacterDeliveryTests(unittest.TestCase):
    def setUp(self):
        temporary = TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name)
        self.data = synthetic_glb()
        self.row = release_row(self.data)
        self.rows = {delivery.MODEL_NAME: self.row}
        self.catalog = self.root / "staging-uri-character.json"
        self.catalog.write_text(json.dumps({delivery.MODEL_URL: {
            name: self.row[name] for name in ("sha256", "size")}}))
        self.source = self.root / delivery.MODEL_NAME
        self.source.write_bytes(self.data)
        self.grants = upload_grants(self.row)

    def test_catalog_accepts_only_exact_uri_release_and_derives_two_destinations(self):
        rows = delivery.uri_rows(self.catalog)
        self.assertEqual(rows, self.rows)
        self.assertEqual(keys(rows[delivery.MODEL_NAME]), [
            f"staging/objects/{self.row['sha256']}",
            f"staging/objects/characters/uri/uri-dorian--{self.row['sha256'][:12]}.glb",
        ])

    def test_catalog_rejects_unrelated_extra_or_absent_models(self):
        entry = {name: self.row[name] for name in ("sha256", "size")}
        for payload in ([], {}, {"/models/other.glb": entry},
                        {delivery.MODEL_URL: entry, "/models/other.glb": entry}):
            with self.subTest(payload=payload):
                self.catalog.write_text(json.dumps(payload))
                with self.assertRaisesRegex(AssetError, "exactly the Uri character URL"):
                    delivery.uri_rows(self.catalog)

    def test_catalog_rejects_ambiguous_or_invalid_release_metadata(self):
        valid = {name: self.row[name] for name in ("sha256", "size")}
        entries = [None, [], {}, {**valid, "url": delivery.MODEL_URL},
                   {**valid, "browsePath": "characters/other.glb"},
                   *[{**valid, "sha256": value} for value in (None, 1, "a" * 63, "A" * 64, "z" * 64)],
                   *[{**valid, "size": value} for value in (None, "56", True, 12.0, 0, -1, 11)]]
        for entry in entries:
            with self.subTest(entry=entry):
                self.catalog.write_text(json.dumps({delivery.MODEL_URL: entry}))
                with self.assertRaisesRegex(AssetError, "Invalid SHA-256 or byte count"):
                    delivery.uri_rows(self.catalog)

    def test_catalog_rejects_duplicate_keys_before_normalizing(self):
        entry = json.dumps({name: self.row[name] for name in ("sha256", "size")})
        payloads = [f'{{"{delivery.MODEL_URL}":{entry},"{delivery.MODEL_URL}":{entry}}}',
                    f'{{"{delivery.MODEL_URL}":{{"sha256":"{"a" * 64}","sha256":"{"b" * 64}","size":56}}}}']
        for payload in payloads:
            with self.subTest(payload=payload):
                self.catalog.write_text(payload)
                with self.assertRaisesRegex(AssetError, "duplicate key"):
                    delivery.uri_rows(self.catalog)

    def test_catalog_reports_invalid_or_missing_file_without_raw_contents(self):
        self.catalog.write_text("secret malformed contents")
        with self.assertRaisesRegex(AssetError, "^Cannot read the Uri staging catalog$"):
            delivery.uri_rows(self.catalog)
        self.catalog.unlink()
        with self.assertRaisesRegex(AssetError, "^Cannot read the Uri staging catalog$"):
            delivery.uri_rows(self.catalog)

    def test_glb_header_version_and_length_are_checked_before_ticket_decryption(self):
        invalid = [b"glTF", b"nope" + self.data[4:], self.data[:4] + b"\x01\0\0\0" + self.data[8:],
                   self.data[:8] + (len(self.data) + 1).to_bytes(4, "little") + self.data[12:]]
        for data in invalid:
            with self.subTest(data=data), patch.object(delivery, "open_ticket") as ticket, \
                    patch.object(delivery, "transfer") as transfer:
                self.source.write_bytes(data)
                row = release_row(data)
                # Keep a valid catalog size for the deliberately short header.
                row["size"] = max(12, row["size"])
                with self.assertRaisesRegex(AssetError, "Invalid glTF 2.0 header or GLB length"):
                    delivery.send(self.source, "private.pem", "ticket.cms", {delivery.MODEL_NAME: row})
                ticket.assert_not_called()
                transfer.assert_not_called()

    def test_catalog_digest_and_byte_count_are_checked_before_ticket_decryption(self):
        wrong_digest = release_row(self.data[:-1] + b"x")
        for row in (wrong_digest, {**self.row, "size": len(self.data) + 1}):
            with self.subTest(row=row), patch.object(delivery, "open_ticket") as ticket, \
                    patch.object(delivery, "transfer") as transfer:
                with self.assertRaisesRegex(AssetError, "differs from the staging catalog"):
                    delivery.send(self.source, "private.pem", "ticket.cms", {delivery.MODEL_NAME: row})
                ticket.assert_not_called()
                transfer.assert_not_called()

    def test_sender_does_not_accept_broader_or_retargeted_rows(self):
        invalid = [{}, {"other.glb": self.row}, {**self.rows, "other.glb": self.row},
                   {delivery.MODEL_NAME: {**self.row, "browsePath": "characters/other.glb"}},
                   {delivery.MODEL_NAME: {**self.row, "url": delivery.MODEL_URL}}]
        for rows in invalid:
            with self.subTest(rows=rows), patch.object(delivery, "open_ticket") as ticket:
                with self.assertRaises(AssetError):
                    delivery.send(self.source, "private.pem", "ticket.cms", rows)
                ticket.assert_not_called()

    def test_ticket_must_have_exactly_the_two_release_destinations(self):
        missing = dict(self.grants)
        missing.pop(keys(self.row)[1])
        extra = {**self.grants, "staging/objects/unrelated": next(iter(self.grants.values()))}
        for grants in (None, [], {}, missing, extra):
            with self.subTest(grants=grants), patch.object(delivery, "open_ticket", return_value=grants), \
                    patch.object(delivery, "transfer") as transfer:
                with self.assertRaisesRegex(AssetError, "ticket differs"):
                    delivery.send(self.source, "private.pem", "ticket.cms", self.rows)
                transfer.assert_not_called()

    def test_invalid_second_destination_prevents_the_first_upload(self):
        destination = keys(self.row)[1]
        invalid = [None, {"acl": OWNER_ACL},
                   {**self.grants[destination], "put": "https://example.com/file?secret=fixture"},
                   {**self.grants[destination], "get": f"https://{HOST}/staging/objects/other?signature=fixture"},
                   {**self.grants[destination], "put": f"http://{HOST}/{destination}?signature=fixture"},
                   {**self.grants[destination], "get": f"https://{HOST}/{destination}"},
                   {**self.grants[destination], "get": f"https://{HOST}/{destination}?signature=fixture#fragment"},
                   {**self.grants[destination], "acl": "public-read"},
                   {key: value for key, value in self.grants[destination].items() if key != "acl"}]
        for grant in invalid:
            grants = {**self.grants, destination: grant}
            with self.subTest(grant=grant), patch.object(delivery, "open_ticket", return_value=grants), \
                    patch.object(delivery, "transfer") as transfer:
                with self.assertRaises(AssetError) as raised:
                    delivery.send(self.source, "private.pem", "ticket.cms", self.rows)
                self.assertNotIn("signature=", str(raised.exception))
                self.assertNotIn("secret=", str(raised.exception))
                transfer.assert_not_called()

    def test_malformed_decrypted_json_is_reported_without_ticket_contents(self):
        error = json.JSONDecodeError("bad", "signature=secret", 0)
        with patch.object(delivery, "open_ticket", side_effect=error), \
                patch.object(delivery, "transfer") as transfer:
            with self.assertRaisesRegex(AssetError, "^Malformed Uri character upload ticket$"):
                delivery.send(self.source, "private.pem", "ticket.cms", self.rows)
            transfer.assert_not_called()

    def test_direct_file_and_directory_upload_exact_bytes_with_ownership_and_readback(self):
        store = Store()
        with patch.object(delivery, "open_ticket", return_value=self.grants), \
                patch.object(delivery, "CATALOG", self.catalog):
            for source in (self.source, self.root):
                delivery.send(source, "private.pem", "ticket.cms", opener=store)
        expected = ["/" + key for key in keys(self.row)]
        self.assertEqual(store.objects, {key: self.data for key in expected})
        self.assertEqual(store.readbacks, expected * 2)
        self.assertEqual(len(store.puts), 4)
        for request in store.puts:
            self.assertEqual(request.get_method(), "PUT")
            self.assertEqual(request.data, self.data)
            self.assertEqual(request.get_header("X-amz-acl"), OWNER_ACL)
            self.assertEqual(request.get_header("If-none-match"), "*")
            self.assertEqual(request.get_header("X-amz-checksum-sha256"),
                             base64.b64encode(hashlib.sha256(self.data).digest()).decode())

    def test_existing_object_with_wrong_bytes_or_size_fails_full_readback(self):
        destination = "/" + keys(self.row)[1]
        for remote in (b"x" * len(self.data), b"short"):
            store = Store()
            store.objects[destination] = remote
            with self.subTest(remote=remote), patch.object(delivery, "open_ticket", return_value=self.grants):
                with self.assertRaisesRegex(AssetError, "Remote (checksum|size) differs"):
                    delivery.send(self.source, "private.pem", "ticket.cms", self.rows, store)
                self.assertEqual(store.objects[destination], remote)

    def test_same_validated_memory_bytes_are_used_after_source_changes(self):
        store = Store()

        def open_after_validation(*args):
            self.source.write_bytes(b"changed while opening the ticket")
            return copy.deepcopy(self.grants)

        with patch.object(delivery, "open_ticket", side_effect=open_after_validation):
            delivery.send(self.source, "private.pem", "ticket.cms", self.rows, store)
        self.assertEqual(set(store.objects.values()), {self.data})

    def test_issue_uses_existing_signer_and_only_the_uri_catalog_row(self):
        signer = object()
        clients = []

        def client(*args, **kwargs):
            clients.append((args, kwargs))
            return signer

        modules = {"boto3": SimpleNamespace(client=client),
                   "botocore.config": SimpleNamespace(Config=lambda **kwargs: kwargs)}
        with patch.dict("sys.modules", modules), patch.object(delivery, "CATALOG", self.catalog), \
                patch("sys.argv", ["uri_character_delivery.py", "issue", "recipient.pem", "ticket.cms"]), \
                patch.object(delivery, "issue") as issue:
            delivery.main()
        self.assertEqual(clients, [(("s3",), {"region_name": REGION,
            "endpoint_url": f"https://s3.{REGION}.amazonaws.com",
            "config": {"signature_version": "s3v4", "s3": {"addressing_style": "virtual"}}})])
        self.assertIs(issue.call_args.args[0], signer)
        self.assertEqual(list(issue.call_args.args[1]), [self.row])
        self.assertEqual(issue.call_args.args[2:], (Path("recipient.pem"), Path("ticket.cms")))


if __name__ == "__main__":
    unittest.main()
