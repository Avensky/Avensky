"""Render-object delivery for the private Point Loma extension of the IB–Coronado room."""
import argparse
import base64
from concurrent.futures import ThreadPoolExecutor
import hashlib
import json
import os
from pathlib import Path
import tempfile
import time
import zipfile

from world_delivery import ACL, BUCKET, ROOT, error_code, layouts, policy, read_file, session

CATALOG = Path(__file__).resolve().parents[2] / "frontend/scripts/staging-point-loma-room.json"
CATALOG_PIN = "c71ad1865e53ec8d9cefc4762993d62bdfeb9d61ed10292be3c8e061d0893c4b"
ZIP_PIN = "5c556cdca0c59875d305d4dc8773e716691532eadf36a70e6295fb46223022be"
ZIP_BYTES = 125796690
VISUAL = "0b2c2a0b49d2c9f16e51b81ac9253af395b55d3d4f565cdb4df15f25ec5693af"
NATIVE = "d9d4cc503932af299a2be07db0b65a7da645462234b87f99931b7e263dda543f"
COLLISION = "3120008244452b3ae9a5c2d899f2563d4e42435ff78ba9e3e4a63b926ee2e14c"
ABSENT = {"404", "NoSuchKey", "403", "AccessDenied"}


def catalog():
    raw = CATALOG.read_bytes()
    if hashlib.sha256(raw).hexdigest() != CATALOG_PIN:
        raise ValueError("Frozen catalog differs")
    rows = [dict(url=url, **entry) for url, entry in json.loads(raw).items()]
    if len(rows) != 1167 or len({r["sha256"] for r in rows}) != 1167:
        raise ValueError("Unexpected object set")
    for batch in batches(rows):
        keys = [ROOT + r["sha256"] for r in batch]
        policy(keys, keys)
    return rows


def batches(rows):
    return [rows[i:i + 6] for i in range(0, len(rows), 6)]


def member(z, row):
    h = row["sha256"]
    name = ("normal" + row["url"] if row["url"].endswith(".glb") else
            "surface/manifest.json" if h == VISUAL else "surface/" + h + ".bin")
    entry = z.getinfo(name)
    if entry.file_size != row["size"]:
        raise ValueError("Member size differs")
    data = z.read(entry)
    if hashlib.sha256(data).hexdigest() != h:
        raise ValueError("Member digest differs")
    if row["url"].endswith(".glb") and (data[:8] != b"glTF\x02\x00\x00\x00" or int.from_bytes(data[8:12], "little") != len(data)):
        raise ValueError("Unexpected GLB header")
    return data


def check_source(z, rows):
    if len(z.namelist()) != len(set(z.namelist())):
        raise ValueError("Duplicate ZIP entry")
    for row in rows:
        member(z, row)
    surface = json.loads(z.read("surface/manifest.json"))
    objects = {v[0] for v in surface["sectors"].values()} | set(surface["road_paint"].values()) | {VISUAL}
    if (surface["manifest_sha256"] != NATIVE or surface["collision_sha256"] != COLLISION
            or objects != {r["sha256"] for r in rows if not r["url"].endswith(".glb")}):
        raise ValueError("Native and visual revisions differ")


def ensure_batch(z, batch):
    keys = [ROOT + r["sha256"] for r in batch]
    client = session(keys, keys)
    result = []
    for row, key in zip(batch, keys):
        model = row["url"].endswith(".glb")
        supported = layouts(row) if model else [key]
        reader = session(supported) if model else client
        for existing_key in supported:
            status = read_file(reader, existing_key, row["size"], row["sha256"])
            if status == "Verified":
                result.append(dict(**row, key=existing_key, result="existing_readback_verified"))
                break
            if status not in ABSENT:
                raise ValueError("Existing runtime object differs")
        else:
            try:
                client.put_object(Bucket=BUCKET, Key=key, Body=member(z, row), IfNoneMatch="*", ACL=ACL,
                                  ChecksumSHA256=base64.b64encode(bytes.fromhex(row["sha256"])).decode())
                state = "created_readback_verified"
            except Exception as exc:
                if error_code(exc) != "PreconditionFailed":
                    raise
                state = "existing_readback_verified"
            if read_file(client, key, row["size"], row["sha256"]) != "Verified":
                raise ValueError("Runtime object readback failed")
            result.append(dict(**row, key=key, result=state))
    return result


def main():
    p = argparse.ArgumentParser(description=__doc__)
    modes = p.add_mutually_exclusive_group(required=True)
    modes.add_argument("--validate", action="store_true")
    modes.add_argument("--publish", type=Path, metavar="RECEIPT")
    args = p.parse_args()
    rows = catalog()
    if args.validate:
        print("1167 frozen runtime files validated for publication.")
        return
    with tempfile.TemporaryDirectory() as temp:
        source = Path(temp) / "private-room.zip"
        key = ROOT + ZIP_PIN
        # Only an exact, previously uploaded private archive can supply this release.
        # Wait only for an unavailable input. A present but incorrect ZIP fails immediately.
        for attempt in range(30):
            with source.open("wb") as out:
                verified = read_file(session([key]), key, ZIP_BYTES, ZIP_PIN, destination=out)
            if verified not in ABSENT or attempt == 29:
                break
            time.sleep(15)
        if verified != "Verified":
            raise ValueError("Frozen private ZIP was not verified")
        with zipfile.ZipFile(source) as z:
            check_source(z, rows)
            with ThreadPoolExecutor(max_workers=5) as pool:
                results = [r for group in pool.map(lambda batch: ensure_batch(z, batch), batches(rows)) for r in group]
    receipt = dict(commit=os.environ["GITHUB_SHA"], run=os.environ["GITHUB_RUN_ID"], zip_sha256=ZIP_PIN,
                   native_manifest=NATIVE, visual_manifest=VISUAL, verified=len(results),
                   bytes=sum(r["size"] for r in results), objects=results)
    args.publish.write_text(json.dumps(receipt, indent=2) + "\n")
    print(f"Verified {len(results)} complete runtime readbacks ({receipt['bytes']} bytes).")


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        raise SystemExit("Point Loma runtime delivery failed (" + error_code(exc) + ")") from None
