import io
import json
from pathlib import Path
import subprocess
import tarfile
import tempfile
import unittest
from unittest.mock import patch

import retain_assets as chunks


CURRENT = "a" * 40
OLD = "b" * 40
ENTRY = "assets/index-12345678.js"
DRIVE = "assets/driveIntoOpenWorld-Dmj2ng2l.js"
SHARED = "assets/shared-A1b2C3d4.js"


def archive(path, commit=OLD, files=None, manifest=None, extra=None, symlink=None):
    entries = {"bundle.json": json.dumps({"environment": "staging", "commit": commit,
                                         **({"frontendAssets": chunks.MANIFEST} if manifest is not None else {})}).encode(),
               "web/index.html": b"old page", **{"web/" + name: data for name, data in (files or {DRIVE: b"old drive"}).items()}, **(extra or {})}
    if manifest is not None:
        entries["web/" + chunks.MANIFEST] = json.dumps(manifest).encode()
    with tarfile.open(path, "w:gz") as out:
        for name, data in entries.items():
            member = tarfile.TarInfo(name)
            member.size = len(data)
            out.addfile(member, io.BytesIO(data))
        if symlink:
            member = tarfile.TarInfo(symlink)
            member.type = tarfile.SYMTYPE
            member.linkname = "/private"
            out.addfile(member)
    return path


def current(root):
    web = root / "web"
    (web / "assets").mkdir(parents=True)
    (web / "index.html").write_bytes(b"new page")
    (web / ENTRY).write_bytes(b"new entry")
    return web, chunks.current_assets(web, CURRENT)


