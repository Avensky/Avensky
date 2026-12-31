"""Check archived Rook coat-rack reports without unpacking licensed assets.

Run python3 scripts/assets/rook_rack_evidence.py /private/Avensky-Coat-Rack.zip
Exit 1 means recorded intersections, 2 means invalid evidence, 0 means
no recorded intersections. No result certifies a visual or gameplay pass.
"""

import argparse
import csv
import hashlib
import io
import json
import zipfile
from pathlib import Path

OUTFITS = {"kaftan-01": "04", "kaftan-03": "06", "kaftan-05": "08"}
SAMPLES = {"idle": 1, "walk": 128, "run": 128, "crouch-probe": 8,
           "sit": 1, "steer": 17, "enter": 343, "exit": 349}
CONTACTS = ("coat_body", "high_coat", "high_visible_body", "high_head_hair",
            "mock_coat", "mock_visible_body", "mock_head_hair")


def summarize(data):
    reader = csv.reader(io.StringIO(data.decode("utf-8")), strict=True)
    if next(reader, None) != ["action", "snapshot_index", *CONTACTS]:
        raise ValueError("unexpected motion columns")
    index = 0
    summary = {}
    for action, count in SAMPLES.items():
        affected = dict.fromkeys(CONTACTS, 0)
        for _ in range(count):
            row = next(reader, [])
            if len(row) != len(CONTACTS) + 2 or row[:2] != [action, str(index)]:
                raise ValueError(f"expected {action} snapshot {index}")
            for field, value in zip(CONTACTS, row[2:]):
                if not value.isascii() or not value.isdecimal():
                    raise ValueError(f"invalid {field} at snapshot {index}")
                affected[field] += int(value) > 0
            index += 1
        summary[action] = {"samples": count, "affected": affected}
    if next(reader, None) is not None:
        raise ValueError("unexpected extra snapshot")
    return summary


def audit(archive):
    if len(archive.namelist()) != len(set(archive.namelist())):
        raise ValueError("duplicate archive member")
    reports = json.loads(archive.read("reviewed.json"))
    if not isinstance(reports, list) or len(reports) != len(OUTFITS):
        raise ValueError("expected exactly three coat reports")
    results = {}
    for report in reports:
        key = report["key"]
        if key not in OUTFITS or key in results:
            raise ValueError("unexpected or repeated coat")
        model = archive.read(f"models/{key}.glb")
        if hashlib.sha256(model).hexdigest() != report["sha256"]:
            raise ValueError(f"{key} model digest mismatch")
        summary = summarize(archive.read(f"motion/{key}-layer.csv"))
        if json.dumps(summary, sort_keys=True) != json.dumps(report["tests"], sort_keys=True):
            raise ValueError(f"{key} motion summary mismatch")
        results[key] = summary
    return results


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    args = parser.parse_args()
    try:
        with zipfile.ZipFile(args.archive) as archive:
            results = audit(archive)
    except (OSError, KeyError, TypeError, ValueError, csv.Error,
            RuntimeError, zipfile.BadZipFile) as error:
        parser.error(str(error))

    crossed = False
    for key, summary in results.items():
        for action, record in summary.items():
            counts = [f"{name}={n}" for name, n in record["affected"].items() if n]
            crossed |= bool(counts)
            print(OUTFITS[key], action, record["samples"], *counts or ["clear"])
    print("Report replay only. Synthetic crouch. Gameplay and visual review pending.")
    return int(crossed)


if __name__ == "__main__":
    raise SystemExit(main())
