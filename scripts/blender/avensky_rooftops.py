"""Blender companion for checking individual rooftop tanks in a source city."""
bl_info = {
    "name": "Avensky Rooftop Survey",
    "author": "Avensky",
    "version": (1, 0, 0),
    "blender": (4, 3, 0),
    "category": "Object",
    "location": "3D View > Sidebar > Avensky",
}

from statistics import median
import bpy
from bpy.props import FloatProperty, PointerProperty
from mathutils import Matrix, Vector
from mathutils.geometry import convex_hull_2d

DOWN = Vector((0, 0, -1))
TARGET = "avensky_rooftop_target"


class Surface:
    def __init__(self, obj, world):
        self.obj = obj
        self.world = world
        self.inverse = world.inverted()
        self.normal = self.inverse.transposed().to_3x3()
        self.down = self.inverse.to_3x3() @ DOWN
        self.corners = [world @ Vector(p) for p in obj.bound_box]
        self.low = Vector(tuple(min(p[i] for p in self.corners) for i in range(3)))
        self.high = Vector(tuple(max(p[i] for p in self.corners) for i in range(3)))

    def roof(self, x, y, top):
        if not (self.low.x <= x <= self.high.x and self.low.y <= y <= self.high.y):
            return None
        if self.low.z > top:
            return None
        origin = self.inverse @ Vector((x, y, top))
        hit, p, normal, _ = self.obj.ray_cast(origin, self.down)
        if hit and (self.normal @ normal).normalized().z >= .55:
            return (self.world @ p).z
        return None


def surfaces(collection, graph, transform=None):
    matrix = Matrix.Identity(4) if transform is None else transform
    for obj in collection.all_objects:
        evaluated = obj.evaluated_get(graph)
        world = matrix @ evaluated.matrix_world
        if evaluated.instance_type == 'COLLECTION' and evaluated.instance_collection:
            nested = evaluated.instance_collection
            yield from surfaces(nested, graph, world @ Matrix.Translation(-nested.instance_offset))
        elif evaluated.type == 'MESH' and evaluated.data.vertices:
            yield Surface(evaluated, world)


def selection(context):
    selected = set(context.selected_objects)
    descendants = {child for obj in selected for child in obj.children_recursive}
    roots = sorted(selected - descendants, key=lambda obj: obj.name)
    if not roots:
        raise ValueError("Select an individual tank mesh or its parent.")
    return roots


def bearing_points(root, graph, units):
    if "_cell_" in root.name.lower():
        raise ValueError("Use the Downtown placement survey for cell-batched props.")
    meshes = [o.evaluated_get(graph) for o in [root, *root.children_recursive] if o.type == 'MESH']
    if not meshes:
        raise ValueError("Select a tank with mesh geometry.")
    def vertices():
        for obj in meshes:
            for v in obj.data.vertices:
                yield obj.matrix_world @ v.co
    # The saved prop pivots can be far outside the tank. Measure actual vertices.
    corners = [obj.matrix_world @ Vector(c) for obj in meshes for c in obj.bound_box]
    bounds = [(min(p[i] for p in corners), max(p[i] for p in corners)) for i in range(3)]
    width, depth, height = [high-low for low, high in bounds]
    if min(width, depth, height) <= 0:
        raise ValueError("The tank needs three-dimensional geometry.")
    base = min((p.z for p in vertices()), default=None)
    if base is None:
        raise ValueError("Empty tank mesh.")
    # Some Downtown tanks have a drain below the legs. Only advance past the
    # lowest band when four separated pads surround the plan centre.
    low = sorted((p for p in vertices() if p.z <= base + .12*height), key=lambda p: p.z)
    start = 0
    while start < len(low):
        end = start+1
        while end < len(low) and low[end].z-low[start].z <= min(.025/units, height*.0008):
            end += 1
        distinct = {}
        for p in low[start:end]:
            key = (round(p.x*units, 3), round(p.y*units, 3))
            if key not in distinct or p.z < distinct[key].z:
                distinct[key] = p
        points = list(distinct.values())
        lowest = start == 0
        start = end
        if len(points) < 3:
            continue
        hull = [points[i] for i in convex_hull_2d([p.xy for p in points])]
        area = abs(sum((p.x-hull[0].x)*(q.y-hull[0].y) - (p.y-hull[0].y)*(q.x-hull[0].x)
                       for p, q in zip(hull, hull[1:]+hull[:1]))) / 2
        if area < .05*width*depth:
            continue
        if lowest:
            return points
        remaining = list(points)
        pads = []
        radius = .085*min(width, depth)
        while remaining and len(pads) < 6:
            pad = [remaining.pop()]
            for point in pad:
                near = [v for v in remaining if (v.xy-point.xy).length <= radius]
                pad.extend(near)
                for v in near:
                    remaining.remove(v)
            pads.append(pad)
        mid = Vector(tuple((a+b)/2 for a, b in bounds[:2]))
        # A central drain may end in the same height band as the four pads.
        # Remove only a compact central group, never a peripheral support.
        outer = [pad for pad in pads if any((p.xy-mid).length > .16*min(width, depth) for p in pad)]
        if remaining or len(outer) != 4 or any(len(pad) < 3 for pad in outer):
            continue
        centers = [sum(pad, Vector((0, 0, 0)))/len(pad) for pad in outer]
        if all(min(p[i] for p in centers) < mid[i]-.12*min(width, depth) and
               max(p[i] for p in centers) > mid[i]+.12*min(width, depth) for i in (0, 1)):
            return [p for pad in outer for p in pad] + centers
    raise ValueError("Could not identify distributed bearing points. Inspect the base and drain.")


