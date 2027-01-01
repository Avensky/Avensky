"""Rebuild the Cays northbound surface survey from a pinned public 2022 NAIP raster.

Supply the downloaded PNG and the destination compact JSON. Use --source to
print the official export URL. Requires Pillow, NumPy and SciPy. Pixel rows
increase south; the input is projected into the engine's local UTM frame.
"""
import argparse
import hashlib
import json
import math
from pathlib import Path
from urllib.parse import urlencode

SERVICE = 'https://gis.wildlife.ca.gov/images/rest/services/Base_Remote_Sensing/NAIP_2022/ImageServer'
PARAMS = {'f': 'image', 'bbox': '487104.36512,3608995.38660,487284.36512,3609495.38660',
          'bboxSR': 6340, 'imageSR': 6340, 'size': '600,1667', 'format': 'png',
          'interpolation': 'RSP_BilinearInterpolation'}
URL = SERVICE + '/exportImage?' + urlencode(PARAMS)
HASH = 'ea4960bcdbb160492407f8e8e785f6a9724698d6c1d85b6ef3e651fe07d47519'
SLOPE = (2536.48 - 2465.57) / (10765.86 - 10461.03)
# The 600:1667 aspect expands the requested height by 0.10 m about its centre.
# The resulting export pixels are square 0.30 m resamples of a 0.60 m orthophoto.
PIXEL = .3
WEST = 2380
NORTH = 10319.95


def survey(raster):
    from PIL import Image
    import numpy as np
    from scipy.ndimage import gaussian_filter1d, map_coordinates

    if hashlib.sha256(raster.read_bytes()).hexdigest() != HASH:
        raise ValueError('The NAIP pixels differ from the reviewed source')
    gray = np.asarray(Image.open(raster).convert('L'), dtype=float)
    if gray.shape != (1667, 600):
        raise ValueError('Unexpected NAIP window dimensions')

    z_values = np.arange(10336., 10745., 2)
    lateral = np.arange(-13., 3.051, .05)
    along = np.arange(-4., 4.01, .5)
    west_edges, east_edges, contrasts, samples = [], [], [], []
    for z in z_values:
        # Use the old east trace only to bound the search on the NB road.
        # Each edge location comes from the signed brightness change from the
        # concrete travel lanes to the darker shoulder. Median sampling across
        # nine metres limits disturbance from cars and individual dashed stripes.
        reference = 2465.57 + (z - 10461.03) * SLOPE
        xx = reference + lateral[None, :] + SLOPE * along[:, None]
        zz = z + along[:, None] + np.zeros(xx.shape)
        scan = np.median(map_coordinates(gray, [(zz-NORTH)/PIXEL-.5, (xx-WEST)/PIXEL-.5],
                                         order=1), axis=0)
        gradient = gaussian_filter1d(scan, 6., order=1) / .05
        def edge(a, b, sign):
            candidates = np.flatnonzero((lateral >= a) & (lateral <= b))
            i = candidates[np.argmax(sign * gradient[candidates])]
            return reference + lateral[i], sign*gradient[i]
        west, cw = edge(-10.4, -5.5, 1)
        east, ce = edge(-2.5, 1.7, -1)
        if min(cw, ce) < 18 or not 6.5 < (east-west)/math.hypot(1, SLOPE) < 8.1:
            raise ValueError(f'Ambiguous pavement edge at native z={z}')
        west_edges.append(west)
        east_edges.append(east)
        contrasts.append(min(cw, ce))
        samples.append([int(z), round(west, 3), round(east, 3)])

    def fit(z, values):
        delta = z_values-z
        near = np.abs(delta) <= 32
        design = np.column_stack([np.ones(near.sum()), delta[near], delta[near]**2])
        weight = 1/(1+(delta[near]/14)**2)
        coef = np.linalg.lstsq(design*weight[:, None], np.array(values)[near]*weight, rcond=None)[0]
        return [round(coef[0], 4), round(coef[1], 6)]
    knots = []
    for z in range(10336, 10745, 12):
        left, dl = fit(z, west_edges)
        right, dr = fit(z, east_edges)
        knots.append([z, left, right, dl, dr])

    # Independently inspect the dashed separator: compare its central band to
    # equal areas of concrete on either side, with no assumed dash phase.
    z_marks = np.arange(10430, 10631, .25)
    centre = np.interp(z_marks, z_values, (np.asarray(west_edges)+east_edges)/2)
    lateral = np.arange(-2, 2.01, .1)
    stripe = map_coordinates(gray, [
        (z_marks[:, None]-NORTH)/PIXEL-.5+np.zeros((len(z_marks),len(lateral))),
        (centre[:, None]+lateral[None, :]-WEST)/PIXEL-.5], order=1)
    mid = stripe[:, np.abs(lateral)<.65].max(axis=1)
    flank = np.median(stripe[:, np.abs(lateral)>1.05], axis=1)
    from scipy.signal import find_peaks
    score = gaussian_filter1d(mid-flank, 2)
    peaks = find_peaks(score, distance=32, prominence=2.2)[0]
    gaps = np.diff(z_marks[peaks]); regular = int(((gaps>=9)&(gaps<=16)).sum())
    if len(peaks) < 10 or regular < 8:
        raise ValueError('Insufficient recurring central paint evidence')
    return {
        'version': 1, 'source': {
            'title':'USDA NAIP 2022 California (CDFW natural color)',
            'url':URL, 'sha256':HASH, 'nativePixelM':.6, 'exportPixelM':PIXEL,
            'crs':'EPSG:6340', 'gameOriginEastNorthM':[484724.3651178514,3619815.3866035114],
            'footprintNativeXZ':[WEST,NORTH,WEST+600*PIXEL,NORTH+1667*PIXEL],
            'countyRoute':[58289,111520,58304],
        },
        'sourceSections':samples, 'knots':knots,
        'paintSurvey':{'zRange':[10430,10631],'peaksZ':[round(float(z),2) for z in z_marks[peaks]],
                       'intervals9To16M':regular},
        'minEdgeContrastGrayPerM':round(min(contrasts),2),
    }


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source', action='store_true')
    parser.add_argument('raster', nargs='?', type=Path)
    parser.add_argument('output', nargs='?', type=Path)
    args = parser.parse_args()
    if args.source:
        print(URL)
    elif args.raster and args.output:
        args.output.write_text(json.dumps(survey(args.raster),separators=(',',':'))+'\n')
    else:
        parser.error('supply the raster PNG and output JSON, or --source')
