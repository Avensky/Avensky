"""Install verified Edition 03 Rook separates for local wardrobe and motion review."""
import argparse
import hashlib
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[3]
CATALOG = ROOT / "packages/wardrobe-catalog"


def install(archive, public):
    rows = json.loads((CATALOG / "rook-layer-pieces.json").read_text())
    exports = [(row, f"Pieces/{row['meshPiece']}.glb") for row in rows if row["source"] == "medieval"]
    exports.append((json.loads((CATALOG / "rook-layer-support.json").read_text()), "Rig/Rook-Tucked-Hair.glb"))
    public.mkdir(exist_ok=True, parents=True)
    with ZipFile(archive) as pack, TemporaryDirectory(dir=public) as temporary:
        staged = []
        for row, name in exports:
            if pack.getinfo(name).file_size != row["size"]:
                raise ValueError(f"Unexpected byte length for {name}")
            data = pack.read(name)
            if hashlib.sha256(data).hexdigest() != row["sha256"]:
                raise ValueError(f"Unrecognized Rook layer revision for {name}")
            target = public / row["url"].lstrip("/")
            local = Path(temporary) / target.name
            local.write_bytes(data)
            staged.append((local, target))
        for local, target in staged:
            target.parent.mkdir(parents=True, exist_ok=True)
            local.replace(target)
    return len(exports)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("--public", type=Path, default=ROOT / "frontend/public")
    args = parser.parse_args()
    print(f"Installed {install(args.archive, args.public)} verified Rook layer assets.")
