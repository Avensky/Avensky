"""Pure, source-safe Rook garment smoothing in shared native Y-up metres.

Original and previously proposed arrays must have identical vertex indices;
faces must be triangles indexing those vertices. Companion vertices must use the
same bind frame. This guards nearest VERTEX distances, not triangle collision
or posed animation clearance. Callers must independently check face winding.
"""
import numpy as np
from scipy.spatial import cKDTree
from scipy.sparse import coo_matrix, diags


def smooth_guarded_vertices(source, proposed, companion, faces,
                            *, steps, gain, guard_metres):
    x = np.asarray(source, dtype=np.float64)
    y = np.asarray(proposed, dtype=np.float64)
    c = np.asarray(companion, dtype=np.float64)
    f = np.asarray(faces, dtype=np.int64)
    if (x.shape != y.shape or x.ndim != 2 or x.shape[1] != 3
        or c.ndim != 2 or c.shape[1] != 3 or not len(c)
        or f.ndim != 2 or f.shape[1] != 3 or not len(f)
        or f.min() < 0 or f.max() >= len(x)
        or not np.isfinite(x).all() or not np.isfinite(y).all()
        or not np.isfinite(c).all() or steps < 0
        or not (0 < gain <= 1) or not (.005 <= guard_metres <= .02)):
        raise ValueError('invalid source/proposed/companion geometry or clearance policy')
    # Tie authored UV/material seam vertices together in the smoothing field.
    # Actual exported positions, normals, skin weights and indices stay separate.
    keys = np.round(x * 1e6).astype(np.int64)
    _, first, inverse = np.unique(keys, axis=0, return_index=True, return_inverse=True)
    if np.max(np.linalg.norm((y-x) - (y-x)[first[inverse]], axis=1)) > 1e-6:
        raise ValueError('inconsistent displacement across coincident UV seams')
    delta = (y-x)[first]
    distance = cKDTree(c).query(x[first], workers=1)[0]
    amplitude = np.linalg.norm(delta, axis=1)
    cap = np.minimum(1., np.maximum(distance-guard_metres, 0) / np.maximum(amplitude, 1e-12))
    u = np.clip((distance-guard_metres)/.018, 0, 1)
    alpha = cap*u*u*(3-2*u)
    welded = inverse[f]
    edge = np.concatenate((welded[:,[0,1]], welded[:,[1,2]], welded[:,[2,0]]))
    edge = np.concatenate((edge, edge[:,::-1]))
    edge = edge[edge[:,0] != edge[:,1]]
    graph = coo_matrix((np.ones(len(edge),dtype=np.float64),
        (edge[:,0],edge[:,1])), shape=(len(first),len(first))).tocsr()
    graph.data[:] = 1.
    degree = np.maximum(np.asarray(graph.sum(axis=1)).ravel(), 1)
    graph = diags(1./degree) @ graph
    for _ in range(steps):
        alpha = np.minimum(cap, .5*alpha + .5*(graph @ alpha))
    final = x + (y-x) * (alpha[inverse]*gain)[:,None]
    seam = np.linalg.norm((final-x) - (final-x)[first[inverse]], axis=1)
    return final, {'uniquePositions': int(len(first)),
                   'maxSeamDisplacementDifferenceMetres': float(seam.max(initial=0))}
