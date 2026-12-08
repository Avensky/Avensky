"""Pure geometry helpers for Rook's offline authored vest/waist refit.

Assume both garments and actor are evaluated in the SAME Z-up world-metre frame.
Never run these helpers directly in gameplay (the Blender adapter is offline).
"""
from math import copysign


def percentile(values, quantile):
    values = sorted(values)
    if not values:
        raise ValueError('empty body section')
    position = (len(values) - 1) * quantile
    left = int(position)
    blend = position - left
    return values[left] * (1 - blend) + values[min(left + 1, len(values) - 1)] * blend


def body_bands(body_points, z, half_height=.035):
    section = [point for point in body_points if abs(point[2] - z) <= half_height]
    if len(section) < 12:
        section = sorted(body_points, key=lambda p: abs(p[2] - z))[:128]
    if len(section) < 12:
        raise ValueError('requires at least 12 body surface vertices')
    center = [percentile([p[i] for p in section], .5) for i in (0, 1)]
    radius = [percentile([abs(p[i] - center[i]) for p in section], .95) for i in (0, 1)]
    if any(x < .015 for x in radius):
        raise ValueError('body band dimensions are implausible; check transforms')
    return center, radius


def garment_adjustment(point, center, radius, *, margin=.016, ease=1.16,
                       maximum_shift=.018):
    """Tighten excessive radial gaps without ever forcing points toward skin.

    Per-axis radial target is above the 95th-percentile body band by margin.
    Decorative hardware inside the target is left untouched. The <=18mm
    displacement cap keeps this a candidate pass, never an automatic approval.
    """
    result = list(point)
    for axis in (0, 1):
        delta = point[axis] - center[axis]
        target_radius = max(radius[axis] * ease, radius[axis] + margin)
        excess = max(0., abs(delta) - target_radius)
        if excess > 0:
            result[axis] -= copysign(min(excess, maximum_shift), delta)
    return result


def smooth_pass(points, body_points, *, ease=1.16, maximum_shift=.018):
    """Candidate vertex coordinates, preserving indices, UVs and skin groups."""
    if not body_points or not points:
        raise ValueError('body and garment both need vertices')
    minz, maxz = min(p[2] for p in body_points), max(p[2] for p in body_points)
    out, movement = [], 0.
    cache = {}
    for p in points:
        if p[2] < minz or p[2] > maxz:
            out.append(list(p))
            continue
        key = round(p[2] / .025)
        if key not in cache:
            cache[key] = body_bands(body_points, p[2])
        center, radius = cache[key]
        moved = garment_adjustment(p, center, radius, ease=ease, maximum_shift=maximum_shift)
        movement = max(movement, max(abs(moved[i] - p[i]) for i in range(3)))
        out.append(moved)
    return out, movement
