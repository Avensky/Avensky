#!/usr/bin/env python3
"""Tessellate exact #657 shoreline bands into a private, seam-conforming XZ plan.

This is a horizontal terrain constraint, not a native collider or bathymetry.
No fills, coastline smoothing, freshwater edits, roads or installed map writes.
"""
from bisect import bisect_left, bisect_right
from collections import defaultdict
from hashlib import sha256
from pathlib import Path
import argparse
import json
import math
import subprocess

PIN = '8936913b77ce71f693213561c2d261402719a2d1'
FRAME = {'bounds': [-117.43,31.795,-116.475,33.255],
         'origin': [-117.163,32.716], 'horizontalScale': .125, 'verticalScale': .28}
# Canonicalize numerical clipping intersections at sub-nanometre world precision.
# No coordinate rescaling or shoreline simplification is permitted.
PRECISION = 10
TOL = 1e-7


def point(x,z):
    return (round(x, PRECISION), round(z, PRECISION))


def cross(a,b,c):
    return (b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])


def area(poly):
    if len(poly)<3:return 0.
    return math.fsum(cross(poly[0],poly[i],poly[i+1]) for i in range(1,len(poly)-1))/2


def canonical_polygon(poly):
    out=[]
    for p in poly:
        p=point(*p)
        if not out or p!=out[-1]:out.append(p)
    if len(out)>1 and out[0]==out[-1]:out.pop()
    return out


def clip(poly, axis, bound, minimum):
    """Convex clipping with a shared ordering-independent intersection."""
    def inside(p):return p[axis]>=bound if minimum else p[axis]<=bound
    out=[]
    for a,b in zip(poly, poly[1:]+poly[:1]):
        if inside(a)!=inside(b):
            lo,hi=sorted((a,b),key=lambda p:p[axis])
            t=(bound-lo[axis])/(hi[axis]-lo[axis]); other=1-axis
            hit=[0.,0.];hit[axis]=bound
            hit[other]=lo[other]+t*(hi[other]-lo[other])
            out.append(tuple(hit))
        if inside(b):out.append(b)
    return canonical_polygon(out)


def validate_source(source):
    if source.get('version')!=1 or source.get('kind')!='coastal-plan-source' or source.get('activation')!='inactive':
        raise ValueError('Expected inactive #657 coastal plan source v1')
    if source.get('frameRevision')!=PIN or source.get('frame')!=FRAME:
        raise ValueError('Unexpected coastline origin/scale/frame revision')
    hashes=source.get('sourceSha256',{})
    if any(not isinstance(hashes.get(k),str) or len(hashes[k])!=64 or
           any(c not in '0123456789abcdef' for c in hashes[k])
           for k in ('frame','coast','bays','wetlands')):
        raise ValueError('Missing source receipt hashes')
    domain=source.get('domain',[])
    if len(domain)!=4 or not all(math.isfinite(v) for v in domain):raise ValueError('Invalid domain')
    west,north,east,south=domain
    if not west<east or not north<south:raise ValueError('Invalid domain')
    bands=source.get('bands',[])
    if not bands or source.get('metrics',{}).get('unresolvedBands')!=0:raise ValueError('Incomplete source')
    expected={'land':0.,'water':0.}; prev=north
    for band in bands:
        a,b=band['z0'],band['z1']
        if not all(math.isfinite(v) for v in (a,b)) or a!=prev or b<=a:raise ValueError('Missing/crossed band')
        spans=band['spans']; front=back=west
        if len(spans)%2!=0:raise ValueError('Expected Pacific-to-mainland alternating parity')
        for i,(l0,r0,l1,r1,surface) in enumerate(spans):
            if surface!=('water' if i%2==0 else 'land') or not all(math.isfinite(v) for v in (l0,r0,l1,r1)):
                raise ValueError('Invalid span class/coordinate')
            if abs(l0-front)>TOL or abs(l1-back)>TOL or r0<l0-TOL or r1<l1-TOL:
                raise ValueError('Nonpartitioned shoreline span')
            front,back=r0,r1
            expected[surface]+=((r0-l0)+(r1-l1))*(b-a)/2
        if abs(front-east)>TOL or abs(back-east)>TOL:raise ValueError('Incomplete stripe')
        prev=b
    if prev!=south:raise ValueError('Uncovered domain end')
    return expected


