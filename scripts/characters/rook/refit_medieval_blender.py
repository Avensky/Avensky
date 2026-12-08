"""Offline trial fit for licensed Rook armor assets (Blender 4.3+).

Usage:
 blender -b --python scripts/characters/rook/refit_medieval_blender.py -- \
   --actor /private/rook-dorian.v1.glb \
   --garment /private/vest-outfit-04.glb \
   --piece vest-outfit-04 --output /private/refit-candidates --apply

Without --apply, write only a measurement report. All original GLBs stay intact.
Do NOT activate exports until pose/clipping and asset-delivery validation pass.
"""
import argparse
import hashlib
import json
from pathlib import Path
import sys

import bpy
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from fit_geometry import smooth_pass

VESTS = {'vest-outfit-04', 'vest-outfit-05'}
KILTS = {'kilt-%02d-vol-2' % i for i in range(1, 6)}
KAFTANS = {'kaftan-%02d' % i for i in range(1, 6)}
ALLOWED = VESTS | KILTS | KAFTANS


def parse_args():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ('actor', 'garment', 'output'):
        parser.add_argument('--' + name, type=Path, required=True)
    parser.add_argument('--piece', required=True, choices=sorted(ALLOWED))
    parser.add_argument('--apply', action='store_true', help='Generate private trial GLB; only available for vests')
    return parser.parse_args(sys.argv[sys.argv.index('--') + 1:])


def import_glb(path):
    existing = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(path))
    bpy.context.view_layer.update()
    return [obj for obj in bpy.data.objects if obj not in existing]


def ancestor_tag(obj, key):
    while obj:
        if key in obj:
            return obj[key]
        obj = obj.parent
    return None


def world_points(mesh):
    return [list(mesh.matrix_world @ v.co) for v in mesh.data.vertices]


def physical_range(points):
    lower = [min(p[i] for p in points) for i in range(3)]
    upper = [max(p[i] for p in points) for i in range(3)]
    return lower, upper


def main():
    args = parse_args()
    if args.apply and args.piece not in VESTS:
        raise ValueError('Only the two detachable vests are approved for trial fitting; kilts and kaftans are measurement-only')
    if args.garment.stem != args.piece:
        raise ValueError('Garment filename must match the selected approved piece')
    for path in (args.actor, args.garment):
        if not path.is_file() or path.suffix.lower() != '.glb':
            raise ValueError('Expected a private local GLB: ' + path.name)
    args.output.mkdir(parents=True, exist_ok=True)
    if args.output.resolve() == args.garment.parent.resolve():
        raise ValueError('Write candidate revisions to a separate private directory')

    bpy.ops.wm.read_factory_settings(use_empty=True)
    actor_objects = import_glb(args.actor)
    garment_objects = import_glb(args.garment)
    body = [o for o in actor_objects if o.type == 'MESH' and ancestor_tag(o, 'bodyPart') is True]
    if not body:
        raise ValueError('Rook actor is missing verified bodyPart coverage meshes')
    garment = [o for o in garment_objects if o.type == 'MESH'
               and ancestor_tag(o, 'rookLayer') in (None, args.piece)
               and ancestor_tag(o, 'bodyPart') is not True]
    if not garment or not any(ancestor_tag(o, 'rookLayer') == args.piece for o in garment):
        raise ValueError('Expected a tagged medieval garment contract; refusing arbitrary meshes')
    if not any(ancestor_tag(o, 'characterId') == 'jules-okafor' for o in garment):
        raise ValueError('Garment is not tagged for Rook')
    bpy.context.view_layer.update()
    body_points = [p for obj in body for p in world_points(obj)]
    garment_points = [p for obj in garment for p in world_points(obj)]
    body_min, body_max = physical_range(body_points)
    garment_min, garment_max = physical_range(garment_points)
    if not (.9 < body_max[2] - body_min[2] < 2.5 and garment_min[2] > body_min[2] - .15
            and garment_max[2] < body_max[2] + .15):
        raise ValueError('Model coordinate frames appear mismatched; refuse refit')

    settings = {'ease': 1.14 if args.piece in VESTS else 1.2,
                'maximum_shift': .018 if args.piece in VESTS else .010}
    updates = []
    report = {'piece': args.piece, 'mode': 'candidate' if args.apply else 'measure-only',
              'actorSha256': hashlib.sha256(args.actor.read_bytes()).hexdigest(),
              'originalSha256': hashlib.sha256(args.garment.read_bytes()).hexdigest(),
              'parameters': settings, 'actorBounds': [body_min, body_max],
              'garmentBoundsBefore': [garment_min, garment_max], 'meshes': []}
    for obj in garment:
        before = world_points(obj)
        after, displacement = smooth_pass(before, body_points, **settings)
        updates.append((obj, after))
        report['meshes'].append({'name': obj.name, 'vertices': len(before),
                                 'maximumCoordinateShiftMetres': round(displacement, 6)})
    if args.apply:
        for obj, points in updates:
            inverse = obj.matrix_world.inverted()
            for vertex, point in zip(obj.data.vertices, points):
                vertex.co = inverse @ Vector(point)
            obj.data.update()
        # Keep complete garment rig and hierarchy, but not the private actor.
        bpy.ops.object.select_all(action='DESELECT')
        for obj in garment_objects:
            obj.select_set(True)
        candidate = args.output / (args.piece + '.trial.v1.glb')
        if candidate.exists():
            raise ValueError('Candidate exists; use a fresh private output folder to prevent overwriting')
        bpy.ops.export_scene.gltf(filepath=str(candidate), export_format='GLB',
                                  use_selection=True, export_extras=True, export_skins=True,
                                  export_animations=False, export_image_format='AUTO')
        if not candidate.is_file() or candidate.stat().st_size < 1000:
            raise RuntimeError('Candidate GLB export failed')
        report['candidateSha256'] = hashlib.sha256(candidate.read_bytes()).hexdigest()
        report['candidatePath'] = candidate.name
    report_path = args.output / (args.piece + '.fit-report.json')
    report_path.write_text(json.dumps(report, indent=2) + '\n')
    print('Rook candidate fit report:', report_path)


if __name__ == '__main__':
    main()
