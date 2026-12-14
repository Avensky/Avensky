import hashlib
import io
import json
from pathlib import Path
import shutil
import tempfile
import unittest
from contextlib import redirect_stdout

import rook_medieval_delivery as delivery
from staging_upload import AssetError


class RookMedievalCandidateTests(unittest.TestCase):
    def test_candidate_is_exactly_the_fitted_garments_and_hood_hair(self):
        rows = delivery.medieval_rows()
        self.assertEqual(len(rows), 56)
        self.assertEqual(sum(row["size"] for row in rows), 75758668)
        self.assertEqual(len({key for row in rows for key in delivery.keys(row)}), 112)
        self.assertEqual({row["meshPiece"] for row in rows if row.get("source") != "medieval"}, {"tucked-hair"})

    def test_candidate_rejects_extra_or_changed_objects(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            for name in ("rook-layer-pieces.json", "rook-layer-support.json", delivery.MANIFEST):
                shutil.copyfile(delivery.CATALOG / name, root / name)
            path = root / delivery.MANIFEST
            catalog = json.loads(path.read_text())
            first = next(iter(catalog))
            catalog[delivery.PREFIX + "unexpected.glb"] = catalog[first]
            path.write_text(json.dumps(catalog))
            with self.assertRaisesRegex(AssetError, "Unexpected extra"):
                delivery.medieval_rows(root)
            del catalog[delivery.PREFIX + "unexpected.glb"]
            catalog[first]["size"] += 1
            path.write_text(json.dumps(catalog))
            with self.assertRaisesRegex(AssetError, "unreviewed"):
                delivery.medieval_rows(root)


class ReadOnlyRemoteTests(unittest.TestCase):
    def setUp(self):
        self.data = b"test contents"
        self.row = {"meshPiece": "test", "url": delivery.PREFIX + "test.glb", "browsePath": "outfits/rook-medieval/test.glb",
                    "sha256": hashlib.sha256(self.data).hexdigest(), "size": len(self.data)}
        self.objects = {key: (self.data, len(self.data)) for key in delivery.keys(self.row)}
        self.requests = []

    def get_object(self, Bucket, Key):
        self.assertEqual(Bucket, delivery.BUCKET)
        self.requests.append(Key)
        data, length = self.objects[Key]
        return {"Body": io.BytesIO(data), "ContentLength": length}

    def test_receipt_reads_each_object_and_records_its_keys(self):
        with redirect_stdout(io.StringIO()):
            receipt = delivery.verify_remote(self, [self.row])
        self.assertEqual(receipt["objects"], 2)
        self.assertEqual(receipt["assetBytes"], len(self.data))
        self.assertEqual(receipt["files"][0]["keys"], self.requests)
        self.assertEqual(self.requests, delivery.keys(self.row))

    def test_missing_named_copy_truncation_and_mismatching_digest_fail(self):
        _, named = delivery.keys(self.row)
        del self.objects[named]
        with self.assertRaises(KeyError):
            delivery.verify_remote(self, [self.row])
        for data, length in ((self.data, len(self.data) - 1), (self.data[:-1], len(self.data) - 1),
                             (b"x" + self.data[1:], len(self.data))):
            self.objects[named] = (data, length)
            with self.assertRaisesRegex(AssetError, "mismatch"):
                delivery.verify_remote(self, [self.row])
