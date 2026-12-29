from copy import deepcopy
from hashlib import sha256
from io import BytesIO
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase, mock

import numpy as np
from PIL import Image

import derive_fleet_drive as runner
import fleet_drive_maps as maps


class DrivingTests(TestCase):
    def test_three_to_two_linear_color(self):
        colors = np.zeros((3, 3, 3), dtype=np.uint8)
        colors[:, 0, 0] = 255
        colors[2, :, 2] = 255
        colors[1, 1, 1] = 255
        self.assertEqual(maps.two_thirds(colors).tolist(), [
            [[213, 94, 0], [0, 94, 0]], [[213, 94, 213], [0, 94, 213]]])
        self.assertEqual(maps.two_thirds(np.full((102, 6, 3), 90, dtype=np.uint8)).shape, (68, 4, 3))
        with self.assertRaises(ValueError):
            maps.two_thirds(colors[:, :2])

    def test_approved_map_roles(self):
        self.assertEqual([maps.role("sprinter", i) for i in range(9)], [
            "blend", "color", "color", "color", "color", "color", "blend", "normal", "blend"])
        raw = BytesIO()
        img = Image.new("P", (4096, 4096))
        img.putpalette([61, 73, 127] * 256)
        img.save(raw, format="PNG")
        with Image.open(BytesIO(maps.convert_png(raw.getvalue(), "fortuner", 0))) as check:
            self.assertEqual(check.size, (2048, 2048))
            self.assertEqual(check.convert("RGB").getpixel((33, 77)), (61, 73, 127))
        with self.assertRaises(ValueError):
            maps.convert_png(raw.getvalue(), "sprinter", 7)

    def test_non_target_payload_and_transform(self):
        extension = {"KHR_texture_transform": {"offset": [.125, .5], "rotation": .5}}
        binary = b"GEOM" + b"original" + b"extra"
        doc = {"buffers": [{"byteLength": len(binary)}],
               "bufferViews": [dict(buffer=0, byteOffset=pos, byteLength=n)
                               for pos, n in [(0,4), (4,8), (12,5)]],
               "accessors": [dict(bufferView=0)],
               "textures": [{"source": 0, "sampler": 0}],
               "samplers": [{"wrapS": 33071}],
               "images": [dict(bufferView=i, mimeType="image/png") for i in (1,2)],
               "materials": [{"pbrMetallicRoughness": {"baseColorTexture":
                              {"index": 0, "extensions": extension}}}]}
        raw = maps.pack(doc, binary)
        spec = runner.Source(sha256(raw).hexdigest(), len(raw), 4, 2, 1, (0,))
        with mock.patch.dict(runner.SOURCES, {"example": spec}), mock.patch.object(
                maps, "convert_png", return_value=b"rgb") as convert:
            small, geometry = maps.derive("example", raw)
            self.assertEqual(geometry, sha256(b"GEOM").hexdigest())
            after, bits = maps.unpack(small)
            self.assertEqual(bits, b"GEOMrgb\0extra")
            self.assertEqual(after["materials"], doc["materials"])
            self.assertEqual(after["samplers"], doc["samplers"])
            self.assertEqual(convert.call_count, 1)
            with self.assertRaises(ValueError):
                maps.derive("example", raw[:-1])
            for key in ("accessor", "normal", "alpha", "gap"):
                bad = deepcopy(doc)
                if key == "accessor":
                    bad["accessors"][0]["bufferView"] = 1
                elif key == "normal":
                    bad["materials"][0]["normalTexture"] = {"index": 0}
                elif key == "alpha":
                    bad["materials"][0]["alphaMode"] = "BLEND"
                else:
                    bad["bufferViews"][2]["byteOffset"] = 16
                with self.assertRaises(ValueError):
                    maps.check_layout(bad, binary, spec, "example")

    def test_pins_bound_the_session(self):
        env = dict(GITHUB_REF="refs/heads/main", GITHUB_EVENT_NAME="push", MODE="dry-run")
        plan = runner.requests(env)
        self.assertEqual(len(plan), 4)
        self.assertNotIn("PutObject", json.dumps(runner.policy(plan)))
        pins = ",".join(f"{name}:{str(i)*64}:49000000" for i, name in enumerate(plan, 1))
        pins = pins.replace("1"*64+":49000000", "1"*64+":19000000")
        env.update(MODE="publish", PINS=pins)
        with self.assertRaises(ValueError):
            runner.requests(env)
        env["GITHUB_EVENT_NAME"] = "workflow_dispatch"
        policy = json.dumps(runner.policy(runner.requests(env)))
        self.assertLess(len(policy), 2048)
        self.assertNotIn("*", policy)
        self.assertNotIn("Delete", policy)
        pin = pins.split(",")[0]
        limited = json.dumps(runner.policy(runner.requests({**env, "PINS":pin})))
        self.assertNotIn(runner.SOURCES["camry"].sha, limited)
        for bad in ("", pin+","+pin, "unknown:"+pin, pin.replace("1"*64,"*"),
                    pin.replace("1"*64,runner.SOURCES["lc300"].sha),pin.replace("19000000","1")):
            with self.assertRaises(ValueError):
                runner.requests({**env, "PINS":bad})
        with self.assertRaises(ValueError):
            runner.requests({**env, "GITHUB_REF":"refs/heads/elsewhere"})
        with TemporaryDirectory() as tmp:
            path = Path(tmp) / "test"
            path.write_bytes(b"x" * 1300000)
            with self.assertRaises(ValueError):
                runner.verify_candidate("sprinter", ("0"*64, 1300000), path, {})
