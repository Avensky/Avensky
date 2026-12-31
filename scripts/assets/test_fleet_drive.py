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
import fleet_detail_maps as detail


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


class FleetDetailTests(TestCase):
    def test_manual_batch_isolated(self):
        env = dict(GITHUB_REF="refs/heads/main", GITHUB_EVENT_NAME="workflow_dispatch",
                   BATCH="detail", MODE="dry-run")
        group = runner.requests(env)
        self.assertEqual(list(group), ["zx6r", "harlows", "ae86"])
        self.assertNotIn("PutObject", json.dumps(runner.policy(group)))
        with self.assertRaises(ValueError):
            runner.requests({**env, "GITHUB_EVENT_NAME":"push"})
        with self.assertRaises(ValueError):
            runner.requests({**env, "BATCH":"unknown"})
        pin = "zx6r:"+"0"*64+":10000000"
        limited = runner.requests({**env, "MODE":"publish", "PINS":pin})
        self.assertEqual(list(limited), ["zx6r"])
        policy = json.dumps(runner.policy(limited))
        self.assertNotIn(runner.SOURCES["camry"].sha, policy)
        self.assertNotIn(runner.SOURCES["harlows"].sha, policy)
        with self.assertRaises(ValueError):
            runner.requests({**env, "BATCH":"fleet", "MODE":"publish", "PINS":pin})

    def test_map_domains(self):
        roles = [maps.role("zx6r", i) for i in range(13)]
        self.assertEqual(roles.count("linear"), 4)
        self.assertEqual(roles.count("normal"), 4)
        self.assertEqual(roles.count("mask"), 2)
        self.assertEqual(roles[3], "emissive")
        self.assertEqual(detail.layout("harlows", 13), ((4096,4096), "image/jpeg", "color"))
        self.assertEqual(detail.layout("harlows", 20)[0], (1600,3200))
        self.assertEqual(detail.layout("ae86", 12)[0], (4268,4268))

    def test_mask_removes_and_recovers_partial_samples(self):
        # Use strided destinations to match the real RGBA array.
        for value in (127, 128):
            source = np.array([0,255]*8, dtype=np.uint8).reshape(4,4)
            pixels = np.full((2,2,4), value, dtype=np.uint8)
            alpha = pixels[...,3]
            alpha[0,0], alpha[0,1] = 0, 255
            self.assertEqual(detail.preserve_mask(source, alpha, 128), [128,8,2])
            self.assertEqual(np.count_nonzero(alpha >= 128), 2)
            self.assertEqual(alpha[0].tolist(), [0,255])
            self.assertTrue(np.all(pixels[...,:3] == value))
        with self.assertRaises(ValueError):
            detail.preserve_mask(source, np.zeros((2,2), dtype=np.uint8), 128)

    def test_fractional_premultiplied_area(self):
        for a,b in ((4268,2048), (1600,1024), (3200,2048), (2134,2048)):
            positions, weights = detail.footprint(a,b)
            self.assertTrue(np.all(weights.sum(axis=1) == a))
            self.assertTrue(np.all(np.bincount(positions.ravel(), weights=weights.ravel()) == b))
        rgb = np.array([[[255,0,0,255], [0,0,255,0], [255,0,0,255]]]*3, dtype=np.uint8)
        self.assertTrue(np.all(detail.area_rgba(rgb, (2,2)) == [255,0,0,170]))
        rgb = np.full((111,35,4), [31,53,85,129], dtype=np.uint8)
        self.assertTrue(np.all(detail.area_rgba(rgb,(24,54)) == [31,53,85,129]))
        rgb = np.array([[[255,0,0,255],[0,0,255,255]]]*2, dtype=np.uint8)
        self.assertEqual(detail.area_rgba(rgb,(1,1)).tolist(), [[[188,0,188,255]]])


class RoadTests(TestCase):
    def test_untouched_png_alias_moves_with_its_donor(self):
        binary = b"GEOMoriginalextra"
        doc = {"buffers": [{"byteLength": len(binary)}],
               "bufferViews": [dict(buffer=0, byteOffset=p, byteLength=n)
                               for p, n in [(0, 4), (4, 8), (12, 5), (12, 5)]],
               "accessors": [{"bufferView": 0}], "textures": [{"source": 0}],
               "images": [dict(bufferView=i, mimeType="image/png") for i in (1, 2, 3)],
               "materials": [{"pbrMetallicRoughness": {"baseColorTexture": {"index": 0}}}]}
        raw = maps.pack(doc, binary)
        spec = runner.Source(sha256(raw).hexdigest(), len(raw), 4, 3, 1, (0,))
        with mock.patch.dict(runner.SOURCES, {"example": spec}), mock.patch.object(
                maps, "convert_png", return_value=b"rgb"), mock.patch.dict(maps.ALIASES, {"example": {2: 1}}):
            small, _ = maps.derive("example", raw)
            after, bits = maps.unpack(small)
            self.assertEqual(bits, b"GEOMrgb\0extra")
            self.assertEqual(after["bufferViews"][2], after["bufferViews"][3])
            self.assertEqual(after["images"], doc["images"])
            for key, val in (("byteLength", 4), ("byteOffset", 8), ("buffer", 1)):
                bad = deepcopy(doc)
                bad["bufferViews"][3][key] = val
                with self.assertRaises(ValueError):
                    maps.check_layout(bad, binary, spec, "example")
            with self.assertRaises(ValueError):
                maps.check_layout(doc, binary, spec, "unknown")

    def test_road_session_is_explicit_and_scoped(self):
        env = dict(GITHUB_REF="refs/heads/main", GITHUB_EVENT_NAME="workflow_dispatch",
                   BATCH="road", MODE="dry-run")
        group = runner.requests(env)
        self.assertEqual(set(group), {"m3", "spec_c", "spoon", "rubicon", "sport_s"})
        self.assertNotIn("PutObject", json.dumps(runner.policy(group)))
        self.assertEqual({(car, i) for car in group for i in runner.SOURCES[car].resize}, set(detail.ROAD_MAPS))
        self.assertEqual(sum(len(runner.SOURCES[k].resize) for k in group), 6)
        self.assertEqual(runner.memory_reduction("rubicon"), 24)
        with self.assertRaises(ValueError):
            runner.requests({**env, "GITHUB_EVENT_NAME": "push"})
        publish = {**env, "MODE": "publish", "PINS": "spoon:" + "f"*64 + ":20000000"}
        self.assertEqual(list(runner.requests(publish)), ["spoon"])
        with self.assertRaises(ValueError):
            runner.requests({**publish, "BATCH": "detail"})

    def test_road_image_precision_and_restrictions(self):
        with self.assertRaises(ValueError):
            detail.layout("spoon", 23)  # Headlight glass stays untouched.
        for name, i in detail.ROAD_MAPS:
            size, mime, role = detail.layout(name, i)
            masks, stream = {}, BytesIO()
            mode = "RGBA" if role in ("mask", "blend") else "RGB"
            source = Image.new(mode, size, (34, 60, 92, 255) if mode == "RGBA" else (34, 60, 92))
            if role == "mask":
                source.paste((0, 0, 0, 0), (0, 0, 1023, 2048))
            source.save(stream, format="JPEG" if mime == "image/jpeg" else "PNG")
            result = detail.convert(stream.getvalue(), name, i, masks)
            with Image.open(BytesIO(result)) as image:
                self.assertEqual(image.size, (1024, 1024))
                self.assertEqual(image.mode, mode)
            if role == "mask":
                self.assertEqual(masks[str(i)], [128, 1025*2048, 1025*512])
            else:
                self.assertFalse(masks)
