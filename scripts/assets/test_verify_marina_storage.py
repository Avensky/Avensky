import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

import verify_marina_storage as marina
from test_verify_rook_storage import ReadOnlyStore, StorageError, release_for, synthetic_glb


class MarinaVerificationTests(unittest.TestCase):
    def test_three_exact_read_sessions_cover_the_approved_24_objects(self):
        resources = set()
        for lod in marina.LODS:
            entries = marina.release_entries(marina.CATALOG, lod)
            policy = marina.read_policy(entries)
            self.assertLess(len(json.dumps(policy, separators=(",", ":"))), 2048)
            self.assertEqual(len(policy["Statement"]), 1)
            statement = policy["Statement"][0]
            self.assertEqual(statement["Action"], "s3:GetObject")
            self.assertEqual(statement["Effect"], "Allow")
            self.assertEqual(statement["Resource"], [
                f"arn:aws:s3:::{marina.BUCKET}/staging/objects/{entry.sha256}"
                for entry in entries.values()
            ])
            resources.update(statement["Resource"])
        self.assertEqual(len(resources), 24)

    def test_catalog_change_cannot_expand_the_session(self):
        rows = json.loads(marina.CATALOG.read_text())
        rows[0]["sha256"] = "0" * 64
        with TemporaryDirectory() as directory:
            altered = Path(directory) / "catalog.json"
            altered.write_text(json.dumps(rows))
            with self.assertRaisesRegex(ValueError, "Unexpected marina release"):
                marina.release_entries(altered, "helm")

    def test_checksum_and_object_identity_must_both_be_observed(self):
        data = synthetic_glb()
        release = release_for(data)
        etag = '"' + "1" * 32 + '"'
        rows = {"test.glb": release}
        valid = marina.verify_batch(ReadOnlyStore(data, response={"ETag": etag}), rows)["test.glb"]
        self.assertTrue(valid["verified"])
        self.assertEqual(valid["observed"], valid["expected"])
        self.assertEqual(valid["etag"], etag)
        for body, response in [(data, {}), (data, {"ETag": "partial"}), (data[:-1] + b"x", {"ETag": etag})]:
            result = marina.verify_batch(ReadOnlyStore(body, response=response), rows)["test.glb"]
            self.assertFalse(result["verified"])
            self.assertNotIn("etag", result)

    def test_all_denied_reads_are_attempted_and_distinguished_from_missing(self):
        data = synthetic_glb()
        rows = {"a.glb": release_for(data), "b.glb": release_for(data)}
        for error_code, expected in [("AccessDenied", ("error", None)), ("NoSuchKey", ("missing", False))]:
            store = ReadOnlyStore(data, error=StorageError(error_code))
            result = marina.verify_batch(store, rows)
            self.assertEqual(len(store.calls), 2)
            self.assertTrue(all((r["status"], r["found"]) == expected for r in result.values()))
            self.assertTrue(all(not r["verified"] for r in result.values()))
