import copy
import json
from pathlib import Path
import struct
import tempfile
import unittest

import staging_release as release


def fixture(lower=False, upper=False):
    meshes = [(-0.2 if lower else 0.)] + ([0.75] if upper else [])
    parts = [b"AVMIX001",struct.pack("<ddII",100.,-200.,len(meshes),len(meshes)-1)]
    for i,y in enumerate(meshes):
        # The second tile explicitly owns a road extending into its neighbor.
        parts.append(struct.pack("<iiIII",100+10*i,200,2,4,2))
        for x,z in [(0.,0.),(0.,10.),(10.,10.),(10.,0.)]:
            parts.append(struct.pack("<fff",x,y,z))
        parts.append(struct.pack("<IIIIII",0,1,2,0,2,3))
    if upper:
        parts.append(struct.pack("<iiii",100,200,110,200))
    return b"".join(parts)


class ReleaseTests(unittest.TestCase):
    def setUp(self):
        td = tempfile.TemporaryDirectory()
        self.addCleanup(td.cleanup)
        self.d = Path(td.name)
        self.paths = [self.d/x for x in ("source","collision","visual","observed","map")]
        self.paths[0].write_bytes(b"source checkpoint for synthetic fixture")
        self.paths[1].write_bytes(fixture())
        self.paths[2].write_bytes(b"independently exported synthetic city scene")
        self.review = {"map":release.MAP,
            "frame":{"origin_e_n_m":[100.,200.],"metres_per_unit":1,"crs":"EPSG:6340",
                     "axes":["east","up","south"],"vertical_datum":"fixture zero"},
            "seats":{"toward_i5":{"station":"east lane","normal_anchor":"east","points":[[2.,0.,3.],[6.,0.,3.]]},
                     "toward_coronado":{"station":"west lane","normal_anchor":"west","points":[[6.,0.,7.],[2.,0.,7.]]}}}
        self.normal = {"map_id":release.MAP,"authored_layout":{"objects":[{"id":"synthetic"}]},
            "regional_manifest":{"map_id":release.MAP,"coordinate_frame":{"units":"meters","up_axis":"y",
            "horizontal_scale":1,"vertical_scale":1},"anchors":[{"id":"east","position":[2.,0.,3.]},
            {"id":"west","position":[6.,0.,7.]}]}}
        self.paths[4].write_bytes(release.canonical(self.normal))
        self.obs = copy.deepcopy(self.review)
        self.obs["visual_sha256"] = release.digest_file(self.paths[2])

    def validate(self, mutate=None):
        self.paths[3].write_bytes(release.canonical(self.obs))
        keys = ["checkpoint","collision","visual","observations","normal_map"]
        self.review["sha256"] = dict(zip(keys,map(release.digest_file,self.paths)))
        review = self.d/"review.json"
        review.write_bytes(release.canonical(self.review))
        pin = release.digest_file(review)
        if mutate:
            mutate()
        return release.build(review,pin,*self.paths)

    def test_repeatable_and_all_files_bound(self):
        r = self.validate()
        self.assertEqual(r,self.validate())
        self.assertEqual(release.sha(release.canonical(r["descriptor"])),r["revision"])
        for f in self.paths:
            with self.subTest(f=f.name):
                before = f.read_bytes()
                with self.assertRaisesRegex(ValueError,"private input"):
                    self.validate(lambda: f.write_bytes(before+b"x"))
                f.write_bytes(before)

    def test_wrong_frame(self):
        self.review["frame"]["origin_e_n_m"][0] += 10
        self.obs["frame"] = self.review["frame"]
        with self.assertRaisesRegex(ValueError,"frames disagree"):
            self.validate()

    def test_distant_endpoint(self):
        self.obs["seats"]["toward_i5"]["points"][0][0] -= 380
        with self.assertRaisesRegex(ValueError,"do not match"):
            self.validate()

    def test_swapped_traffic_lanes(self):
        s = self.obs["seats"]
        s["toward_i5"],s["toward_coronado"] = s["toward_coronado"],s["toward_i5"]
        with self.assertRaisesRegex(ValueError,"wrong visual station"):
            self.validate()

    def test_reversed_direction(self):
        self.obs["seats"]["toward_i5"]["points"].reverse()
        with self.assertRaisesRegex(ValueError,"same direction"):
            self.validate()

    def test_wrong_altitude_both_sensors(self):
        for doc in (self.review,self.obs):
            for p in doc["seats"]["toward_i5"]["points"]:
                p[1] += 3.
        self.normal["regional_manifest"]["anchors"][0]["position"][1] += 3.
        self.paths[4].write_bytes(release.canonical(self.normal))
        with self.assertRaisesRegex(ValueError,"support missing"):
            self.validate()

    def test_competing_deck(self):
        self.paths[1].write_bytes(fixture(upper=True))
        with self.assertRaisesRegex(ValueError,"competing road"):
            self.validate()

    def test_visual_observation_pin(self):
        self.obs["visual_sha256"] = "0"*64
        with self.assertRaisesRegex(ValueError,"another build"):
            self.validate()

    def test_invalid_pack_ending(self):
        self.paths[1].write_bytes(fixture()[:-1])
        with self.assertRaisesRegex(ValueError,"truncated"):
            self.validate()

    def test_wrong_normal_map_landing(self):
        self.normal["regional_manifest"]["anchors"][1]["position"][0] += 380.
        self.paths[4].write_bytes(release.canonical(self.normal))
        with self.assertRaisesRegex(ValueError,"west landing elsewhere"):
            self.validate()


if __name__ == "__main__":
    unittest.main()
