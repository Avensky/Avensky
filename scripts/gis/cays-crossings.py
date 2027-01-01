#!/usr/bin/env python3
"""Bake the eastern SR 75 carriageway from the two Cays surveys and D24 returns.

Run from the repository root. Use the normal-room collision only for the two
physical joins. Store derived cross sections, never source triangles or LAZ.
"""
import argparse
import hashlib
import importlib
import json
from pathlib import Path

import laspy
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter1d, map_coordinates
from scipy.spatial import cKDTree

native = importlib.import_module("cays-native-grade-check")
aerial = importlib.import_module("cays-repair-survey")
ROADS = Path("frontend/src/worldBuilder/roads")
BASE = "https://rockyweb.usgs.gov/vdelivery/Datasets/Staged/Elevation/LPC/Projects/CA_SanDiegoCo_D24/CA_SanDiegoCo_2_D24/LAZ/"
TILES = {
    "487610": "9a3566ff677860c7391cbb95119df77fd7cf0eaf01ade6f7c40a825a59980f09",
    "486609": "ffcc3d247181eff283f0483b09abaa5a53dfba5291b702adffb9e85947ae676e",
    "486610": "b01ee296bc850816fb33012d4da181e7d460f2c17d307332f26c6e5c426baab4",
    "487609": "eefda3f6609b40e8feb10098d978ec9ddaf3041eb968867624dff54c692fa6d6",
}
ORIGIN = (484724.3651178514, 3619815.3866035114)
SOUTH, NORTH = 10798, 9376
DATUM = 2.


def returns(cache):
    """Read the same UTM and NAVD88 frame as the installed regional package."""
    pieces = []
    for tile, expected in TILES.items():
        path = cache / f"USGS_LPC_CA_SanDiegoCo_D24_11SMS{tile}.laz"
        with path.open("rb") as file:
            if hashlib.file_digest(file, "sha256").hexdigest() != expected:
                raise ValueError(f"Unrecognized D24 point cloud {tile}")
        with laspy.open(path) as src:
            records = list(src.header.vlrs) + list(src.header.evlrs or [])
            wkt = next(v.string for v in records if v.record_id == 2112)
            if not all(s in wkt for s in ('"EPSG","6340"', '"EPSG","5703"', "Geoid18")):
                raise ValueError(f"Wrong D24 projection or height reference in {tile}")
            for chunk in src.chunk_iterator(500_000):
                x = np.asarray(chunk.x) - ORIGIN[0]
                z = ORIGIN[1] - np.asarray(chunk.y)
                cl = np.asarray(chunk.classification)
                # Coarse screening only. The northbound sample and the separate
                # southbound bridge fit have disjoint classes and footprints.
                use = ((z > NORTH-30) & (z < SOUTH+16) &
                       (abs(x - (2192 + .28*(z-9502))) < 74) &
                       np.isin(cl, [1, 2, 17]) & ~np.asarray(chunk.withheld, bool))
                pieces.append(np.column_stack([x[use], z[use], np.asarray(chunk.z)[use], cl[use]]))
    return np.concatenate(pieces)


def western_deck(cloud):
    """Recover the actual footprint of 57 0332L instead of lifting every nearby road."""
    xyz = cloud[(cloud[:, 3] == 17) & (abs(cloud[:, 0]-2330) < 45) &
                (abs(cloud[:, 1]-10100) < 45), :3]
    if len(xyz) < 1500:
        raise ValueError("Insufficient bridge deck returns at the Cays")
    origin = np.mean(xyz[:, :2], axis=0)
    direction = np.linalg.eigh(np.cov(xyz[:, :2].T))[1][:, 1]
    if direction[1] < 0:
        direction *= -1
    right = np.array([direction[1], -direction[0]])
    along, across = ((xyz[:, :2]-origin) @ np.column_stack([direction, right])).T
    ends = np.percentile(along, [.5, 99.5])
    sides = np.percentile(across, [1, 99])
    if not 31 < np.ptp(ends) < 37 or not 10 < np.ptp(sides) < 14:
        raise ValueError("Unexpected dimensions of the west bridge")
    # The axis follows the long side of the cloud. Median positions on
    # successive short pieces remove bias from uneven flight-line density.
    rows = []
    for station in np.linspace(*ends, 18):
        mask = (abs(along-station) <= 1.2) & (abs(across-np.mean(sides)) < 1.5)
        if mask.sum() < 12:
            raise ValueError("Missing class 17 bridge profile")
        x, z = origin + direction*station + right*np.mean(sides)
        rows.append([x, z, np.median(xyz[mask, 2])])
    bounds = np.r_[xyz[:, :2].min(axis=0), xyz[:, :2].max(axis=0)]
    return dict(bridge="57 0332L", points=len(xyz), boundsXZ=np.round(bounds, 3).tolist(),
                widthM=round(float(np.ptp(sides)), 2),
                lengthM=round(float(np.ptp(ends)), 2), centerNavd88=np.round(rows, 3).tolist())