def strip_patches(source,tile_size):
    """Clip each source trapezoid to fixed world-sector boundaries."""
    for band in source['bands']:
        z0,z1=band['z0'],band['z1']
        for l0,r0,l1,r1,surface in band['spans']:
            poly=canonical_polygon([(l0,z0),(r0,z0),(r1,z1),(l1,z1)])
            if area(poly)<=0:continue
            minx,maxx=min(p[0] for p in poly),max(p[0] for p in poly)
            ix0,ix1=math.floor(minx/tile_size),math.ceil(maxx/tile_size)
            iz0,iz1=math.floor(z0/tile_size),math.ceil(z1/tile_size)
            for iz in range(iz0,iz1):
                row=clip(clip(poly,1,iz*tile_size,True),1,(iz+1)*tile_size,False)
                if area(row)<=0:continue
                for ix in range(ix0,ix1):
                    part=clip(clip(row,0,ix*tile_size,True),0,(ix+1)*tile_size,False)
                    if area(part)>0:yield (ix,iz),surface,part


def conform_polygons(patches):
    """Split horizontal event edges and vertical sector edges at every neighbor vertex.

    A coastline island may collapse to a point on a band event. Without this
    step its adjacent long edge would have a hanging vertex and later terrain
    heights could crack along the edge. Vertical sector cuts use the same rule.
    """
    xs_at_z=defaultdict(set); zs_at_x=defaultdict(set)
    for _,_,poly in patches:
        for x,z in poly:
            xs_at_z[z].add(x);zs_at_x[x].add(z)
    xs_at_z={z:sorted(v) for z,v in xs_at_z.items()};zs_at_x={x:sorted(v) for x,v in zs_at_x.items()}
    for tile,surface,poly in patches:
        refined=[]
        for a,b in zip(poly,poly[1:]+poly[:1]):
            refined.append(a)
            if a[1]==b[1] and a[0]!=b[0]:
                vals=xs_at_z[a[1]];lo,hi=sorted((a[0],b[0]))
                mids=vals[bisect_right(vals,lo):bisect_left(vals,hi)]
                if b[0]<a[0]:mids.reverse()
                refined.extend((x,a[1]) for x in mids)
            elif a[0]==b[0] and a[1]!=b[1]:
                vals=zs_at_x[a[0]];lo,hi=sorted((a[1],b[1]))
                mids=vals[bisect_right(vals,lo):bisect_left(vals,hi)]
                if b[1]<a[1]:mids.reverse()
                refined.extend((a[0],z) for z in mids)
        yield tile,surface,refined


