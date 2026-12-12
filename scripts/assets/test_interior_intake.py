"""Synthetic-only intake regressions; standard-library suite runs without Blender."""
import contextlib
import importlib.util
import io
import json
from pathlib import Path
import shutil
import stat
import struct
import sys
import tempfile
import unittest
from unittest import mock
import warnings
import zipfile

from interior_intake import Runner, validate_locations
from interior_intake_lib.archive import ArchiveError, extract_archive, sha_file


def glb_bytes(offset=0, bad_normal=False):
    positions = struct.pack('<9f', offset, 0, 0, offset + 1, 0, 0, offset, 1, 0)
    normals = struct.pack('<9f', float('nan') if bad_normal else 0, 0, 1, 0, 0, 1, 0, 0, 1)
    indices = struct.pack('<3H', 0, 1, 2)
    binary = positions + normals + indices
    doc = {'asset': {'version': '2.0'}, 'scene': 0, 'scenes': [{'nodes': [0]}],
           'nodes': [{'mesh': 0, 'name': 'Triangle'}],
           'meshes': [{'primitives': [{'attributes': {'POSITION': 0, 'NORMAL': 1}, 'indices': 2}]}],
           'buffers': [{'byteLength': len(binary)}],
           'bufferViews': [{'buffer': 0, 'byteOffset': 0, 'byteLength': 36, 'target': 34962},
                           {'buffer': 0, 'byteOffset': 36, 'byteLength': 36, 'target': 34962},
                           {'buffer': 0, 'byteOffset': 72, 'byteLength': 6, 'target': 34963}],
           'accessors': [{'bufferView': 0, 'componentType': 5126, 'count': 3, 'type': 'VEC3', 'min': [offset, 0, 0], 'max': [offset+1, 1, 0]},
                         {'bufferView': 1, 'componentType': 5126, 'count': 3, 'type': 'VEC3'},
                         {'bufferView': 2, 'componentType': 5123, 'count': 3, 'type': 'SCALAR', 'min': [0], 'max': [2]}]}
    encoded = json.dumps(doc, separators=(',', ':')).encode()
    encoded += b' ' * (-len(encoded) % 4)
    binary += b'\x00' * (-len(binary) % 4)
    length = 12 + 8 + len(encoded) + 8 + len(binary)
    return struct.pack('<4sII', b'glTF', 2, length) + struct.pack('<I4s', len(encoded), b'JSON') + encoded + struct.pack('<I4s', len(binary), b'BIN\x00') + binary


def make_zip(path, entries):
    with warnings.catch_warnings():
        warnings.simplefilter('ignore', UserWarning)
        with zipfile.ZipFile(path, 'w') as z:
            for name, content in entries:
                z.writestr(name, content)


class IntakeTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)
        self.source, self.output = self.root / 'in', self.root / 'out'
        self.source.mkdir()
        self.calls = {'glb': 0, 'native': 0}

    def tearDown(self):
        self.temp.cleanup()

    def glb_processor(self, source, output):
        self.calls['glb'] += 1
        target = output / 'prepared.glb'
        shutil.copyfile(source, target)
        return {'status': 'prepared_numerically', 'prepared_file': 'prepared.glb', 'prepared_sha256': sha_file(target),
                'semantic_review': 'pending', 'game_ready': False,
                'metrics': {'glb_bytes': source.stat().st_size, 'prepared_glb_bytes': target.stat().st_size, 'saved_bytes': 0}}

    def native_processor(self, source, output, model):
        self.calls['native'] += 1
        (output / 'native-report.json').write_text(json.dumps({'source_sha256': sha_file(source)}))
        return {'status': 'audited_native', 'semantic_review': 'pending', 'game_ready': False}

    def runner(self, **kwargs):
        return Runner(self.source, self.output, reserve_bytes=0, glb_processor=self.glb_processor,
                      native_processor=self.native_processor, processor_version='synthetic-v1', **kwargs)

    def run_quiet(self, runner):
        with contextlib.redirect_stdout(io.StringIO()):
            return runner.run()

    def test_idempotence_and_tampered_artifact_rebuild(self):
        source = self.source / 'studio.glb'; source.write_bytes(glb_bytes())
        before = sha_file(source)
        first = self.run_quiet(self.runner())['assets']['studio']
        prepared = Path(first['prepared_file']); stamp = prepared.stat().st_mtime_ns
        second = self.run_quiet(self.runner())['assets']['studio']
        self.assertEqual(self.calls['glb'], 1)
        self.assertEqual(prepared.stat().st_mtime_ns, stamp)
        self.assertTrue(second['stages']['glb']['cache_hit'])
        prepared.write_bytes(b'corrupt derived artifact')
        third = self.run_quiet(self.runner())['assets']['studio']
        self.assertEqual(self.calls['glb'], 2)
        self.assertFalse(third['stages']['glb']['cache_hit'])
        self.assertEqual(sha_file(source), before)
        self.assertEqual(sha_file(third['prepared_file']), before)

    def test_new_then_changed_native_counterpart_only_invalidates_native(self):
        (self.source / 'studio.glb').write_bytes(glb_bytes())
        first = self.run_quiet(self.runner(native=True))['assets']['studio']
        self.assertEqual(first['status'], 'prepared_awaiting_native')
        native = self.source / 'studio_blender.blend'; native.write_bytes(b'BLENDER-v300one')
        second = self.run_quiet(self.runner(native=True))['assets']['studio']
        self.assertEqual(second['status'], 'prepared_pending_visual_review')
        self.assertNotEqual(first['pair_fingerprint'], second['pair_fingerprint'])
        native.write_bytes(b'BLENDER-v300two')
        third = self.run_quiet(self.runner(native=True))['assets']['studio']
        self.assertNotEqual(second['pair_fingerprint'], third['pair_fingerprint'])
        self.assertEqual(self.calls, {'glb': 1, 'native': 2})
        self.assertTrue(third['stages']['glb']['cache_hit'])
        self.assertEqual(len(third['source_history']), 3)
        self.assertFalse(third['game_ready'])

    def test_native_sidecar_change_invalidates_native(self):
        (self.source / 'studio.glb').write_bytes(glb_bytes())
        archive = self.source / 'studio_blender.zip'
        make_zip(archive, [('room.blend', b'BLENDER-v300'), ('textures/a.png', b'first')])
        first = self.run_quiet(self.runner(native=True))['assets']['studio']
        make_zip(archive, [('room.blend', b'BLENDER-v300'), ('textures/a.png', b'second')])
        second = self.run_quiet(self.runner(native=True))['assets']['studio']
        self.assertNotEqual(first['pair_fingerprint'], second['pair_fingerprint'])
        self.assertEqual(self.calls, {'glb': 1, 'native': 2})

    def test_same_content_retry_dedups_and_different_content_conflicts(self):
        (self.source / 'studio.glb').write_bytes(glb_bytes())
        (self.source / 'studio (1).glb').write_bytes(glb_bytes())
        row = self.run_quiet(self.runner())['assets']['studio']
        self.assertEqual(row['status'], 'prepared_awaiting_native')
        self.assertEqual(len(row['roles']['gltf']['aliases']), 2)
        self.assertEqual(len(row['source_history']), 2)
        (self.source / 'studio (2).glb').write_bytes(glb_bytes(2))
        row = self.run_quiet(self.runner())['assets']['studio']
        self.assertEqual(row['status'], 'review_required')
        self.assertNotIn('prepared_file', row)
        self.assertEqual(self.calls['glb'], 1)

    def test_generic_name_requires_manifest_and_actual_members_validate_hint(self):
        make_zip(self.source / 'gltf.zip', [('untitled.glb', glb_bytes())])
        inventory = self.run_quiet(self.runner())
        self.assertEqual(inventory['unassigned_sources'][0]['status'], 'needs_name')
        self.assertFalse(inventory['assets'])
        manifest = {'files': {'gltf.zip': {'asset': 'named_scene', 'role': 'gltf'}}}
        row = self.run_quiet(self.runner(manifest=manifest))['assets']['named_scene']
        self.assertEqual(row['status'], 'prepared_awaiting_native')
        manifest['files']['gltf.zip']['role'] = 'native'
        row = self.run_quiet(self.runner(manifest=manifest))['assets']['named_scene']
        self.assertEqual(row['status'], 'review_required')

    def test_filter_and_cumulative_inventory_scope(self):
        (self.source / 'alpha.glb').write_bytes(glb_bytes())
        (self.source / 'beta.glb').write_bytes(glb_bytes(1))
        make_zip(self.source / 'unrelated.zip', [('../escape', b'bad')])
        first = self.run_quiet(self.runner(include=['alpha']))
        self.assertEqual(set(first['assets']), {'alpha'})
        second = self.run_quiet(self.runner(include=['beta']))
        self.assertEqual(set(second['assets']), {'alpha', 'beta'})
        self.assertFalse(second['assets']['alpha']['checked_this_run'])
        self.assertTrue(second['assets']['beta']['checked_this_run'])
        self.assertEqual(second['last_run']['processed_assets'], ['beta'])
        self.assertFalse((self.root / 'escape').exists())

    def test_malformed_archive_does_not_block_good_asset_and_recovers(self):
        (self.source / 'good.glb').write_bytes(glb_bytes())
        bad = self.source / 'bad.zip'; bad.write_bytes(b'not an archive')
        first = self.run_quiet(self.runner())
        self.assertEqual(first['assets']['bad']['status'], 'error')
        self.assertEqual(first['assets']['good']['status'], 'prepared_awaiting_native')
        make_zip(bad, [('scene.glb', glb_bytes(2))])
        second = self.run_quiet(self.runner())
        self.assertEqual(second['assets']['bad']['status'], 'prepared_awaiting_native')
        self.assertTrue(second['assets']['good']['stages']['glb']['cache_hit'])

    def test_failed_worker_is_cached_and_explicit_retry_recovers(self):
        (self.source / 'studio.glb').write_bytes(glb_bytes())
        def broken(source, output):
            (output / 'prepared.glb').write_bytes(b'partial')
            raise RuntimeError('synthetic failure')
        runner = self.runner(); runner.glb_processor = broken
        first = self.run_quiet(runner)['assets']['studio']
        self.assertEqual(first['status'], 'error')
        self.assertFalse((Path(first['stages']['glb']['path']) / 'prepared.glb').exists())
        second = self.run_quiet(self.runner())['assets']['studio']
        self.assertEqual(second['status'], 'error')
        self.assertEqual(self.calls['glb'], 0)
        third = self.run_quiet(self.runner(retry_failed=True))['assets']['studio']
        self.assertEqual(third['status'], 'prepared_awaiting_native')
        self.assertEqual(self.calls['glb'], 1)

    def test_tool_and_config_digest_invalidate(self):
        (self.source / 'studio.glb').write_bytes(glb_bytes())
        self.run_quiet(self.runner(tool_digest='version-a'))
        self.run_quiet(self.runner(tool_digest='version-b'))
        self.run_quiet(self.runner(tool_digest='version-b', timeout=123))
        self.assertEqual(self.calls['glb'], 3)

    def test_nested_receipt_named_member_is_hashed(self):
        archive = self.source / 'studio.zip'
        make_zip(archive, [('scene.glb', glb_bytes()), ('receipt.json', b'paid sidecar')])
        row = self.run_quiet(self.runner())['assets']['studio']
        extraction = Path(row['sources'][0]['extraction']['path'])
        (extraction / 'members' / 'receipt.json').write_bytes(b'tampered')
        row = self.run_quiet(self.runner())['assets']['studio']
        self.assertFalse(row['sources'][0]['extraction']['cache_hit'])
        self.assertEqual((extraction / 'members' / 'receipt.json').read_bytes(), b'paid sidecar')

    def test_retained_source_is_copy_and_dedup_not_hardlink(self):
        source = self.source / 'studio.glb'; source.write_bytes(glb_bytes())
        row = self.run_quiet(self.runner())['assets']['studio']
        retained = Path(row['sources'][0]['retained_path'])
        self.assertNotEqual(source.stat().st_ino, retained.stat().st_ino)
        source.write_bytes(glb_bytes(2))
        self.assertEqual(retained.read_bytes(), glb_bytes())

    def test_ambiguous_archive_members_require_review(self):
        make_zip(self.source / 'studio.zip', [('a.glb', glb_bytes()), ('b.glb', glb_bytes())])
        row = self.run_quiet(self.runner())['assets']['studio']
        self.assertEqual(row['status'], 'review_required')
        self.assertEqual(self.calls['glb'], 0)

    def test_source_symlink_and_nonempty_output_rejected(self):
        outside = self.root / 'outside.glb'; outside.write_bytes(glb_bytes())
        (self.source / 'studio.glb').symlink_to(outside)
        row = self.run_quiet(self.runner())['assets']['studio']
        self.assertEqual(row['status'], 'error')
        unknown = self.root / 'unknown'; unknown.mkdir(); (unknown / 'keep.txt').write_text('existing')
        with self.assertRaises(ValueError):
            Runner(self.source, unknown)
        self.assertEqual((unknown / 'keep.txt').read_text(), 'existing')

    def test_extractor_runtime_identity_invalidates_only_extraction(self):
        make_zip(self.source / 'studio.zip', [('scene.glb', glb_bytes())])
        with mock.patch('interior_intake.extractor_identity', return_value={'version': 'first'}):
            first = self.run_quiet(self.runner())['assets']['studio']
        with mock.patch('interior_intake.extractor_identity', return_value={'version': 'second'}):
            second = self.run_quiet(self.runner())['assets']['studio']
        self.assertNotEqual(first['sources'][0]['extraction']['key'], second['sources'][0]['extraction']['key'])
        self.assertFalse(second['sources'][0]['extraction']['cache_hit'])
        self.assertTrue(second['stages']['glb']['cache_hit'])
        self.assertEqual(self.calls['glb'], 1)

    def test_subprocess_failure_preserves_bounded_diagnostic(self):
        runner = self.runner()
        def operation(folder):
            return runner._subprocess([sys.executable, '-c', 'import sys; print("synthetic stderr diagnostic", file=sys.stderr); raise SystemExit(4)'], folder)
        stage = runner._stage('diagnostic_test', {}, {}, operation)
        self.assertEqual(stage['status'], 'error')
        self.assertIn('synthetic stderr diagnostic', (Path(stage['path']) / 'process.log').read_text())
        self.assertLessEqual((Path(stage['path']) / 'process.log').stat().st_size, 65536)

    def test_native_command_disables_autoexec_and_declares_archive_context(self):
        (self.source / 'raw_scene.blend').write_bytes(b'BLENDER-v300')
        make_zip(self.source / 'packaged_blender.zip', [('scene.blend', b'BLENDER-v300')])
        runner = self.runner(native=True, preview=True)
        runner.native_processor = None
        commands = []
        def subprocess_stub(command, folder):
            commands.append(command)
            return {'status': 'audited_native', 'semantic_review': 'pending', 'game_ready': False}
        with mock.patch.object(runner, '_blender_identity', return_value={'path': '/synthetic/blender', 'sha256': 'synthetic', 'version': 'synthetic'}):
            with mock.patch.object(runner, '_subprocess', side_effect=subprocess_stub):
                self.run_quiet(runner)
        self.assertEqual(len(commands), 2)
        for command in commands:
            self.assertIn('--disable-autoexec', command)
            self.assertIn('--factory-startup', command)
            self.assertLess(command.index('--disable-autoexec'), command.index('--python'))
            self.assertIn('--preview', command)
        self.assertEqual(sum('--archived-source' in command for command in commands), 1)

    def test_nested_or_git_output_rejected_and_run_lock_protects(self):
        with self.assertRaises(ValueError):
            validate_locations(self.source, self.source / 'out')
        checkout = self.root / 'repo'; checkout.mkdir(); (checkout / '.git').mkdir()
        with self.assertRaises(ValueError):
            validate_locations(self.source, checkout / 'out')
        runner = self.runner()
        (self.output / '.run-lock').mkdir()
        with self.assertRaises(RuntimeError):
            runner.run()
        (self.output / '.run-lock').rmdir()


