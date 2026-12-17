#!/usr/bin/env python3
"""Read-only, hash-bound meshopt buffer/texture census; never a runtime benchmark."""
import argparse
import hashlib
import json
import struct
import zipfile
from pathlib import Path

PREFIX = '/models/world/shopping-mall/'
CONTEXT = ('shell', 'circulation', 'common-center', 'common-north', 'roof',
           'unit-ge01', 'unit-ge03', 'unit-ue00', 'unit-ue02')
EXT = 'EXT_meshopt_compression'
INST = 'EXT_mesh_gpu_instancing'


def digest(data):
    return hashlib.sha256(data).hexdigest()


def require(ok, message):
    if not ok:
        raise ValueError(message)


def unique(items, key):
    result = {item[key]: item for item in items}
    require(len(result) == len(items), f'duplicate {key}')
    return result


def glb_census(data):
    magic, version, size, n, tag = struct.unpack_from('<4sIIII', data)
    require((magic, version, size, tag) == (b'glTF', 2, len(data), 0x4e4f534a), 'GLB header')
    require(n % 4 == 0 and 20 + n + 8 <= len(data), 'JSON chunk bounds')
    doc = json.loads(data[20:20+n])
    length, bin_tag = struct.unpack_from('<II', data, 20+n)
    require(bin_tag == 0x004e4942 and 28+n+length == len(data), 'BIN chunk bounds')
    buffers = doc['buffers']
    require(len(buffers) == 2 and 'uri' not in buffers[0] and
            0 <= length-buffers[0]['byteLength'] <= 3 and
            buffers[1].get('extensions', {}).get(EXT, {}).get('fallback') is True,
            'unexpected buffer layout')
    raw_bytes = compressed = 0
    ranges = [[], []]
    for view in doc['bufferViews']:
        ext = view['extensions'][EXT]
        count, stride = ext['count'], ext['byteStride']
        mode = ext['mode']
        require(isinstance(count, int) and count > 0 and isinstance(stride, int) and
                ((mode == 'ATTRIBUTES' and 0 < stride <= 256 and stride % 4 == 0) or
                 (mode in ('TRIANGLES', 'INDICES') and stride in (2, 4))) and
                (mode != 'TRIANGLES' or count % 3 == 0), 'invalid meshopt view')
        require(ext.get('filter', 'NONE') == 'NONE', 'unreviewed meshopt filter')
        require(view['buffer'] == 1 and ext['buffer'] == 0 and
                view['byteLength'] == count*stride, 'decoded view length or buffer')
        for i, part in enumerate((ext, view)):
            start, span = part.get('byteOffset', 0), part['byteLength']
            require(isinstance(start, int) and isinstance(span, int) and
                    start >= 0 and span > 0 and start+span <= buffers[i]['byteLength'],
                    'meshopt range outside buffer')
            ranges[i].append((start, start+span))
        raw_bytes += view['byteLength']
        compressed += ext['byteLength']
    for group in ranges:
        group.sort()
        require(all(a[1] <= b[0] for a, b in zip(group, group[1:])), 'overlapping views')
    instances = instanced_nodes = gpu_instances = mesh_nodes = 0
    for node in doc['nodes']:
        if 'mesh' not in node:
            continue
        mesh_nodes += 1
        ext = node.get('extensions', {}).get(INST)
        if ext:
            attributes = ext['attributes']
            counts = {doc['accessors'][i]['count'] for i in attributes.values()}
            require(len(counts) == 1 and min(counts) > 0, 'inconsistent instance accessors')
            count = counts.pop()
            instanced_nodes += 1
            gpu_instances += count
        else:
            count = 1
        instances += count
    return dict(compressedViews=len(doc['bufferViews']), compressedViewBytes=compressed,
                decodedViewBytes=raw_bytes, declaredDecodedBufferBytes=buffers[1]['byteLength'],
                meshNodes=mesh_nodes, instancedNodes=instanced_nodes, gpuInstances=gpu_instances,
                instances=instances, images=[i['uri'] for i in doc.get('images', [])])


def audit(path, archive_sha, manifest_sha):
    require(digest(path.read_bytes()) == archive_sha, 'archive digest mismatch')
    with zipfile.ZipFile(path) as z:
        require(len(set(z.namelist())) == len(z.namelist()), 'duplicate ZIP entry')
        raw = z.read('shopping-mall-files.json')
        require(digest(raw) == manifest_sha, 'manifest digest mismatch')
        manifest = unique(json.loads(raw), 'url')
        prior = json.loads(z.read('review/visual-decode-report.json'))
        require(prior['verified'] and prior['inputHashes']['manifest'] == manifest_sha,
                'historical decode report not bound to manifest')
        chunks, textures = unique(prior['chunks'], 'url'), unique(prior['textures'], 'url')
        require(set(chunks) | set(textures) == {u for u in manifest if u.endswith(('.glb', '.jpg'))}
                and not set(chunks) & set(textures), 'visual resource coverage mismatch')
        stats = {}
        for url, row in manifest.items():
            require(url.startswith(PREFIX) and '/' not in url[len(PREFIX):], 'resource path')
            data = z.read(url.lstrip('/'))
            require(len(data) == row['size'] and digest(data) == row['sha256'], 'resource mismatch')
            if url not in chunks and url not in textures:
                continue
            historic = (chunks if url in chunks else textures)[url]
            require(historic['verified'] and historic['sha256'] == row['sha256'] and
                    historic['bytes'] == len(data), 'historical resource mismatch')
            if url in chunks:
                s = glb_census(data)
                for k in ('compressedViews', 'meshNodes', 'instancedNodes', 'gpuInstances', 'instances'):
                    require(s[k] == historic[k], f'historical census mismatch: {k}')
                require(set(s['images']) <= set(textures), 'unregistered texture reference')
                stats[historic['id']] = (url, s)
        require(len(stats) == len(chunks), 'duplicate chunk id')
        def aggregate(ids):
            chosen = [stats[i] for i in ids]
            images = set().union(*(set(s['images']) for _, s in chosen))
            totals = {k: sum(s[k] for _, s in chosen) for k in chosen[0][1] if k != 'images'}
            pixels = sum(textures[u]['width']*textures[u]['height'] for u in images)
            totals.update(chunks=len(chosen), uniqueTextures=len(images),
                          serializedVisualBytes=sum(manifest[u]['size'] for u in images)+
                          sum(manifest[u]['size'] for u, _ in chosen),
                          hypotheticalRGBA8BaseBytes=4*pixels)
            return totals
        return dict(evidenceClass='offline metadata accounting and historical decoder receipt cross-check',
                    archiveSha256=archive_sha, manifestSha256=manifest_sha,
                    historicalDecoderReceiptSha256=digest(z.read('review/visual-decode-report.json')),
                    historicalDecodeDate=prior['createdAt'], wholeMall=aggregate(sorted(stats)),
                    ge02Context=aggregate(CONTEXT), originalGE02=aggregate(('unit-ge02',)),
                    limitations=['No fresh meshopt decoding or GPU upload; buffer bytes are declared sizes.',
                                 'RGBA8 is a hypothetical base-level allocation; not measured RAM or VRAM.',
                                 'GE02 context excludes new private storefront, leaf and furniture.',
                                 'No collision residency, draw calls, staging or native acceptance measured.'])


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('archive', type=Path)
    parser.add_argument('--archive-sha', required=True)
    parser.add_argument('--manifest-sha', required=True)
    args = parser.parse_args()
    print(json.dumps(audit(args.archive, args.archive_sha, args.manifest_sha), indent=2))
