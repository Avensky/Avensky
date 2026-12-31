import hashlib
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import electra_bridge_build as build
from staging_upload import AssetError


class BridgeTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.manifest = Path(temp.name) / "synthetic-manifest.json"
        self.manifest.write_text(json.dumps([
            {"url": f"/models/staging-driving/electra-glide-{kind}.glb",
             "sha256": hashlib.sha256(kind.encode()).hexdigest(), "size": 12}
            for kind in build.NAMES
        ]))

    def test_urls_only_allow_the_two_private_cache_endpoint_styles(self):
        host = "s3.us-west-2.amazonaws.com"
        path = "/cache/pc-props/" + "a" * 32 + "/asset"
        signature = "?X-Amz-Signature=example"
        self.assertTrue(build.valid_bridge_url("https://" + build.BRIDGE + "." + host + path + signature))
        self.assertTrue(build.valid_bridge_url("https://" + host + "/" + build.BRIDGE + path + signature))
        for url in (
            "http://" + build.BRIDGE + "." + host + path + signature,
            "https://example.org" + path + signature,
            "https://" + host + "/" + build.BRIDGE + "-other" + path + signature,
            "https://" + host + "/" + build.BRIDGE + path.replace("pc-props", "other") + signature,
            "https://" + host + "/" + build.BRIDGE + path + "/.." + signature,
            "https://" + build.BRIDGE + "." + host + path,
        ):
            with self.subTest(url=url):
                self.assertFalse(build.valid_bridge_url(url))
        self.assertIsNone(build.NoRedirect().redirect_request())

    def test_policies_scope_ticket_and_four_object_keys_separately(self):
        manifest = self.manifest
        reader = build.policy(manifest, "reader-policy")["Statement"]
        writer = build.policy(manifest, "publisher-policy")["Statement"]
        self.assertEqual(len(reader), 1)
        self.assertEqual(reader[0]["Action"], "s3:GetObject")
        self.assertEqual(reader[0]["Resource"], "arn:aws:s3:::caring-vegan/" + build.TICKET)
        self.assertEqual(len(set(writer[0]["Resource"])), 4)
        self.assertEqual(writer[0]["Resource"], writer[1]["Resource"])
        self.assertNotIn(reader[0]["Resource"], writer[0]["Resource"])
        self.assertNotIn("*", json.dumps(writer))

    def test_fourth_bad_model_prevents_exporting_any_model(self):
        manifest = self.manifest
        with tempfile.TemporaryDirectory() as directory:
            work = Path(directory)
            (work / "out").mkdir()
            for name in build.NAMES.values():
                (work / "out" / name).touch()
            with patch.object(build, "verify_file", side_effect=[None, None, None, AssetError("invalid")]):
                with self.assertRaises(AssetError):
                    build.prepare(work, manifest)
            self.assertFalse((work / "export").exists())

    def test_wrong_kit_never_executes_or_extracts(self):
        def fake_get(key, path):
            path.write_text(json.dumps({"kit": "x", "viewer": "y"}))

        def fake_fetch(url, path, size):
            path.write_bytes(b"wrong kit")

        with tempfile.TemporaryDirectory() as directory:
            with patch.object(build, "s3_get", fake_get), patch.object(build, "fetch_input", fake_fetch):
                with self.assertRaisesRegex(ValueError, "digest"):
                    build.receive(Path(directory))
            self.assertFalse((Path(directory) / "kit").exists())


if __name__ == "__main__":
    unittest.main()
