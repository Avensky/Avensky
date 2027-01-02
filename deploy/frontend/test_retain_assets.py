import io
import json
from pathlib import Path
import subprocess
import tarfile
import tempfile
from threading import Event
import unittest
from unittest.mock import patch

import retain_assets as chunks


CURRENT = "a" * 40
OLD = "b" * 40
ENTRY = "assets/index-12345678.js"
DRIVE = "assets/driveIntoOpenWorld-Dmj2ng2l.js"
SHARED = "assets/shared-A1b2C3d4.js"
SOCIAL = "assets/SocialPanel-BymXoYCJ.js"
FLEET = "assets/FleetVehiclePreview-BbzSkQWT.js"
STYLE = "assets/SocialPanel-Cjy9SYJe.css"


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
    def test_deferred_pages_join_the_bounded_menu_graph(self):
        for page in ("SettingsMenu", "CareerMenu", "MissionsMenu"):
            self.assertTrue(chunks.MENU.fullmatch(f"assets/{page}-AbcD1234.js"))
            self.assertFalse(chunks.MENU.fullmatch(f"assets/{page}.js"))

    def test_menu_imports_survive_a_tight_swap_on_cold_and_warm_plans(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            app = "assets/index-OlderApp.js"
            resident = "assets/resident-OlderApp.js"
            image = "assets/portrait-OlderApp.webp"
            files = {
                app: b'import "./resident-OlderApp.js";' + b" " * 4096,
                resident: b'export const ready = true;',
                SOCIAL: b'import "./shared-A1b2C3d4.js"; throw Error("never execute archived modules");',
                FLEET: b'export * from "/assets/shared-A1b2C3d4.js";',
                SHARED: b'import "./resident-OlderApp.js"; import "./SocialPanel-BymXoYCJ.js";',
                STYLE: b'.portrait{background:url(./portrait-OlderApp.webp)}',
                image: b"old portrait",
                DRIVE: b"unrelated" * 1000,
            }
            html = b'<script crossorigin src="/assets/index-OlderApp.js" type="module"></script>'
            old = archive(root / "past.tar.gz", files=files, extra={"web/index.html": html})
            source = chunks.PublishedArchive(lambda: old, root / "cache.json")
            for case in ("cold", "warm"):
                web, manifest = current(root / case)
                (web / "radio.mp3").write_bytes(b"x" * 18000)
                expected = {SOCIAL, FLEET, SHARED, STYLE, image}
                base, _ = chunks.current_archive_usage(web, [])
                limit = base + len(chunks.inventory_bytes(manifest, [], [OLD])) + sum(len(files[n]) for n in expected)
                with patch.object(chunks, "MAX_ARCHIVE_BYTES", limit):
                    self.assertEqual(chunks.retain(web, manifest, [(OLD, source)]), [])
                saved = json.loads((web / chunks.MANIFEST).read_bytes())
                self.assertEqual(saved["retained_menus"], [OLD])
                self.assertEqual(saved["retained_releases"], [])
                self.assertEqual(saved["assets"], manifest["assets"])
                self.assertEqual(chunks.current_archive_usage(web, [])[0], limit)
                for name in expected:
                    self.assertEqual((web / name).read_bytes(), files[name])
                for name in (DRIVE, app, resident):
                    self.assertFalse((web / name).exists())
                self.assertEqual((web / "index.html").read_bytes(), b"new page")

    def test_menu_imports_must_be_complete_originals_and_fit_as_a_group(self):
        for case in ("bytes", "entries", "unlisted", "malformed"):
            with self.subTest(case=case), tempfile.TemporaryDirectory() as temp:
                root = Path(temp)
                web, manifest = current(root)
                (web / "radio.mp3").write_bytes(b"x" * 8192)
                files = {SOCIAL: b'import "./shared-A1b2C3d4.js";', SHARED: b"export const value = 1;",
                         FLEET: b"export default 2;", DRIVE: b"x" * 4096}
                if case == "malformed":
                    files[SOCIAL] = b"not valid source code"
                original = {name: chunks.record(data) for name, data in files.items()
                            if case != "unlisted" or name != SHARED}
                old = archive(root / "past.tar.gz", files=files,
                    manifest={"schema": 1, "commit": OLD, "assets": original})
                base, _ = chunks.current_archive_usage(web, [])
                limit = base + len(chunks.inventory_bytes(manifest, [], [OLD])) + (40 if case == "bytes" else 2048)
                with patch.object(chunks, "MAX_ENTRIES", 8 if case == "entries" else 100), patch.object(
                        chunks, "MAX_ARCHIVE_BYTES", limit), patch.object(chunks, "warning"):
                    self.assertEqual(chunks.retain(web, manifest, [(OLD, old)]), [])
                self.assertFalse(any((web / name).exists() for name in files))
                self.assertNotIn("retained_menus", json.loads((web / chunks.MANIFEST).read_bytes()))

    def test_protect_several_open_menus_before_expanding_one_release_and_bound_the_window(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            web, manifest = current(root)
            commits = [str(i) * 40 for i in range(1, 5)]
            history = []
            for i, commit in enumerate(commits):
                menu = f"assets/SocialPanel-{i:08}.js"
                files = {menu: b"export default 1;", f"assets/other-{i:08}.js": b" " * 80}
                previous = archive(root / f"{i}.tar.gz", commit=commit, files=files)
                source = chunks.PublishedArchive(lambda p=previous: p, root / f"{i}.json")
                source.remember(commit, {name: chunks.record(data) for name, data in files.items()})
                history.append((commit, source))
            with patch.object(chunks, "MAX_ASSET_BYTES", 131), patch.object(chunks, "MAX_MENU_RELEASES", 3):
                self.assertEqual(chunks.retain(web, manifest, history), commits[:1])
            saved = json.loads((web / chunks.MANIFEST).read_bytes())
            self.assertEqual(saved["retained_menus"], commits[1:3])
            self.assertEqual(saved["retained_releases"], commits[:1])
            for i in range(4):
                self.assertEqual((web / f"assets/SocialPanel-{i:08}.js").exists(), i < 3)
                self.assertEqual((web / f"assets/other-{i:08}.js").exists(), i == 0)

    def test_garage_parent_and_entry_fit_after_the_priority_menus(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            web, manifest = current(root)
            parent = "assets/GameUI-Previous.js"
            files = {parent: b'const menu = () => import("./SocialPanel-BymXoYCJ.js");',
                     SOCIAL: b'export default "old";', FLEET: b"export const preview = true;",
                     DRIVE: b'import "./shared-A1b2C3d4.js";', SHARED: b"export default true;",
                     "assets/WorldBuilder-Previous.js": b" " * 3072}
            old = archive(root / "past.tar.gz", files=files)
            with patch.object(chunks, "MAX_ASSET_BYTES", 2048):
                self.assertEqual(chunks.retain(web, manifest, [(OLD, old)]), [])
            for name in (parent, SOCIAL, FLEET, DRIVE, SHARED):
                self.assertEqual((web / name).read_bytes(), files[name])
            self.assertFalse((web / "assets/WorldBuilder-Previous.js").exists())

    def test_a_rendered_garage_keeps_lazy_actions_when_another_game_ui_or_world_will_not_fit(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            web, manifest = current(root)
            (web / "radio.mp3").write_bytes(b"x" * 16000)
            ui = "assets/GameUI-Previous.js"
            profile = "assets/FleetProfile-Previous.js"
            world = "assets/WorldContents-Previous.js"
            workshop = "assets/HeroWorkshop-Previous.js"
            files = {ui: b'import "./shared-A1b2C3d4.js";' + b" " * 3000,
                     SHARED: b"export default 1;" + b" " * 3000,
                     SOCIAL: b"export default 1;", FLEET: b"export default 2;",
                     DRIVE: b'import "./shared-A1b2C3d4.js";', profile: b'import "./GameUI-Previous.js";',
                     world: b"export default 4;" + b" " * 3000, workshop: b"export default 3;"}
            old = archive(root / "past.tar.gz", files=files)
            base, _ = chunks.current_archive_usage(web, [])
            with patch.object(chunks, "MAX_ARCHIVE_BYTES", base + 1024):
                chunks.retain(web, manifest, [(OLD, old)])
            for name in (SOCIAL, FLEET, DRIVE, profile, workshop):
                self.assertEqual((web / name).read_bytes(), files[name])
            for name in (ui, SHARED, world):
                self.assertFalse((web / name).exists())

    def test_unresolved_optional_route_never_strands_the_other_menus(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            web, manifest = current(root)
            files = {SOCIAL: b"export default 1;", FLEET: b"export default 2;",
                     DRIVE: b'import "./missing-12345678.js";' + b" " * 3000}
            old = archive(root / "past.tar.gz", files=files)
            with patch.object(chunks, "MAX_ASSET_BYTES", 2048), patch.object(chunks, "warning") as warn:
                chunks.retain(web, manifest, [(OLD, old)])
            warn.assert_called_once_with("skipping incomplete actions graph")
            for name in (SOCIAL, FLEET):
                self.assertEqual((web / name).read_bytes(), files[name])
            self.assertFalse((web / DRIVE).exists())

    def test_compact_history_requires_a_published_frontend_and_uses_the_same_reader(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            def gh(*args, timeout=45):
                if args[0] == "api":
                    if "workflows/" in args[1]:
                        return json.dumps({"workflow_runs": [{"id": i, "head_sha": OLD, "head_branch": "main",
                            "status": "completed", "conclusion": "success"} for i in (1, 2)]})
                    names = ["staging-chunks", "staging-published"]
                    if "/runs/2/" in args[1]:
                        names.append("staging-frontend")
                    return json.dumps({"artifacts": [{"name": n} for n in names]})
                self.assertEqual(args[2], "2")
                target = Path(args[args.index("--dir") + 1])
                target.mkdir(parents=True)
                if "staging-published" in args:
                    (target / "published.json").write_text(json.dumps({"environment": "staging", "commit": OLD}))
                else:
                    self.assertIn("staging-chunks", args)
                    archive(target / "staging-chunks.tar.gz", files={SOCIAL: b"export default 1;"})
                return ""
            with patch.object(chunks, "gh", side_effect=gh):
                [(commit, source)] = list(chunks.published_archives("Avensky/Avensky", root))
                self.assertIn(SOCIAL, chunks.read_release(source.download(), commit))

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

    def test_full_bundle_budget_includes_public_files_metadata_and_exact_inventory(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            web, manifest = current(root)
            (web / "radio.mp3").write_bytes(b"x" * 4096)
            metadata = [root / "bundle.json", root / "asset-release.json"]
            for path in metadata:
                path.write_bytes(b"x" * 500)
            smaller = "c" * 40
            inventory = (json.dumps({**manifest, "retained_releases": [smaller]}, sort_keys=True) + "\n").encode()
            base = sum(path.stat().st_size for path in [web / "index.html", web / ENTRY, web / "radio.mp3", *metadata])
            limit = base + len(inventory) + 9
            larger_release = archive(root / "larger.tar.gz", files={DRIVE: b"123456789", SHARED: b"0"})
            fitting_release = archive(root / "smaller.tar.gz", commit=smaller, files={DRIVE: b"123456789"})
            with patch.object(chunks, "MAX_ARCHIVE_BYTES", limit), patch.object(chunks, "warning") as warn:
                self.assertEqual(chunks.retain(web, manifest, [(OLD, larger_release), (smaller, fitting_release)],
                                               include_files=metadata), [smaller])
            warn.assert_called_once()
            self.assertFalse((web / SHARED).exists())
            self.assertEqual((web / chunks.MANIFEST).read_bytes(), inventory)
            final = root / "final.tar.gz"
            with tarfile.open(final, "w:gz") as output:
                output.add(web, arcname="web")
                for path in metadata:
                    output.add(path, arcname=path.name)
            with tarfile.open(final) as source:
                self.assertEqual(sum(member.size for member in source), limit)

    def test_entry_limit_counts_directories_and_metadata_and_only_unique_new_chunks(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            web, manifest = current(root)
            (web / "images/empty").mkdir(parents=True)
            metadata = root / "bundle.json"
            metadata.write_bytes(b"{}")
            # web, index, assets, entry, images, empty, metadata and the new inventory.
            base_entries = 8
            prior = archive(root / "old.tar.gz", files={DRIVE: b"old", SHARED: b"shared"})
            smaller = "c" * 40
            fitting = archive(root / "fit.tar.gz", commit=smaller, files={DRIVE: b"old", ENTRY: b"new entry"})
            with patch.object(chunks, "MAX_ENTRIES", base_entries + 1), patch.object(chunks, "warning") as warn:
                self.assertEqual(chunks.retain(web, manifest, [(OLD, prior), (smaller, fitting)],
                                               include_files=[metadata]), [smaller])
            warn.assert_called_once()
            self.assertFalse((web / SHARED).exists())
            self.assertEqual((web / DRIVE).read_bytes(), b"old")

    def test_oversized_current_build_fails_before_fetching_history(self):
        def unexpected_history():
            self.fail("Mandatory staging bundle must be checked before release history")
            yield

        for limit, value in (("MAX_ARCHIVE_BYTES", 10), ("MAX_ENTRIES", 4)):
            with self.subTest(limit=limit), tempfile.TemporaryDirectory() as temp:
                web, manifest = current(Path(temp))
                with patch.object(chunks, limit, value), self.assertRaisesRegex(ValueError, "before retention"):
                    chunks.retain(web, manifest, unexpected_history())
                self.assertFalse((web / chunks.MANIFEST).exists())

    def test_public_and_metadata_symlinks_are_rejected_before_retention(self):
        for in_web in (True, False):
            with self.subTest(in_web=in_web), tempfile.TemporaryDirectory() as temp:
                root = Path(temp)
                web, manifest = current(root)
                linked = (web if in_web else root) / "alias"
                linked.symlink_to(web / "index.html")
                with self.assertRaisesRegex(ValueError, "regular"):
                    chunks.retain(web, manifest, [], include_files=[] if in_web else [linked])
                self.assertFalse((web / chunks.MANIFEST).exists())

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

    def test_receipts_overlap_but_selection_stays_ordered_and_stops_after_one_batch(self):
        runs = [{"id": i, "head_sha": f"{i:040x}", "head_branch": "main",
                 "status": "completed", "conclusion": "success"} for i in range(1, 10)]
        second_done = Event()
        completed = []

        def gh(*args, timeout=45):
            if args[0] == "api":
                if "workflows/" in args[1]:
                    return json.dumps({"workflow_runs": runs})
                return json.dumps({"artifacts": [{"name": "staging-frontend"}, {"name": "staging-published"}]})
            self.assertIn("staging-published", args, "discovery must never download a bundle")
            run = int(args[2])
            if run == 1:
                self.assertTrue(second_done.wait(5), "receipt requests should overlap")
            target = Path(args[args.index("--dir") + 1])
            target.mkdir()
            (target / "published.json").write_text(json.dumps({"environment": "staging", "commit": f"{run:040x}"}))
            completed.append(run)
            if run == 2:
                second_done.set()
            return ""

        with tempfile.TemporaryDirectory() as temp, patch.object(chunks, "gh", side_effect=gh):
            history = chunks.published_archives("Avensky/Avensky", Path(temp))
            self.assertEqual(next(history)[0], runs[0]["head_sha"])
            self.assertCountEqual(completed, range(1, chunks.HISTORY_WORKERS + 1))
            self.assertEqual(next(history)[0], runs[1]["head_sha"])
            history.close()

    def test_successful_superseded_runs_do_not_consume_published_history(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            commits = {1: "1" * 40, 2: "2" * 40, 3: "3" * 40, 4: "4" * 40}
            runs = [{"id": run, "head_sha": commit, "head_branch": "main", "status": "completed", "conclusion": "success"}
                    for run, commit in commits.items()]
            downloaded = []

            def gh(*args, timeout=45):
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
                self.assertEqual(downloaded, [], "publication discovery should defer bundle downloads")
                for commit, source in releases:
                    self.assertIn(DRIVE, chunks.read_release(source.download(), commit))
                    self.assertTrue(source.download().is_file(), "reuse the job-local archive")
            self.assertEqual(downloaded, [2, 3])
            self.assertEqual([commit for commit, _ in releases], [commits[2], commits[3]])

    def test_warm_plan_skips_identical_and_oversized_archives_but_keeps_older_fit(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            index = root / "indexes"
            index.mkdir()
            commits = [str(i) * 40 for i in range(1, 6)]
            files = [{ENTRY: b"new entry"}, {DRIVE: b"over budget" * 50},
                     {SHARED: b"old"}, {SHARED: b"old"}, {DRIVE: b"never read"}]
            reads = []

            def source(i):
                payload = archive(root / f"{i}.tar.gz", commit=commits[i], files=files[i])
                def download():
                    reads.append(i)
                    return payload
                return commits[i], chunks.PublishedArchive(download, index / f"{i}.json")

            history = [source(i) for i in range(len(files))]
            def snapshot(name):
                web, manifest = current(root / name)
                (web / "current-public.mp4").write_bytes(b"x" * 400)
                with patch.object(chunks, "MAX_ARCHIVE_BYTES", 900), patch.object(chunks, "warning"):
                    self.assertEqual(chunks.retain(web, manifest, history), [commits[i] for i in (0, 2, 3)])
                return {f.relative_to(web): f.read_bytes() for f in web.rglob("*") if f.is_file()}

            cold = snapshot("cold")
            self.assertEqual(reads, [0, 1, 2, 3])
            reads.clear()
            self.assertEqual(snapshot("warm"), cold)
            self.assertEqual(reads, [2], "only the first source of missing bytes needs a download")
            self.assertEqual(cold[Path(SHARED)], b"old")
            self.assertNotIn(Path(DRIVE), cold)

    def test_cached_plan_checks_whole_archive_and_inventory_limits_before_download(self):
        for budget in ("bytes", "entries"):
            with self.subTest(budget=budget), tempfile.TemporaryDirectory() as temp:
                root = Path(temp)
                web, manifest = current(root)
                metadata = root / "bundle.json"
                metadata.write_bytes(b"{}")
                base, entries = chunks.current_archive_usage(web, [metadata])
                index = chunks.PublishedArchive(lambda: self.fail("over budget"), root / "1.json")
                index.remember(OLD, {DRIVE: chunks.record(b"x")})
                limit = (("MAX_ARCHIVE_BYTES", base + len(chunks.inventory_bytes(manifest, [OLD])))
                         if budget == "bytes" else ("MAX_ENTRIES", entries + 1))
                with patch.object(chunks, *limit), patch.object(chunks, "warning"):
                    self.assertEqual(chunks.retain(web, manifest, [(OLD, index)], include_files=[metadata]), [])
                self.assertFalse((web / DRIVE).exists())

    def test_cached_collision_is_confirmed_before_rejecting_even_an_oversized_release(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            web, manifest = current(root)
            content = {ENTRY: b"wrong", DRIVE: b"not enough room"}
            old = archive(root / "old.tar.gz", files=content)
            source = chunks.PublishedArchive(lambda: old, root / "12.json")
            source.remember(OLD, {name: chunks.record(data) for name, data in content.items()})
            with patch.object(chunks, "MAX_ENTRIES", 5), self.assertRaisesRegex(ValueError, "collision"):
                chunks.retain(web, manifest, [(OLD, source)])
            self.assertFalse((web / chunks.MANIFEST).exists())

    def test_missing_or_broken_inventory_falls_back_and_is_repaired(self):
        invalid = [b"broken", b"x" * (chunks.MAX_INVENTORY_BYTES + 1),
                   chunks.inventory_bytes({"schema": 1, "commit": CURRENT, "assets": {ENTRY: chunks.record(b"new entry")}}, [])]
        for name, size, digest in [(ENTRY, True, "a" * 64), (ENTRY, -1, "a" * 64), (ENTRY, 1, "bad"),
                                   ("../untrusted", 1, "a" * 64), (ENTRY, chunks.MAX_ASSET_BYTES + 1, "b" * 64)]:
            invalid.append(chunks.inventory_bytes({"schema": 1, "commit": OLD,
                "assets": {name: {"bytes": size, "sha256": digest}}}, []))
        for i, value in enumerate(invalid):
            with self.subTest(i=i), tempfile.TemporaryDirectory() as temp:
                root = Path(temp)
                web, manifest = current(root)
                old = archive(root / "old.tar.gz")
                index = root / "37.json"
                index.write_bytes(value)
                source = chunks.PublishedArchive(lambda: old, index)
                with patch.object(chunks, "warning") as warn:
                    self.assertEqual(chunks.retain(web, manifest, [(OLD, source)]), [OLD])
                warn.assert_called_once()
                self.assertEqual(source.cached_assets(OLD), {DRIVE: chunks.record(b"old drive")})

    def test_downloaded_bytes_are_checked_against_budget_after_cache_hit(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            web, manifest = current(root)
            old = archive(root / "old.tar.gz", files={DRIVE: b"longer than hint"})
            source = chunks.PublishedArchive(lambda: old, root / "42.json")
            source.remember(OLD, {DRIVE: chunks.record(b"x")})
            with patch.object(chunks, "MAX_ASSET_BYTES", 10), patch.object(chunks, "warning"):
                self.assertEqual(chunks.retain(web, manifest, [(OLD, source)]), [])
            self.assertFalse((web / DRIVE).exists())
            self.assertEqual(source.cached_assets(OLD), {DRIVE: chunks.record(b"longer than hint")})

    def test_receipt_and_exact_artifact_id_are_required_even_on_cache_hits(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            cache = root / "cache"
            cache.mkdir()
            web, manifest = current(root)
            old = chunks.PublishedArchive(None, cache / "artifact-101.json")
            old.remember(OLD, manifest["assets"])
            fetched = []
            def gh(*args, timeout=45):
                if args[0] == "api":
                    if "workflows/" in args[1]:
                        return json.dumps({"workflow_runs": [{"id": i, "head_sha": OLD, "head_branch": "main",
                            "status": "completed", "conclusion": "success"} for i in (1, 2, 3)]})
                    run = int(args[1].split("/runs/")[1].split("/")[0])
                    return json.dumps({"artifacts": [{"name": "staging-frontend", "id": 101 if run < 3 else 102,
                        "expired": run == 2}, {"name": "staging-published"}]})
                target = Path(args[args.index("--dir") + 1])
                target.mkdir(parents=True)
                fetched.append((args[2], args[args.index("--name") + 1]))
                if "staging-published" in args:
                    (target / "published.json").write_text(json.dumps({"environment": "staging",
                        "commit": CURRENT if args[2] == "1" else OLD}))
                else:
                    archive(target / "staging.tar.gz")
                return ""
            with patch.object(chunks, "gh", side_effect=gh), patch.object(chunks, "warning"):
                history = chunks.published_archives("Avensky/Avensky", root, cache)
                self.assertEqual(chunks.retain(web, manifest, history), [OLD])
            self.assertCountEqual(fetched[:-1], [("1", "staging-published"), ("3", "staging-published")])
            self.assertEqual(fetched[-1], ("3", "staging-frontend"))
            self.assertEqual((web / DRIVE).read_bytes(), b"old drive")
            self.assertTrue((cache / "artifact-102.json").exists())

    def test_build_overlaps_cold_history_and_preserves_selection_order(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            web, manifest = current(root)
            warmed, started = Event(), Event()
            cached = chunks.PublishedArchive(lambda: self.fail("warm download"), root / "warm.json")
            cached.remember(OLD, manifest["assets"])
            second = "c" * 40
            payload = archive(root / "cold.tar.gz", commit=second)

            def build():
                started.set()
                self.assertTrue(warmed.wait(5), "expected prefetch during build")
                return 1.0

            def download():
                self.assertTrue(started.wait(5))
                warmed.set()
                return payload

            def releases():
                yield OLD, cached
                yield second, chunks.PublishedArchive(download, root / "cold.json")

            with patch.object(chunks, "build_staging", side_effect=build):
                result = chunks.build_with_history(releases(), CURRENT)
            self.assertTrue((root / "cold.json").exists())
            self.assertFalse((web / DRIVE).exists(), "prefetch must not edit the bundle")
            self.assertEqual(chunks.retain(web, manifest, result), [OLD, second])
            self.assertEqual((web / DRIVE).read_bytes(), b"old drive")

    def test_warm_window_defers_an_older_archive_until_the_planner_needs_it(self):
        for oversized in (False, True):
            with self.subTest(oversized=oversized), tempfile.TemporaryDirectory() as temp:
                root = Path(temp)
                web, manifest = current(root)
                commits = [str(i) * 40 for i in range(1, 5)]
                reads = []
                discovered = Event()

                def releases():
                    for i, commit in enumerate(commits[:3]):
                        cached = chunks.PublishedArchive(lambda: self.fail("warm download"), root / f"{i}.json")
                        assets = {DRIVE: chunks.record(b"x" * 2000)} if oversized and i == 0 else manifest["assets"]
                        cached.remember(commit, assets)
                        yield commit, cached
                    def download():
                        reads.append(commits[3])
                        return archive(root / "old.tar.gz", commit=commits[3])
                    yield commits[3], chunks.PublishedArchive(download, root / "older.json")
                    discovered.set()

                def build():
                    self.assertTrue(discovered.wait(5))
                    return 1.0

                with patch.object(chunks, "build_staging", side_effect=build), patch.object(
                        chunks.ThreadPoolExecutor, "submit", autospec=True, side_effect=chunks.ThreadPoolExecutor.submit) as submit:
                    result = chunks.build_with_history(releases(), CURRENT)
                self.assertEqual(submit.call_count, 1, "only the required build should have been scheduled")
                self.assertEqual(reads, [])
                with patch.object(chunks, "MAX_ARCHIVE_BYTES", 1000), patch.object(chunks, "warning"):
                    self.assertEqual(chunks.retain(web, manifest, result), commits[1:] if oversized else commits[:3])
                self.assertEqual(reads, commits[3:] if oversized else [])

    def test_build_failure_is_fatal_and_history_credentials_do_not_reach_vite(self):
        env = {"GH_TOKEN": "private", "GITHUB_TOKEN": "private", "VITE_DEPLOY_ENV": "staging"}
        with patch.dict(chunks.os.environ, env), patch.object(chunks.subprocess, "run",
                side_effect=subprocess.CalledProcessError(1, "bash")) as command:
            with self.assertRaises(subprocess.CalledProcessError):
                chunks.build_with_history([], CURRENT)
        child = command.call_args.kwargs["env"]
        self.assertNotIn("GH_TOKEN", child)
        self.assertNotIn("GITHUB_TOKEN", child)
        self.assertEqual(child["VITE_DEPLOY_ENV"], "staging")
        self.assertTrue(command.call_args.kwargs["check"])

    def test_corrupt_speculative_archives_are_optional(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            web, manifest = current(root)
            source = chunks.PublishedArchive(lambda: root / "bad.tar.gz", root / "bad.json")
            for error in (RecursionError(), chunks.zlib.error()):
                with patch.object(chunks, "read_release", side_effect=error), patch.object(chunks, "warning"):
                    self.assertFalse(chunks.warm_inventory(OLD, source))
                    self.assertFalse(source.index.exists())
            with patch.object(chunks, "read_release", side_effect=RecursionError()), patch.object(chunks, "warning"):
                self.assertEqual(chunks.retain(web, manifest, [(OLD, source)]), [])
            self.assertTrue((web / chunks.MANIFEST).is_file())

    def test_history_request_cannot_outlast_the_remaining_budget(self):
        with patch.object(chunks.time, "monotonic", side_effect=[0, 178]), patch.object(
                chunks, "gh", return_value='{"workflow_runs": []}') as gh:
            self.assertEqual(list(chunks.published_archives("Avensky/Avensky", Path("."))), [])
        self.assertEqual(gh.call_args.kwargs["timeout"], 2)

    def test_cache_keeps_room_for_the_new_upload(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            for i in range(1, 24):
                (root / f"artifact-{i}.json").touch()
            (root / "1.json").touch()
            chunks.prune_indexes(root)
            self.assertTrue((root / "1.json").exists())
            self.assertEqual({int(f.stem[9:]) for f in root.glob("artifact-*")}, set(range(5, 24)))

    def test_pruning_keeps_verified_workflow_order_even_when_artifact_ids_go_backwards(self):
        with tempfile.TemporaryDirectory() as temp, patch.object(chunks, "MAX_RUNS", 4):
            root = Path(temp)
            cache = root / "cache"
            cache.mkdir()
            artifacts = {1: 51, 2: 23, 3: 17, 4: 88}
            for artifact in [*artifacts.values(), 99]:  # 99 was never published
                (cache / f"artifact-{artifact}.json").touch()

            def gh(*args, timeout=45):
                if args[0] == "api":
                    if "workflows/" in args[1]:
                        return json.dumps({"workflow_runs": [{"id": i, "head_sha": f"{i:040x}", "head_branch": "main",
                            "status": "completed", "conclusion": "success"} for i in artifacts]})
                    run = int(args[1].split("/runs/")[1].split("/")[0])
                    return json.dumps({"artifacts": [{"name": "staging-frontend", "id": artifacts[run]},
                                                       {"name": "staging-published"}]})
                target = Path(args[args.index("--dir") + 1])
                target.mkdir()
                (target / "published.json").write_text(json.dumps({"environment": "staging", "commit": f"{int(args[2]):040x}"}))
                return ""

            published = []
            with patch.object(chunks, "gh", side_effect=gh):
                list(chunks.published_archives("Avensky/Avensky", root, cache, published_indexes=published))
            chunks.prune_indexes(cache, published)
            self.assertEqual({int(f.stem[9:]) for f in cache.glob("artifact-*")}, {51, 23, 17})


if __name__ == "__main__":
    unittest.main()