def build_mesh(source,tile_size=250.):
    if not isinstance(tile_size,(int,float)) or not math.isfinite(tile_size) or tile_size<1 or tile_size!=round(tile_size,PRECISION):
        raise ValueError('Invalid tile size')
    expected=validate_source(source)
    tiles=defaultdict(lambda:{'vertices':[],'index':{},'faces':[]})
    edges=defaultdict(list);face_areas=defaultdict(list)
    def vertex(tile,p):
        if p not in tile['index']:
            tile['index'][p]=len(tile['vertices']);tile['vertices'].append(p)
        return tile['index'][p]
    patches=list(strip_patches(source,tile_size))
    for key,surface,poly in conform_polygons(patches):
        # Convex polygon fan through the interior preserves every boundary
        # segment, including collinear points inserted to eliminate T-junctions.
        center=point(math.fsum(p[0] for p in poly)/len(poly),math.fsum(p[1] for p in poly)/len(poly))
        tile=tiles[key]
        for a,b in zip(poly,poly[1:]+poly[:1]):
            signed=cross(center,a,b)/2
            if signed<=0:
                raise ValueError('Collapsed source polygon/precision limit; do not silently discard edge')
            # Clockwise XZ emits upward Y-facing triangles after heights assigned.
            triangle=(center,b,a)
            tile['faces'].append({'indices':[vertex(tile,p) for p in triangle],'surface':surface})
            face_areas[surface].append(signed)
            for p,q in zip(triangle,triangle[1:]+triangle[:1]):
                edge=tuple(sorted((p,q)))
                edges[edge].append((key,surface,p==edge[0]))
    west,north,east,south=map(lambda x:round(x,PRECISION),source['domain'])
    seams=shore=outer=0
    for (p,q),uses in edges.items():
        if len(uses)==1:
            if not(any(p[axis]==q[axis]==v for axis,v in ((0,west),(0,east),(1,north),(1,south)))):
                raise ValueError('Open internal edge: shoreline tessellation cannot be installed')
            outer+=1
        elif len(uses)==2:
            if uses[0][2]==uses[1][2]:raise ValueError('Duplicate faces on common edge')
            if uses[0][0]!=uses[1][0]:seams+=1
            if uses[0][1]!=uses[1][1]:shore+=1
        else:raise ValueError('Nonmanifold plan edge')
    area_by_surface={surface:math.fsum(face_areas[surface]) for surface in expected}
    residual={surface:abs(area_by_surface[surface]-expected[surface]) for surface in expected}
    if max(residual.values())>max(TOL,sum(expected.values())*1e-10):
        raise ValueError('Plan tiling changed source area')
    items=[{'sector':[ix,iz],'verticesXZ':t['vertices'],'faces':t['faces']} for (ix,iz),t in sorted(tiles.items())]
    return {'version':1,'kind':'coastal-plan-mesh','activation':'inactive',
            'frameRevision':source['frameRevision'],'frame':source['frame'],'domain':source['domain'],
            'sourceSha256':source['sourceSha256'],'sectorSizeM':tile_size,
            'verticalStatus':'unresolved: XZ constraints only; no native terrain/collision/water writes',
            'wetlandPolicy':'Use #657 rings separately; do not fill or modify freshwater or tidal areas',
            'tiles':items,'metrics':{'sectorCount':len(items),'vertices':sum(len(t['verticesXZ']) for t in items),
                     'triangles':sum(len(t['faces']) for t in items),'pairedSectorEdges':seams,
                     'shorelineEdges':shore,'domainEdges':outer,'openInteriorEdges':0,
                     'sourceAreaM2':expected,'meshAreaM2':area_by_surface,'areaResidualM2':residual}}


def main(argv=None):
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--coast-plan',required=True,type=Path)
    p.add_argument('--private-output',required=True,type=Path)
    p.add_argument('--tile-size',type=float,default=250.)
    args=p.parse_args(argv)
    output=args.private_output.resolve()
    # Project-private GIS derivatives must not enter the Git checkout.
    try:root=Path(subprocess.check_output(['git','rev-parse','--show-toplevel'],text=True,stderr=subprocess.DEVNULL).strip()).resolve()
    except subprocess.CalledProcessError:root=None
    checkout=Path(__file__).resolve().parents[2]
    if output.is_relative_to(checkout) or root and output.is_relative_to(root):raise ValueError('Private mesh must stay outside checkout')
    if output==args.coast_plan.resolve() or output.exists():raise ValueError('Refuse to overwrite source or previous result')
    raw=args.coast_plan.read_bytes();mesh=build_mesh(json.loads(raw),args.tile_size)
    mesh['coastPlanSha256']=sha256(raw).hexdigest()
    output.parent.mkdir(parents=True,exist_ok=True)
    with output.open('x') as stream:json.dump(mesh,stream,separators=(',',':'));stream.write('\n')
    print(json.dumps(mesh['metrics'],indent=2))


if __name__=='__main__':main()