class RetainedChunksTest(unittest.TestCase):
    def test_old_tab_keeps_exact_entry_dependency_css_and_asset_urls_after_current_swap(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            web, manifest = current(root)
            old = {DRIVE: b'import "./shared-A1b2C3d4.js";', SHARED: b"export const version = 'old';",
                   "assets/garage-87654321.css": b".garage { color: red; }", "assets/icon-aBcDeFgH.webp": b"image"}
            previous = archive(root / "old.tar.gz", files=old, extra={"web/images/unversioned.png": b"old image"})
            live = root / "current"
            prior = root / "prior"
            prior.mkdir()
            (prior / "index.html").write_bytes(b"old page")
            live.symlink_to(prior)
            self.assertEqual(chunks.retain(web, manifest, [(OLD, previous)]), [OLD])
            replacement = root / "replacement"
            replacement.symlink_to(web)
            replacement.replace(live)
            self.assertEqual((live / "index.html").read_bytes(), b"new page")
            for name, content in old.items():
                self.assertEqual((live / name).read_bytes(), content)
            self.assertFalse((live / "images/unversioned.png").exists())
            recorded = json.loads((web / chunks.MANIFEST).read_text())
            self.assertEqual(recorded["assets"], manifest["assets"])
            self.assertEqual(recorded["retained_releases"], [OLD])

    def test_only_original_assets_are_inherited_and_release_count_is_bounded(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            web, manifest = current(root)
            releases = []
            for index in range(4):
                commit = str(index + 1) * 40
                name = f"assets/release{index}-12345678.js"
                data = f"original {index}".encode()
                originals = {"schema": 1, "commit": commit, "assets": {name: chunks.record(data)}, "retained_releases": [OLD]}
                releases.append((commit, archive(root / f"{index}.tar.gz", commit=commit,
                    files={name: data, DRIVE: b"inherited old drive"}, manifest=originals)))
            self.assertEqual(len(chunks.retain(web, manifest, releases)), 3)
            self.assertFalse((web / DRIVE).exists(), "an inherited chunk cannot renew its own retention lifetime")
            self.assertFalse((web / "assets/release3-12345678.js").exists())
            self.assertEqual((web / "assets/release0-12345678.js").read_bytes(), b"original 0")

    def test_corrupt_missing_unsafe_and_private_model_archives_are_skipped_without_changing_current_assets(self):
        variants = [{"extra": {"../escape": b"bad"}}, {"symlink": "web/assets/link-12345678.js"},
                    {"extra": {"web/models/private.glb": b"glTF"}},
                    {"extra": {"bundle.json": json.dumps({"environment": "staging", "commit": OLD, "frontendAssets": chunks.MANIFEST}).encode()}},
                    {"manifest": {"schema": 1, "commit": OLD, "assets": {DRIVE: chunks.record(b"tampered")}}}]
        for variant in variants:
            with self.subTest(variant=variant), tempfile.TemporaryDirectory() as temp:
                root = Path(temp)
                web, manifest = current(root)
                bad = archive(root / "bad.tar.gz", **variant)
                broken = root / "broken.tar.gz"
                broken.write_bytes(b"not a gzip archive")
                with patch.object(chunks, "warning") as warn:
                    self.assertEqual(chunks.retain(web, manifest, [(OLD, bad), ("c" * 40, broken), ("d" * 40, root / "missing")]), [])
                self.assertEqual(warn.call_count, 3)
                self.assertEqual((web / ENTRY).read_bytes(), b"new entry")
                self.assertEqual(json.loads((web / chunks.MANIFEST).read_text())["assets"], manifest["assets"])
                self.assertFalse((web / DRIVE).exists())

    def test_immutable_url_collision_fails_before_copying_or_publishing_manifest(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            web, manifest = current(root)
            previous = archive(root / "old.tar.gz", files={DRIVE: b"old drive", ENTRY: b"different bytes"})
            with self.assertRaisesRegex(ValueError, "collision"):
                chunks.retain(web, manifest, [(OLD, previous)])
            self.assertFalse((web / DRIVE).exists())
            self.assertFalse((web / chunks.MANIFEST).exists())
            self.assertEqual((web / ENTRY).read_bytes(), b"new entry")

    def test_byte_budget_skips_a_whole_release_instead_of_partial_dependency_graph(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            web, manifest = current(root)
            previous = archive(root / "old.tar.gz", files={DRIVE: b"1" * 5, SHARED: b"2" * 5})
            with patch.object(chunks, "MAX_ASSET_BYTES", 9), patch.object(chunks, "warning"):
                self.assertEqual(chunks.retain(web, manifest, [(OLD, previous)]), [])
            self.assertFalse((web / DRIVE).exists())
            self.assertFalse((web / SHARED).exists())

    def test_current_asset_validation_is_never_softened_by_optional_history(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            web, _ = current(root)
            (web / "assets/unhashed.js").write_bytes(b"invalid")
            with self.assertRaisesRegex(ValueError, "non-hashed"):
                chunks.current_assets(web, CURRENT)
            (web / "assets/unhashed.js").unlink()
            (web / chunks.MANIFEST).write_text("{}")
            with self.assertRaisesRegex(ValueError, "fresh"):
                chunks.current_assets(web, CURRENT)

    def test_history_timeout_yields_no_releases_but_keeps_fresh_manifest(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            web, manifest = current(root)
            with patch.object(chunks, "gh", side_effect=subprocess.TimeoutExpired("gh", 45)), patch.object(chunks, "warning") as warn:
                self.assertEqual(chunks.retain(web, manifest, chunks.published_archives("Avensky/Avensky", root)), [])
            warn.assert_called_once()
            self.assertEqual(json.loads((web / chunks.MANIFEST).read_text())["assets"], manifest["assets"])

    def test_successful_superseded_runs_do_not_consume_published_history(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            commits = {1: "1" * 40, 2: "2" * 40, 3: "3" * 40, 4: "4" * 40}
            runs = [{"id": run, "head_sha": commit, "head_branch": "main", "status": "completed", "conclusion": "success"}
                    for run, commit in commits.items()]
            downloaded = []

            def gh(*args):
                command = " ".join(args)
                if "workflows/deploy-staging.yml/runs" in command:
                    return json.dumps({"workflow_runs": runs})
                if "/artifacts?" in command:
                    names = ["staging-frontend"]
                    if "/runs/3/" in command:
                        names.append("staging-published")
                    return json.dumps({"artifacts": [{"name": name, "expired": False} for name in names]})
                if "/jobs?" in command:
                    return json.dumps({"jobs": [{"id": 9, "name": "publish-staging", "conclusion": "success"}]})
                if args[:2] == ("run", "view"):
                    if args[2] == "4":
                        raise subprocess.TimeoutExpired("gh", 45)
                    return "Superseded by a newer build" if args[2] == "1" else "publish\tstep\tPublished staging " + commits[2] + "\n"
                if args[:2] == ("run", "download"):
                    run = int(args[2])
                    target = Path(args[args.index("--dir") + 1])
                    target.mkdir(parents=True)
                    if "staging-published" in args:
                        (target / "published.json").write_text(json.dumps({"environment": "staging", "commit": commits[run]}))
                    else:
                        downloaded.append(run)
                        archive(target / "staging.tar.gz", commit=commits[run])
                    return ""
                self.fail(command)

            with patch.object(chunks, "gh", side_effect=gh), patch.object(chunks, "warning"):
                releases = list(chunks.published_archives("Avensky/Avensky", root))
            self.assertEqual(downloaded, [2, 3])
            self.assertEqual([commit for commit, _ in releases], [commits[2], commits[3]])


if __name__ == "__main__":
    unittest.main()
