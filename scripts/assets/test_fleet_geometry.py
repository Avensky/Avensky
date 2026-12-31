from hashlib import sha256
import json
from pathlib import Path
import struct
from tempfile import TemporaryDirectory
from unittest import TestCase

import numpy as np

import derive_fleet_drive as runner
from fleet_geometry import convert, narrow, pack, unpack, verify


def fixture():
    indices = struct.pack("<6I", 0, 2, 1, 0, 2, 1)
    uv = struct.pack("<2f", 0.0, -0.0) * 7
    # The normal and position attributes use the same interleaved view.
    vertices = struct.pack("<6f", 1, 2, 3, 0, 1, 0) * 4
    image = b"unchanged"
    raw = indices + uv + vertices + image
    doc = {
        "asset": {"version": "2.0"}, "buffers": [{"byteLength": len(raw)}],
        "bufferViews": [dict(buffer=0, byteLength=24, target=34963),
                        dict(buffer=0, byteOffset=24, byteLength=56, byteStride=8, target=34962),
                        dict(buffer=0, byteOffset=80, byteLength=96, byteStride=24, target=34962),
                        dict(buffer=0, byteOffset=176, byteLength=len(image))],
        "images": [{"bufferView": 3, "mimeType": "image/png"}],
        "accessors": [], "meshes": [],
    }
    for i, size in enumerate((3, 4)):
        base = 4 * i
        doc["accessors"].extend([
            dict(bufferView=0, byteOffset=12*i, type="SCALAR", count=3, componentType=5125),
            dict(bufferView=1, byteOffset=24*i, type="VEC2", count=size, componentType=5126),
            dict(bufferView=2, type="VEC3", count=size, componentType=5126),
            dict(bufferView=2, byteOffset=12, type="VEC3", count=size, componentType=5126),
        ])
        doc["meshes"].append({"primitives": [dict(indices=base, attributes={
            "POSITION": base + 2, "NORMAL": base + 3, "TEXCOORD_0": base + 1})]})
    return pack(doc, raw)


class GeometryTests(TestCase):
    def test_round_trip(self):
        glb = fixture()
        result, signature, narrowed = convert(glb)
        self.assertEqual(convert(glb), (result, signature, narrowed))
        self.assertEqual(narrowed, 2)
        doc, binary = unpack(result)
        self.assertEqual([v["byteLength"] for v in doc["bufferViews"]], [6, 32, 96, 9])
        self.assertTrue(all(v["byteOffset"] % 4 == 0 for v in doc["bufferViews"]))
        self.assertEqual(struct.unpack_from("<3H", binary), (0, 2, 1))
        self.assertEqual(bytes(binary[-9:]), b"unchanged")
        for v in doc["bufferViews"]:
            damaged = bytearray(binary)
            damaged[v["byteOffset"]] ^= 1
            with self.assertRaises(ValueError):
                verify(*unpack(glb), pack(doc, damaged))
        doc["meshes"][0]["primitives"][0]["material"] = 1
        with self.assertRaises(ValueError):
            verify(*unpack(glb), pack(doc, binary))

    def test_restart_and_bounds(self):
        arr = np.array([[0], [1], [65534]], dtype="<u4")
        self.assertEqual(narrow(arr, 65535).itemsize, 2)
        arr[2, 0] = 65535
        self.assertEqual(narrow(arr, 65536).itemsize, 4)
        with self.assertRaises(ValueError):
            narrow(arr, 65535)

    def test_manual_digest_scope(self):
        env = dict(GITHUB_REF="refs/heads/main", GITHUB_EVENT_NAME="workflow_dispatch",
                   BATCH="geometry", MODE="dry-run")
        group = runner.requests(env)
        self.assertEqual(list(group), ["miata", "model3real", "model3std", "trd"])
        self.assertNotIn("PutObject", json.dumps(runner.policy(group)))
        with self.assertRaises(ValueError):
            runner.requests({**env, "GITHUB_EVENT_NAME": "push"})
        pins = ",".join(f"{k}:{str(i)*64}:{runner.minimum_size(k)+1}" for i, k in enumerate(group))
        publish = {**env, "MODE": "publish", "PINS": pins}
        policy = json.dumps(runner.policy(runner.requests(publish)))
        self.assertLess(len(policy), 2048)
        self.assertNotIn("*", policy)
        self.assertNotIn("Delete", policy)
        with self.assertRaises(ValueError):
            runner.requests({**publish, "BATCH": "road"})
        with self.assertRaises(ValueError):
            runner.requests({**publish, "PINS": "miata:" + "0"*64 + ":1"})
        with TemporaryDirectory() as root:
            path = Path(root) / "example.glb"
            data = bytes(runner.minimum_size("miata") + 1)
            path.write_bytes(data)
            pin = (sha256(data).hexdigest(), len(data))
            receipt = dict(vehicle="miata", sha256=pin[0], size=pin[1], geometry="a"*64,
                           saved=runner.SOURCES["miata"].size - len(data), narrowed=147)
            runner.verify_candidate("miata", pin, path, receipt)
            with self.assertRaises(ValueError):
                runner.verify_candidate("miata", pin, path, {**receipt, "narrowed": 146})

    def test_transfer_matches_entire_glb_and_stays_separate(self):
        from unittest.mock import patch
        env = dict(GITHUB_REF="refs/heads/main", GITHUB_EVENT_NAME="workflow_dispatch",
                   BATCH="transfer", MODE="dry-run")
        group = runner.requests(env)
        self.assertEqual(list(group), ["mx5", "sti", "adventure", "granvia", "trueno85", "c8"])
        self.assertNotIn("PutObject", json.dumps(runner.policy(group)))
        with self.assertRaises(ValueError):
            runner.requests({**env, "GITHUB_EVENT_NAME": "push"})
        pins = ",".join(f"{k}:{str(i)*64}:10000" for i, k in enumerate(group))
        publish = {**env, "MODE": "publish", "PINS": pins}
        policy = json.dumps(runner.policy(runner.requests(publish)))
        self.assertLess(len(policy), 2048)
        self.assertNotIn("*", policy)
        self.assertNotIn("Delete", policy)
        for invalid in ({"BATCH": "geometry"}, {"PINS": "mx5:" + runner.SOURCES["miata"].sha + ":10000"}):
            with self.assertRaises(ValueError):
                runner.requests({**publish, **invalid})

        data = fixture()
        spec = runner.Transfer(sha256(data).hexdigest(), len(data))
        with TemporaryDirectory() as root, patch.dict(runner.SOURCES, {"mx5": spec}), \
                patch.dict(runner.TRANSFER, {"mx5": spec}):
            src, out = Path(root) / "source.glb", Path(root) / "payload.bin"
            src.write_bytes(data)
            report = runner.compress_transfer("mx5", src, out)
            self.assertEqual(report, runner.compress_transfer("mx5", src, Path(root) / "second.bin"))
            pin = (report["sha256"], report["size"])
            runner.verify_candidate("mx5", pin, out, report)
            with self.assertRaises(ValueError):
                runner.verify_candidate("mx5", ("0"*64, pin[1]), out, report)
            with self.assertRaises(ValueError):
                runner.verify_candidate("mx5", pin, out, {**report, "expanded": "1"*64})
            changed = runner.gzip.compress(data[:-1] + b"X", mtime=0)
            out.write_bytes(changed)
            with self.assertRaises(ValueError):
                runner.verify_candidate("mx5", None, out, {**report, "sha256": sha256(changed).hexdigest(),
                    "size": len(changed), "saved": len(data) - len(changed)})
