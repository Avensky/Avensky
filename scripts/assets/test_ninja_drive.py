from copy import deepcopy
from hashlib import sha256
from unittest import TestCase, mock
import io
import json
import numpy as np
from PIL import Image

import derive_ninja_drive as runner
import ninja_drive_maps as maps


class SurfaceTests(TestCase):
    def test_filter_domains(self):
        checker = np.array([[[255, 0, 0, 255], [0, 0, 255, 0]]] * 2, dtype=np.uint8)
        for role in ("color", "emissive"):
            self.assertEqual(maps.reduce_map(checker, role).tolist(), [[[188, 0, 188, 128]]])
        self.assertEqual(maps.reduce_map(checker, "blend").tolist(), [[[255, 0, 0, 128]]])
        self.assertEqual(maps.reduce_map(checker[:, :, :3], "linear").tolist(), [[[128, 0, 128]]])
        transparent = checker.copy()
        transparent[:, :, 3] = 0
        self.assertEqual(maps.reduce_map(transparent, "blend").tolist(), [[[0, 0, 0, 0]]])
        self.assertEqual(maps.reduce_map(transparent, "shell").tolist(), [[[188, 0, 188, 255]]])
        with self.assertRaises(ValueError):
            maps.reduce_map(transparent, "normal")

    def test_unit_normals_and_cancellation(self):
        data = np.array([[[255, 128, 128], [128, 128, 255]]] * 2, dtype=np.uint8)
        pixel = maps.reduce_map(data, "normal")[0,0].astype(float)
        self.assertLess(abs(np.linalg.norm(pixel / 127.5 - 1) - 1), 0.007)
        self.assertEqual(pixel[0], pixel[2])
        data[:,1,:] = 255 - data[:,0,:]
        self.assertEqual(maps.reduce_map(data,"normal").tolist(), [[[128,128,255]]])

    def test_full_size_alpha_png_roundtrip(self):
        data = io.BytesIO()
        sample = Image.new("RGBA", (4096, 4096), (255, 0, 20, 200))
        sample.save(data, format="PNG", compress_level=1)
        out = maps.export_png(data.getvalue(), "blend", 2048)
        with Image.open(io.BytesIO(out)) as im:
            self.assertEqual(im.size, (2048, 2048))
            self.assertEqual(im.getpixel((2047, 2047)), (255,0,20,200))

    def test_restore_shell_without_changing_other_garage_images(self):
        data = io.BytesIO()
        sample = Image.new("RGBA", (4096, 4096), (20, 120, 233, 0))
        sample.paste((10, 99, 42, 7), (0, 0, 1292, 1))
        sample.save(data, format="PNG", compress_level=1)
        raw = data.getvalue()
        self.assertEqual(maps.export_png(raw, "blend", 4096), raw)
        for edge in (4096, 2048):
            with Image.open(io.BytesIO(maps.export_png(raw, "shell", edge))) as im:
                self.assertEqual(im.size, (edge, edge))
                self.assertEqual(im.getpixel((1, 1)), (20, 120, 233, 255))
                self.assertEqual(im.getchannel("A").getextrema(), (255, 255))
                if edge == 4096:
                    self.assertEqual(im.getpixel((0, 0)), (10, 99, 42, 255))

    def test_exact_binary_prefix_and_shared_views_survive_repacking(self):
        prefix = bytes(range(48))
        doc = {"asset":{"version":"2.0"}, "buffers":[{}],
               "bufferViews":[{"buffer":0,"byteOffset":0,"byteLength":4} for _ in range(45)],
               "textures":[],"images":[],"materials":[],"accessors":[{"bufferView":0}]}
        source = bytearray(prefix)
        for i in range(13):
            doc["bufferViews"].append(dict(buffer=0, byteOffset=len(source), byteLength=8))
            doc["images"].append(dict(bufferView=i+45,mimeType="image/png"))
            doc["textures"].append(dict(source=i))
            source.extend(bytes([i])*8)
        for i, base in enumerate([0,3,6,10]):
            doc["materials"].append(dict(name=str(1001+i), alphaMode="BLEND" if i in [1,2] else "OPAQUE",
                pbrMetallicRoughness=dict(baseColorTexture=dict(index=base),
                                          metallicRoughnessTexture=dict(index=base+2)),
                normalTexture=dict(index=base+1)))
        doc["materials"][2]["emissiveTexture"] = dict(index=9)
        doc["buffers"][0]["byteLength"] = len(source)
        packed = maps.pack(doc,source)
        with mock.patch.multiple(maps, PREFIX=len(prefix), PREFIX_SHA=sha256(prefix).hexdigest(),
                                 ORIGINAL_BYTES=len(packed), ORIGINAL=sha256(packed).hexdigest(),
                                 export_png=lambda image,role,edge: bytes(image[:3])):
            candidate, payload = maps.unpack(maps.derive(packed))
            self.assertEqual(payload[:48], prefix)
            self.assertEqual(candidate["bufferViews"][:45], doc["bufferViews"][:45])
            expected = deepcopy(doc["materials"])
            expected[2]["alphaMode"] = "OPAQUE"
            self.assertEqual(candidate["materials"], expected)
            for i, v in enumerate(candidate["bufferViews"][45:]):
                self.assertEqual(v["byteOffset"], 48 + i * 4)
                self.assertEqual(v["byteLength"], 3)
            with self.assertRaises(ValueError):
                maps.derive(packed[:-1])
            for kind in ("alpha","binding","accessor"):
                bad = deepcopy(doc)
                if kind == "alpha":
                    bad["materials"][1]["alphaMode"] = "OPAQUE"
                elif kind == "binding":
                    bad["textures"][0]["source"] = 1
                else:
                    bad["accessors"][0]["bufferView"] = 45
                with self.assertRaises(ValueError):
                    maps.layout(bad)

    def test_exact_main_only_publication(self):
        env = dict(GITHUB_REF="refs/heads/main", GITHUB_EVENT_NAME="push", MODE="dry-run")
        self.assertIsNone(runner.destination(env))
        self.assertNotIn("PutObject", json.dumps(runner.policy(None)))
        env.update(MODE="publish", EXPECTED_SHA="b"*64, EXPECTED_BYTES="42000000")
        with self.assertRaises(ValueError):
            runner.destination(env)
        env["GITHUB_EVENT_NAME"] = "workflow_dispatch"
        target = runner.destination(env)
        self.assertEqual(target, ("b"*64,42000000))
        policy = json.dumps(runner.policy(target))
        self.assertIn("staging/objects/"+"b"*64, policy)
        self.assertNotIn("*",policy)
        self.assertNotIn("Delete",policy)
        for changed in ({"GITHUB_REF":"refs/heads/other"}, {"EXPECTED_SHA":runner.SOURCE},
                        {"EXPECTED_BYTES":str(runner.SIZE)}, {"EXPECTED_SHA":"*"}):
            with self.assertRaises(ValueError):
                runner.destination({**env,**changed})
        client = mock.Mock()
        with self.assertRaises(ValueError):
            runner.finish(client,target,b"unknown",{})
        self.assertEqual(client.mock_calls, [])

    def test_garage_reencoding_has_separate_size_bound(self):
        env = dict(GITHUB_REF="refs/heads/main", GITHUB_EVENT_NAME="workflow_dispatch",
                   MODE="publish", EXPECTED_SHA="a"*64, EXPECTED_BYTES=str(runner.SIZE + 1024))
        self.assertEqual(runner.destination(env), ("a"*64, runner.SIZE + 1024))
        with self.assertRaises(ValueError):
            runner.destination({**env, "EXPECTED_BYTES": str(runner.GARAGE_LIMIT)})
