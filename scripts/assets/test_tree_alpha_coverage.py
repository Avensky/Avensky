import hashlib
import io
import json
import struct
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from PIL import Image

from tree_alpha_coverage import alpha_coverage, audit_recovered, compare_material_coverage


def png(alpha):
    image = Image.new("RGBA", (len(alpha), 1), (80, 120, 40, 255))
    image.putalpha(Image.frombytes("L", image.size, bytes(alpha)))
    payload = io.BytesIO()
    image.save(payload, format="PNG")
    return payload.getvalue()


def glb(images, materials, marker=0, mime_type="image/png"):
    binary = bytearray()
    views = []
    for payload in images:
        views.append({"buffer": 0, "byteOffset": len(binary), "byteLength": len(payload)})
        binary.extend(payload)
        binary.extend(b"\0" * (-len(binary) % 4))
    document = {
        "asset": {"version": "2.0", "extras": {"marker": marker}},
        "buffers": [{"byteLength": len(binary)}],
        "bufferViews": views,
        "images": [{"bufferView": index, "mimeType": mime_type} for index in range(len(images))],
        "textures": [{"source": index} for index in range(len(images))],
        "materials": materials,
    }
    encoded = json.dumps(document, separators=(",", ":")).encode()
    encoded += b" " * (-len(encoded) % 4)
    total = 12 + 8 + len(encoded) + 8 + len(binary)
    return (
        struct.pack("<III", 0x46546C67, 2, total)
        + struct.pack("<II", len(encoded), 0x4E4F534A)
        + encoded
        + struct.pack("<II", len(binary), 0x004E4942)
        + binary
    )


def row(payload, **extra):
    return {
        "size": len(payload),
        "sha256": hashlib.sha256(payload).hexdigest(),
        **extra,
    }


