"""Synthetic inputs, no asset bridge, rights records or source models required."""
import contextlib
import hashlib
import io
import json
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
from unittest import TestCase
from unittest.mock import patch

from vehicle_intake import main, refresh
from vehicle_quality import evaluate, load
from vehicle_standards import CHECKS, required


def write(path, value):
    path.write_text(json.dumps(value), encoding="utf-8")


def vehicle(kind="Ambulance", id="unit-1", category="trucks"):
    return dict(id=id, name="Test", category=category, group="Fleet", type=kind,
                url="/model.glb", sha256="b"*64, access="trial")


class Quality(TestCase):
    def setUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.d = Path(temp.name)
        self.folder = self.d / "reviews" / "unit-1"
        self.folder.mkdir(parents=True)
        self.v = vehicle()
        self.catalog = dict(version=1, release="a"*64, vehicles=[self.v])
        self.publish()
        self.inputs = {"pc-props": [{"Path": "cars/test.zip", "Size": 5}],
                       "onedrive": [{"Path": "other.png", "Size": 4}]}
        self.db, _ = refresh(self.inputs, dict(version=1, rows=[]))
        self.db["rows"][0].update(vehicle="unit-1", state="installed")
        self.evidence = self.folder / "results.txt"
        self.evidence.write_bytes(b"fixture")
        self.review = dict(build=self.get()["build"], checks={
            g: dict(result="pass", reviewer="QA", observation="Verified "+g,
                    file="results.txt", sha256=hashlib.sha256(b"fixture").hexdigest())
            for g in required(self.v)})
        self.save()

    def publish(self, revision="c"*40):
        metadata = dict(environment="staging", commit=revision)
        write(self.d / "published.json", metadata)
        write(self.d / "bundle.json", dict(metadata, assetRelease="a"*64))
        write(self.d / "asset-release.json", dict(environment="staging", id="a"*64,
                                                  assets={"/model.glb": {"sha256": "b"*64}}))

    def get(self, rows=None):
        return evaluate(self.db["rows"] if rows is None else rows, self.catalog,
                        self.d, self.folder.parent)[0]

    def save(self):
        write(self.folder / "review.json", self.review)

    def test_scopes_are_additive(self):
        cases = [("Ambulance", "trucks", ["medical", "transport", "emergency", "road_lights"]),
                 ("Transit bus", "trucks", ["transport", "seats", "steering", "plates"]),
                 ("Police motorcycle", "special", ["motorcycle", "emergency", "tires", "rims"]),
                 ("Pickup", "trucks", ["steering", "interior", "seats", "plates"]),
                 ("Airliner", "air", ["transport", "flight"]),
                 ("Tracked vehicle", "special", ["tracks"]), ("Drone", "air", ["remote"]),
                 ("Cruise ship", "sea", ["marine", "transport"])]
        for kind, category, expected in cases:
            gates = required(vehicle(kind, category=category))
            self.assertTrue(set(expected + ["surface", "branding", "exchange", "optics",
                                               "portrait", "handoff", "reuse", "preview_cost"]) <= set(gates))
            self.assertTrue(set(gates) <= CHECKS.keys())
            self.assertEqual(len(set(gates)), len(gates))
        carrier = dict(vehicle("Car carrier"), name="Auto Transporter")
        self.assertIn("work", required(carrier))
        self.assertNotIn("transport", required(carrier))
        for kind in ("Transport", "Personnel carrier"):
            self.assertIn("transport", required(vehicle(kind)))
        self.assertNotIn("steering", required(vehicle("Motorcycle")))
        self.assertNotIn("seats", required(vehicle("Drone", category="air")))
        self.assertIn("emergency", required(vehicle("Pickup", "review-f150-raptor-crew")))

    def test_preview_evidence_is_independent_and_invalidates_old_reviews(self):
        for gate in ("portrait", "handoff", "reuse", "preview_cost"):
            self.review["checks"][gate]["result"] = "pending"
            self.save()
            decision = self.get()
            self.assertEqual(decision["remaining"], [gate])
            self.assertEqual(decision["alpha"], "hold")
            self.review["checks"][gate]["result"] = "pass"
        self.review["build"]["policy"] = "vehicle-alpha-v1"
        self.save()
        self.assertEqual(self.get()["passed"], [])

    def test_every_check_independently_blocks_and_preview_never_passes(self):
        self.assertEqual(self.get()["alpha"], "pass")
        for g, item in list(self.review["checks"].items()):
            del self.review["checks"][g]
            self.save()
            self.assertEqual(self.get()["remaining"], [g])
            self.assertEqual(self.get()["alpha"], "hold")
            self.review["checks"][g] = item
        self.save()
        self.v["access"] = "preview"
        self.assertEqual(self.get()["alpha"], "hold")

    def test_stale_model_revision_and_other_build_cannot_inherit(self):
        self.v["sha256"] = "e"*64
        self.assertEqual(self.get()["alpha"], "hold")
        self.v["sha256"] = "b"*64
        self.publish("d"*40)
        self.assertEqual(self.get()["alpha"], "hold")
        self.publish()
        self.catalog["vehicles"].append(vehicle(id="unit-2"))
        result = evaluate(self.db["rows"], self.catalog, self.d, self.folder.parent)
        self.assertEqual([item["alpha"] for item in result], ["pass", "hold"])
        self.catalog["vehicles"].append(self.v)
        with self.assertRaises(ValueError):
            self.get()

    def test_no_blanket_approval_unverified_or_traversing_proof(self):
        entry = self.review["checks"]["medical"]
        for change in [True, "pass", {"result": "pass"}, {**entry, "result": "waived"},
                       {**entry, "reviewer": ""}, {**entry, "observation": " "},
                       {**entry, "file": "../results.txt"}]:
            self.review["checks"]["medical"] = change
            self.save()
            self.assertEqual(self.get()["remaining"], ["medical"])
        self.review["checks"]["medical"] = entry
        self.save()
        self.evidence.write_bytes(b"changed")
        self.assertEqual(self.get()["passed"], [])
        self.evidence.unlink()
        self.assertEqual(self.get()["passed"], [])
        (self.folder / "review.json").write_text('{"checks":{},"checks":{}}')
        self.assertEqual(self.get()["alpha"], "hold")

    def test_revised_and_missing_sources_and_prior_status(self):
        self.db["quality"]["vehicles"] = [self.get()]
        self.db["rows"][0]["alphaReady"] = True
        self.inputs["pc-props"][0]["ModTime"] = "changed"
        newer, _ = refresh(self.inputs, self.db)
        self.assertEqual(newer["quality"]["vehicles"], [])
        self.assertNotIn("alphaReady", newer["rows"][0])
        self.assertEqual(self.get(newer["rows"])["alpha"], "hold")
        self.inputs["pc-props"] = [{"Path": "unknown.txt", "Size": 1}]
        missing, _ = refresh(self.inputs, self.db)
        self.assertEqual(self.get(missing["rows"])["alpha"], "hold")

    def test_inventory_only_cannot_pass_and_invalid_scopes_fail(self):
        for ids in [["missing"], ["unit-1", "unit-1"]]:
            with self.assertRaises(ValueError):
                evaluate([], self.catalog, self.d, selected=ids)
        self.catalog["release"] = "b"*64
        with self.assertRaises(ValueError):
            self.get()
        self.catalog.update(release="a"*64, vehicles=[])
        with self.assertRaises(ValueError):
            self.get()

    def test_cli_writes_private_report_in_both_lanes(self):
        args = ["intake"]
        for opt, data in {**self.inputs, "previous": self.db, "catalog": self.catalog}.items():
            path = self.d / (opt+".json")
            write(path, data)
            args.extend(["--"+opt, str(path)])
        args.extend(["--publication", str(self.d), "--reviews", str(self.folder.parent)])
        for target, expected, filename in [("alpha", 0, "cleared"), ("staging", 0, "test"), ("alpha", 1, "blocked")]:
            if filename == "test":
                self.evidence.unlink()
            path = self.d / filename
            with patch.object(sys, "argv", args+["--target", target, "--output", str(path)]):
                log = io.StringIO()
                with contextlib.redirect_stdout(log):
                    self.assertEqual(main(), expected)
                self.assertNotIn("test.zip", log.getvalue())
                with self.assertRaises(FileExistsError):
                    main()
            decision = load(path)["quality"]["vehicles"][0]
            self.assertEqual(decision["alpha"], "pass" if filename == "cleared" else "hold")
