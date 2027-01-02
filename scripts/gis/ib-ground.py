"""Fit Imperial Beach dirt to LiDAR and to the approved road installation.

python3 scripts/gis/ib-ground.py ground.bin normal/collision.bin [--check]

ground.bin is the unscaled Float32 ENVI mosaic of 12 USGS half-metre
CA_SanDiegoCo_2_D24 tiles (EPSG:6340, NAVD88). See docs/road-reviews.md.
Only the fitted, page-aligned heights are part of the game.
"""
import argparse
import hashlib
import json
import struct
from pathlib import Path

import numpy as np
from scipy.ndimage import gaussian_filter, distance_transform_edt
from scipy.spatial import cKDTree

ROOT = Path(__file__).resolve().parents[2]
WORLD = ROOT / "avenlab-server/src/world"
ROADS = ROOT / "frontend/src/worldBuilder/roads"
DEM = "6c37d47e9b51222a61d373e3cce47d3b4991a133c9053a3d4579c87c8c35597d"
NATIVE = "3120008244452b3ae9a5c2d899f2563d4e42435ff78ba9e3e4a63b926ee2e14c"
# Integer AVMIX page coordinates differ from game metres by a fixed offset.
DX, DZ = -0.3651178514, 0.3866035114
STEP, UNITS = 5, 200
# West, north, east, south. Leave the tidal channel, marsh, freeway and
# signed interchange cuts alone. Shared edges are solved in one field.
BOXES = [
    (2896, 14605, 4216, 15465),  # Old Palm, Seacoast, IB Blvd
    (4006, 14525, 4216, 14605),  # 7th and the Strand fork
    (4216, 14735, 4486, 15475),  # missing ground behind Palm to 9th
    (3156, 15465, 4216, 15475),  # southern shoulder east of the marsh
    (6636, 14745, 6766, 15405),  # east of Saturn
    # Follow the dry side of the diagonal channel by Cerrissa. Never
    # bridge the channel to Green St with a rectangular heightfield.
    *[(6766, z, 6826 + z - 14875, z + 10) for z in range(14865, 14955, 10)],
    (6766, 14955, 6906, 14975),
    (6766, 14975, 6916, 15185),  # Elm, Raedel and Barsanti
]
W, N, E, S = 2896, 14525, 6916, 15475
X, Z = np.meshgrid(np.arange(W, E+1, STEP), np.arange(N, S+1, STEP))
MASK = np.zeros(X.shape, dtype=bool)
for west, north, east, south in BOXES:
    MASK |= (X >= west) & (X <= east) & (Z >= north) & (Z <= south)


def checked(path, expected):
    with path.open('rb') as f:
        if hashlib.file_digest(f, 'sha256').hexdigest() != expected:
            raise ValueError(f"Unexpected input {path.name}")


def read(name):
    return json.loads((WORLD / (name + '.json')).read_text())


def targets(dem):
    checked(dem, DEM)
    source = np.memmap(dem, mode='r', dtype='<f4', shape=(4000, 12000))
    # The half-metre cells meet at every integer UTM vertex. Take the
    # centred ground median over one square metre to suppress isolated spikes.
    col, row = 2*(X+484724-487000), 2*(3606000-3619815+Z)
    y = np.median([source[row+j, col+i] for j in (-1, 0) for i in (-1, 0)], axis=0)
    y = y.astype(float) - .765  # NOAA 9410120 local mean sea level
    if not np.isfinite(y).all() or y.min() < -20:
        raise ValueError("missing DEM elevations")
    trace = json.loads((ROADS / 'palmShoreTrace.json').read_text())
    grid = json.loads((ROADS / 'palmGridTrace.json').read_text())
    axes = [*trace['routes'].values(), *trace['links'].values(),
            grid['saturn'], grid['coronadoWest'], grid['street18']]
    points = []
    for path in axes:
        for a, b in zip(path, path[1:]):
            points.extend(np.linspace(a, b, 1+int(np.ceil(np.linalg.norm(np.subtract(a, b))/2))))
    distance = cKDTree(points).query(np.column_stack([X.ravel()+DX, Z.ravel()+DZ]))[0].reshape(X.shape)
    # Preserve street relief. Blend out lot-scale bumps over a 25 m band
    # instead of flattening each parcel against a different horizontal plane.
    t = np.clip((distance-10)/25, 0., 1.)
    w = t*t*(3-2*t)
    road = gaussian_filter(y, sigma=.55)
    interior = gaussian_filter(y, sigma=4.)
    return road + w*(interior-road)


