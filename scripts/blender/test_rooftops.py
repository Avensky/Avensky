"""blender -b --factory-startup --python-exit-code 1 -P scripts/blender/test_rooftops.py"""
import math
import sys
import unittest
from pathlib import Path

import bpy

sys.path.insert(0, str(Path(__file__).resolve().parent))
import avensky_rooftops as roofs


CORNERS = [(-1, -1, -1), (1, -1, -1), (1, 1, -1), (-1, 1, -1),
           (-1, -1, 1), (1, -1, 1), (1, 1, 1), (-1, 1, 1)]
FACES = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5),
         (2, 3, 7, 6), (3, 0, 4, 7)]


def collection(name):
    value = bpy.data.collections.new(name)
    bpy.context.scene.collection.children.link(value)
    return value


def box(name, owner, center, dimensions):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(CORNERS, [], FACES)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    owner.objects.link(obj)
    obj.location = center
    obj.scale = [d / 2 for d in dimensions]
    return obj


def empty(name, owner, position):
    obj = bpy.data.objects.new(name, None)
    owner.objects.link(obj)
    obj.location = position
    return obj


def select_only(*objects):
    bpy.ops.object.select_all(action='DESELECT')
    for obj in objects:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]


def source_state(objects):
    bpy.context.view_layer.update()
    return {obj.name: (obj.parent, tuple(tuple(row) for row in obj.matrix_world),
                       obj.data, tuple(tuple(v.co) for v in obj.data.vertices) if obj.data else ())
            for obj in objects}


class RoofRepairTests(unittest.TestCase):
    def setUp(self):
        bpy.ops.wm.read_factory_settings(use_empty=True)
        self.block = collection('Surveyed city block')
        self.donor = collection('Intact example building')
        self.donor.instance_offset = (13, -8, 2)
        self.block_objects = collection('Tank and parcel')
        self.settings = bpy.context.scene.avensky_roofs
        self.settings.buildings = self.block
        self.settings.donor = self.donor
        self.lot = empty('Surveyed parcel', self.block_objects, (32, -12, 3))
        self.lot.empty_display_type = 'CUBE'
        self.lot.empty_display_size = 8
        self.lot.rotation_euler.z = math.radians(12)
        self.settings.lot = self.lot
        self.donor_shell = box('Donor shell', self.donor, (-40, 20, 7), (7, 8, 10))
        self.donor_shell.rotation_euler.z = math.radians(23)
        self.tower = empty('Rooftop water tank', self.block_objects, (32, -12, 14))
        self.tower.rotation_euler.z = math.radians(17)
        self.tower.scale = (1.15, .9, 1)
        for x in (-1, 1):
            for y in (-1, 1):
                leg = box(f'Tank leg {x} {y}', self.block_objects, (x, y, .5), (.15, .15, 1))
                leg.parent = self.tower
        tank = box('Tank body', self.block_objects, (0, 0, 2), (3.5, 3.5, 2))
        tank.parent = self.tower
        box('Far building', self.block, (70, 70, 5), (8, 8, 10))
        bpy.context.view_layer.update()
        select_only(self.tower, tank)

    def survey(self):
        before = set(bpy.data.texts)
        self.assertEqual(bpy.ops.avensky.survey_roofs(), {'FINISHED'})
        report, = set(bpy.data.texts).difference(before)
        return report.as_string()

    def count(self):
        bpy.context.view_layer.update()
        buildings = roofs.scene_buildings(bpy.context, self.settings)
        points, gaps = roofs.tank_contacts(bpy.context, self.settings, self.tower, buildings)
        return roofs.contact_count(gaps, self.settings.tolerance / self.settings.units), len(points)

    def expect_rejected(self, reason):
        before = set(bpy.context.scene.objects)
        select_only(self.tower)
        with self.assertRaisesRegex(RuntimeError, reason):
            bpy.ops.avensky.fit_roof_host()
        self.assertEqual(set(bpy.context.scene.objects), before)

    def test_supported_then_partial(self):
        roof = box('Existing roof', self.block, (32, -12, 9), (8, 8, 10))
        bpy.context.view_layer.update()
        self.assertEqual(self.count(), (16, 16))
        self.assertIn('contact, 16/16', self.survey())
        self.expect_rejected('Existing contact')
        roof.scale.x = 2
        roof.location.x -= 2
        self.assertEqual(self.count(), (8, 16))
        self.assertIn('review, 8/16', self.survey())
        self.expect_rejected('Existing contact')

    def test_floating_linked_repair_and_duplicate(self):
        before = list(bpy.context.scene.objects)
        original = source_state(before)
        offset = self.donor.instance_offset.copy()
        self.assertEqual(self.count(), (0, 16))
        self.assertIn('review, 0/16', self.survey())
        self.assertEqual(bpy.ops.avensky.fit_roof_host(), {'FINISHED'})
        host, = set(bpy.context.scene.objects).difference(before)
        self.assertEqual(host.instance_collection, self.donor)
        self.assertEqual(host[roofs.TARGET], self.tower)
        self.assertAlmostEqual(host.matrix_world.to_scale().z, 1.1, places=5)
        self.assertEqual(self.count(), (16, 16))
        self.assertIn('contact, 16/16', self.survey())
        self.assertEqual(source_state(before), original)
        self.assertEqual(self.donor.instance_offset, offset)
        self.expect_rejected('already has a linked building')

    def test_buried_feet_and_low_drain(self):
        drain = box('Thin central drain', self.block_objects, (0, 0, -.11), (.08, .08, .18))
        drain.parent = self.tower
        roof = box('Existing roof', self.block, (32, -12, 9), (8, 8, 10))
        bpy.context.view_layer.update()
        self.assertEqual(self.count(), (20, 20))
        self.assertIn('contact, 20/20', self.survey())
        drain.location.z = -.09  # Drain top coincides with the four bearing pads.
        self.assertEqual(self.count(), (20, 20))
        roof.location.z += .5
        self.assertEqual(self.count(), (0, 20))
        report = self.survey()
        self.assertIn('review, 0/20', report)
        self.assertIn('-0.500', report)
        self.expect_rejected('overlaps the bounds')

    def test_occupied_lot(self):
        box('Existing side building', self.block, (34, -12, 6), (2, 2, 5))
        bpy.context.view_layer.update()
        self.expect_rejected('overlaps the bounds')

    def test_unsuitable_roof_and_donor_height(self):
        self.donor_shell.scale.x = .15
        bpy.context.view_layer.update()
        self.expect_rejected('no usable roof')
        self.donor_shell.scale.x = 3.5
        self.donor_shell.scale.z = 2.5
        bpy.context.view_layer.update()
        self.expect_rejected('height')

    def test_tight_parcel(self):
        self.lot.empty_display_size = 2
        bpy.context.view_layer.update()
        self.expect_rejected('outside the marked clear parcel')


if __name__ == '__main__':
    roofs.register()
    try:
        result = unittest.TextTestRunner(verbosity=2).run(
            unittest.defaultTestLoader.loadTestsFromTestCase(RoofRepairTests))
        if not result.wasSuccessful():
            raise AssertionError('Rooftop regression failed')
    finally:
        roofs.unregister()
