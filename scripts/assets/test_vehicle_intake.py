from io import BytesIO
import unittest

import numpy as np
from PIL import Image

from ninja_drive_maps import pack
from vehicle_intake import refresh
from vehicle_surfaces import audit, probe


class Intake(unittest.TestCase):
    def setUp(self):
        self.data = {
            "pc-props": [{"Path": "cars4/coupe.zip", "Size": 9},
                         {"Path": "cars2/source/out.fbx", "Size": 8}],
            "onedrive": [{"Path": "Open Source/ford-f-450.zip", "Size": 9},
                          {"Path": "Interrior/police_station.rar", "Size": 3}]}
        self.blank = dict(version=1, rows=[])

    def test_truck_first_and_same_size_is_not_an_alias(self):
        db, changes = refresh(self.data, self.blank)
        self.assertEqual(changes, {"new": 2})
        self.assertEqual([r["source"] for r in db["rows"]], ["onedrive", "pc-props"])
        self.assertEqual(refresh(self.data, db), (db, {}))

    def test_scheduled_fits_keep_order_across_catalogs_and_refreshes(self):
        self.data["pc-props"].append({"Path": "cars4/bus.zip", "Size": 8})
        self.data["onedrive"].append({"Path": "trucks/van.glb", "Size": 7})
        db, _ = refresh(self.data, self.blank)
        for row in db["rows"]:
            rank = {"cars4/coupe.zip": 1, "trucks/van.glb": 2, "cars4/bus.zip": 3}.get(row["path"])
            row.update(state="fitting", workshop={"queueOrder": rank} if rank else {})
        ordered, changes = refresh(self.data, db)
        self.assertFalse(changes)
        self.assertEqual([r["path"] for r in ordered["rows"]], [
            "cars4/coupe.zip", "trucks/van.glb", "cars4/bus.zip", "Open Source/ford-f-450.zip"])
        self.assertEqual(refresh(self.data, ordered), (ordered, {}))
        ordered["rows"][0]["state"] = "installed"
        self.data["onedrive"][-1]["Size"] += 1
        updated, changes = refresh(self.data, ordered)
        self.assertEqual(changes, {"revised": 1})
        self.assertEqual(updated["rows"][0]["path"], "cars4/bus.zip")
        self.assertEqual(updated["rows"][-1]["state"], "installed")
        self.assertNotIn("workshop", updated["rows"][2])

    def test_bad_or_tied_ranks_keep_the_stable_fallback(self):
        db, _ = refresh(self.data, self.blank)
        for row in db["rows"]:
            row.update(state="normalizing", workshop={"queueOrder": 2})
        for rank in [None, 0, -1, True, "1", 1.5, 2]:
            db["rows"][1]["workshop"]["queueOrder"] = rank
            self.assertEqual(refresh(self.data, db), (db, {}))

    def test_replacement_invalidates_fit_but_keeps_other_decisions(self):
        db, _ = refresh(self.data, self.blank)
        db["rows"][0].update(state="fitting", evidence="old")
        db["rows"][1].update(state="alias")
        self.data["onedrive"][0]["ModTime"] = "later"
        newer, changes = refresh(self.data, db)
        self.assertEqual(changes, {"revised": 1})
        self.assertNotIn("evidence", newer["rows"][0])
        self.assertEqual([r["state"] for r in newer["rows"]], ["inspect", "alias"])

    def test_missing_source_remains_in_register(self):
        db, _ = refresh(self.data, self.blank)
        item = self.data["onedrive"].pop(0)
        hold, changes = refresh(self.data, db)
        self.assertEqual(changes, {"missing": 1})
        self.assertTrue(hold["rows"][-1]["missing"])
        self.data["onedrive"].append(item)
        self.assertEqual(refresh(self.data, hold), (db, {"returned": 1}))

    def test_reject_partial_snapshot_and_duplicate_records(self):
        for rows in [[], self.data["onedrive"] * 2, [{"Path": "../cars/new.glb", "Size": 1}]]:
            with self.assertRaises(ValueError):
                refresh({**self.data, "onedrive": rows}, self.blank)


class Surfaces(unittest.TestCase):
    def test_material_color_uses_selected_uv_on_active_scene(self):
        f = BytesIO()
        img = Image.new('RGB', (16, 16))
        img.paste((255, 255, 255), (6, 0, 16, 16))
        img.save(f, "PNG")
        binary = np.array([[0, 0], [1, 0], [0, 1]], dtype="<f4").tobytes()+f.getvalue()
        prim = {"attributes": {"POSITION": 0, "TEXCOORD_1": 1}, "material": 0}
        tex = {"index": 0, "texCoord": 1}
        doc = dict(buffers=[dict(byteLength=len(binary))], scenes=[dict(nodes=[0])],
                   nodes=[dict(mesh=0), dict(mesh=0)], meshes=[dict(primitives=[prim])],
                   bufferViews=[dict(buffer=0, byteLength=24),
                                dict(buffer=0, byteOffset=24, byteLength=len(binary)-24)],
                   accessors=[dict(count=3), dict(count=3, bufferView=0, componentType=5126, type="VEC2")],
                   materials=[dict(pbrMetallicRoughness=dict(baseColorTexture=tex))],
                   images=[dict(bufferView=1)], textures=[dict(source=0)])
        def result():
            report = audit(pack(doc, binary))
            self.assertEqual(report["triangles"], 1)
            return report["parts"][0]["maps"]["color"]["status"]
        self.assertEqual(result(), "varied sample")
        tex["extensions"] = {"KHR_texture_transform": {"scale": [0, 0]}}
        self.assertEqual(result(), "collapsed UV")
        del tex["texCoord"]
        self.assertEqual(result(), "missing UV")
        del prim["material"]
        self.assertEqual(result(), "no map")

    def test_uniform_and_tiny_footprints(self):
        im = Image.new("RGBA", (64, 64), "white")
        uv = np.array([[0., 0.], [1., 0.], [0., 1.]])
        for scale, label in [(1, "flat sample"), (.01, "tiny footprint"), (0, "collapsed UV")]:
            self.assertEqual(probe(im, uv * scale, np.arange(3), {})["status"], label)


if __name__ == "__main__":
    unittest.main()