class ArchiveTests(unittest.TestCase):
    def check_rejected(self, entries, **limits):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp); archive = root / 'input.zip'; output = root / 'out'; output.mkdir()
            make_zip(archive, entries)
            defaults = {'max_bytes': 1024, 'max_entries': 20, 'reserve_bytes': 0}; defaults.update(limits)
            with self.assertRaises((ArchiveError, zipfile.BadZipFile, OSError)):
                extract_archive(archive, output, **defaults)
            self.assertFalse((root / 'escape').exists())

    def test_traversal_absolute_backslash_and_windows_devices(self):
        for name in ('../escape', '/escape', '..\\escape', 'C:\\escape', 'CON', 'folder/AUX.txt', 'folder/file. '):
            with self.subTest(name=name):
                self.check_rejected([(name, b'bad')])

    def test_case_and_type_collisions_include_implicit_parents(self):
        for entries in ([('Foo/a', b'a'), ('foo/b', b'b')], [('a/b', b'a'), ('A', b'b')],
                        [('a', b'a'), ('a/b', b'b')], [('same', b'a'), ('same', b'b')]):
            with self.subTest(entries=entries):
                self.check_rejected(entries)

    def test_zip_symlink_rejected(self):
        entry = zipfile.ZipInfo('link')
        entry.create_system = 3
        entry.external_attr = (stat.S_IFLNK | 0o777) << 16
        self.check_rejected([(entry, b'../escape')])

    def test_member_and_size_limits(self):
        self.check_rejected([('big', b'12345')], max_bytes=4)
        self.check_rejected([('a', b'a'), ('b', b'b')], max_entries=1)


HAS_NUMERIC = importlib.util.find_spec('numpy') is not None and importlib.util.find_spec('PIL') is not None


@unittest.skipUnless(HAS_NUMERIC, 'Optional real GLB audit requires NumPy and Pillow')
class RealGLBTests(unittest.TestCase):
    def test_valid_triangle_and_invalid_normals_are_not_repaired(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp); source = root / 'in'; source.mkdir()
            good = source / 'good.glb'; good.write_bytes(glb_bytes())
            bad = source / 'bad.glb'; bad.write_bytes(glb_bytes(bad_normal=True)); before = sha_file(bad)
            runner = Runner(source, root / 'out', reserve_bytes=0)
            with contextlib.redirect_stdout(io.StringIO()):
                inventory = runner.run()
            self.assertEqual(inventory['assets']['good']['status'], 'prepared_awaiting_native')
            self.assertEqual(inventory['assets']['bad']['status'], 'review_required')
            self.assertNotIn('prepared_file', inventory['assets']['bad'])
            self.assertEqual(sha_file(bad), before)


if __name__ == '__main__':
    unittest.main()
