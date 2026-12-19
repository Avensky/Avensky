import contextlib
import hashlib
import io
import json
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch
from urllib.error import HTTPError
import zipfile

import asset_tree as tree


class Response(io.BytesIO):
    status = 200

    def __init__(self, data):
        super().__init__(data)
        self.headers = {"Content-Length": str(len(data))}


class TreeTest(unittest.TestCase):
    def setUp(self):
        self.stack = contextlib.ExitStack()
        self.addCleanup(self.stack.close)
        self.base = Path(self.stack.enter_context(tempfile.TemporaryDirectory()))
        self.source = self.base / "Assets"
        rain = self.source / "Lisenced" / "Rainy Urban City"
        rain.mkdir(parents=True)
        for n in (1, 2, 4):
            (rain / f"{n}k.blend").write_bytes(bytes([n]) * n)
            (rain / f"{n}k.png").write_bytes(b"same")
        (rain / "empty").touch()
        (rain / "a.rar").write_bytes(b"rar")
        (rain / "track.glb").write_bytes(b"model")
        (rain / "shop.zip").write_bytes(b"direct")
        (rain / "large.zip").write_bytes(b"A"*16 + b"B"*16 + b"A"*16 + b"C"*13)
        self.dest = self.base / "restored"
        self.remote = {}
        self.writes = []
        self.fail = None
        self.log = self.stack.enter_context(contextlib.redirect_stdout(io.StringIO()))
        for target, name, value in (
                (tree, "PART", 16), (tree, "DIRECT_ZIP", 8), (tree, "SMALL", 8),
                (tree.tickets, "BATCH_BYTES", 32), (tree.tickets, "github_ready", lambda: True),
                (tree.tickets, "make_recipient", lambda path: (None, rain/"empty")),
                (tree.tickets, "authorize", self.authorize), (tree, "build_opener", lambda _: self),
                (subprocess, "run", self.aws)):
            self.stack.enter_context(patch.object(target, name, value))

    def authorize(self, batch, *args):
        tree.tickets.policy(batch)
        return {k: {"get": k, "put": "https://local.test/" + k} for k in tree.tickets.objects(batch)}

    def open(self, req, timeout):
        if isinstance(req, str):
            if req not in self.remote:
                raise HTTPError("local", 404, "missing", {}, None)
            return Response(self.remote[req])
        key = req.full_url.split(".test/")[1]
        self.assertNotIn(key, self.remote)
        self.assertEqual(req.get_header("If-none-match"), "*")
        if self.fail == len(self.writes):
            raise ConnectionError("interrupt")
        data = req.data.read()
        self.assertIn(hashlib.sha256(data).hexdigest(), key)
        self.remote[key] = data
        self.writes.append(key)
        return Response(b"")

    def aws(self, command, **kwargs):
        self.assertIn("get-object", command)
        key = command[command.index("--key")+1]
        Path(command[-1]).write_bytes(self.remote[key])
        return subprocess.CompletedProcess(command, 0)

    def publish(self):
        tree.publish(self.source, tree.inventory(self.source))
        return self.log.getvalue().split()[-1]

    def index(self, idx):
        return json.loads(self.remote[tree.legacy.PREFIX + "indexes/" + idx + ".json"])

    def test_interrupt_resume_and_restore(self):
        self.fail = 2
        with self.assertRaises(ConnectionError):
            self.publish()
        self.assertEqual(len(self.remote), 2)
        self.assertFalse(any("indexes/" in key for key in self.remote))
        self.fail = None
        idx = self.publish()
        self.assertEqual(idx, self.publish())
        files = self.index(idx)["files"]
        self.assertEqual(len(files), 11)
        parts = next(f["parts"] for f in files if f["path"].endswith("large.zip"))
        self.assertEqual([p["length"] for p in parts], [16,16,16,13])
        self.assertEqual(parts[0], parts[2])
        self.assertEqual(len({str(f["parts"]) for f in files if f["path"].endswith(".png")}), 1)
        tree.recover(idx, self.dest)
        for path in tree.inventory(self.source):
            self.assertEqual((self.source/path).read_bytes(), (self.dest/path).read_bytes())
        with self.assertRaises(ValueError):
            tree.recover(idx, self.dest)

    def test_corrupt_remote_withholds_index_or_restore(self):
        idx = self.publish()
        self.remote[self.writes[0]] = b"damaged"
        with self.assertRaises(ValueError):
            tree.recover(idx, self.dest)
        self.assertFalse(self.dest.exists())
        del self.remote[self.writes[-1]]
        with self.assertRaises(tree.AssetError):
            self.publish()
        self.assertFalse(any("indexes/" in k for k in self.remote))

    def test_invalid_ranges_paths_and_source_change(self):
        index = self.index(self.publish())
        for path in ["../../outside", "/tmp/a", "D:/textures", "nul.obj", "path/../file", "a\\b", "folder:name"]:
            with self.assertRaises(ValueError):
                tree.safe(path)
        row = next(r for r in index["files"] if r["parts"])
        row["parts"][0]["start"] = -1
        with self.assertRaises(ValueError):
            tree.validate(index)
        self.remote.clear()
        files = tree.inventory(self.source)
        (self.source/"new").touch()
        with self.assertRaisesRegex(ValueError, "changed"):
            tree.publish(self.source, files)
        self.assertFalse(any("indexes/" in k for k in self.remote))

    def test_big_file_boundaries_and_scoped_grants(self):
        with patch.object(tree, "PART", 256*1024**2):
            size = 135 * 1024**3 // 2
            chunks = list(tree.ranges(size))
            self.assertEqual(len(chunks), 270)
            self.assertEqual(sum(chunks[-1]), size)
            self.assertEqual(list(tree.ranges(size+7))[-1], (size,7))
            rows = [dict(sha256=f"{i:064x}", size=tree.PART, kind="part") for i in range(6)]
            self.assertLessEqual(len(tree.tickets.policy(rows)), 2048)
            with self.assertRaises(tree.AssetError):
                tree.tickets.policy([dict(rows[0], size=tree.PART+1)])

    def test_combined_bundle_overlap_keeps_all_versions(self):
        with zipfile.ZipFile(self.source/tree.CITY, "w") as z:
            z.writestr("nested/town.zip", b"abcdef")
        (self.source/"Downtown_FBX.zip").write_bytes(b"abcdef")
        (self.source/"Industrial_FBX.zip").write_bytes(b"123456")
        files = tree.inventory(self.source)
        tree.compare_city(self.source, files)
        self.assertIn('"Downtown_FBX.zip" exact nested ZIP match', self.log.getvalue())
        self.assertIn('"Industrial_FBX.zip" no exact nested ZIP confirmed', self.log.getvalue())
        self.assertEqual(files, tree.inventory(self.source))
