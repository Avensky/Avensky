"""Check or conditionally publish one exact batch from the private fleet packs."""
import base64
from contextlib import closing
import hashlib
import json
import os
from pathlib import Path
import sys
import tempfile
import urllib.parse
import urllib.request
import zipfile

from repair_fleet import REVISIONS, rebuild, digest
from verify_rook_storage import BUCKET, Release, get_error_code, storage_client, verify_object

ROOT = Path(__file__).resolve().parents[2]
MANIFEST = '646c15c67a915d7be6870299e507c53563631e9b59b1141131d28fc13de0569f'
REVISION_HASH = '79443817739549c72b8e16d1bcdd682f9cdf2285ee10290bc48576b3224f9a25'
PACKS = [
    (206843826, '454c55f1dfdf5ae019c40683d842d9539287cae3c1658c35acdef7125b6502ae'),
    (395706813, '1c995925a2e8bec8d01315d8e344f213d40fcce09cd3ce14bcf9af55c8f0ec63'),
]


def revisions():
    raw = REVISIONS.read_bytes().replace(b'\r\n',b'\n')
    if digest(raw) != REVISION_HASH:
        raise ValueError('Unexpected fleet revision map')
    return json.loads(raw)


def batch(index):
    raw = (ROOT / 'frontend/scripts/pending-fleet.json').read_bytes().replace(b'\r\n', b'\n')
    if index not in range(4) or hashlib.sha256(raw).hexdigest() != MANIFEST:
        raise ValueError('unexpected catalog or batch')
    changes = revisions()
    selected = []
    prop_only = set(json.loads((ROOT / 'avenlab-server/src/assets/prop-only-road.json').read_text()))
    for row in json.loads(raw)[10*index:10*index+10]:
        if row['id'] in prop_only:
            continue
        target = changes.get(row['id'], row)
        if row['sha256'] not in (target.get('source'),target['sha256']):
            raise ValueError('Unexpected fleet revision source')
        selected.append(Release(target['sha256'],target['size']))
    return selected


def source_key(index):
    return 'staging/objects/' + PACKS[index//2][1]


def scope(items, publish, index=None):
    actions = ['s3:GetObject']
    if publish:
        actions.extend(['s3:PutObject', 's3:PutObjectAcl'])
    statements = [{
        'Effect': 'Allow', 'Action': actions,
        'Resource': [f'arn:aws:s3:::{BUCKET}/{r.key}' for r in items],
    }]
    if publish and index is not None:
        statements.append({'Effect': 'Allow', 'Action': 's3:GetObject',
                           'Resource': f'arn:aws:s3:::{BUCKET}/{source_key(index)}'})
    return json.dumps({'Version': '2012-10-17', 'Statement': statements}, separators=(',', ':'))


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args):
        raise ValueError('source redirect refused')


def download(index, dest):
    url = os.environ['FLEET_SOURCE']
    parts = urllib.parse.urlsplit(url)
    if parts.scheme != 'https' or not parts.hostname or parts.username or parts.fragment:
        raise ValueError('invalid private source')
    opener = urllib.request.build_opener(NoRedirect())
    with opener.open(url, timeout=60) as response:
        if response.status != 200:
            raise ValueError('source unavailable')
        copy_pack(index, response, dest)


