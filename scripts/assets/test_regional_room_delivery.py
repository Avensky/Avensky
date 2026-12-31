from argparse import Namespace
from contextlib import redirect_stdout
import hashlib
import io
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch
import unittest
from zipfile import ZipFile

from regional_room_delivery import AssetError, FORMAT, binding, object_row, policy, release, send, validate_source
from wardrobe_delivery import HOST, issue, make_recipient


class RegionalRoomDelivery(unittest.TestCase):
    def test_request_binds_size_both_manifests_and_only_the_digest_key(self):
        digest = lambda data: hashlib.sha256(data).hexdigest()
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            archive, metadata = root / "fixture.zip", root / "fixture.json"
            with ZipFile(archive, "w") as out:
                out.writestr("normal/manifest.json", b"native")
                out.writestr("surface/manifest.json", b"visual")
            request = {"format": FORMAT, "sha256": digest(archive.read_bytes()), "size": archive.stat().st_size,
                       "native_manifest_sha256": digest(b"native"), "visual_manifest_sha256": digest(b"visual")}
            metadata.write_text(json.dumps(request))
            self.assertEqual(release(metadata), request)
            validate_source(archive, request)
            scope = json.loads(policy([object_row(request)]))
            for statement in scope["Statement"]:
                self.assertEqual(statement["Resource"], ["arn:aws:s3:::caring-vegan/staging/objects/" + request["sha256"]])
            for change in ({"size": 1}, {"sha256": "0" * 64}, {"native_manifest_sha256": digest(b"wrong")},
                           {"visual_manifest_sha256": digest(b"wrong")}):
                with self.subTest(change=change), self.assertRaises(AssetError):
                    validate_source(archive, {**request, **change})
            for change in ({"size": False}, {"sha256": "../x"}, {"format": "generic"}, {"key": "other/target"}):
                metadata.write_text(json.dumps({**request, **change}))
                with self.subTest(change=change), self.assertRaises(AssetError):
                    release(metadata)
            with self.assertRaises(AssetError):
                binding(request, "main")


    def test_sealed_ticket_binds_full_readback_to_the_same_commit_and_bytes(self):
        class Signer:
            def generate_presigned_url(self, action, *, ExpiresIn, Params):
                self_key = Params["Key"]
                return f"https://{HOST}/{self_key}?method={action}"

        class Response(io.BytesIO):
            status = 200

            @property
            def headers(self):
                return {"Content-Length": str(len(self.getvalue()))}

        class Storage:
            def open(self, request, timeout):
                if isinstance(request, str):
                    return Response(self.returned)
                self.uploaded = request.data
                return Response()

        with TemporaryDirectory() as work:
            root = Path(work)
            archive = root / "private.zip"
            with ZipFile(archive, "w") as out:
                out.writestr("normal/manifest.json", b"native")
                out.writestr("surface/manifest.json", b"visual")
            digest = lambda data: hashlib.sha256(data).hexdigest()
            data = archive.read_bytes()
            request = {"format": FORMAT, "sha256": digest(data), "size": len(data),
                       "native_manifest_sha256": digest(b"native"), "visual_manifest_sha256": digest(b"visual")}
            key, cert = make_recipient(root)
            commit = "a" * 40
            issue(Signer(), [object_row(request)], cert, root / "regional-room.cms", content_only=True)
            (root / "regional-room.json").write_text(json.dumps(binding(request, commit)))
            args = Namespace(archive=archive, tickets=root, key=key, commit=commit)
            storage = Storage()
            storage.returned = data
            with patch("regional_room_delivery.build_opener", return_value=storage), redirect_stdout(io.StringIO()) as log:
                send(request, args)
                self.assertEqual(storage.uploaded, data)
                self.assertEqual(json.loads(log.getvalue())["sha256"], digest(data))
                storage.returned = bytes([data[0] ^ 1]) + data[1:]
                with self.assertRaisesRegex(AssetError, "Remote checksum differs"):
                    send(request, args)
                args.commit = "b" * 40
                with self.assertRaisesRegex(AssetError, "different release or commit"):
                    send(request, args)
