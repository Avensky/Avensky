import hashlib
import tempfile
import unittest
from dataclasses import replace
from pathlib import Path
from unittest.mock import patch

import restore_regional_models as repair
from test_regional_payload_delivery import RoutingStore, glb_bytes


class RegionalRepairTest(unittest.TestCase):
    def setUp(self):
        self.rows = repair.regional.load_dependencies()

    def test_scope_only_allows_two_pinned_digests(self):
        models = [repair.ModelSource(**row.metadata(), data=b"") for row in self.rows]
        rules = repair.session_policy(models)["Statement"]
        self.assertEqual(len(rules), 2)
        for rule in rules:
            self.assertEqual(rule["Resource"], [
                f"arn:aws:s3:::{repair.regional.BUCKET}/{row.storage_keys()[0][1]}" for row in self.rows])
        self.assertEqual(rules[0]["Action"], "s3:GetObject")
        self.assertEqual(rules[1]["Action"], ["s3:PutObject", "s3:PutObjectAcl"])
        self.assertEqual(rules[1]["Condition"]["StringEquals"]["s3:x-amz-acl"], "bucket-owner-full-control")

    def test_validate_both_sources_before_storage_and_reject_non_glb(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            rows = []
            for row in self.rows:
                path = root / "frontend/public" / row.url.lstrip("/")
                path.parent.mkdir(parents=True)
                data = glb_bytes()
                path.write_bytes(data)
                rows.append(replace(row, sha256=hashlib.sha256(data).hexdigest(), size=len(data)))
            with patch.object(repair.regional, "load_dependencies", return_value=rows):
                self.assertEqual(len(repair.sources(root)), 2)
                bad = b"x" * len(data)
                path.write_bytes(bad)
                with self.assertRaisesRegex(repair.regional.VerificationError, "unverified_lfs_source"):
                    repair.sources(root)
                rows[1] = replace(rows[1], sha256=hashlib.sha256(bad).hexdigest())
                with self.assertRaisesRegex(repair.regional.VerificationError, "invalid_glb_header"):
                    repair.sources(root)

    def test_existing_key_requires_verified_bytes_and_is_never_replaced(self):
        data = glb_bytes()
        row = replace(self.rows[0], size=len(data), sha256=hashlib.sha256(data).hexdigest())
        model = repair.ModelSource(**row.metadata(), data=data)
        store = RoutingStore()
        repair.restore(store, [model])
        repair.restore(store, [model])
        corrupt = b"x" * len(data)
        store.objects[model.key] = corrupt
        with self.assertRaisesRegex(repair.regional.VerificationError, "object_sha256_mismatch"):
            repair.restore(store, [model])
        self.assertEqual(store.objects[model.key], corrupt)
        self.assertEqual([op for op, _ in store.calls], ["put", "get"] * 3)
        for op, kwargs in store.calls:
            self.assertEqual(kwargs["Key"], model.key)
            if op == "put":
                self.assertEqual(kwargs["IfNoneMatch"], "*")


if __name__ == "__main__":
    unittest.main()
