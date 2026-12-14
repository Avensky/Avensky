#!/usr/bin/env python3
"""Build a private, versioned interior catalog and collision candidates.

Consumes an explicitly finalized source census, never the licensed source
geometry. A generated cuboid is a candidate artifact, not cooked physics or
permission to install an item. Output must live outside a Git checkout.

Example:
  python scripts/assets/interior_catalog.py --census census.json \
    --census-sha256 <sha256> --output private-catalog
"""
from __future__ import annotations

import argparse
import hashlib
import json
import math
from pathlib import Path, PurePosixPath
import re
import struct
import tempfile
import zipfile

REVISION = 'interior-catalog-v1'
SHA256 = re.compile(r'^[0-9a-f]{64}$')


class CatalogError(ValueError):
    pass


def require(value, message):
    if not value:
        raise CatalogError(message)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def encoded(value):
    return (json.dumps(value, sort_keys=True, indent=2, allow_nan=False) + '\n').encode()


def valid_sha(value, label):
    require(isinstance(value, str) and SHA256.fullmatch(value), f'Invalid {label} SHA256')
    return value


def vector(value, label, positive=False):
    require(isinstance(value, list) and len(value) == 3, f'{label} must have three values')
    require(all(isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v)
                and (not positive or v > 0) for v in value), f'Invalid {label}')
    return value


def unique(rows, field, label):
    require(isinstance(rows, list), f'{label} must be an array')
    values = [row.get(field) for row in rows]
    require(all(isinstance(v, str) and v for v in values), f'{label} lacks identity')
    require(len(set(values)) == len(values), f'Duplicate {label} identity')


def locator_available(locator):
    """Check presence/size only. Full delivery hashes remain a separate gate."""
    if not isinstance(locator, dict):
        return False
    try:
        if locator.get('kind') == 'file':
            p = Path(locator['path'])
            return p.is_file() and p.stat().st_size == locator['bytes']
        if locator.get('kind') == 'zip_member':
            member = PurePosixPath(locator['member'])
            if member.is_absolute() or '..' in member.parts:
                return False
            with zipfile.ZipFile(locator['archive_path']) as z:
                return z.getinfo(locator['member']).file_size == locator['bytes']
    except (OSError, KeyError, ValueError, zipfile.BadZipFile):
        return False
    return False


