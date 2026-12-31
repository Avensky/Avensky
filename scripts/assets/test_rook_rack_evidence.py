"""Synthetic fixtures only. No private model or motion input required."""

import hashlib
import io
import json
import unittest
import zipfile

import rook_rack_evidence as rack


def fixture():
    rows = [",".join(["action", "snapshot_index", *rack.CONTACTS])]
    for action, count in rack.SAMPLES.items():
        for _ in range(count):
            rows.append(f"{action},{len(rows)-1},0,0,0,0,0,0,0")
    return "\n".join(rows).encode()


def replay(stale=False, changed=False, repeated=False):
    data = fixture()
    model = b"synthetic"
    with zipfile.ZipFile(io.BytesIO(), "w") as archive:
        reports = []
        for key in rack.OUTFITS:
            reports.append(dict(key=key, sha256=hashlib.sha256(model).hexdigest(),
                                tests=rack.summarize(data)))
            archive.writestr(f"models/{key}.glb", b"changed" if changed else model)
            archive.writestr(f"motion/{key}-layer.csv", data)
        if stale:
            reports[-1]["tests"]["run"]["affected"]["coat_body"] = 1
        if repeated:
            reports[-1] = reports[0]
        archive.writestr("reviewed.json", json.dumps(reports))
        return rack.audit(archive)


class EvidenceTests(unittest.TestCase):
    def test_complete(self):
        self.assertEqual(set(replay()), set(rack.OUTFITS))
        self.assertEqual(sum(rack.SAMPLES.values()), 975)

    def test_count_frames_once(self):
        data = fixture().replace(b"run,129,0,", b"run,129,23,")
        self.assertEqual(rack.summarize(data)["run"]["affected"]["coat_body"], 1)

    def test_invalid_rows(self):
        data = fixture()
        for bad in (data.rsplit(b"\n", 1)[0], data + b"\nextra",
                    data.replace(b"walk,2,", b"walk,1,"),
                    data.replace(b"idle,0,0,", b"idle,0,-1,"),
                    data.replace(b"crouch-probe", b"walk")):
            with self.assertRaises(ValueError):
                rack.summarize(bad)

    def test_stale_summary(self):
        with self.assertRaisesRegex(ValueError, "summary mismatch"):
            replay(stale=True)

    def test_changed_model(self):
        with self.assertRaisesRegex(ValueError, "digest mismatch"):
            replay(changed=True)

    def test_duplicate_coat(self):
        with self.assertRaisesRegex(ValueError, "repeated"):
            replay(repeated=True)


if __name__ == "__main__":
    unittest.main()
