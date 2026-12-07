import base64
from contextlib import redirect_stdout
import hashlib
import io
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
from zipfile import ZipFile

import marina_delivery as m
from wardrobe_delivery import HOST, checksum, issue


class FakeSigner:
    def __init__(self):
        self.signed = []

    def generate_presigned_url(self, action, *, ExpiresIn, Params):
        self.signed.append((action, ExpiresIn, Params))
        return "https://" + HOST + "/" + Params["Key"] + "?signed=test"


class Reply(io.BytesIO):
    status = 200

    def __init__(self, contents):
        super().__init__(contents)
        self.headers = {"Content-Length": str(len(contents))}


class Storage:
    def __init__(self):
        self.objects = {}
        self.calls = []

    def open(self, request, timeout):
        if isinstance(request, str):
            self.calls.append("GET")
            return Reply(self.objects[request])
        self.calls.append(request.get_method())
        assert request.get_header("If-none-match") == "*"
        assert request.get_header("X-amz-acl") == m.OWNER_ACL
        self.objects[request.full_url] = request.data
        return Reply(b"")


class MarinaDeliveryTests(unittest.TestCase):
    def test_exact_release_scopes_and_workflow_triggers(self):
        all_keys = set()
        for lod in m.LODS:
            rows = m.rows_for(lod)
            self.assertEqual(len(rows), 8)
            encoded = m.policy(rows)
            self.assertLessEqual(len(encoded.encode()), 2048)
            get, put = json.loads(encoded)["Statement"]
            self.assertEqual(get["Action"], "s3:GetObject")
            self.assertEqual(set(put["Action"]), {"s3:PutObject", "s3:PutObjectAcl"})
            self.assertEqual(put["Condition"], {"StringEquals": {"s3:x-amz-acl": m.OWNER_ACL}})
            expected = {"arn:aws:s3:::caring-vegan/staging/objects/" + r["sha256"] for r in rows}
            self.assertEqual(expected, set(get["Resource"]))
            self.assertEqual(expected, set(put["Resource"]))
            self.assertFalse(expected & all_keys)
            all_keys.update(expected)
        self.assertEqual(len(all_keys), 24)
        flow = (Path(__file__).resolve().parents[2] / ".github/workflows/marina-upload.yml").read_text()
        triggers = flow.split("permissions: {}", 1)[0]
        self.assertIn("workflow_dispatch:", triggers)
        self.assertEqual(triggers.split("  push:", 1)[1].split("paths:", 1)[1].strip(), "- 'scripts/assets/marina-upload-recipient.pem'")
        self.assertIn('path: ${{ runner.temp }}/${{ matrix.lod }}.cms', flow)

    def test_validate_rejects_redirects_missing_or_extra_keys_and_wrong_acl(self):
        row = m.rows_for("dock")[0]
        key = m.object_key(row)
        url = "https://" + HOST + "/" + key + "?signed=test"
        grant = {"get": url, "put": url, "acl": m.OWNER_ACL}
        m.validate_ticket({key: grant}, [row])
        for bad in [{}, {key: grant, "other": grant}, {key: {**grant, "acl": "public-read"}},
                    {key: {**grant, "put": url.replace(HOST, "unrelated.example")}}]:
            with self.subTest(bad=bad), self.assertRaises(m.AssetError):
                m.validate_ticket(bad, [row])

    def test_roundtrip_on_original_zip_layout_without_aws(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            key, public = m.recipient(root / "receiver")
            self.assertEqual(m.recipient(key.parent), (key, public))
            cert = key.parent / "recipient.pem"
            self.assertEqual(base64.b64decode(public), cert.read_bytes())
            pack = root / "pack.zip"
            batches, signer = {}, FakeSigner()
            with ZipFile(pack, "w") as archive:
                for lod in m.LODS:
                    size = 20
                    data = b"glTF" + (2).to_bytes(4, "little") + size.to_bytes(4, "little") + lod.ljust(8).encode()
                    digest = hashlib.sha256(data).hexdigest()
                    path = f"models/staging-air-water/marina-fleet/test-{lod}.glb"
                    batches[lod] = [{"browsePath": path, "label": path, "sha256": digest, "size": size}]
                    archive.writestr(path, data)
                    issue(signer, batches[lod], cert, root / f"{lod}.cms", content_only=True)
            for action, lifetime, params in signer.signed:
                self.assertEqual(lifetime, 900)
                self.assertRegex(params["Key"], r"^staging/objects/[a-f0-9]{64}$")
                if action == "put_object":
                    self.assertEqual(params["IfNoneMatch"], "*")
                    self.assertEqual(params["ContentLength"], size)
                    self.assertEqual(params["ChecksumSHA256"], checksum(params["Key"].split("/")[-1]))
                    self.assertEqual(params["ACL"], m.OWNER_ACL)
            fake = Storage()
            with redirect_stdout(io.StringIO()):
                m.send(pack, key, root, batches, fake)
            self.assertEqual(fake.calls, ["PUT", "GET"] * 3)
            # Even the last bad ticket must be rejected before any model leaves the source host.
            (root / "distance.cms").write_bytes((root / "dock.cms").read_bytes())
            fake = Storage()
            with self.assertRaises(m.AssetError):
                m.send(pack, key, root, batches, fake)
            self.assertFalse(fake.calls)

    def test_missing_gh_prints_public_certificate_for_manual_delivery(self):
        output = io.StringIO()
        with patch.object(m, "github_ready", return_value=False), patch.object(m, "visit_pack"), \
             patch.object(m, "recipient", return_value=(Path("private.pem"), "public-certificate")), \
             redirect_stdout(output), self.assertRaisesRegex(m.AssetError, "Retain this recipient directory"):
            m.publish(Path("pack.zip"), Path("receiver"), {})
        self.assertIn("public-certificate", output.getvalue())
        self.assertNotIn("private.pem", output.getvalue())

    def test_automatic_transfer_selects_matching_run_and_all_artifacts(self):
        calls = []
        def gh(*args):
            calls.append(args)
            if args[:2] == ("run", "list"):
                return json.dumps([{"displayTitle": "Marina upload earlier", "databaseId": 30},
                                   {"displayTitle": "Marina upload abc", "databaseId": 31}])
            if args[:2] == ("run", "view"):
                return '{"status":"completed","conclusion":"success","attempt":2}'
            return ""
        batches = dict.fromkeys(m.LODS, [])
        with patch.object(m, "gh", gh), patch.object(m, "github_ready", return_value=True), \
             patch.object(m.secrets, "token_hex", return_value="abc"), \
             patch.object(m, "recipient", return_value=(Path("private.pem"), "public-certificate")), \
             patch.object(m, "visit_pack"), patch.object(m, "send") as sent, redirect_stdout(io.StringIO()):
            m.publish(Path("pack.zip"), Path("receiver"), batches)
        self.assertIn("recipient=public-certificate", calls[0])
        self.assertEqual([c[4] for c in calls if c[:2] == ("run", "download")],
                         [f"marina-ticket-{lod}-31-2" for lod in m.LODS])
        sent.assert_called_once()