def cuboid(proposal, bounds):
    """Generate 8 vertices and 12 outward-wound triangles in GLB root space."""
    require(isinstance(proposal, dict) and proposal.get('shape') == 'box', 'Expected box proposal')
    center = vector(proposal.get('center'), 'box center')
    half = vector(proposal.get('halfExtents'), 'box half extents', positive=True)
    require(isinstance(bounds, list) and len(bounds) == 2, 'Output bounds are required')
    lo, hi = vector(bounds[0], 'bounds minimum'), vector(bounds[1], 'bounds maximum')
    for axis in range(3):
        require(lo[axis] < hi[axis], 'Collider bounds must have positive volume')
        tolerance = max(1e-6, abs(hi[axis] - lo[axis]) * 1e-6)
        require(abs(center[axis] - half[axis] - lo[axis]) <= tolerance
                and abs(center[axis] + half[axis] - hi[axis]) <= tolerance,
                'Box proposal does not match recorded prepared output bounds')
    signs = [(-1, -1, -1), (1, -1, -1), (1, 1, -1), (-1, 1, -1),
             (-1, -1, 1), (1, -1, 1), (1, 1, 1), (-1, 1, 1)]
    vertices = [[center[a] + sign[a] * half[a] for a in range(3)] for sign in signs]
    indices = [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7,
               0, 4, 7, 0, 7, 3, 1, 2, 6, 1, 6, 5,
               0, 1, 5, 0, 5, 4, 3, 7, 6, 3, 6, 2]
    try:
        positions = struct.pack('<24f', *(v for p in vertices for v in p))
    except (OverflowError, struct.error) as exc:
        raise CatalogError('Collider coordinates exceed float32 range') from exc
    floats = struct.unpack('<24f', positions)
    require(all(math.isfinite(v) for v in floats), 'Non-finite serialized collider')
    binary = positions + struct.pack('<36H', *indices)
    actual_lo = [min(floats[i::3]) for i in range(3)]
    actual_hi = [max(floats[i::3]) for i in range(3)]
    require(all(actual_lo[i] < actual_hi[i] for i in range(3)), 'Collider collapses at float32 precision')
    doc = {
        'asset': {'version': '2.0', 'generator': REVISION}, 'scene': 0,
        'scenes': [{'nodes': [0]}],
        'nodes': [{'name': 'Collision candidate', 'mesh': 0,
                   'extras': {'simulationEnabled': False, 'shapeApproved': False,
                              'coordinateSpace': 'glb_scene_root_y_up'}}],
        'meshes': [{'primitives': [{'attributes': {'POSITION': 0}, 'indices': 1, 'mode': 4}]}],
        'buffers': [{'byteLength': len(binary)}],
        'bufferViews': [{'buffer': 0, 'byteOffset': 0, 'byteLength': 96, 'target': 34962},
                        {'buffer': 0, 'byteOffset': 96, 'byteLength': 72, 'target': 34963}],
        'accessors': [{'bufferView': 0, 'componentType': 5126, 'count': 8, 'type': 'VEC3',
                       'min': actual_lo, 'max': actual_hi},
                      {'bufferView': 1, 'componentType': 5123, 'count': 36, 'type': 'SCALAR'}],
    }
    text = json.dumps(doc, separators=(',', ':'), allow_nan=False).encode()
    text += b' ' * (-len(text) % 4)
    binary += b'\0' * (-len(binary) % 4)
    total = 28 + len(text) + len(binary)
    glb = struct.pack('<4sII', b'glTF', 2, total) + struct.pack('<I4s', len(text), b'JSON') + text
    glb += struct.pack('<I4s', len(binary), b'BIN\0') + binary
    return glb, {'min': actual_lo, 'max': actual_hi, 'vertices': 8, 'triangles': 12}


def validate_census(census):
    require(census.get('schema_version') == 1, 'Unsupported census schema')
    require(census.get('inventory_finalized') is True, 'Census must be explicitly finalized')
    for key, field in [('interior_scenes', 'asset_id'), ('source_nodes', 'id'),
                       ('source_materials', 'id'), ('standalone_donors', 'id')]:
        unique(census.get(key), field, key)
    unique(census['interior_scenes'], 'source_scene', 'source scene aliases')
    scenes = {r['asset_id']: r for r in census['interior_scenes']}
    for s in scenes.values():
        valid_sha(s.get('source_sha256'), 'source')
        valid_sha(s.get('prepared_sha256'), 'prepared')
    for key, prefix, index_field in [('source_nodes', 'source-node', 'node_index'),
                                      ('source_materials', 'source-material', 'material_index')]:
        versions = set()
        for r in census[key]:
            require(r.get('source_asset_id') in scenes, 'Unknown parent scene')
            s = scenes[r['source_asset_id']]
            require(r.get('source_scene') == s['source_scene'], 'Scene alias mismatch')
            index = r.get(index_field)
            require(isinstance(index, int) and not isinstance(index, bool) and index >= 0, 'Invalid source index')
            require(r.get('source_identity_sha256') == s['source_sha256'], 'Source revision mismatch')
            expected = f"{prefix}:{s['source_sha256']}:{index}"
            require(r.get('versioned_id') == expected, 'Versioned identity mismatch')
            require(expected not in versions, 'Duplicate versioned identity')
            versions.add(expected)
            if key == 'source_nodes':
                require(r.get('source_scene_prepared_sha256') == s['prepared_sha256'], 'Prepared revision mismatch')
                if r.get('kind') == 'source_mesh_candidate':
                    require(isinstance(r.get('mesh_index'), int) and r['mesh_index'] >= 0
                            and isinstance(r.get('triangles'), int) and r['triangles'] > 0,
                            'Renderable part lacks mesh geometry')
                else:
                    require(r.get('kind') == 'non_rendering_node' and r.get('triangles', 0) == 0,
                            'Unknown or misclassified source node')
            else:
                valid_sha(r.get('fingerprint_sha256'), 'material fingerprint')
    for r in census['standalone_donors']:
        valid_sha(r.get('sha256'), 'donor')
        require(r.get('versioned_id') == 'interior-donor:' + r['sha256'], 'Donor revision mismatch')
        require(r.get('sourceAsset') in {s['source_scene'] for s in scenes.values()}, 'Unknown donor source')
        cuboid(r.get('colliderProposal'), r.get('centeredBoundsGltfYUp'))
    summary = census.get('summary', {})
    expected = {'interior_source_scenes': len(scenes), 'source_nodes': len(census['source_nodes']),
                'renderable_mesh_node_candidates': sum(r['kind'] == 'source_mesh_candidate' for r in census['source_nodes']),
                'source_material_records': len(census['source_materials']),
                'standalone_donor_exports': len(census['standalone_donors'])}
    require(all(summary.get(k) == v for k, v in expected.items()), 'Census coverage mismatch')


