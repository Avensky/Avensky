"""Rebuild the isolated Palm preview. Python 3, Pillow, NumPy, SciPy.
Run from repo root with the original USGS OPR GeoTIFF as argument.
"""
import hashlib
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.ndimage import map_coordinates

source = Path(sys.argv[1])
digest = hashlib.sha256(source.read_bytes()).hexdigest()
if digest != 'cf5a43900ed9018b2485b4cd02650ac2de8148852733c085de1f353c088eb742':
    raise ValueError('D24 input changed. Verify tile and update the pin before use.')
with Image.open(source) as im:
    if im.size != (2000, 2000) or im.tag_v2[33922][3:5] != (489000., 3606000.) or im.tag_v2[33550][:2] != (.5,.5):
        raise ValueError('Unexpected footprint')
    grid = np.asarray(im, dtype=float)
if not np.isfinite(grid).all() or grid.min() < -100:
    raise ValueError('Invalid or missing pixels')

# Local east station from 9th. Follow the approximate gutter midpoint.
def height(s,z):
    east = 272.5 + s
    north = np.interp(s, [0,20,80,200,231.5], [167,166.75,165.25,164.25,164.25]) - z
    return map_coordinates(grid, [[(1000-north)*2-.5],[east*2-.5]],order=1,mode='constant',cval=np.nan)[0]

# Gutter proxies from local lows on median transverse profiles, away from mouths.
widths = []
for x in [292,310,330,350,370,400,420,440,460,480]:
    profile = np.median(grid[:,2*x-6:2*x+6],axis=1)
    def trough(lo,hi):
        start = 2000-2*hi
        return 999.75-.5*(start+int(profile[start:2000-2*lo].argmin()))
    south,north=trough(144,151),trough(179,187)
    widths.append([x,south,north,north-south])
stations = np.r_[np.arange(0,231,4),231.5]
samples=[]
for s in stations:
    samples.append([s, *[round(float(height(s,z)),3) for z in range(-22,23)]])
# Independent stations from the same DEM, not an independent field survey.
checks=[]
for a,b in zip(stations,stations[1:]):
    s=(a+b)/2
    checks.append([s,*[round(float(height(s,z)),3) for z in np.arange(-16.5,17,1)]])
data=dict(southShift=[round(float(167-np.interp(s,[0,20,80,200,231.5],[167,166.75,165.25,164.25,164.25])),4) for s in stations],tile='11SMS489605',sha256=digest,widths=widths,samples=samples,checks=checks)
Path('frontend/previews/palm-d24.json').write_text(json.dumps(data,separators=(',',':'),allow_nan=False)+'\n',encoding='utf8')
print('profiles',len(samples),'bounds',samples[0][23],samples[-1][23],'gutter widths',np.array(widths)[:,3])

# Visual approaches. Inspect lows on the side roads independently of Palm.
# Use the same northing registration on both faces of each joint.
approaches=[]
for name,s,half in [('9th',0,9),('Emory',115.5,6),('10th',231.5,9)]:
    for side in [-1,1]:
        offsets=list(range(18,43,2))
        sections=[]
        for d in offsets:
            z=side*d
            sections.append([[s+x,z,round(float(height(s+x,z)),3)]
                             for x in range(-half,half+1)])
        approaches.append(dict(name=name,side=side,sections=sections))
    if name!='Emory':
        direction=-1 if s==0 else 1
        sections=[[[s+direction*i,z,round(float(height(s+direction*i,z)),3)]
                   for z in range(-18,19)] for i in range(half+1)]
        approaches.append(dict(name=name,side=0,sections=sections))
Path('frontend/previews/palm-approaches.json').write_text(
    json.dumps(approaches,separators=(',',':'),allow_nan=False)+'\n',encoding='utf8')
