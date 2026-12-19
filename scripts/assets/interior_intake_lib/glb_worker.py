"""One embedded GLB audit/repack job. Numeric defects stop at review_required."""
from pathlib import Path
import argparse
import json
import traceback
from audit_glb import Audit, json_write
from repack_glb import repack, verify, RESOURCE_KEYS


def run(source, output):
    output.mkdir(parents=True, exist_ok=True)
    result = {'status': 'review_required', 'semantic_review': 'pending', 'game_ready': False}
    try:
        audit = Audit(source, {})
        audit.name = 'content'
        before = audit.run()
        json_write(output / 'audit-summary.json', before)
        for name, rows in [('validation-issues', audit.issues), ('node-inventory', audit.node_rows),
                           ('mesh-resources', audit.mesh_rows), ('primitive-resources', audit.primitive_rows),
                           ('embedded-images', audit.image_rows), ('accessor-inventory', audit.accessor_rows),
                           ('material-usage', audit.material_rows)]:
            json_write(output / (name + '.json'), rows)
        result['metrics'] = {k: before[k] for k in ['glb_bytes', 'node_count', 'mesh_resource_count',
            'primitive_instances_default_scene', 'triangles_node_placements_default_scene',
            'material_count', 'image_count', 'animation_count', 'skin_count',
            'validation_errors', 'validation_warnings']}
        if before['validation_errors'] or before['validation_warnings']:
            result['reason'] = 'Scoped GLB checks require review; no automatic normal repair or repack was applied.'
        else:
            raw, expected, maps, unique_payloads = repack(audit)
            target_path = output / 'prepared.glb'
            target_path.write_bytes(raw)
            target = Audit(target_path, {}); target.name = audit.name
            after = target.run()
            checks = verify(audit, target, expected, maps, before, after)
            json_write(output / 'repack-verification.json', {'checks': checks, 'resource_index_maps': maps,
                'resource_counts_before': {k: len(audit.doc.get(k, [])) for k in RESOURCE_KEYS},
                'resource_counts_after': {k: len(target.doc.get(k, [])) for k in RESOURCE_KEYS},
                'unique_buffer_payloads_written': unique_payloads,
                'input_sha256': before['source_sha256'], 'output_sha256': after['source_sha256']})
            json_write(output / 'prepared-summary.json', after)
            result.update(status='prepared_numerically', reason='Exact repack and scoped invariants passed; semantic/scale/host/runtime review remains.',
                          prepared_file='prepared.glb', prepared_sha256=after['source_sha256'])
            result['metrics']['prepared_glb_bytes'] = after['glb_bytes']
            result['metrics']['saved_bytes'] = before['glb_bytes'] - after['glb_bytes']
            result['metrics']['saved_percent'] = 100 * (1 - after['glb_bytes'] / before['glb_bytes'])
    except Exception as error:
        (output / 'prepared.glb').unlink(missing_ok=True)
        result['reason'] = f'{type(error).__name__}: {error}'
        (output / 'error.txt').write_text(traceback.format_exc(), encoding='utf-8')
    json_write(output / 'result.json', result)
    return result


if __name__ == '__main__':
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--source', type=Path, required=True)
    p.add_argument('--output', type=Path, required=True)
    a = p.parse_args()
    run(a.source.resolve(), a.output.resolve())