def promotion_errors(record, receipt, context, *, trusted_receipt_digests=frozenset()):
    """Fail-closed policy validation of explicit review/install receipts.

    This is a receipt preflight, not a publisher or runtime activation API.
    A caller must supply a digest allowlist from its independently trusted
    review/install store. Never derive that allowlist from the supplied receipt
    or census. The pin covers canonical encoded receipt bytes and every source,
    review, collider and context binding below. Missing trust fails closed.
    This helper does not establish trust or perform remote/physics verification.
    """
    errors = []
    if not isinstance(record, dict):
        return ['malformed_catalog_record']
    if not isinstance(receipt, dict):
        return ['malformed_receipt', 'trusted_evidence_required']
    try:
        receipt_digest = digest(encoded(receipt))
    except (ValueError, TypeError):
        return ['malformed_receipt', 'trusted_evidence_required']
    trusted = (isinstance(trusted_receipt_digests, (set, frozenset))
               and all(isinstance(v, str) and SHA256.fullmatch(v) for v in trusted_receipt_digests))
    if not trusted or not trusted_receipt_digests:
        errors.append('trusted_evidence_required')
    elif receipt_digest not in trusted_receipt_digests:
        errors.append('receipt_not_in_trusted_allowlist')
    def scope(value):
        if not isinstance(value, dict):
            errors.append('malformed_receipt')
            return {}
        return value
    receipt = dict(receipt)
    for key in ['semantic_review', 'visual_review', 'scale_review', 'delivery',
                'context_bindings', 'collision', 'surface_review']:
        receipt[key] = scope(receipt.get(key, {}))
    def need(condition, label):
        if not condition:
            errors.append(label)
    need(record.get('source_available') is True, 'source_unavailable')
    need(isinstance(context, str) and bool(context.strip()), 'context_required')
    need(receipt.get('asset_id') == record.get('id'), 'asset_identity_mismatch')
    revision = record.get('revision_sha256')
    need(bool(isinstance(revision, str) and SHA256.fullmatch(revision)), 'invalid_revision')
    need(receipt.get('revision_sha256') == revision, 'revision_mismatch')
    need(bool(isinstance(record.get('source_sha256'), str) and SHA256.fullmatch(record['source_sha256'])),
         'invalid_source_revision')
    need(receipt.get('source_sha256') == record.get('source_sha256'), 'source_revision_mismatch')
    for gate in ['semantic_review', 'visual_review', 'scale_review']:
        need(receipt.get(gate, {}).get('approved') is True, gate + '_missing')
    need(receipt.get('scale_review', {}).get('units') == 'metres', 'scale_units_unapproved')
    delivery = receipt.get('delivery', {})
    need(delivery.get('verified') is True and delivery.get('sha256') == revision, 'delivery_not_verified')
    binding = scope(receipt['context_bindings'].get(context if isinstance(context, str) else None, {}))
    need(binding.get('installed') is True and binding.get('revision_sha256') == revision,
         'context_not_installed')
    need(binding.get('tested') is True, 'context_not_tested')
    policy = record.get('collision_policy')
    collision = receipt.get('collision', {})
    need(policy in ('shape', 'inherit-host', 'none'), 'collision_policy_undeclared')
    need(collision.get('policy') == policy, 'collision_policy_mismatch')
    need(collision.get('policy_approved') is True, 'collision_policy_not_approved')
    if policy == 'shape':
        artifact = scope(record.get('collision_candidate', {}))
        sha = artifact.get('sha256')
        need(bool(isinstance(sha, str) and SHA256.fullmatch(sha)), 'collision_artifact_missing')
        need(collision.get('sha256') == sha, 'collision_digest_mismatch')
        need(artifact.get('source_revision_sha256') == revision, 'stale_collision_artifact')
        need(collision.get('source_revision_sha256') == revision, 'collision_source_revision_mismatch')
        for gate in ['generated', 'cooked', 'shape_approved', 'runtime_verified']:
            need(collision.get(gate) is True, 'collision_' + gate + '_missing')
        need(binding.get('collider_sha256') == sha, 'context_collider_mismatch')
        need(not artifact.get('open_space_blocker'), 'open_space_blocker')
    elif policy == 'inherit-host':
        need(record.get('kind') == 'source_material', 'inherit_host_requires_material')
        need(collision.get('host_required') is True and binding.get('host_collision_verified') is True,
             'host_collision_not_verified')
        need(receipt.get('surface_review', {}).get('approved') is True
             and receipt.get('surface_review', {}).get('uv_repeat_approved') is True
             and receipt.get('surface_review', {}).get('physical_geometry_unchanged') is True,
             'surface_mapping_not_approved')
    elif policy == 'none':
        need(isinstance(collision.get('reason'), str) and bool(collision['reason'].strip()),
             'no_collision_reason_required')
    return sorted(set(errors))