def scene_buildings(context, settings):
    if not settings.buildings:
        raise ValueError("Choose the building geometry covering this block.")
    graph = context.evaluated_depsgraph_get()
    result = list(surfaces(settings.buildings, graph))
    if not result:
        raise ValueError("The building collection contains no mesh geometry.")
    for obj in context.scene.objects:
        if obj.get(TARGET) and obj.instance_collection and obj.name not in settings.buildings.all_objects:
            result.extend(surfaces(obj.instance_collection, graph, obj.matrix_world @
                                   Matrix.Translation(-obj.instance_collection.instance_offset)))
    return result


def highest(surfaces_, x, y, top):
    hits = (s.roof(x, y, top) for s in surfaces_)
    return max((z for z in hits if z is not None), default=None)


def support(points, buildings, tolerance):
    gaps = []
    for p in points:
        candidates = []
        for surface in buildings:
            # Probe from both the foot and the top of each building. Starting
            # only at the foot misses the top of a roof with embedded legs.
            for top in (p.z + tolerance, surface.high.z + tolerance):
                z = surface.roof(p.x, p.y, top)
                if z is not None:
                    candidates.append(p.z-z)
        gaps.append(min(candidates, key=abs) if candidates else None)
    return gaps


def contact_count(gaps, tolerance):
    return sum(g is not None and abs(g) <= tolerance for g in gaps)


def tank_contacts(context, settings, root, buildings):
    mesh_objects = {root, *root.children_recursive}
    if any(s.obj.original in mesh_objects for s in buildings):
        raise ValueError("Exclude the selected tank from the building collection.")
    points = bearing_points(root, context.evaluated_depsgraph_get(), settings.units)
    gaps = support(points, buildings, settings.tolerance / settings.units)
    return points, gaps


class AVENSKY_OT_survey_roofs(bpy.types.Operator):
    bl_idname = "avensky.survey_roofs"
    bl_label = "Check selected tanks"

    def execute(self, context):
        settings = context.scene.avensky_roofs
        try:
            roots = selection(context)
            buildings = scene_buildings(context, settings)
        except (ValueError, RuntimeError) as exc:
            self.report({'ERROR'}, str(exc))
            return {'CANCELLED'}
        rows = []
        for root in roots:
            try:
                points, gaps = tank_contacts(context, settings, root, buildings)
                n = contact_count(gaps, settings.tolerance / settings.units)
                seen = [g * settings.units for g in gaps if g is not None]
                gap = f"; feet minus surface {min(seen):+.3f} to {max(seen):+.3f} m" if seen else ""
                label = "contact" if n == len(points) else "review"
                rows.append(f"{root.name}: {label}, {n}/{len(points)} bearing points{gap}")
            except (ValueError, RuntimeError) as exc:
                rows.append(f"{root.name}: review, {exc}")
        report = bpy.data.texts.new("Rooftop survey")
        report.write("Building reference: " + settings.buildings.name + "\n" + "\n".join(rows) + "\n")
        self.report({'INFO'}, rows[0] if len(rows) == 1 else f"{len(rows)} tanks checked. See Text Editor > {report.name}.")
        return {'FINISHED'}


def donor_transform(points, donor, lot, settings):
    if not lot or lot.type != 'EMPTY' or lot.empty_display_type != 'CUBE':
        raise ValueError("Choose a cube Empty marking the clear parcel. Set its origin at street level.")
    axis = lot.matrix_world.to_3x3()
    if abs((axis @ Vector((0, 0, 1))).normalized().z - 1) > .0001:
        raise ValueError("Keep the parcel level. It can rotate around Z.")
    corners = [p for s in donor for p in s.corners]
    lower = [min(p[i] for p in corners) for i in range(3)]
    upper = [max(p[i] for p in corners) for i in range(3)]
    ground = lot.matrix_world.translation.z
    target_center = [(min(p[i] for p in points) + max(p[i] for p in points))/2 for i in (0, 1)]
    dx, dy = [target_center[i] - (lower[i]+upper[i])/2 for i in (0, 1)]
    ratios = []
    for p in points:
        roof = highest(donor, p.x-dx, p.y-dy, upper[2]+1/settings.units)
        if roof is None or roof <= lower[2] or p.z <= ground:
            raise ValueError("The donor has no usable roof beneath every bearing point.")
        ratios.append((p.z-ground)/(roof-lower[2]))
    scale = median(ratios)
    if abs(scale-1) > settings.max_fit / 100 + 1e-6:
        raise ValueError(f"Donor needs {scale:.2f}× its height. Choose a closer building or adjust the fit limit.")
    move = Matrix.Translation((dx, dy, ground-scale*lower[2])) @ Matrix.Diagonal((1, 1, scale, 1))
    lot_inverse = lot.matrix_world.inverted()
    for p in corners:
        local = lot_inverse @ (move @ p)
        if max(abs(local.x), abs(local.y)) > lot.empty_display_size + 1e-5:
            raise ValueError("The building would extend outside the marked clear parcel.")
    return move, scale