def pavement_edges(previous, cache, z):
    """Resample the signed concrete boundaries where the old survey stopped."""
    survey = json.loads((ROADS/"caysRepairSurvey.json").read_bytes())
    north = json.loads((ROADS/"caysNorthSurvey.json").read_bytes())
    sha = hashlib.sha256((cache/"naip22.png").read_bytes()).hexdigest()
    if sha != north["source"]["sha256"]:
        raise ValueError("Unexpected Cays approach pixels")
    _, crops = aerial.read_crops(cache)
    crop = np.asarray(Image.open(cache/"naip22.png").convert("L"), dtype=float)
    sections = [[r["z"], r["westX"], r["eastX"]] for r in previous["crossSections"]]
    for span in survey["spans"]:
        sections.extend(row[:3] for row in span["sections"] if row[0] < sections[-1][0])
    rows = np.array(sections[::-1])
    if rows[-1, 0] != 10744 or rows[0, 0] != 9364 or np.any(np.diff(rows[:, 0]) <= 0):
        raise ValueError("Cays survey registration changed")
    center = rows[:, 1:].mean(axis=1)
    slope = (center[-1]-center[-9])/16
    def axis(at):
        return np.interp(at, rows[:, 0], center) + slope*np.maximum(0, at-rows[-1, 0])

    # Refit the three holds (two nearby structures and the southern run-in).
    # Find the bay-side contrast first. The median edge can be obscured by
    # a left pocket, so reject picks outside the two-lane width envelope.
    left, right = [np.interp(z, rows[:, 0], col) for col in rows[:, 1:].T]
    windows = [(h["northZ"], h["southZ"]) for h in survey["holds"]] + [(10744, SOUTH+8)]
    evidence = []
    for low, high in windows:
        zs = np.arange(low-10, high+11)
        offset = np.arange(-8., 9., .1)
        picks = []
        for s in zs:
            t = np.arange(s-3, s+4, dtype=float)
            coords = axis(t)[:, None] + offset
            if s > 10340:
                img, x0, z0, pixel = crop, 2380, 10319.95, .3
            else:
                meta, img = next((m, img) for m, img in crops if m["z0"] <= s < m["z0"] + m["height"]/2)
                x0, z0, pixel = meta["x0"], meta["z0"], .5
            v = np.broadcast_to((t[:, None]-z0)/pixel-.5, coords.shape)
            scan = np.median(map_coordinates(img, [v, (coords-x0)/pixel-.5], order=1, mode="nearest"), axis=0)
            gradient = gaussian_filter1d(scan, 3.5, order=1)/.1
            candidates = np.flatnonzero((offset > 2.4) & (offset < 5.9))
            e = candidates[np.argmin(gradient[candidates])]
            width = (offset[e]-offset)/np.hypot(1, (axis(s+2)-axis(s-2))/4)
            candidates = np.flatnonzero((width > 6.65) & (width < 7.9))
            w = candidates[np.argmax(gradient[candidates])]
            if gradient[e] < -12:
                west = axis(s)+offset[w] if gradient[w] > 10 else np.nan
                picks.append([s, west, axis(s)+offset[e]])
        picked = np.array(picks)
        if len(picks) < .65 * len(zs):
            raise ValueError(f"Ambiguous edge picks at {low}")
        patch = (z > low) & (z <= high)
        errors = []
        # Through the mouth of the side road the east edge is continuous.
        # Support the obscured left edge with the adjacent traveled width.
        missing = ~np.isfinite(picked[:, 1])
        known = picked[~missing]
        if len(known) < .65 * len(zs) or np.max(np.diff(known[:, 0])) > 12:
            raise ValueError("Insufficient control beside the side road")
        picked[missing, 1] = picked[missing, 2] - np.interp(
            picked[missing, 0], known[:, 0], known[:, 2]-known[:, 1])
        for i, boundary in enumerate([left, right], 1):
            fit = aerial.highway_edge(picked[:, 0], picked[:, i])
            values = fit(z[patch])
            for end, direction in [(low, 1), (high, -1)]:
                if end > 10744:
                    continue
                x = np.interp(end, rows[:, 0], rows[:, i])
                derivative = (x - np.interp(end-direction*4, rows[:, 0], rows[:, i]))/(direction*4)
                dz = z[patch]-end
                t = np.minimum(1, abs(dz)/20)
                values += (x-fit(end))*(1-3*t*t+2*t**3) + dz*(derivative-fit.derivative()(end))*(1-t)**2
            boundary[patch] = values
            observed = known if i == 1 else picked
            errors.extend(abs(fit(observed[:, 0])-observed[:, i]))
        evidence.append(dict(northZ=low, southZ=high, eastPicks=len(picked), westPicks=len(known),
                             p95EdgeResidualM=round(float(np.percentile(errors, 95)), 3)))
    return left, right, evidence


