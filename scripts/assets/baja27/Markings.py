"""Fit the number, sponsor and race stripes over the curved panels."""
from matplotlib.font_manager import FontProperties
from matplotlib.textpath import TextPath
from matplotlib.path import Path as MP
from scipy.spatial import Delaunay
import numpy as np

def text_contours(label, w, h, x, y, slant=.0):
    font=FontProperties(family='DejaVu Sans',weight='bold')
    glyph=TextPath((0,0),label,size=14,prop=font).to_polygons()
    v=np.vstack(glyph);q=v.min(0);span=np.ptp(v,axis=0)
    return [((a-q)/span-.5)@np.array([[w,0],[slant,h]])+[x,y] for a in glyph]

def triangles(polys):
    # Sample boundary segments before triangulation to follow curved sheet metal.
    edges=[]
    for shape in polys:
        for a,b in zip(shape,np.roll(shape,-1,axis=0)):
            if np.linalg.norm(b-a)<1e-7:continue
            edges.append(np.linspace(a,b,max(1,int(np.ceil(np.linalg.norm(b-a)/.006))),endpoint=False))
    xy=np.unique(np.vstack(edges).round(7),axis=0)
    boundary=[MP(a) for a in polys]
    def contains(pts):
        return np.logical_xor.reduce([p.contains_points(pts) for p in boundary])
    xx,yy=np.mgrid[xy[:,0].min():xy[:,0].max():.008,xy[:,1].min():xy[:,1].max():.008]
    fill=np.column_stack([xx.ravel(),yy.ravel()])
    xy=np.unique(np.vstack([xy,fill[contains(fill)]]).round(7),axis=0)
    faces=Delaunay(xy).simplices
    faces=faces[contains(xy[faces].mean(axis=1))]
    # Drop subpixel slivers where a resampled line coincides with a font corner.
    a,b,c=xy[faces].transpose(1,0,2)
    u=b-a;v=c-a
    faces=faces[np.abs(u[:,0]*v[:,1]-u[:,1]*v[:,0])>1e-8]
    ids,idx=np.unique(faces,return_inverse=True)
    return xy[ids],idx.reshape(-1,3)

def sample(xy,skin,side):
    # Horizontal reading direction runs rearward on the left, forward on the right.
    yz=np.column_stack([xy[:,1],-side*xy[:,0]])
    result=np.full(len(yz),-1.)
    lo=skin[:,:,1:].min(axis=1);hi=skin[:,:,1:].max(axis=1)
    use=np.all((lo<yz.max(0))&(hi>yz.min(0)),axis=1)
    for a,b,c in skin[use]:
        if side*a[0]<.76:continue
        ab=b-a;ac=c-a
        mat=np.stack([ab[1:],ac[1:]])
        if abs(np.linalg.det(mat))<1e-9:continue
        u,v=((yz-a[1:])@np.linalg.inv(mat)).T
        valid=(u>=-1e-6)&(v>=-1e-6)&(u+v<1.000001)
        result[valid]=np.maximum(result[valid],side*(a[0]+u[valid]*ab[0]+v[valid]*ac[0]))
    assert result.min()>.8,(result.min(),yz[np.argmin(result)])
    return np.column_stack([side*(result+.0011),yz])