class AlphaCoverageTest(unittest.TestCase):
    def test_mask_blend_and_opaque_semantics_remain_separate(self):
        payload = glb(
            [png([0, 127, 128, 255]), png([0, 64, 255])],
            [
                {
                    "alphaMode": "MASK",
                    "alphaCutoff": 0.5,
                    "doubleSided": True,
                    "pbrMetallicRoughness": {"baseColorTexture": {"index": 0}},
                },
                {
                    "alphaMode": "BLEND",
                    "pbrMetallicRoughness": {
                        "baseColorTexture": {"index": 1},
                        "baseColorFactor": [1, 1, 1, 0.5],
                    },
                },
                {
                    "alphaMode": "OPAQUE",
                    "pbrMetallicRoughness": {"baseColorTexture": {"index": 0}},
                },
            ],
        )
        report = alpha_coverage([row(payload)], lambda _: payload)
        self.assertEqual(
            report["materials"],
            {
                "total": 3,
                "opaque": 1,
                "mask": 1,
                "blend": 1,
                "doubleSided": 1,
                "baseColorAlphaBelowOne": 1,
                "ignoredCutoff": 0,
                "baseColorBindings": 3,
            },
        )
        self.assertEqual(report["mask"], {"bindings": 1, "texels": 4, "visible": 2, "discarded": 2, "uniformBindings": 0})
        self.assertEqual(report["blend"], {"bindings": 1, "texels": 3, "transparent": 1, "partial": 2, "opaque": 0})
        self.assertEqual(report["opaque"], {"bindings": 1, "texels": 4})
        self.assertEqual(report["images"]["distinct"], 2)
        self.assertEqual(report["images"]["decodedRgba8Bytes"], 28)
        self.assertNotIn(row(payload)["sha256"], json.dumps(report))

    def test_shared_images_are_decoded_once_but_each_binding_is_counted(self):
        leaf = png([0, 255])
        material = [{"alphaMode": "MASK", "pbrMetallicRoughness": {"baseColorTexture": {"index": 0}}}]
        first = glb([leaf], material, 1)
        second = glb([leaf], material, 2)
        payloads = {row(first)["sha256"]: first, row(second)["sha256"]: second}
        with patch.object(Image, "open", wraps=Image.open) as decoder:
            report = alpha_coverage([row(first), row(second), row(first)], lambda item: payloads[item["sha256"]])
        self.assertEqual(decoder.call_count, 1)
        self.assertEqual(report["verifiedFiles"], 2)
        self.assertEqual(report["images"]["distinct"], 1)
        self.assertEqual(report["mask"], {"bindings": 2, "texels": 4, "visible": 2, "discarded": 2, "uniformBindings": 0})
        with self.assertRaisesRegex(ValueError, "Unverified"):
            alpha_coverage([row(first), {**row(first), "size": len(first) + 1}], lambda _: first)

        mislabeled = glb([leaf], material, 2, mime_type="image/jpeg")
        payloads[row(mislabeled)["sha256"]] = mislabeled
        with self.assertRaisesRegex(ValueError, "MIME mismatch"):
            alpha_coverage([row(first), row(mislabeled)], lambda item: payloads[item["sha256"]])

    def test_zero_alpha_blend_discards_all_opacity(self):
        payload = glb([png([0, 127, 255])], [{"alphaMode": "BLEND", "pbrMetallicRoughness": {
            "baseColorFactor": [1, 1, 1, 0], "baseColorTexture": {"index": 0},
        }}])
        report = alpha_coverage([row(payload)], lambda _: payload)
        self.assertEqual(report["blend"], {"bindings": 1, "texels": 3, "transparent": 3, "partial": 0, "opaque": 0})

    def test_invalid_identity_bindings_and_images_fail_closed(self):
        leaf = png([0, 255])
        base = [{"alphaMode": "MASK", "pbrMetallicRoughness": {"baseColorTexture": {"index": 0}}}]
        payload = glb([leaf], base)
        with self.assertRaisesRegex(ValueError, "Unverified"):
            alpha_coverage([{**row(payload), "size": len(payload) + 1}], lambda _: payload)
        for edit, pattern in [
            ([{"alphaMode": "BAD"}], "alpha mode"),
            ([{"alphaCutoff": -1}], "transparency"),
            ([{"doubleSided": "yes"}], "transparency"),
            ([{"pbrMetallicRoughness": {"baseColorFactor": [1, 1, 1, 2]}}], "base color"),
            ([{"pbrMetallicRoughness": {"baseColorTexture": {"index": 4}}}], "texture binding"),
        ]:
            broken = glb([leaf], edit)
            with self.assertRaisesRegex(ValueError, pattern):
                alpha_coverage([row(broken)], lambda _: broken)
        broken = glb([b"not an image"], base)
        with self.assertRaisesRegex(ValueError, "Undecodable"):
            alpha_coverage([row(broken)], lambda _: broken)

    def test_declared_materials_and_decoded_coverage_must_describe_the_same_files(self):
        payload = glb(
            [png([0, 127, 255])],
            [
                {"alphaMode": "MASK", "doubleSided": True, "pbrMetallicRoughness": {"baseColorTexture": {"index": 0}}},
                {"alphaMode": "BLEND", "alphaCutoff": 0.2, "pbrMetallicRoughness": {
                    "baseColorFactor": [1, 1, 1, 0.5], "baseColorTexture": {"index": 0},
                }},
            ],
        )
        decoded = alpha_coverage([row(payload)], lambda _: payload)
        roster = "a" * 64
        decoded["rosterSha256"] = roster
        declared = {"river": {"rosterSha256": roster}, "riverImages": {
            "rosterSha256": roster,
            "verifiedFiles": 1,
            "distinctImages": decoded["images"]["distinct"],
            "distinctBytes": decoded["images"]["encodedBytes"],
            "bindings": {
                "slots": 2, "matching": 1, "conflicting": 0, "withheld": 0, "unsupportedFiles": 0,
                "materials": {key: decoded["materials"][key] for key in (
                    "total", "opaque", "mask", "blend", "doubleSided", "baseColorAlphaBelowOne", "ignoredCutoff"
                )},
            },
        }}
        paired = compare_material_coverage(declared, decoded)
        self.assertEqual(paired["verifiedFiles"], 1)
        self.assertEqual(paired["baseColorBindings"], 2)
        self.assertEqual(paired["reuseCandidates"]["matching"], 1)
        self.assertEqual(paired["coverage"]["mask"]["visible"], 1)
        for edit, pattern in (
            (lambda value: value["riverImages"].pop("rosterSha256"), "rosters differ"),
            (lambda value: value["river"].update(rosterSha256="b" * 64), "rosters differ"),
            (lambda value: value["riverImages"].__setitem__("verifiedFiles", 2), "file counts"),
            (lambda value: value["riverImages"].__setitem__("distinctBytes", 0), "image identities"),
            (lambda value: value["riverImages"]["bindings"]["materials"].__setitem__("blend", 0), "material counts"),
            (lambda value: value["riverImages"]["bindings"].__setitem__("slots", 1), "bindings"),
        ):
            changed = json.loads(json.dumps(declared))
            edit(changed)
            with self.assertRaisesRegex(ValueError, pattern):
                compare_material_coverage(changed, decoded)

    def test_recovered_root_requires_complete_safe_catalog_paths(self):
        leaf = png([0, 255])
        material = [{"alphaMode": "MASK", "pbrMetallicRoughness": {"baseColorTexture": {"index": 0}}}]
        catalog = []
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            for label, slug in (("Birch 1", "birch-1"), ("Pine 3", "pine-3")):
                for lod in range(3):
                    payload = glb([leaf], material, lod + (10 if label == "Pine 3" else 0))
                    url = f"/models/staging-evaluation/world/trees/test/{slug}/lod{lod}.glb"
                    path = root / url[1:]
                    path.parent.mkdir(parents=True, exist_ok=True)
                    path.write_bytes(payload)
                    catalog.append(row(payload, family="Animated trees", label=label, lod=lod, url=url))
            report = audit_recovered(root, catalog)
            self.assertEqual(report["verifiedFiles"], 6)
            self.assertEqual(report["images"]["distinct"], 1)
            self.assertEqual(report["mask"]["bindings"], 6)
            # Generate the catalog receipt with the actual Node producer.
            js = """
                import fs from 'node:fs';
                import {catalogAudit, imageAudit} from './tree_lod_audit.mjs';
                const rows = JSON.parse(fs.readFileSync(0,'utf8'));
                const dep = {url:'/road',size:1,sha256:'a'.repeat(64)};
                const catalog = catalogAudit(rows,[dep]);
                const images = imageAudit(rows, row => fs.readFileSync(process.argv[1] + row.url),
                    {compareBindings:true});
                console.log(JSON.stringify({...catalog,riverImages:{...images,rosterSha256:catalog.river.rosterSha256}}));
            """
            declared = json.loads(subprocess.check_output(["node", "--input-type=module", "-e", js, str(root)],
                cwd=Path(__file__).resolve().parent, input=json.dumps(catalog[::-1]), text=True))
            paired = compare_material_coverage(declared, report)
            self.assertEqual(paired["rosterSha256"], report["rosterSha256"])
            # Swap verified contents between two registered tiers. Aggregates survive.
            swapped = [dict(item) for item in catalog]
            a, b = [root / item["url"][1:] for item in swapped[:2]]
            first_bytes, second_bytes = a.read_bytes(), b.read_bytes()
            a.write_bytes(second_bytes)
            b.write_bytes(first_bytes)
            for key in ("size", "sha256"):
                swapped[0][key], swapped[1][key] = swapped[1][key], swapped[0][key]
            other = audit_recovered(root, swapped)
            with self.assertRaisesRegex(ValueError, "rosters differ"):
                compare_material_coverage(declared, other)
            self.assertNotEqual(other.pop("rosterSha256"), report["rosterSha256"])
            self.assertEqual(other, {k: v for k, v in report.items() if k != "rosterSha256"})
            catalog[0] = {**catalog[0], "url": "/../outside/lod0.glb"}
            with self.assertRaisesRegex(ValueError, "identity"):
                audit_recovered(root, catalog)


if __name__ == "__main__":
    unittest.main()
