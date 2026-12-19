#!/usr/bin/env python3
"""Offline private Chromium bitmap preflight; no HTTP, Three.js or gameplay acceptance.
Usage: python audit_ge02_browser_bitmap.py ARCHIVE SIGN_DIRECTORY CHROMIUM
The two signs must be regenerated with prepare_ge02_glazed_review.py's exact SVGs.
Requires Python Playwright. No licensed input or output is published.
"""
import base64, hashlib, json, struct, sys, zipfile
from pathlib import Path
from playwright.sync_api import sync_playwright

ARCHIVE = '3ba8da395f9c132b6ff553ace5f3cd42ebb8affbd76db990e91c10b4a3edf5ae'
MODELS = {'GE02-Static.v1.glb': 'a1b8fdca1a18aa5afa8d3d74ce3e276dd6fbb10d261ecd8525686bf4bc90c459', 'GE02-Hinged-Leaf.v1.glb': '8dc4e9b90d424b23a091c0aeb0b49b4c059a5ccd488cda8966e1786adb4f2c26'}
SIGNS = ['f85932ef768308fd1345a83c33d7e865d7c9ea8ffb46895c6922a857b11d7f5a', 'a120c167eb4dbdaedfdc6bd2415bfafd80ed41b79adaba01bd85e5f0a1b224cd']


def sha(data): return hashlib.sha256(data).hexdigest()


def inputs(archive, signs):
    assert sha(archive.read_bytes()) == ARCHIVE
    resources, refs = {}, []
    with zipfile.ZipFile(archive) as z:
        for model, expected in MODELS.items():
            data = z.read('output/' + model); assert sha(data) == expected
            magic, version, total, n, tag = struct.unpack_from('<4sIIII', data)
            assert (magic, version, total, tag) == (b'glTF', 2, len(data), 0x4e4f534a)
            doc = json.loads(data[20:20+n]); payload = data[28+n:]
            assert len(doc['images']) == 12
            for im in doc['images']:
                view = doc['bufferViews'][im['bufferView']]
                a = view.get('byteOffset', 0); b = a + view['byteLength']
                raw = payload[a:b]; assert im['mimeType'] == 'image/jpeg' and len(raw) == view['byteLength']
                name = 'texture-' + sha(raw) + '.jpg'; external = z.read('decoded/' + name)
                assert raw == external
                resources[name] = external
                refs.append((model, name, raw, 'image/jpeg'))
    for digest in SIGNS:
        raw = (signs / (digest + '.png')).read_bytes(); assert sha(raw) == digest
        name = 'texture-' + digest + '.png'; resources[name] = raw
        refs.append(('GE02-Static.v1.glb', name, raw, 'image/png'))
    assert len(resources) == 14 and len(refs) == 26
    return resources, refs


COMPARE = '''async ({embedded,external,mime}) => {
  const bitmap = async base64 => createImageBitmap(new Blob([Uint8Array.from(atob(base64),x=>x.charCodeAt(0))],{type:mime}),{premultiplyAlpha:'none',colorSpaceConversion:'default'});
  const a = await bitmap(embedded); let b;
  try {
    b = await bitmap(external);
    if(a.width!==b.width || a.height!==b.height) throw Error('dimensions changed');
    const pixels = image => { const canvas = new OffscreenCanvas(image.width,image.height), ctx=canvas.getContext('2d'); ctx.drawImage(image,0,0); return ctx.getImageData(0,0,image.width,image.height).data; };
    const p=pixels(a),q=pixels(b); let different=0;
    for(let i=0;i<p.length;i++) if(p[i]!==q[i]) different++;
    return {width:a.width,height:a.height,rgbaBytes:p.length,different,independentBitmaps:a!==b};
  } finally { a.close(); if(b)b.close(); }
}'''


def run(archive, signs, chromium):
    resources, refs = inputs(archive, signs)
    enc = lambda raw: base64.b64encode(raw).decode('ascii')
    results = []
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=chromium, headless=True, args=['--no-sandbox'])
        context = browser.new_context(); page = context.new_page()
        page.set_content('<title>Offline private bitmap audit</title>')
        for model, name, raw, mime in refs:
            result = page.evaluate(COMPARE, {'embedded':enc(raw),'external':enc(resources[name]),'mime':mime})
            assert result['different'] == 0 and result['independentBitmaps'] and result['width'] > 0 and result['height'] > 0
            results.append({'model':model,'resource':name,**result})
        try: page.evaluate(COMPARE, {'embedded':enc(b'not an image'),'external':enc(b'not an image'),'mime':'image/jpeg'})
        except Exception as e: assert 'image' in str(e).lower()
        else: raise AssertionError('malformed image decoded')
        webgl = page.evaluate("()=>!!document.createElement('canvas').getContext('webgl2')")
        receipt = {'evidenceClass':'offline Chromium bitmap decode and Canvas2D pixel parity only','browser':browser.version,
                   'archiveSha256':ARCHIVE,'originalModelSha256':MODELS,'signSha256':SIGNS,'referenceCount':len(refs),
                   'uniqueImages':len(resources),'imageBytes':sum(map(len,resources.values())), 'pixelParityReferences':len(results),
                   'differentRgbaBytes':sum(r['different'] for r in results),'comparedRgbaBytes':sum(r['rgbaBytes'] for r in results),
                   'independentBitmapPairs':sum(r['independentBitmaps'] for r in results),'negativeControls':['malformed image decode'],
                   'pixelMetadataReceiptSha256':sha(json.dumps(results,sort_keys=True).encode()),'webgl2Available':webgl,
                   'httpCacheTested':False,'threeLoaderTested':False,'nativeAccepted':False,'active':False,'deployedRevision':None}
        context.close(); browser.close(); return receipt


if __name__ == '__main__':
    print(json.dumps(run(Path(sys.argv[1]),Path(sys.argv[2]),sys.argv[3]),indent=2))
