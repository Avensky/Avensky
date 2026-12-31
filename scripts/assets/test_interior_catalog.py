"""Synthetic catalog/collider/promotion regressions; no purchased assets required."""
import copy
import hashlib
import json
from pathlib import Path
import struct
import tempfile
import unittest

from interior_catalog import (CatalogError, build_payload, cuboid, digest, encoded,
                              generate, promotion_errors, validate_census)


A, B, C, M = (letter * 64 for letter in 'abcd')


def fixture(directory):
    model = directory / 'synthetic-model.bin'
    model.write_bytes(b'synthetic fixture only')
    locator = {'kind': 'file', 'path': str(model), 'bytes': model.stat().st_size}
    return {
        'schema_version': 1, 'inventory_finalized': True,
        'summary': {'interior_source_scenes': 1, 'source_nodes': 2,
                    'renderable_mesh_node_candidates': 1, 'source_material_records': 1,
                    'standalone_donor_exports': 1},
        'interior_scenes': [{'asset_id': 'demo.room', 'source_scene': 'room',
                             'source_sha256': A, 'prepared_sha256': B,
                             'prepared_model_locator': locator}],
        'source_nodes': [
            {'id': 'part', 'versioned_id': f'source-node:{A}:0', 'source_asset_id': 'demo.room',
             'source_identity_sha256': A, 'source_scene': 'room', 'source_scene_prepared_sha256': B,
             'node_index': 0, 'kind': 'source_mesh_candidate', 'mesh_index': 0, 'triangles': 12,
             'node_name': 'Synthetic cube'},
            {'id': 'empty', 'versioned_id': f'source-node:{A}:1', 'source_asset_id': 'demo.room',
             'source_identity_sha256': A, 'source_scene': 'room', 'source_scene_prepared_sha256': B,
             'node_index': 1, 'kind': 'non_rendering_node', 'mesh_index': None, 'triangles': 0}],
        'source_materials': [{'id': 'material', 'versioned_id': f'source-material:{A}:0',
                              'source_asset_id': 'demo.room', 'source_identity_sha256': A,
                              'source_scene': 'room', 'material_index': 0, 'fingerprint_sha256': M,
                              'source_name': 'Synthetic color'}],
        'standalone_donors': [{'id': 'synthetic-box', 'versioned_id': 'interior-donor:' + C,
                               'sourceAsset': 'room', 'sha256': C, 'role': 'Synthetic box',
                               'model_locator': locator, 'dimensionsGltfXYZ': [2, 4, 6],
                               'centeredBoundsGltfYUp': [[-1, 0, -3], [1, 4, 3]],
                               'colliderProposal': {'shape': 'box', 'center': [0, 2, 0],
                                                    'halfExtents': [1, 2, 3]},
                               'unitCalibration': 'provisional', 'units': 'provisional metres'}]}


def review(record, context='world-builder'):
    collision = {'policy': record['collision_policy'], 'policy_approved': True,
                 'source_revision_sha256': record['revision_sha256'], 'generated': True,
                 'cooked': True, 'shape_approved': True, 'runtime_verified': True,
                 'host_required': True, 'reason': 'Explicit reviewed decoration policy'}
    binding = {'installed': True, 'tested': True, 'revision_sha256': record['revision_sha256'],
               'host_collision_verified': True}
    if 'collision_candidate' in record:
        collision['sha256'] = record['collision_candidate']['sha256']
        binding['collider_sha256'] = collision['sha256']
    return {'asset_id': record['id'], 'revision_sha256': record['revision_sha256'],
            'source_sha256': record['source_sha256'], 'semantic_review': {'approved': True},
            'visual_review': {'approved': True}, 'scale_review': {'approved': True, 'units': 'metres'},
            'surface_review': {'approved': True, 'uv_repeat_approved': True, 'physical_geometry_unchanged': True},
            'delivery': {'verified': True, 'sha256': record['revision_sha256']},
            'collision': collision, 'context_bindings': {context: binding}}


class CatalogTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)
        self.census = fixture(self.root)

    def tearDown(self):
        self.temp.cleanup()

    def records(self):
        files, coverage = build_payload(self.census, A)
        return json.loads(files['catalog.json'])['records'], files, coverage

    def test_complete_catalog_excludes_empty_and_preserves_unreviewed_material(self):
        records, files, coverage = self.records()
        self.assertEqual(coverage['catalog_records'], 4)
        self.assertEqual(coverage['excluded_non_rendering_nodes'], 1)
        self.assertEqual(coverage['collider_artifacts_generated'], 1)
        self.assertEqual(coverage['runtime_ready_items'], 0)
        material = next(r for r in records if r['kind'] == 'source_material')
        self.assertEqual(material['collision_policy'], 'inherit-host')
        self.assertEqual(material['classification'], 'unclassified_source_material')
        self.assertTrue(material['host_collider_required'])
        self.assertNotIn('collision_candidate', material)
        self.assertTrue(all(not r['runtime_ready'] for r in records))

    def test_generated_mesh_decodes_to_expected_closed_volume_and_outward_faces(self):
        records, files, _ = self.records()
        candidate = next(r for r in records if r['kind'] == 'standalone_donor')['collision_candidate']
        data = files[candidate['path']]
        self.assertEqual(digest(data), candidate['sha256'])
        magic, version, total, json_length = struct.unpack('<4sIII', data[:16])
        self.assertEqual((magic, version, total), (b'glTF', 2, len(data)))
        doc = json.loads(data[20:20 + json_length])
        binary = data[28 + json_length:]
        points = [struct.unpack_from('<3f', binary, i * 12) for i in range(8)]
        indices = struct.unpack_from('<36H', binary, 96)
        self.assertEqual([min(p[a] for p in points) for a in range(3)], [-1, 0, -3])
        self.assertEqual([max(p[a] for p in points) for a in range(3)], [1, 4, 3])
        for i in range(0, 36, 3):
            a, b, c = [points[j] for j in indices[i:i + 3]]
            u, v = [b[k] - a[k] for k in range(3)], [c[k] - a[k] for k in range(3)]
            normal = [u[1]*v[2]-u[2]*v[1], u[2]*v[0]-u[0]*v[2], u[0]*v[1]-u[1]*v[0]]
            outward = [(a[k]+b[k]+c[k])/3 - [0, 2, 0][k] for k in range(3)]
            self.assertGreater(sum(normal[k]*outward[k] for k in range(3)), 0)
        self.assertFalse(doc['nodes'][0]['extras']['simulationEnabled'])
        self.assertFalse(candidate['cooked'])

    def test_invalid_nan_negative_and_mismatched_bounds_fail_before_writes(self):
        for value in [float('nan'), float('inf'), -1, 0]:
            with self.subTest(value=value):
                broken = copy.deepcopy(self.census)
                broken['standalone_donors'][0]['colliderProposal']['halfExtents'][0] = value
                with self.assertRaises(CatalogError):
                    build_payload(broken, A)
        broken = copy.deepcopy(self.census)
        broken['standalone_donors'][0]['centeredBoundsGltfYUp'][1][0] = 9
        with self.assertRaisesRegex(CatalogError, 'does not match'):
            build_payload(broken, A)

    def test_finalized_revision_duplicate_and_count_contracts(self):
        for mutator in [lambda c: c.update(inventory_finalized=False),
                        lambda c: c['source_nodes'][0].update(source_identity_sha256=B),
                        lambda c: c['source_nodes'][0].update(source_scene_prepared_sha256=A),
                        lambda c: c['source_nodes'][0].update(versioned_id='unversioned'),
                        lambda c: c['source_nodes'].append(copy.deepcopy(c['source_nodes'][0])),
                        lambda c: c['summary'].update(source_nodes=999)]:
            broken = copy.deepcopy(self.census)
            mutator(broken)
            with self.assertRaises(CatalogError):
                validate_census(broken)

    def test_run_manifest_idempotence_source_preservation_and_conflict(self):
        census_path = self.root / 'census.json'
        census_path.write_bytes(encoded(self.census))
        census_hash = digest(census_path.read_bytes())
        output = self.root / 'private-output'
        first = generate(census_path, census_hash, output)
        self.assertFalse(first['cache_hit'])
        second = generate(census_path, census_hash, output)
        self.assertTrue(second['cache_hit'])
        self.assertEqual(digest(census_path.read_bytes()), census_hash)
        self.assertEqual((self.root / 'synthetic-model.bin').read_bytes(), b'synthetic fixture only')
        manifest = json.loads((output / 'manifest.json').read_text())
        for row in manifest['files']:
            data = (output / row['path']).read_bytes()
            self.assertEqual((len(data), digest(data)), (row['bytes'], row['sha256']))
        (output / 'coverage.json').write_text('tampered')
        with self.assertRaisesRegex(CatalogError, 'different content'):
            generate(census_path, census_hash, output)
        with self.assertRaisesRegex(CatalogError, 'digest mismatch'):
            generate(census_path, B, self.root / 'bad-digest')
        (self.root / '.git').mkdir()
        with self.assertRaisesRegex(CatalogError, 'outside a Git'):
            generate(census_path, census_hash, self.root / 'public-derivatives')

    def test_promotion_requires_matching_review_delivery_shape_and_context(self):
        records, _, _ = self.records()
        donor = next(r for r in records if r['kind'] == 'standalone_donor')
        receipt = review(donor)
        self.assertEqual(promotion_errors(donor, receipt, 'world-builder',
            trusted_receipt_digests=frozenset([digest(encoded(receipt))])), [])
        for change, expected in [
            (lambda r: r.update(revision_sha256=A), 'revision_mismatch'),
            (lambda r: r.update(source_sha256=A), 'source_revision_mismatch'),
            (lambda r: r['collision'].update(sha256=A), 'collision_digest_mismatch'),
            (lambda r: r['collision'].update(source_revision_sha256=A), 'collision_source_revision_mismatch'),
            (lambda r: r['collision'].update(cooked=False), 'collision_cooked_missing'),
            (lambda r: r['collision'].update(shape_approved=False), 'collision_shape_approved_missing'),
            (lambda r: r['collision'].update(runtime_verified=False), 'collision_runtime_verified_missing'),
            (lambda r: r['delivery'].update(verified=False), 'delivery_not_verified'),
            (lambda r: r['scale_review'].update(approved=False), 'scale_review_missing'),
            (lambda r: r['semantic_review'].update(approved=False), 'semantic_review_missing')]:
            bad = copy.deepcopy(receipt)
            change(bad)
            self.assertIn(expected, promotion_errors(donor, bad, 'world-builder'))
        self.assertIn('context_not_installed', promotion_errors(donor, receipt, 'another-context'))
        stale = copy.deepcopy(donor)
        stale['collision_candidate']['source_revision_sha256'] = A
        self.assertIn('stale_collision_artifact', promotion_errors(stale, review(stale), 'world-builder'))
        unavailable = dict(donor, source_available=False)
        self.assertIn('source_unavailable', promotion_errors(unavailable, receipt, 'world-builder'))

    def test_open_space_candidate_cannot_be_promoted_by_approval_booleans(self):
        self.census['standalone_donors'][0]['requires_open_space'] = True
        records, _, _ = self.records()
        donor = next(r for r in records if r['kind'] == 'standalone_donor')
        self.assertIn('open_space_blocker', promotion_errors(donor, review(donor), 'world-builder'))

    def test_inherit_host_and_explicit_no_collision_are_not_missing_colliders(self):
        records, _, _ = self.records()
        material = next(r for r in records if r['kind'] == 'source_material')
        receipt = review(material)
        self.assertEqual(promotion_errors(material, receipt, 'world-builder',
            trusted_receipt_digests=frozenset([digest(encoded(receipt))])), [])
        receipt['context_bindings']['world-builder']['host_collision_verified'] = False
        self.assertIn('host_collision_not_verified', promotion_errors(material, receipt, 'world-builder'))
        receipt = review(material)
        receipt['surface_review']['uv_repeat_approved'] = False
        self.assertIn('surface_mapping_not_approved', promotion_errors(material, receipt, 'world-builder'))
        decorative = dict(next(r for r in records if r['kind'] == 'source_part'), collision_policy='none')
        receipt = review(decorative)
        self.assertEqual(promotion_errors(decorative, receipt, 'world-builder',
            trusted_receipt_digests=frozenset([digest(encoded(receipt))])), [])
        receipt['collision']['reason'] = ''
        self.assertIn('no_collision_reason_required', promotion_errors(decorative, receipt, 'world-builder'))
        undeclared = dict(decorative, collision_policy='unclassified')
        self.assertIn('collision_policy_undeclared', promotion_errors(undeclared, review(undeclared), 'world-builder'))


    def test_scene_aliases_cannot_silently_overwrite_coverage(self):
        duplicate = copy.deepcopy(self.census['interior_scenes'][0])
        duplicate['asset_id'] = 'demo.second'
        duplicate['source_sha256'] = C
        self.census['interior_scenes'].append(duplicate)
        self.census['summary']['interior_source_scenes'] = 2
        with self.assertRaisesRegex(CatalogError, 'source scene aliases'):
            build_payload(self.census, A)

    def test_approval_booleans_need_independently_pinned_evidence(self):
        records, _, _ = self.records()
        donor = next(r for r in records if r['kind'] == 'standalone_donor')
        receipt = review(donor)
        self.assertIn('trusted_evidence_required', promotion_errors(donor, receipt, 'world-builder'))
        allowlist = frozenset([digest(encoded(receipt))])
        tampered = copy.deepcopy(receipt)
        tampered['unreviewed_note'] = 'Even a non-gate mutation invalidates the complete receipt pin.'
        self.assertIn('receipt_not_in_trusted_allowlist', promotion_errors(
            donor, tampered, 'world-builder', trusted_receipt_digests=allowlist))

    def test_malformed_receipt_scopes_fail_closed_without_crashing(self):
        records, _, _ = self.records()
        donor = next(r for r in records if r['kind'] == 'standalone_donor')
        for field in ['semantic_review', 'scale_review', 'delivery', 'collision', 'context_bindings']:
            for value in [None, [], True]:
                broken = review(donor)
                broken[field] = value
                self.assertIn('malformed_receipt', promotion_errors(donor, broken, 'world-builder'))
        broken = review(donor)
        broken['context_bindings']['world-builder'] = None
        self.assertIn('malformed_receipt', promotion_errors(donor, broken, 'world-builder'))
        self.assertIn('malformed_receipt', promotion_errors(donor, None, 'world-builder'))


if __name__ == '__main__':
    unittest.main()