def build_payload(census, census_sha256):
    validate_census(census)
    valid_sha(census_sha256, 'census')
    records, files, excluded = [], {}, []
    scenes = {s['source_scene']: s for s in census['interior_scenes']}
    available = {s: locator_available(r.get('prepared_model_locator')) for s, r in scenes.items()}
    def base(identity, kind, scene, revision, source_sha, label, locator):
        return {'id': identity, 'kind': kind, 'scene': scene, 'label': label,
                'revision_sha256': revision, 'source_sha256': source_sha, 'model_locator': locator,
                'source_available': locator_available(locator), 'source_identity_status': 'recorded_in_finalized_census',
                'runtime_ready': False, 'collision_policy': 'unclassified',
                'stages': {'cataloged': True, 'generated': False, 'cooked': False,
                           'shape_approved': False, 'runtime_installed': False, 'runtime_tested': False},
                'context_bindings': {}}
    for scene, s in scenes.items():
        r = base('scene:' + s['source_sha256'], 'source_scene', scene, s['prepared_sha256'],
                 s['source_sha256'], scene, s.get('prepared_model_locator'))
        r['logical_alias'] = s['asset_id']
        r['physical_scale_status'] = s.get('physical_scale_status', 'pending')
        r['semantic_status'] = s.get('semantic_separation_status', 'pending')
        records.append(r)
    for n in census['source_nodes']:
        if n['kind'] != 'source_mesh_candidate':
            excluded.append({'id': n['versioned_id'], 'reason': 'non_rendering_node'})
            continue
        s = scenes[n['source_scene']]
        r = base(n['versioned_id'], 'source_part', n['source_scene'], s['prepared_sha256'],
                 s['source_sha256'], n.get('node_name'), s.get('prepared_model_locator'))
        r.update({'logical_alias': n['id'], 'node_index': n['node_index'], 'mesh_index': n['mesh_index'],
                  'triangles': n['triangles'], 'bounds_source_units': n.get('world_bounds_source_units'),
                  'world_matrix_column_major': n.get('world_matrix_column_major'),
                  'material_indices': n.get('material_indices', []),
                  'semantic_status': n.get('semantic_item_status', 'pending'),
                  'physical_scale_status': n.get('physical_scale_status', 'pending'),
                  'known_donor_exports': n.get('known_donor_exports', [])})
        records.append(r)
    for m in census['source_materials']:
        s = scenes[m['source_scene']]
        r = base(m['versioned_id'], 'source_material', m['source_scene'], s['prepared_sha256'],
                 s['source_sha256'], m.get('source_name'), s.get('prepared_model_locator'))
        r.update({'logical_alias': m['id'], 'material_index': m['material_index'],
                  'shared_material_id': 'source-finish:' + m['fingerprint_sha256'],
                  'classification': 'unclassified_source_material', 'collision_policy': 'inherit-host',
                  'host_collider_required': True, 'geometry_thickness_change_allowed': False,
                  'surface_mapping_review': 'pending', 'texture_bindings': m.get('texture_bindings', []),
                  'gltf_material': m.get('raw_gltf_material'),
                  'used_by_source_node_indices': m.get('used_by_source_node_indices', [])})
        records.append(r)
    for c in census['standalone_donors']:
        r = base(c['versioned_id'], 'standalone_donor', c['sourceAsset'], c['sha256'],
                 c['sha256'], c.get('role'), c.get('model_locator'))
        glb, geometry = cuboid(c['colliderProposal'], c['centeredBoundsGltfYUp'])
        collision_sha = digest(glb)
        filename = 'colliders/' + c['sha256'] + '.glb'
        require(filename not in files, 'Duplicate donor artifact identity')
        files[filename] = glb
        warning = c.get('numeric_box_candidate', {}).get('critical_shape_warning')
        # Preserve explicit authored risk; never infer an opening is safe from its bounding box.
        needs_opening = bool(warning or c.get('requires_open_space')
                             or c['id'] in ('tunnel-straight-module', 'mma-octagonal-cage'))
        r.update({'logical_alias': c['id'], 'collision_policy': 'shape',
                  'source_node': c.get('sourceNode'), 'physical_scale_status': c.get('unitCalibration', 'pending'),
                  'units': c.get('units', 'unvalidated source units'),
                  'semantic_status': c.get('extractionType', 'pending'),
                  'dimensions_source_units': c['dimensionsGltfXYZ'],
                  'retained_mesh_node_transform': c.get('retainedLinearTransform'),
                  'collision_candidate': {'path': filename, 'sha256': collision_sha, 'bytes': len(glb),
                      'kind': 'enclosing_cuboid_candidate', 'coordinate_space': 'glb_scene_root_y_up',
                      'attachment_policy': 'outer placement root; do not reapply mesh-node transform',
                      'source_revision_sha256': c['sha256'], 'generated': True, 'cooked': False,
                      'shape_approved': False, 'runtime_installed': False, 'simulation_enabled': False,
                      'open_space_blocker': needs_opening,
                      'shape_warning': warning or 'Bounding volume requires function and negative-space review.',
                      'geometry': geometry},
                  'promotion_blockers': c.get('promotion_blockers', ['scale_and_shape_review_pending'])})
        r['stages']['generated'] = True
        records.append(r)
    unique(records, 'id', 'catalog records')
    coverage = {'source_scene_count': len(scenes),
                'source_part_count': sum(r['kind'] == 'source_part' for r in records),
                'source_material_occurrences': len(census['source_materials']),
                'unique_material_fingerprints': len({m['fingerprint_sha256'] for m in census['source_materials']}),
                'standalone_donor_count': len(census['standalone_donors']),
                'excluded_non_rendering_nodes': len(excluded), 'catalog_records': len(records),
                'collider_artifacts_generated': len(files),
                'collider_vertices': len(files) * 8, 'collider_triangles': len(files) * 12,
                'colliders_cooked': 0, 'colliders_shape_approved': 0, 'items_runtime_installed': 0,
                'runtime_ready_items': 0, 'approved_wall_floor_finishes': 0,
                'source_scenes_locally_available': sum(available.values()),
                'donors_locally_available': sum(r['source_available'] for r in records if r['kind'] == 'standalone_donor'),
                'open_space_collision_blockers': sum(r.get('collision_candidate', {}).get('open_space_blocker', False)
                                                     for r in records),
                'coverage_complete': True}
    catalog = {'schema_version': 1, 'generator': REVISION, 'census_sha256': census_sha256,
               'status': 'cataloged_with_generated_candidates_pending_review', 'records': records,
               'excluded_nodes': excluded, 'coverage': coverage,
               'source_preservation': 'Source files are read for presence only; geometry and originals are not edited.',
               'promotion_policy': 'Receipt preflight requires an independently trusted digest allowlist and source-pinned review, delivery and context receipts; no activation is performed.'}
    files['catalog.json'] = encoded(catalog)
    files['coverage.json'] = encoded(coverage)
    return files, coverage