def ties():
    p = read('streetGround')['patches'][1]
    if p['step'] != 10 or abs(p['x']-4216-DX) > 1e-6 or abs(p['z']-14195-DZ) > 1e-6:
        raise ValueError("Changed IB lattice")
    old = np.array(p['rows'])
    # Interpolate only edges actually owned by older complete cells. Both
    # cm endpoints and their half-cm midpoints survive output quantization.
    fixed = np.full(X.shape, np.nan)
    r, c = np.where(np.minimum.reduce([old[:-1,:-1],old[1:,:-1],old[:-1,1:],old[1:,1:]]) > 0)
    for j, i in [(0,0),(0,1),(1,0),(1,1),(0,2),(2,0),(2,1),(1,2),(2,2)]:
        u, v = (4216-W)//5 + 2*c+i, (14195-N)//5 + 2*r+j
        k = (u>=0) & (v>=0) & (u<X.shape[1]) & (v<X.shape[0])
        if i == j == 1:
            if MASK[v[k],u[k]].any():
                raise ValueError("overlapping old and new page")
            continue
        fixed[v[k], u[k]] = (old[r+j//2,c+i//2]+old[r+(j+1)//2,c+(i+1)//2])[k]/200
    fixed[~MASK] = np.nan
    return fixed


def frozen_faces(path):
    checked(path, NATIVE)
    data = path.read_bytes()
    n = struct.unpack_from('<I', data, 24)[0]
    start = 32
    for _ in range(n):
        e, north, kind = struct.unpack_from('<iiI', data, start)
        x, z = e-484724, 3619815-north
        start += 12
        for layer in (0, 1):
            if kind+layer == 2:
                continue
            nv, nf = struct.unpack_from('<II', data, start)
            start += 8
            if any(l<=x<r and t<=z<b for l,t,r,b in BOXES):
                vertices = np.frombuffer(data, '<f4', nv*3, start).reshape(-1, 3)
                ids = np.frombuffer(data, '<u4', nf*3, start+12*nv).reshape(-1, 3)
                yield vertices[ids].astype(float)
            start += 12*(nv+nf)


def caps(path):
    # Fit to the exposed Old Palm turns and the frozen native surface. The
    # dirt backing inside the model sits below its own raised road edges.
    rainbow = read('palmRainbow')
    faces = np.concatenate([rainbow['street'], rainbow['deck'], read('palmWest')['deck'],
                            *frozen_faces(path)])
    cap = np.full(X.shape, np.inf)
    controls = []
    for a,b in zip(range(3),[1,2,0]):
        # Bound each edge at <=1 m intervals. Opposite road corners are
        # sampled too, including triangles longer than a physics page.
        first, last = faces[:,a], faces[:,b]
        lengths = np.maximum(1, np.ceil(np.linalg.norm(last-first, axis=1)).astype(int))
        for step in np.unique(lengths):
            controls.append(np.linspace(first[lengths==step],last[lengths==step],step+1).reshape(-1,3))
    x,y,z = np.concatenate(controls).T
    # Bound all corners under each sample conservatively, leaving a
    # 6.5 cm clearance for the installed road, before fitting to seams.
    i,j = np.floor((x-W-DX)/STEP).astype(int),np.floor((z-N-DZ)/STEP).astype(int)
    for c,r in [(i,j),(i+1,j),(i,j+1),(i+1,j+1)]:
        inside = (c>=0)&(r>=0)&(c<cap.shape[1])&(r<cap.shape[0])
        np.minimum.at(cap, (r[inside], c[inside]), y[inside]-.065)
    return cap


def limit(a, slope):
    # L1 lower envelope, bounded independently in both lattice directions.
    b = a.copy()
    for t in (b, b.T):
        for rows in (t, t[::-1]):
            for i in range(1, len(rows)):
                np.minimum(rows[i], rows[i-1] + slope, out=rows[i])
    return b


def fit(dem, collision):
    base, edge, cap = targets(dem), ties(), caps(collision)
    pinned = np.isfinite(edge)
    # Blend measured heights into existing support, preserving the exact
    # heights at every shared vertex. Neither source is shifted citywide.
    dist, nearest = distance_transform_edt(~pinned, return_indices=True)
    t = np.clip(dist*STEP/85, 0., 1.)
    correction = np.where(pinned, edge - base, 0.)[tuple(nearest)]
    target = base + (1-t*t*(3-2*t))*gaussian_filter(correction, 2.)
    # At surveyed road edges, raise a low field as well as cutting tall
    # terrain. A cap alone can leave a cliff when leaving the pavement.
    anchors = np.isfinite(cap) & MASK & ~pinned
    d, near = distance_transform_edt(~anchors, return_indices=True)
    weight = np.clip(1-d*STEP/55,0.,1.)
    gap = np.where(anchors,cap-target,0.)[tuple(near)]
    target += weight*weight*(3-2*weight)*gaussian_filter(gap,1.5)
    target = np.where(anchors, cap, target)
    target = np.where(MASK, target, np.inf)
    target[pinned] = edge[pinned]
    slope = .105 * STEP
    # Bound both descent and ascent at the unmodifiable legacy edge.
    low = -limit(np.where(pinned,-edge,np.inf), slope)
    h = np.maximum(low, limit(target,slope))
    quant = np.rint(h * UNITS).astype(np.int32)
    # Round the Donax south lot crest where the 10.5% grade ends.
    # Two passes along travel only, fading out across the lot. Keep
    # the original snapped control points and check the grade below.
    for _ in range(2):
        src = quant.copy()
        for x in range(2996, 3027, STEP):
            i = (x-W)//STEP
            weight = min(3, (x-2991)//STEP, (3031-x)//STEP)
            for z in range(14810, 14831, STEP):
                j = (z-N)//STEP
                if pinned[j,i] or anchors[j,i]:
                    raise ValueError('Donax lot overlaps installed surface')
                delta = np.dot([1,4,-10,4,1], src[j-2:j+3,i])
                quant[j,i] += (weight*delta + 24)//48
    if np.any((quant[MASK]<100)|(quant[MASK]>7000)):
        raise ValueError('ground height range')
    if not np.array_equal(quant[pinned],np.rint(edge[pinned]*UNITS)):
        raise ValueError('seam mismatch')
    patches=[]
    for w,n,e,s in BOXES:
        rows=quant[(n-N)//STEP:(s-N)//STEP+1,(w-W)//STEP:(e-W)//STEP+1]
        if max(np.abs(np.diff(rows,axis=i)).max() for i in (0,1)) > 105:
            raise ValueError('grade limit')
        patches.append(dict(x=w+DX,z=n+DZ,step=STEP,rows=rows.tolist()))
    print('Shared nodes', pinned.sum(), 'heights', quant[MASK].min()/UNITS,quant[MASK].max()/UNITS)
    return dict(unitsPerMetre=UNITS,patches=patches)


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('ground', type=Path)
    parser.add_argument('collision', type=Path)
    parser.add_argument('--check', action='store_true')
    args=parser.parse_args()
    data=fit(args.ground,args.collision)
    output=json.dumps(data,separators=(',',':')).replace('],[','],\n[')+'\n'
    destination=WORLD/'ibGround.json'
    if args.check:
        if output!=destination.read_text():
            raise SystemExit('Regenerate ibGround.json')
    else:
        destination.write_text(output)
