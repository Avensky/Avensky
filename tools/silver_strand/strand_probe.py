"""Bounded offline source reads for the Silver Strand compiler. No game admission."""
import csv
from functools import lru_cache

import numpy as np

from strand_tiles import require, sha


class Probe:
    def __init__(self, root, index_sha):
        self.root = root
        raw = (root / "tiles.csv").read_bytes()
        require(sha(raw) == index_sha, "wrong index")
        self.index = {}
        for row in csv.DictReader(raw.decode().splitlines()):
            key = (int(row["west"]), int(row["north"]))
            require(row["id"] == f"ss1-E{key[0]}-N{key[1]}" and
                    key not in self.index and row["state"] == "HOLD", "bad tile")
            self.index[key] = row
        self.read = lru_cache(maxsize=8)(self._read)

    def _read(self, w, top):
        row = self.index.get((w, top))
        if not row or not row["sha256"]:
            return None
        payload = (self.root / (row["id"]+".f32")).read_bytes()
        require(len(payload) == 160000 and sha(payload) == row["sha256"],
                "corrupt terrain tile")
        return np.frombuffer(payload, dtype="<f4").reshape(200, 200)

    def window(self, w, top):
        """Read 10 m with a shared east/south vertex. Index by pixel NW corner."""
        require(w % 10 == top % 10 == 0, "off lattice")
        west, north = w//100*100, -((-top)//100)*100
        col, row = (w-west)*2, (north-top)*2
        out = np.full((21, 21), np.nan, dtype="<f4")
        for dy in range((row+20)//200+1):
            for dx in range((col+20)//200+1):
                grid = self.read(west+100*dx, north-100*dy)
                if grid is None:
                    continue
                i, j = max(0, 200*dy-row), max(0, 200*dx-col)
                sub = grid[(row+i)%200:(row+i)%200+21-i, (col+j)%200:(col+j)%200+21-j]
                out[i:i+len(sub), j:j+sub.shape[1]] = sub
        return out if np.isfinite(out).all() else None