def private_pack(client, index, dest):
    result = client.get_object(Bucket=BUCKET, Key=source_key(index))
    with closing(result['Body']) as body:
        if (result['ResponseMetadata']['HTTPStatusCode'] != 200 or 'ContentRange' in result
                or result['ContentLength'] != PACKS[index//2][0]):
            raise ValueError('incomplete source')
        copy_pack(index, body, dest)


def copy_pack(index, stream, dest):
    size, sha = PACKS[index//2]
    digest = hashlib.sha256()
    while True:
        block = stream.read(min(1024*1024, size + 1 - dest.tell()))
        if not block:
            break
        if dest.tell()+len(block) > size:
            raise ValueError('oversized pack')
        digest.update(block)
        dest.write(block)
    if dest.tell() != size or digest.hexdigest() != sha:
        raise ValueError('wrong private pack')


def upload(client, archive, item):
    change = next(((name, meta) for name, meta in revisions().items()
                   if meta['sha256'] == item.sha256), None)
    source = change[1]['source'] if change else item.sha256
    member = archive.getinfo('objects/'+source)
    if member.file_size > 200*1024*1024:
        raise ValueError('oversized member')
    data = archive.read(member)
    if digest(data) != source:
        raise ValueError('invalid private source')
    if change:
        data = rebuild(data, change[0])
    if len(data) != item.size or digest(data) != item.sha256:
        raise ValueError('unexpected digest')
    try:
        client.put_object(Bucket=BUCKET, Key=item.key, Body=data, IfNoneMatch='*',
                          ACL='bucket-owner-full-control', ChecksumAlgorithm='SHA256',
                          ChecksumSHA256=base64.b64encode(bytes.fromhex(item.sha256)).decode())
    except Exception as exc:
        if getattr(exc, 'response', {}).get('Error', {}).get('Code') != 'PreconditionFailed':
            raise


def run(client, index, publish, receipt):
    items = batch(index)
    rows = []
    for item in items:
        result = verify_object(client, item)
        rows.append(dict(key=item.key, size=item.size, **result))
    # A session without ListBucket may receive 403 for an absent key.
    # Only a conditional create is permitted. Never repair an observed mismatch.
    todo = [(item, row) for item, row in zip(items, rows)
            if row.get('errorCode') in ('object_missing', 'access_denied')]
    source = 'unused'
    if publish and todo:
        source = 'unavailable'
        try:
            with tempfile.TemporaryFile() as dest:
                if os.environ.get('FLEET_SOURCE'):
                    download(index, dest)
                else:
                    private_pack(client, index, dest)
                with zipfile.ZipFile(dest) as archive:
                    source = 'validated'
                    for item, row in todo:
                        try:
                            upload(client, archive, item)
                            row.clear()
                            row.update(key=item.key, size=item.size, **verify_object(client, item))
                        except Exception:
                            row['writeError'] = 'conditional_upload_failed'
        except Exception as exc:
            # Never log an exception containing a private URL, object body or SDK details.
            if os.environ.get('FLEET_SOURCE'):
                source = 'unavailable'
            elif isinstance(exc, (ValueError, zipfile.BadZipFile)):
                source = 'invalid_pack'
            else:
                source = 'source_' + get_error_code(exc)
    ok = sum(row['verified'] for row in rows)
    receipt.write_text(json.dumps(dict(commit=os.environ['GITHUB_SHA'], batch=index,
        manifest=MANIFEST, revisions=REVISION_HASH, source=source, verified=ok, objects=rows), indent=2))
    print(f'Batch {index}: {ok}/{len(rows)} verified, source {source}')
    for row in rows:
        print(row['key'], row.get('writeError', row.get('errorCode', row['status'])))
    return ok == len(rows)


if __name__ == '__main__':
    index = int(os.environ['BATCH'])
    publish = os.environ.get('PUBLISH') == 'true'
    if publish and os.environ.get('GITHUB_EVENT_NAME') == 'push':
        request = json.loads((ROOT/'scripts/assets/fleet-publish-request.json').read_text())
        if request != dict(manifest=MANIFEST, revisions=REVISION_HASH, packs=[sha for _, sha in PACKS], publish=True):
            sys.exit('Publication requires an exact reviewed request')
    if sys.argv[1] == 'policy':
        print(scope(batch(index), publish, index))
    elif sys.argv[1] == 'run':
        sys.exit(0 if run(storage_client(), index, publish, Path(os.environ['RUNNER_TEMP'])/'fleet.json') else 1)
    else:
        sys.exit(2)