def generate(census_path, expected_sha256, output):
    raw = Path(census_path).read_bytes()
    valid_sha(expected_sha256, 'expected census')
    require(digest(raw) == expected_sha256, 'Census digest mismatch')
    try:
        census = json.loads(raw, parse_constant=lambda value: (_ for _ in ()).throw(CatalogError('Non-finite JSON')))
    except (json.JSONDecodeError, UnicodeDecodeError) as exc:
        raise CatalogError('Invalid census JSON') from exc
    files, coverage = build_payload(census, expected_sha256)
    manifest = {'schema_version': 1, 'generator': REVISION, 'census_sha256': expected_sha256,
                'coverage': coverage, 'files': [{'path': name, 'bytes': len(data), 'sha256': digest(data)}
                                               for name, data in sorted(files.items())]}
    files['manifest.json'] = encoded(manifest)
    output = Path(output).resolve()
    require(not any((p / '.git').exists() for p in (output, *output.parents)),
            'Private derivatives must be outside a Git checkout')
    if output.exists():
        present = {str(p.relative_to(output)) for p in output.rglob('*') if p.is_file()}
        require(present == set(files) and all((output / n).read_bytes() == d for n, d in files.items()),
                'Output exists with different content; use a fresh output directory')
        return {'output': str(output), 'cache_hit': True, **coverage}
    output.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix='interior-catalog-', dir=output.parent) as temporary:
        staging = Path(temporary) / 'payload'
        staging.mkdir()
        for name, data in files.items():
            p = staging / name
            p.parent.mkdir(parents=True, exist_ok=True)
            p.write_bytes(data)
            require(digest(p.read_bytes()) == digest(data), 'Artifact writeback mismatch')
        staging.rename(output)
    return {'output': str(output), 'cache_hit': False, **coverage}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--census', required=True, type=Path)
    parser.add_argument('--census-sha256', required=True)
    parser.add_argument('--output', required=True, type=Path)
    args = parser.parse_args()
    try:
        result = generate(args.census, args.census_sha256, args.output)
    except (CatalogError, OSError) as exc:
        parser.exit(2, f'Interior catalog blocked: {exc}\n')
    print(json.dumps(result, indent=2))


if __name__ == '__main__':
    main()
