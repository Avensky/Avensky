"""Offline candidate identity, scope and full-readback checks; no real grants."""
import copy
import hashlib
import io
import json
from contextlib import redirect_stdout
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import corner_hotel_delivery as corner
import loft_delivery
from test_loft_delivery import FakeSigner, FakeStorage
from wardrobe_delivery import checksum


class CornerHotelDeliveryTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.source = self.root / "exports"; self.source.mkdir()
        self.tickets = self.root / "tickets"; self.tickets.mkdir()
        self.catalog = self.root / "catalog.json"
        self.receipt = self.root / "receipt.json"
        self.key = self.root / "never-created-private.pem"
        self.cert = self.root / "supplied-public.pem"
        self.commit = "a" * 40
        self.request_id = "offline-corner-fixture"
        self.sealed = {}

    def fixture(self):
        rows, assets = [], []
        for index, asset_id in enumerate(sorted(corner.MODEL_IDS)):
            name = asset_id + ".glb"
            data = b"glTF" + (2).to_bytes(4, "little") + (20).to_bytes(4, "little") + index.to_bytes(8, "little")
            (self.source / name).write_bytes(data)
            row = {"url": corner.PREFIX + name, "sha256": hashlib.sha256(data).hexdigest(), "size": len(data)}
            rows.append(row)
            # Deliberately tiny, source-owned geometry, never vendor triangles.
            assets.append({"id": asset_id, "size": [2, 2, 2],
                           "lods": [{"lod": 0, "url": row["url"], "sha256": row["sha256"]}],
                           "colliders": [{"role": "floor", "vertices": [[0, 0, 0], [0, 0, 1], [1, 0, 0]],
                                          "indices": [[0, 1, 2]]}]})
        document = {"format": corner.COLLISION_FORMAT, "version": 1, "assets": assets}
        data = (json.dumps(document, separators=(",", ":")) + "\n").encode()
        (self.source / corner.COLLISION_NAME).write_bytes(data)
        rows.append({"url": corner.PREFIX + corner.COLLISION_NAME, "sha256": hashlib.sha256(data).hexdigest(), "size": len(data)})
        self.catalog.write_text(json.dumps(rows))
        canonical = {row["url"]: {"sha256": row["sha256"], "size": row["size"]} for row in rows}
        digest = hashlib.sha256(json.dumps(canonical, sort_keys=True, separators=(",", ":")).encode()).hexdigest()
        for name, value in [("PINNED_CATALOG_SHA256", digest), ("PINNED_BYTES", sum(r["size"] for r in rows))]:
            mocked = patch.object(corner, name, value); mocked.start(); self.addCleanup(mocked.stop)
        self.plan, self.batches = corner.load_plan(self.catalog)
        return rows, document

    def seal(self):
        signer = FakeSigner()
        def encrypt(command, **kwargs):
            self.assertEqual(command[:3], ["openssl", "cms", "-encrypt"])
            self.assertIn("-aes-256-gcm", command)
            output = Path(command[command.index("-out") + 1])
            self.sealed[output.name] = json.loads(kwargs["input"])
        # The same unchanged envelope issuer serves the original Loft and this
        # fixed candidate. Only synthetic inputs reach the mocked signer.
        with patch.object(loft_delivery, "check_certificate"), \
                patch.object(loft_delivery.subprocess, "run", side_effect=encrypt):
            for batch, rows in self.batches.items():
                metadata = corner.binding(self.plan, batch, self.request_id, self.commit, self.plan["catalogSha256"])
                corner.seal_batch(signer, rows, self.cert, self.tickets / f"{batch}.cms", metadata)
        return signer

    def send(self, storage, **overrides):
        with patch.object(corner, "load_plan", return_value=(self.plan, self.batches)), \
                patch.object(corner, "open_ticket", side_effect=lambda key, path: copy.deepcopy(self.sealed[path.name])), \
                redirect_stdout(io.StringIO()):
            return corner.send(self.source, self.tickets, self.key, self.receipt,
                               overrides.get("request_id", self.request_id), overrides.get("commit", self.commit),
                               overrides.get("digest", self.plan["catalogSha256"]), opener=storage)

    def test_committed_candidate_pins_three_glbs_and_one_private_collision_without_activation(self):
        with patch.object(corner, "storage_client", side_effect=AssertionError("No credentials")), \
                patch.object(corner, "build_opener", side_effect=AssertionError("No network")):
            plan, batches = corner.load_plan()
        self.assertEqual(plan["modelCount"], 3)
        self.assertEqual(plan["objectCount"], 4)
        self.assertEqual(plan["collisionObjectCount"], 1)
        self.assertEqual(plan["bytes"], 14_721_780)
        self.assertEqual(plan["catalogSha256"], "2b2ce03395ce5d7d1ac96bc85d09521e470bd4418fbeddfbcd40438bc9c20db0")
        self.assertEqual(plan["destination"], "s3://caring-vegan/staging/objects/")
        self.assertEqual(plan["activation"], "not requested")
        self.assertEqual(list(batches), ["00"])
        rows = batches["00"]
        self.assertEqual(len({row["sha256"] for row in rows}), 4)
        scope = corner.policy(rows)
        self.assertLessEqual(len(scope.encode()), 2048)
        for statement in json.loads(scope)["Statement"]:
            self.assertEqual(set(statement["Resource"]), {"arn:aws:s3:::caring-vegan/" + corner.object_key(row) for row in rows})
            self.assertFalse(any("*" in resource for resource in statement["Resource"]))
        registry = json.loads((corner.ROOT / "frontend/scripts/staging-private-asset-catalogs.json").read_text())
        self.assertNotIn("frontend/scripts/pending-corner-hotel-access.json", registry)
        descriptor = json.loads((corner.ROOT / "avenlab-server/src/assets/models/corner-hotel-access.json").read_text())
        self.assertFalse(descriptor["ready"])
        self.assertTrue(all(asset["colliders"] == [] for asset in descriptor["assets"]))
        collision = next(row for row in rows if row["url"].endswith(".bin"))
        self.assertEqual(descriptor["collision"], {k: collision[k] for k in ("url", "sha256", "size")})

    def test_unknown_duplicate_changed_or_malformed_manifest_is_rejected(self):
        rows, _ = self.fixture()
        variants = [rows[:-1], rows + [rows[0]], [rows[0]] + rows[:-1]]
        for field, value in [("url", "/models/interiors/loft13/loft13-shell.glb"),
                             ("url", corner.PREFIX + "unapproved.glb?secret=do-not-print"),
                             ("url", []), ("sha256", "b" * 64), ("size", True),
                             ("size", 0), ("size", 65 * 1024 * 1024), ("extra", "unsupported")]:
            changed = copy.deepcopy(rows); changed[0][field] = value; variants.append(changed)
        for variant in variants:
            self.catalog.write_text(json.dumps(variant))
            with self.assertRaises(corner.AssetError) as raised:
                corner.load_plan(self.catalog)
            self.assertNotIn("secret", str(raised.exception))
        self.catalog.write_text(json.dumps(rows).replace('"size": 20', '"size": 20, "size": 20', 1))
        with self.assertRaises(corner.AssetError): corner.load_plan(self.catalog)

    def test_collision_envelope_rejects_source_catalog_stale_models_and_invalid_triangles(self):
        rows, document = self.fixture()
        corner.collision_payload(json.dumps(document).encode(), rows)
        variants = []
        changed = copy.deepcopy(document); changed["format"] = "avenlab-model-catalog"; variants.append(changed)
        changed = copy.deepcopy(document); changed["version"] = True; variants.append(changed)
        changed = copy.deepcopy(document); changed["assets"].pop(); variants.append(changed)
        changed = copy.deepcopy(document); changed["assets"][1] = changed["assets"][0]; variants.append(changed)
        changed = copy.deepcopy(document); changed["assets"][0]["lods"][0]["sha256"] = "0" * 64; variants.append(changed)
        changed = copy.deepcopy(document); changed["assets"][0]["colliders"] = []; variants.append(changed)
        changed = copy.deepcopy(document); changed["assets"][0]["colliders"][0]["indices"] = [[0, 1, 3]]; variants.append(changed)
        changed = copy.deepcopy(document); changed["assets"][0]["colliders"][0]["vertices"][0][0] = float("nan"); variants.append(changed)
        for variant in variants:
            with self.assertRaisesRegex(corner.AssetError, "collision payload"):
                corner.collision_payload(json.dumps(variant).encode(), rows)

    def test_every_local_source_and_collision_payload_preflight_before_any_request(self):
        self.fixture(); self.seal()
        for row in self.batches["00"]:
            source = self.source / row["label"]
            data = source.read_bytes(); source.unlink()
            storage = FakeStorage()
            with self.assertRaises(corner.AssetError): self.send(storage)
            self.assertFalse(storage.calls); self.assertFalse(self.receipt.exists())
            source.write_bytes(data)
        collision = self.source / corner.COLLISION_NAME
        collision.write_bytes(b"unapproved generated collision")
        storage = FakeStorage()
        with self.assertRaises(corner.AssetError): self.send(storage)
        self.assertFalse(storage.calls); self.assertFalse(self.receipt.exists())

    def test_private_source_symlink_cannot_escape_export_root(self):
        self.fixture(); self.seal()
        source = self.source / self.batches["00"][0]["label"]
        external = self.root / "outside.bin"; external.write_bytes(source.read_bytes())
        source.unlink(); source.symlink_to(external)
        storage = FakeStorage()
        with self.assertRaisesRegex(corner.AssetError, "symlink"): self.send(storage)
        self.assertFalse(storage.calls)

    def test_request_commit_catalog_binding_and_original_loft_ticket_are_rejected_before_transfer(self):
        self.fixture(); self.seal()
        storage = FakeStorage()
        for change in [{"request_id": "other"}, {"commit": "b" * 40}, {"digest": "0" * 64}]:
            with self.subTest(change=change), self.assertRaises(corner.AssetError): self.send(storage, **change)
        self.sealed["00.cms"]["binding"]["format"] = "avensky-private-loft-ticket-v1"
        with self.assertRaises(corner.AssetError): self.send(storage)
        self.assertFalse(storage.calls); self.assertFalse(self.receipt.exists())

    def test_wrong_destination_extra_key_and_wrong_acl_are_rejected(self):
        self.fixture(); self.seal()
        original = copy.deepcopy(self.sealed)
        first = next(iter(self.sealed["00.cms"]["grants"]))
        storage = FakeStorage()
        self.sealed["00.cms"]["grants"][first]["put"] = "https://wrong.invalid/" + first + "?secret=redacted"
        with self.assertRaises(corner.AssetError): self.send(storage)
        self.sealed = copy.deepcopy(original)
        self.sealed["00.cms"]["grants"]["staging/objects/" + "f" * 64] = {}
        with self.assertRaises(corner.AssetError): self.send(storage)
        self.sealed = copy.deepcopy(original)
        self.sealed["00.cms"]["grants"][first]["acl"] = "public-read"
        with self.assertRaises(corner.AssetError): self.send(storage)
        self.assertFalse(storage.calls)

    def test_exact_conditional_grants_and_full_readbacks_include_generated_json(self):
        self.fixture(); signer = self.seal()
        self.assertEqual(len(signer.calls), 8)
        sizes = {corner.object_key(row): row["size"] for row in self.batches["00"]}
        for action, expires, params in signer.calls:
            self.assertEqual(expires, 900)
            self.assertEqual(params["Bucket"], "caring-vegan")
            self.assertIn(params["Key"], sizes)
            if action == "put_object":
                self.assertEqual(params["IfNoneMatch"], "*")
                self.assertEqual(params["ACL"], "bucket-owner-full-control")
                self.assertEqual(params["ContentLength"], sizes[params["Key"]])
                self.assertEqual(params["ChecksumSHA256"], checksum(params["Key"].split("/")[-1]))
        storage = FakeStorage(); receipt = self.send(storage)
        self.assertTrue(receipt["complete"])
        self.assertEqual(storage.calls, ["PUT", "GET"] * 4)
        self.assertEqual(len(receipt["verifiedObjects"]), 4)
        self.assertTrue(any(row["url"].endswith(".bin") for row in receipt["verifiedObjects"]))
        self.assertNotIn("mock-grant", self.receipt.read_text())
        # A preexisting immutable object still requires a complete GET.
        storage.calls.clear(); self.send(storage)
        self.assertEqual(storage.calls, ["PUT", "GET"] * 4)
        for row in receipt["verifiedObjects"]:
            self.assertEqual(row["expectedBytes"], row["observedBytes"])
            self.assertEqual(row["expectedSha256"], row["observedSha256"])

    def test_file_changed_after_preflight_is_not_sent(self):
        self.fixture(); self.seal()
        def mutate(*args):
            (self.source / self.batches["00"][0]["label"]).write_bytes(b"changed")
            return self.sealed["00.cms"]["grants"]
        storage = FakeStorage()
        with patch.object(corner, "validate_tickets", side_effect=mutate), self.assertRaisesRegex(corner.AssetError, "incomplete"):
            self.send(storage)
        self.assertFalse(storage.calls)
        self.assertFalse(json.loads(self.receipt.read_text())["complete"])

    def test_corrupt_readback_retains_verified_prefix_and_never_marks_complete(self):
        self.fixture(); self.seal()
        storage = FakeStorage(corrupt_get=2)
        with self.assertRaisesRegex(corner.AssetError, "incomplete"): self.send(storage)
        receipt = json.loads(self.receipt.read_text())
        self.assertFalse(receipt["complete"])
        self.assertEqual(len(receipt["verifiedObjects"]), 1)
        self.assertEqual(storage.calls, ["PUT", "GET", "PUT", "GET"])
        self.assertNotIn("mock-grant", self.receipt.read_text())

    def test_transport_failures_do_not_log_signed_urls(self):
        self.fixture(); self.seal()
        with self.assertRaisesRegex(corner.AssetError, "incomplete"): self.send(FakeStorage(fail_get=1))
        text = self.receipt.read_text()
        self.assertNotIn("secret", text); self.assertNotIn("private.example", text)
        self.assertFalse(json.loads(text)["complete"])

    def test_local_commands_never_request_credentials_or_generate_recipient_keys(self):
        self.fixture()
        with patch.object(corner, "load_plan", return_value=(self.plan, self.batches)), \
                patch.object(corner, "storage_client", side_effect=AssertionError("No credentials")), \
                patch.object(corner, "build_opener", side_effect=AssertionError("No network")), redirect_stdout(io.StringIO()):
            corner.main(["plan"])
            corner.main(["validate-local", str(self.source)])
        with patch.dict(corner.os.environ, {"CORNER_HOTEL_RECIPIENT": "%%%"}):
            with self.assertRaises(corner.AssetError): corner.supplied_certificate(self.cert)
        self.assertFalse(self.key.exists())
        self.assertNotIn("make_recipient", Path(corner.__file__).read_text())

    def test_sdk_failure_is_redacted_before_cli_diagnostics(self):
        self.fixture()
        argv = ["issue", "00", str(self.cert), str(self.tickets / "00.cms"),
                "--request-id", self.request_id, "--source-commit", self.commit,
                "--catalog-sha256", self.plan["catalogSha256"]]
        with patch.object(corner, "load_plan", return_value=(self.plan, self.batches)), \
                patch.object(corner, "check_certificate"), \
                patch.object(corner, "storage_client", side_effect=RuntimeError("https://private.example/?credential=do-not-print")):
            with self.assertRaisesRegex(corner.AssetError, "Could not issue encrypted Corner Hotel grants") as raised:
                corner.main(argv)
        self.assertNotIn("credential", str(raised.exception))
        self.assertFalse((self.tickets / "00.cms").exists())

    def test_manual_workflow_requires_destination_approval_and_keeps_original_loft_scope(self):
        workflow = (corner.ROOT / ".github/workflows/corner-hotel-upload.yml").read_text()
        self.assertIn("on:\n  workflow_dispatch:", workflow)
        self.assertNotRegex(workflow, r"(?m)^  (push|pull_request|schedule):")
        self.assertIn("default: false", workflow)
        self.assertEqual(workflow.count("github.event_name == 'workflow_dispatch' && github.ref == 'refs/heads/main' && inputs.destination_approved"), 3)
        self.assertIn('--source-commit "$GITHUB_SHA"', workflow)
        self.assertIn("path: ${{ runner.temp }}/${{ matrix.batch }}.cms", workflow)
        self.assertNotIn("private.pem", workflow)
        self.assertNotIn("corner_hotel_delivery.py send", workflow)
        self.assertNotIn("corner-hotel-private-catalog", workflow)
        original, batches = loft_delivery.load_plan()
        self.assertEqual(original["assetCount"], 14)
        self.assertEqual(original["bytes"], 29_039_800)
        self.assertEqual([len(rows) for rows in batches.values()], [8, 6])
        self.assertNotIn("corner", (corner.ROOT / ".github/workflows/loft-upload.yml").read_text().lower())


if __name__ == "__main__":
    unittest.main()
