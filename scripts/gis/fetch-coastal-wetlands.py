#!/usr/bin/env python3
"""Fetch USFWS NWI wetland polygons directly into a private GIS reference folder."""
import argparse
from concurrent.futures import ThreadPoolExecutor
import json
from pathlib import Path
import time
from urllib.parse import urlencode
from urllib.request import urlopen

SOURCE='https://fwspublicservices.wim.usgs.gov/wetlandsmapservice/rest/services/Wetlands/MapServer/0/query'
ENVELOPE='-117.30,32.57,-117.05,32.77'

def request(params):
    for attempt in range(4):
        try:
            with urlopen(SOURCE+'?'+urlencode(params),timeout=60) as response:
                result=json.load(response)
            if result.get('error') or result.get('exceededTransferLimit'):
                raise RuntimeError('partial/error response: '+str(result.get('error')))
            return result
        except (OSError,RuntimeError,ValueError):
            if attempt==3:raise
            time.sleep(2*(attempt+1))


def download(output):
    ids=request({'where':'1=1','geometry':ENVELOPE,'geometryType':'esriGeometryEnvelope',
            'inSR':'4326','spatialRel':'esriSpatialRelIntersects','returnIdsOnly':'true','f':'json'})['objectIds']
    ids=sorted(ids)
    if not ids or len(set(ids))!=len(ids):raise RuntimeError('missing/duplicate feature IDs')
    chunks=[ids[i:i+80] for i in range(0,len(ids),80)]
    def batch(chunk):
        data=request({'objectIds':','.join(map(str,chunk)),
            'outFields':'OBJECTID,ATTRIBUTE,WETLAND_TYPE','returnGeometry':'true','outSR':'4326','f':'geojson'})
        features=data['features']
        if len(features)!=len(chunk) or {f['properties']['OBJECTID'] for f in features}!=set(chunk):
            raise RuntimeError('partial wetland feature batch')
        return sorted(features,key=lambda f:f['properties']['OBJECTID'])
    with ThreadPoolExecutor(max_workers=3) as pool:
        features=[f for group in pool.map(batch,chunks) for f in group]
    output.parent.mkdir(parents=True,exist_ok=True)
    output.write_text(json.dumps({'type':'FeatureCollection','features':features},separators=(',',':'))+'\n')
    print(f'Wrote {len(features)} wetland features to {output}')


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output',type=Path,help='private, local GeoJSON path')
    download(parser.parse_args().output)