def add_host(context, root):
    settings = context.scene.avensky_roofs
    if any(obj.get(TARGET) == root for obj in context.scene.objects):
        raise ValueError("This tank already has a linked building. Inspect the existing placement.")
    if not settings.donor:
        raise ValueError("Choose a collection containing one complete donor building.")
    buildings = scene_buildings(context, settings)
    points, gaps = tank_contacts(context, settings, root, buildings)
    tolerance = settings.tolerance / settings.units
    if contact_count(gaps, tolerance):
        raise ValueError("Existing contact under this tank. Inspect the original roof and legs.")
    donor = list(surfaces(settings.donor, context.evaluated_depsgraph_get()))
    if not donor:
        raise ValueError("The donor collection is empty.")
    move, scale = donor_transform(points, donor, settings.lot, settings)
    placed = [Surface(s.obj, move @ s.world) for s in donor]
    for s in placed:
        for existing in buildings:
            if all(min(s.high[i], existing.high[i])-max(s.low[i], existing.low[i]) > .001/settings.units for i in range(3)):
                raise ValueError("The donor overlaps the bounds of existing architecture. Inspect the lot.")
    if contact_count(support(points, placed, tolerance), tolerance) != len(points):
        raise ValueError("Uneven roof contact after fitting. Choose a different donor.")
    # Collection instances subtract the Blender instance offset during evaluation.
    # Compensate here to preserve the donor's source-world registration.
    instance = bpy.data.objects.new("Host for " + root.name, None)
    instance.instance_type = 'COLLECTION'
    instance.instance_collection = settings.donor
    instance.matrix_world = move @ Matrix.Translation(settings.donor.instance_offset)
    instance[TARGET] = root
    context.scene.collection.objects.link(instance)
    return scale


class AVENSKY_OT_fit_roof_host(bpy.types.Operator):
    bl_idname = "avensky.fit_roof_host"
    bl_label = "Fit linked building on parcel"
    bl_options = {'REGISTER', 'UNDO'}

    def execute(self, context):
        try:
            roots = selection(context)
            if len(roots) != 1:
                raise ValueError("Select one tank to fit its host building.")
            scale = add_host(context, roots[0])
        except (ValueError, RuntimeError) as exc:
            self.report({'ERROR'}, str(exc))
            return {'CANCELLED'}
        self.report({'INFO'}, f"Linked {context.scene.avensky_roofs.donor.name} at {scale:.2f}× its original height.")
        return {'FINISHED'}


class AVENSKY_PG_roofs(bpy.types.PropertyGroup):
    buildings: PointerProperty(name="Block buildings", type=bpy.types.Collection)
    donor: PointerProperty(name="Donor building", type=bpy.types.Collection)
    lot: PointerProperty(name="Clear parcel", type=bpy.types.Object,
                         poll=lambda self, obj: obj.type == 'EMPTY' and obj.empty_display_type == 'CUBE')
    units: FloatProperty(name="Metres per scene unit", default=1, min=.000001, precision=6)
    tolerance: FloatProperty(name="Contact tolerance (m)", default=.12, min=.001, max=1)
    max_fit: FloatProperty(name="Max height change (%)", default=15, min=0, max=100)


class AVENSKY_PT_roofs(bpy.types.Panel):
    bl_label = "Rooftop survey"
    bl_idname = "AVENSKY_PT_roofs"
    bl_space_type = 'VIEW_3D'
    bl_region_type = 'UI'
    bl_category = "Avensky"

    def draw(self, context):
        layout = self.layout
        settings = context.scene.avensky_roofs
        for field in ("buildings", "units", "tolerance"):
            layout.prop(settings, field)
        layout.operator("avensky.survey_roofs")
        layout.separator()
        for field in ("donor", "lot", "max_fit"):
            layout.prop(settings, field)
        layout.operator("avensky.fit_roof_host")


classes = (AVENSKY_PG_roofs, AVENSKY_OT_survey_roofs, AVENSKY_OT_fit_roof_host, AVENSKY_PT_roofs)


def register():
    for cls in classes:
        bpy.utils.register_class(cls)
    bpy.types.Scene.avensky_roofs = PointerProperty(type=AVENSKY_PG_roofs)


def unregister():
    del bpy.types.Scene.avensky_roofs
    for cls in reversed(classes):
        bpy.utils.unregister_class(cls)


if __name__ == "__main__":
    register()
