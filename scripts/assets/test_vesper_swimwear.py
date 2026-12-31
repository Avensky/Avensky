import json
import tempfile
import unittest
from pathlib import Path

from staging_upload import AssetError
from vesper_swimwear import swimwear_rows


class SwimwearReplacementTests(unittest.TestCase):
    def test_issue_only_the_reviewed_revision_and_keep_the_live_catalog(self):
        current = swimwear_rows()
        garment = next(row for row in current if row["id"] == "vesper-swim-07-bottom")
        revision = {"sha256": "a" * 64, "size": garment["size"] + 16}
        with tempfile.TemporaryDirectory() as work:
            manifest = Path(work) / "pending-swimwear.json"
            manifest.write_text(json.dumps({garment["url"]: revision}))
            [replacement] = swimwear_rows(revisions=manifest)
        self.assertEqual(replacement, {**garment, **revision,
                                      "browsePath": garment["browsePath"].rsplit("--", 1)[0] + "--aaaaaaaaaaaa.glb"})
        self.assertEqual(swimwear_rows(), current)

    def test_reject_a_replacement_outside_this_collection(self):
        with tempfile.TemporaryDirectory() as work:
            manifest = Path(work) / "pending-swimwear.json"
            manifest.write_text(json.dumps({"/models/other.glb": {"sha256": "a" * 64, "size": 512}}))
            with self.assertRaisesRegex(AssetError, "unregistered swimwear"):
                swimwear_rows(revisions=manifest)