def height_controls(cloud, z, left, right):
    """Measure the tops of both travel lanes. Discard traffic and low returns.

    D24 assigns the road over the small pedestrian culvert to ground, unlike
    the west span's class 17 deck. Require both a local ground cluster and
    many independent discrete returns at the surface of each lane.
    """
    x, south, _, cl = cloud.T
    center = (left + right) / 2
    within = abs(x-np.interp(south, z[::-1], center[::-1])) < 6
    surface = cloud[within & (cl != 17)]
    if np.any(within & (cl == 17)):
        raise ValueError("A classified deck intersects the fitted through lanes")
    ground = surface[surface[:, 3] == 2]
    ground_index = cKDTree(ground[:, :2])
    full_index = cKDTree(surface[:, :2])
    heights, evidence = [], []
    for fraction in (.25, .75):
        at = np.column_stack([left + fraction*(right-left), z])
        anchors = ground_index.query_ball_point(at, 2.8)
        nearby = full_index.query_ball_point(at, 1.2)
        observations, counts = [], []
        for query, anchor, hits in zip(at, anchors, nearby):
            if len(anchor) < 3:
                raise ValueError(f"No D24 pavement anchor near {query}")
            grade = np.median(ground[anchor, 2])
            samples = surface[hits, 2]
            use = samples[abs(samples-grade) <= .12]
            if len(use) < 10:
                raise ValueError(f"No D24 road cluster near {query}")
            observations.append(np.median(use))
            counts.append(len(use))
        values = np.array(observations)
        smooth = gaussian_filter1d(values, 2.5, mode="nearest")
        error = abs(values - smooth)
        if error.max() > .1:
            raise ValueError("Road grade has an unsupported change")
        heights.append(smooth)
        evidence.append(dict(minReturns=min(counts), p95ResidualM=round(float(np.percentile(error, 95)), 4),
                             maxResidualM=round(float(error.max()), 4)))
    return np.column_stack(heights), evidence


def easing(t):
    value = np.clip(t, 0., 1.)
    return value**2 * (3-2*value)


def fit(z, left, right, heights, layers):
    """Grade the concrete and feather the shoulders back to the installed surface."""
    def contact(x, south):
        xy = np.column_stack([x.ravel(), south.ravel()])
        ground, road = (layers[k].query(xy).reshape(x.shape) for k in (1, 2))
        paved = np.isfinite(road) & (~np.isfinite(ground) | (road >= ground-.015))
        return np.where(paved, road, np.nan), ground

    inside = (z <= SOUTH) & (z >= NORTH)
    approach = easing((z-10744)/(SOUTH-10744))
    departure = easing((9426-z)/(9426-NORTH))
    # Both original tips need pavement support across the entire width with a
    # 20 cm margin. Select the easternmost continuous join, on the old road.
    offsets = []
    for mask in (z >= SOUTH, z <= NORTH):
        shifts = np.arange(0., 4.51, .05)
        widths = np.linspace(0, 1, 27)
        x = left[mask, None] + widths*(right[mask, None]-left[mask, None]+.25)
        x = x[:, :, None] - shifts
        road, _ = contact(x, np.broadcast_to(z[mask, None, None], x.shape))
        valid = np.flatnonzero(np.all(np.isfinite(road), axis=(0, 1)))
        if not len(valid):
            raise ValueError("No full-width paved terminal")
        offsets.append(round(float(shifts[valid[0]] + .08), 3))
    shift = offsets[0]*approach + offsets[1]*departure
    left, right = left-shift, right-shift
    center = (left+right)/2
    factor = np.hypot(1., np.gradient(center, z))
    width = (right-left)/factor
    if np.any((width < 6.5) | (width > 8.0)):
        raise ValueError("Unexpected two-lane width")
    # Where the image does not separate the pavement margin from a turn
    # pocket, use a conservative apron within the observed paved band.
    shoulder = 2.55*factor
    shoulder = shoulder*(1-approach-departure)+.20*(approach+departure)
    xx = np.column_stack([left, center, right, right+shoulder])
    road, ground = contact(xx, np.broadcast_to(z[:, None], xx.shape))
    slope = (heights[:, 1] - heights[:, 0]) / ((right-left)/2)
    yy = heights.mean(axis=1)[:, None] - DATUM + (xx-center[:, None])*slope[:, None]
    for at, weight in ((SOUTH, approach), (NORTH, departure)):
        i = np.flatnonzero(z == at)[0]
        if not np.isfinite(road[i]).all():
            raise ValueError("Missing tire surface at terminal")
        yy += weight[:, None] * (road[i]-yy[i])
    for col in (0, 3):
        edge = np.where(np.isfinite(road[:, col]), road[:, col], ground[:, col])
        error = np.where(np.isfinite(edge), edge-yy[:, col], 0.)
        limit = .09 if col == 0 else .19
        # Limit individual mismatches before smoothing. A sharp change from
        # old asphalt to terrain must not introduce a step at the lane edge.
        blend = gaussian_filter1d(np.clip(error, -limit, limit), 4., mode="nearest")
        yy[:, col] += blend * (1-approach-departure)
    rows = np.column_stack([z, xx[:, 0], yy[:, 0], xx[:, 1], yy[:, 1],
                            xx[:, 2], yy[:, 2], xx[:, 3], yy[:, 3]])
    runouts = {}
    for lane, column in (("inner", 0), ("outer", 1)):
        x = xx[:, column:column+2].mean(axis=1)[~inside]
        old, _ = contact(x, z[~inside])
        if not np.isfinite(old).all():
            raise ValueError("Unpaved steering runout")
        runouts[lane] = np.round(np.column_stack([x, old, z[~inside]]), 4).tolist()
    return np.round(rows[inside], 4), offsets, runouts


