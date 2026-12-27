import io
import json
from pathlib import Path
import sys
import subprocess
import tarfile
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import patch

if sys.platform == "win32":
    # Windows validates the archive and gates. Linux CI also tests the flock.
    sys.modules["fcntl"] = SimpleNamespace(flock=lambda *_: None, LOCK_EX=2)

import publish


COMMIT = "a" * 40
ASSETS = "b" * 64


def bundle(env, **extra):
    return json.dumps({"commit": COMMIT, "environment": env, **extra}).encode()


def tar_bytes(files, symlink=None):
    archive = io.BytesIO()
    with tarfile.open(fileobj=archive, mode="w:gz") as writer:
        for name, content in files.items():
            entry = tarfile.TarInfo(name)
            entry.size = len(content)
            writer.addfile(entry, io.BytesIO(content))
        if symlink:
            entry = tarfile.TarInfo(symlink)
            entry.type = tarfile.SYMTYPE
            entry.linkname = "/private"
            writer.addfile(entry)
    return archive.getvalue()


class ReleaseTest(unittest.TestCase):
    def test_bad_archive_never_escapes_or_enters_web(self):
        for body in (
            tar_bytes({"../secret": b"bad"}),
            tar_bytes({"web/../secret": b"bad"}),
            tar_bytes({"web/model.glb": b"glTF"}),
            tar_bytes({"web/.asset-release/private.json": b"secret"}),
            tar_bytes({"web/index.html": b"ok"}, symlink="web/escape"),
        ):
            with self.subTest(length=len(body)), tempfile.TemporaryDirectory() as temp:
                with self.assertRaises(ValueError):
                    publish.unpack(io.BytesIO(body), Path(temp), staging=True)

    def test_staging_requires_the_verified_id_and_working_range(self):
        with tempfile.TemporaryDirectory() as temp:
            verified = Path(temp) / "verified.json"
            verified.write_bytes(json.dumps({"release": {"id": ASSETS}}).encode())
            with patch.object(publish, "urlopen") as open_url:
                open_url.return_value.__enter__.return_value.status = 206
                open_url.return_value.__enter__.return_value.read.return_value = b"glTF"
                publish.check_staging_assets(verified, ASSETS)
                self.assertEqual(open_url.call_args.args[0].get_header("Range"), "bytes=0-3")
                with self.assertRaises(ValueError):
                    publish.check_staging_assets(verified, "c" * 64)

    def test_operator_installed_release_by_id_without_ssh_config_change(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            legacy = root / "verified-staging.json"
            legacy.write_text(json.dumps({"release": {"id": ASSETS}}))
            current = "c" * 64
            candidate = root / ("verified-" + current + ".json")
            candidate.write_text(json.dumps({"release": {"id": current}}))
            with patch.object(publish, "urlopen") as open_url:
                open_url.return_value.__enter__.return_value.status = 206
                open_url.return_value.__enter__.return_value.read.return_value = b"glTF"
                publish.check_staging_assets(legacy, current)
                self.assertIn(current, open_url.call_args.args[0].full_url)
            candidate.unlink()
            candidate.write_text(json.dumps({"release": {"id": ASSETS}}))
            with self.assertRaisesRegex(ValueError, "different verified"):
                publish.check_staging_assets(legacy, current)
            candidate.unlink()
            candidate.symlink_to(legacy)
            with self.assertRaisesRegex(ValueError, "different verified"):
                publish.check_staging_assets(legacy, current)

    def test_gateway_manifest_directory_is_trusted_when_receiver_uses_legacy_path(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            assets = root / "gateway"
            assets.mkdir()
            legacy = root / "legacy" / "verified-staging.json"
            legacy.parent.mkdir()
            legacy.write_text(json.dumps({"release": {"id": ASSETS}}))
            new_id = "c" * 64
            candidate = assets / ("verified-" + new_id + ".json")
            candidate.write_text(json.dumps({"release": {"id": new_id}}))
            with (patch.object(publish, "STAGING_VERIFIED_ASSET_ROOT", assets),
                  patch.object(publish, "urlopen") as open_url):
                open_url.return_value.__enter__.return_value.status = 206
                open_url.return_value.__enter__.return_value.read.return_value = b"glTF"
                publish.check_staging_assets(legacy, new_id)
                self.assertIn(new_id, open_url.call_args.args[0].full_url)
            candidate.unlink()
            candidate.symlink_to(legacy)
            with patch.object(publish, "STAGING_VERIFIED_ASSET_ROOT", assets):
                with self.assertRaisesRegex(ValueError, "different verified"):
                    publish.check_staging_assets(legacy, new_id)

    def test_staging_deploy_skips_s3_release_approval(self):
        with tempfile.TemporaryDirectory() as temp:
            path = Path(temp)
            data = tar_bytes({
                "bundle.json": bundle("staging", assetRelease=ASSETS),
                "web/index.html": b"staging",
                "asset-release.json": json.dumps({"id": ASSETS, "assets": {}}).encode(),
            })
            with (
                patch.object(publish.sys, "stdin", SimpleNamespace(buffer=io.BytesIO(data))),
                patch.object(publish, "check_staging_assets", side_effect=AssertionError("Unexpected release gate")),
                patch.object(publish, "probe_staging_entry_models") as probe,
                patch.object(publish.subprocess, "run") as action,
            ):
                publish.publish(SimpleNamespace(environment="staging", root=path,
                                verified_manifest=path / "verified"), COMMIT)
            action.assert_not_called()
            probe.assert_called_once_with(ASSETS)
            self.assertEqual((path / "current/index.html").read_bytes(), b"staging")
            self.assertTrue((path / "releases" / COMMIT / "asset-release.json").is_file())

    def test_asset_release_manifest_mismatch_never_installs_or_switches(self):
        with tempfile.TemporaryDirectory() as temp:
            path = Path(temp)
            data = tar_bytes({
                "bundle.json": bundle("staging", assetRelease=ASSETS),
                "web/index.html": b"staging",
                "asset-release.json": json.dumps({"id": "c" * 64}).encode(),
            })
            with (
                patch.object(publish.sys, "stdin", SimpleNamespace(buffer=io.BytesIO(data))),
                patch.object(publish, "check_staging_assets"),
                patch.object(publish.subprocess, "run") as action,
            ):
                with self.assertRaisesRegex(ValueError, "disagrees"):
                    publish.publish(SimpleNamespace(environment="staging", root=path,
                                    verified_manifest=path / "verified"), COMMIT)
            action.assert_not_called()
            self.assertFalse((path / "current").exists())

    def test_game_failure_keeps_previous_frontend_and_no_receipt(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            old = root / "old"
            old.mkdir()
            (root / "current").symlink_to(old)
            data = tar_bytes({"bundle.json": bundle("staging", assetRelease=ASSETS), "web/index.html": b"stage", "asset-release.json": json.dumps({"id": ASSETS}).encode()})
            args = SimpleNamespace(environment="staging", root=root, verified_manifest=root / "verified")
            with (
                patch.object(publish.sys, "stdin", SimpleNamespace(buffer=io.BytesIO(data))),
                patch.object(publish, "check_staging_assets"),
                patch.object(publish, "probe_staging_entry_models"),
                patch.object(publish.subprocess, "run", side_effect=subprocess.CalledProcessError(1, "game")) as game,
            ):
                with self.assertRaises(subprocess.CalledProcessError):
                    publish.publish(args, COMMIT, deploy_game=True)
                self.assertEqual(game.call_args.args[0][-1], COMMIT)
            self.assertEqual((root / "current").resolve(), old)
            self.assertFalse((root / "releases" / COMMIT / "staged").exists())
            args.environment = "production"
            with self.assertRaisesRegex(ValueError, "staging-only"):
                publish.publish(args, COMMIT, deploy_game=True)

    @unittest.skipIf(sys.platform == "win32", "Activation is installed on Ubuntu")
    def test_staging_switch_and_live_promotion_require_matching_artifacts(self):
        with tempfile.TemporaryDirectory() as temp:
            path = Path(temp)
            stage, production, approved = (path / name for name in ("stage", "production", "approved"))
            for root in (stage, production, approved):
                root.mkdir()
            data = tar_bytes({"bundle.json": bundle("staging", assetRelease=ASSETS), "web/index.html": b"stage", "asset-release.json": json.dumps({"id": ASSETS}).encode()})
            bad = tar_bytes({"bundle.json": bundle("staging", assetRelease=ASSETS),
                             "web/index.html": b"stage", "asset-release.json": json.dumps({"id": "c" * 64}).encode()})
            with patch.object(publish.sys, "stdin", SimpleNamespace(buffer=io.BytesIO(bad))):
                with self.assertRaisesRegex(ValueError, "disagrees"):
                    publish.publish(SimpleNamespace(environment="staging", root=stage, verified_manifest=path / "verified"), COMMIT)
            self.assertFalse((stage / "current").exists())
            with (
                patch.object(publish.sys, "stdin", SimpleNamespace(buffer=io.BytesIO(data))),
                patch.object(publish, "check_staging_assets"),
                patch.object(publish, "probe_staging_entry_models"),
            ):
                publish.publish(SimpleNamespace(environment="staging", root=stage, verified_manifest=path / "verified"), COMMIT)
            self.assertEqual((stage / "current/index.html").read_bytes(), b"stage")

            args = SimpleNamespace(environment="production", root=production, staging_root=stage, approved_root=approved)
            with self.assertRaises(FileNotFoundError):
                publish.publish(args, COMMIT)
            (approved / (COMMIT + ".tar.gz")).write_bytes(tar_bytes({
                "bundle.json": bundle("production", licenseReview="production review record"), "web/index.html": b"live",
            }))
            publish.publish(args, COMMIT)
            self.assertEqual((production / "current/index.html").read_bytes(), b"live")
            self.assertEqual((stage / "current/index.html").read_bytes(), b"stage")

    def test_missing_gate_models_keep_previous_staging_frontend_and_game(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            old = root / "old"
            old.mkdir()
            (root / "current").symlink_to(old, target_is_directory=True)
            data = tar_bytes({"bundle.json": bundle("staging", assetRelease=ASSETS), "web/index.html": b"stage",
                              "asset-release.json": json.dumps({"id": ASSETS}).encode()})
            args = SimpleNamespace(environment="staging", root=root)
            with (
                patch.object(publish.sys, "stdin", SimpleNamespace(buffer=io.BytesIO(data))),
                patch.object(publish, "urlopen", side_effect=publish.URLError("404 release not loaded")) as fetch,
                patch.object(publish.subprocess, "run") as game,
            ):
                with self.assertRaisesRegex(ValueError, "/models/world/garage_special.glb"):
                    publish.publish(args, COMMIT, deploy_game=True)
                self.assertIn(ASSETS, fetch.call_args.args[0].full_url)
                game.assert_not_called()
            self.assertEqual((root / "current").resolve(), old)
            self.assertFalse((root / "releases" / COMMIT / "staged").exists())

    def test_retention_tracks_success_order_preserves_receipts_and_restores_retired_web(self):
        with tempfile.TemporaryDirectory() as temp, patch.object(publish, "probe_staging_entry_models"):
            root = Path(temp)
            args = SimpleNamespace(environment="staging", root=root)
            releases = root / "releases"

            def stage(letter, order):
                sha = letter * 40
                archive = tar_bytes({
                    "bundle.json": json.dumps(dict(commit=sha, environment="staging", assetRelease=ASSETS)).encode(),
                    "asset-release.json": json.dumps({"id": ASSETS}).encode(),
                    "web/index.html": letter.encode(),
                })
                with patch.object(publish.sys, "stdin", SimpleNamespace(buffer=io.BytesIO(archive))):
                    publish.publish(args, sha)
                publish.os.utime(releases / sha / "staged", (order, order))

            stage("f", 1)
            stage("b", 2)
            stage("a", 3)
            failed = releases / ("d" * 40) / "web"
            failed.mkdir(parents=True)
            (failed / "index.html").write_text("failed")
            (releases / ("e" * 40)).symlink_to(failed.parent, target_is_directory=True)
            stage("c", 4)
            self.assertFalse((releases / ("f" * 40) / "web").exists())
            for name in ("staged", "asset-release.json", "bundle.json"):
                self.assertTrue((releases / ("f" * 40) / name).is_file())
            stage("f", 5)
            self.assertEqual((root / "current/index.html").read_bytes(), b"f")
            self.assertTrue((failed / "index.html").is_file())
            self.assertFalse((releases / ("b" * 40) / "web").exists())
            for letter in "acf":
                self.assertTrue((releases / (letter * 40) / "web/index.html").is_file())
            with self.assertRaises(ValueError):
                publish.retain_staging_web(root, "c" * 40)

    def test_failed_game_payload_clears_on_next_success_and_can_be_retried(self):
        with tempfile.TemporaryDirectory() as temp, patch.object(publish, "probe_staging_entry_models"):
            root = Path(temp).resolve()
            args = SimpleNamespace(environment="staging", root=root)

            def deploy(letter, fail=False):
                sha = letter * 40
                archive = tar_bytes({
                    "bundle.json": json.dumps(dict(commit=sha, environment="staging", assetRelease=ASSETS)).encode(),
                    "asset-release.json": json.dumps({"id": ASSETS}).encode(),
                    "web/index.html": letter.encode(),
                })
                with patch.object(publish.sys, "stdin", SimpleNamespace(buffer=io.BytesIO(archive))):
                    if fail:
                        with patch.object(publish.subprocess, "run", side_effect=subprocess.CalledProcessError(1, "game")):
                            with self.assertRaises(subprocess.CalledProcessError):
                                publish.publish(args, sha, deploy_game=True)
                    else:
                        publish.publish(args, sha)
                return root / "releases" / sha

            backup1, backup2 = deploy("a"), deploy("b")
            failed = deploy("c", fail=True)
            self.assertTrue((failed / "web/index.html").is_file())
            self.assertFalse((failed / "staged").exists())
            self.assertEqual((root / "current/index.html").read_bytes(), b"b")
            with patch("sys.stdout", new_callable=io.StringIO) as output:
                active = deploy("d")
            self.assertIn("retired=0 unpublished=1 skipped=0", output.getvalue())
            self.assertFalse((failed / "web").exists())
            for name in ("asset-release.json", "bundle.json"):
                self.assertTrue((failed / name).is_file())
            for site in (backup1, backup2, active):
                self.assertTrue((site / "web/index.html").is_file())
            deploy("c")
            self.assertEqual((root / "current/index.html").read_bytes(), b"c")

    def test_retention_only_rotates_verified_staging_web(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp).resolve()
            releases = root / "releases"
            def build(number):
                sha = f"{number:040x}"
                directory = releases / sha
                web = directory / "web"
                web.mkdir(parents=True)
                (web / "index.html").write_bytes(b"frontend")
                (directory / "staged").write_text(sha)
                publish.os.utime(directory / "staged", (number, number))
                (directory / "bundle.json").write_text(json.dumps(
                    dict(commit=sha, environment="staging", assetRelease=ASSETS)))
                (directory / "asset-release.json").write_text(json.dumps({"id": ASSETS}))
                return web

            # The active release is pinned even if its receipt is the oldest.
            active = build(1)
            (root / "current").symlink_to(active, target_is_directory=True)
            old = build(2)
            protected = []
            for i, name in enumerate(("career.sqlite3", "social.db-wal", "progress.sav", "state.save",
                                      "saves/player.json", "players/world.json", "account.bak"), 3):
                save = build(i) / name
                save.parent.mkdir(exist_ok=True)
                save.write_bytes(b"progress")
                protected.append(save)
            payload = build(17) / "player-saves.json"
            payload.write_bytes(b"progress")
            protected.append(payload)
            broken = build(10)
            (broken.parent / "bundle.json").write_text("{")
            mismatched = build(11)
            (mismatched.parent / "asset-release.json").write_text('{"id":"no-match"}')
            linked = build(12)
            (root / "operator-rollback").symlink_to(linked, target_is_directory=True)
            live = build(13)
            (live.parent / "bundle.json").write_text(json.dumps(
                dict(commit=live.parent.name, environment="production", assetRelease=ASSETS)))
            other = root / "player-data"
            other.mkdir()
            database = other / "social.sqlite3"
            database.write_bytes(b"progress")
            linked_tree = build(14)
            (linked_tree / "custom").symlink_to(other, target_is_directory=True)
            snapshot = old.parent / "snapshot"
            snapshot.write_bytes(b"progress")
            # Missing receipts cannot override the safety checks. A present
            # but mismatched receipt is never treated as an abandoned install.
            for web in (broken, mismatched, linked, live, linked_tree, payload.parent):
                (web.parent / "staged").unlink()
            wrong_receipt = build(15)
            (wrong_receipt.parent / "staged").write_text("different")
            abandoned = build(16)
            (abandoned.parent / "staged").unlink()
            first, second = build(18), build(19)
            with patch("sys.stdout", new_callable=io.StringIO) as output:
                publish.retain_staging_web(root, active.parent.name)
                publish.retain_staging_web(root, active.parent.name)
            self.assertIn(f"backups={second.parent.name},{first.parent.name} retired=1", output.getvalue())
            self.assertIn("retired=0", output.getvalue())
            self.assertFalse(old.exists())
            self.assertFalse(abandoned.exists())
            self.assertTrue((wrong_receipt / "index.html").is_file())
            for path in [database, snapshot, *protected]:
                self.assertEqual(path.read_bytes(), b"progress")
            for web in (active, first, second, broken, mismatched, linked, live, linked_tree):
                self.assertEqual((web / "index.html").read_bytes(), b"frontend")
            (active.parent / "staged").unlink()
            with self.assertRaisesRegex(ValueError, "active staging"):
                publish.retain_staging_web(root, active.parent.name)

    @unittest.skipUnless(sys.platform.startswith("linux"), "Vultr mount inventory")
    def test_same_device_mount_inside_staging_release_protects_the_whole_tree(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            release = root / "releases" / COMMIT
            release.mkdir(parents=True)
            mount = str(release / "web" / "player data").replace(" ", r"\040")
            info = f"77 43 8:1 /other {mount} rw - ext4 /dev/sda1 rw\n"
            with patch("builtins.open", return_value=io.StringIO(info)):
                self.assertIn(release, publish.protected_staging_releases(root))

if __name__ == "__main__":
    unittest.main()
