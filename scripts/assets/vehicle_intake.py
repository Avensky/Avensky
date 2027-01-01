"""Refresh the private vehicle register from the existing bridge inventories."""
import argparse
from collections import Counter
import json
from pathlib import Path, PurePosixPath
import re

SOURCES = ("pc-props", "onedrive")
MODELS = {".zip", ".7z", ".rar", ".glb", ".gltf", ".fbx", ".blend", ".obj", ".dae", ".usdz"}
FOLDERS = re.compile(r"cars?\d*|sports|suvs?|trucks?|pickups?|vehicles?|motorcycles?|work trucks", re.I)
TRUCK = re.compile(r"pickup|truck|raptor|tacoma|silverado|f[ -]?[1-7]50|sierra|colorado|ram [12]500|trx", re.I)
VEHICLE = re.compile(
    r"ambulance|police|patrol|suv|wrangler|sedan|coupe|motorcycle|mustang|toyota|nissan|mazda|"
    r"subaru|honda|kawasaki|harley|suzuki|bmw|mercedes|ford|hummer|audi\b|jeep|chevrolet|dodge|"
    r"porsche|corvette|camaro|mclaren|ferrari|lamborghini|mini cooper|scania|volvo|mitsubishi|lexus", re.I)


def candidate(path):
    if path.suffix.lower() not in MODELS:
        return False
    folders = path.parts[:-1]
    if any(part.lower() in {"textures", "source", "lod", "lods"} for part in folders):
        return False
    name = path.stem.replace("_", " ").replace("-", " ")
    if re.search(r"police station|[ +]textures?$", name, re.I):
        return False
    return bool((folders and FOLDERS.fullmatch(folders[-1])) or TRUCK.search(name) or VEHICLE.search(name))


def priority(row):
    if row.get("missing") or row["state"] in {"installed", "alias", "excluded", "retired"}:
        return 9
    if row.get("state") in {"fitting", "normalizing"}:
        return -1
    if row.get("category") == "Pickups" or TRUCK.search(row.get("name", row["path"])):
        return 0
    return 1 if row.get("category") in {"Service & patrol", "SUVs"} else 2


def queue_key(row):
    tier = priority(row)
    workshop = row.get("workshop")
    rank = workshop.get("queueOrder") if tier == -1 and isinstance(workshop, dict) else None
    # Unranked fits follow scheduled work. Preserve the existing tie break.
    if type(rank) is not int or rank < 1:
        rank = float("inf")
    return tier, rank, row["source"], row["path"]


def refresh(catalogs, previous):
    if previous.get("version") != 1 or set(catalogs) != set(SOURCES):
        raise ValueError("Expected a version 1 register and both inventories")
    old = {(r["source"], r["path"]): r for r in previous["rows"]}
    if len(old) != len(previous["rows"]):
        raise ValueError("Duplicate register key")
    rows, seen, changes = [], set(), Counter()
    for source, inventory in catalogs.items():
        if not isinstance(inventory, list) or not inventory:
            raise ValueError("Missing or empty inventory")
        for item in inventory:
            if item.get("IsDir"):
                continue
            path = PurePosixPath(item["Path"].replace(chr(92), "/"))
            key = (source, str(path))
            if key not in old and not candidate(path):
                continue
            if key in seen or not path.parts or path.is_absolute() or ".." in path.parts or ":" in path.parts[0]:
                raise ValueError("Duplicate or invalid bridge path")
            seen.add(key)
            size = item["Size"]
            if type(size) is not int or size < 0:
                raise ValueError("Invalid source size")
            signature = dict(bytes=size, modified=item.get("ModTime"), hashes=item.get("Hashes") or {})
            row = dict(source=source, path=str(path), signature=signature, state="inspect")
            prior = old.get(key)
            if prior is None:
                changes["new"] += 1
            elif prior["signature"] != signature:
                changes["revised"] += 1
                # A replacement cannot inherit fit evidence or clearance.
                row["previousState"] = prior["state"]
            else:
                row = dict(prior)
                if row.pop("missing", False):
                    changes["returned"] += 1
            rows.append(row)
    for key, prior in old.items():
        if key not in seen:
            if not prior.get("missing"):
                changes["missing"] += 1
            rows.append(dict(prior, missing=True))
    rows.sort(key=queue_key)
    return dict(version=1, rows=rows), dict(changes)


def load(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for source in SOURCES:
        parser.add_argument("--"+source, type=Path, required=True)
    parser.add_argument("--previous", type=Path)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    if args.output.resolve().is_relative_to(Path(__file__).resolve().parents[2]):
        parser.error("Use a private output path outside the checkout")
    updated, changes = refresh({"pc-props": load(args.pc_props), "onedrive": load(args.onedrive)},
                               load(args.previous) if args.previous else dict(version=1, rows=[]))
    with args.output.open("x", encoding="utf-8") as f:
        f.write(json.dumps(updated, ensure_ascii=False, indent=2)+"\n")
    states = Counter(r["state"] for r in updated["rows"] if not r.get("missing"))
    print(json.dumps(dict(changes=changes, states=states)))


if __name__ == "__main__":
    main()