def pedestrian_crossing(cloud, rows):
    """Keep the two low outdoor samples separate from the measured traffic surface."""
    portals = []
    for x, z in ((2152, 9509), (2207, 9488)):
        ground = cloud[(cloud[:, 3] == 2) & (abs(cloud[:, 0]-x) < 1.5)
                       & (abs(cloud[:, 1]-z) < 2.) & (cloud[:, 2] < 3)]
        if len(ground) < 5:
            raise ValueError("Unconfirmed pedestrian approach")
        portals.append(np.round(np.median(ground[:, :3], axis=0), 3).tolist())
    # Intersect the line between the outdoor samples with the real divider.
    # This estimates the crossing station only. It supplies no interior height.
    (x0, z0, _), (x1, z1, _) = portals
    residual = rows[:, 0] - z0 - (z1-z0)*(rows[:, 3]-x0)/(x1-x0)
    i = int(np.argmin(abs(residual)))
    return dict(bridge="57 0333", approaches=portals, nearestZ=int(rows[i, 0]))


def build(previous, cache, room):
    cloud = returns(cache)
    deck = western_deck(cloud)
    z = np.arange(SOUTH+8, NORTH-13, -2.)
    left, right, edge_quality = pavement_edges(previous, cache, z)
    heights, grade_quality = height_controls(cloud, z, left, right)
    layers = native.read_layers(room, ORIGIN, np.column_stack([left, z]))
    rows, offsets, runouts = fit(z, left, right, heights, layers)
    if not np.isfinite(rows).all():
        raise ValueError("Missing fitted surface")
    station = np.hypot(np.diff(rows[:, 0]), np.diff(rows[:, 3]))
    bend = np.diff(np.arctan(np.diff(rows[:, 3]) / np.diff(rows[:, 0])))
    if np.max(abs(bend)) > .019 or np.max(abs(np.diff(rows[:, 4])) / station) > .02:
        raise ValueError("Abrupt lane transition in northbound SR 75")
    for col in (2, 4):
        y = (rows[:, col]+rows[:, col+2])/2.
        if np.max(abs(np.diff(y))/station) > .01:
            raise ValueError("Abrupt change of lane height after fitting the outside edges")
    return dict(version=2, rows=rows.tolist(), runouts=runouts,
                westDeck=deck, pedestrian=pedestrian_crossing(cloud, rows),
                source=dict(utm=6340, navd88AtZeroM=DATUM, cloudBase=BASE, tiles=TILES,
                            normalManifestSha256=native.MANIFEST_PIN, collisionSha256=native.COLLISION_PIN,
                            edgeFit=edge_quality, laneFit=grade_quality, tipSetbackXM=offsets,
                            shoulder="2.55 m nominal apron tapering to native joins",
                            lengthM=round(float(station.sum()), 3)))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("network", "cache", "room", "output"):
        parser.add_argument(name, type=Path)
    args = parser.parse_args()
    network = json.loads(args.network.read_bytes())
    data = build(network["caysPassage"], args.cache, args.room)
    args.output.write_text(json.dumps(data, separators=(",", ":"), allow_nan=False)+"\n")
