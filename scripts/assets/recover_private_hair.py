#!/usr/bin/env python3
"""Recover exact current catalog objects into a private export directory.
Default is a read-only local check. --fetch performs authorized AWS CLI GETs.
Never uploads, changes a catalog, retrieves secrets, or overwrites bad files.
"""
from __future__ import annotations
import argparse
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import re
import subprocess
import sys
import tempfile

DEFAULT_IDS = [f'hair-{i:02}' for i in range(1,13) if i != 7] + ['Flora_01','Curly_01','Curly_02','Curly_03','Space_Buns']

def digest(path):
    h = hashlib.sha256()
    with path.open('rb') as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b''):
            h.update(chunk)
    return h.hexdigest()

def matches(path, row):
    return path.is_file() and path.stat().st_size == row['size'] and digest(path) == row['sha256']

def run():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--repo', type=Path, default=Path.cwd(), help='current Avensky checkout (use merged main)')
    parser.add_argument('--exports', type=Path, required=True, help='private directory, outside public Git')
    parser.add_argument('--only', action='append', help='one exact catalog ID; repeat for batches')
    parser.add_argument('--fetch', action='store_true', help='explicitly allow private S3 GETs through existing authorized AWS CLI identity')
    parser.add_argument('--profile', help='existing AWS CLI profile; omit to use current authorized identity')
    parser.add_argument('--bucket', default='caring-vegan')
    parser.add_argument('--region', default='us-west-2')
    parser.add_argument('--receipt', type=Path, help='optional private verification receipt (not an upload receipt)')
    args=parser.parse_args()
    repo=args.repo.resolve(); exports=args.exports.resolve()
    if exports == repo or repo in exports.parents:
        parser.error('--exports must be outside the public repository')
    catalog_path=repo/'packages/wardrobe-catalog/fitted-hair.json'
    catalog=json.loads(catalog_path.read_text(encoding='utf-8'))
    if not isinstance(catalog,list):
        parser.error('Unexpected fitted-hair catalog schema')
    rows={row['id']:row for row in catalog}
    if len(rows)!=len(catalog):
        parser.error('Duplicate catalog IDs')
    ids=list(dict.fromkeys(args.only or DEFAULT_IDS))
    unknown=[i for i in ids if i not in rows]
    if unknown:
        parser.error('IDs not in checked-out catalog: '+', '.join(unknown))
    if args.receipt:
        receipt=args.receipt.resolve()
        if receipt == repo or repo in receipt.parents:
            parser.error('receipt must stay outside public Git')
    exports.mkdir(parents=True,exist_ok=True)
    report=[]; failures=0
    for ident in ids:
        row=rows[ident]
        sha=row.get('sha256',''); size=row.get('size'); url=row.get('url','')
        name=PurePosixPath(url).name
        if not (isinstance(sha,str) and re.fullmatch(r'[0-9a-f]{64}',sha) and type(size) is int and size>0 and url.startswith('/models/characters/female/') and re.fullmatch(r'[A-Za-z0-9_-]+\.glb',name)):
            raise ValueError(f'Invalid catalog record {ident}')
        target=exports/name
        state='missing'
        if target.is_symlink():
            state='symlink-refused'
        elif target.exists():
            state='verified-local' if matches(target,row) else 'mismatch-kept'
        elif args.fetch:
            # Write into a temporary directory; verify actual object bytes before installing.
            try:
                with tempfile.TemporaryDirectory(prefix='.recover-',dir=exports) as scratch:
                    temporary=Path(scratch)/name
                    cmd=['aws','s3','cp',f's3://{args.bucket}/staging/objects/{sha}',str(temporary),'--region',args.region,'--only-show-errors']
                    if args.profile: cmd.extend(['--profile',args.profile])
                    subprocess.run(cmd,check=True)
                    if not matches(temporary,row):
                        state='remote-mismatch'
                    elif target.exists() or target.is_symlink():
                        state='verified-local' if not target.is_symlink() and matches(target,row) else 'concurrent-file-kept'
                    else:
                        # O_EXCL refuses to overwrite even if another process creates the path.
                        fd=os.open(target,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
                        try:
                            with os.fdopen(fd,'wb') as out, temporary.open('rb') as src:
                                for chunk in iter(lambda:src.read(1024*1024),b''): out.write(chunk)
                            if not matches(target,row): raise RuntimeError('local copy did not verify')
                            state='verified-recovered'
                        except Exception:
                            target.unlink(missing_ok=True)
                            raise
            except (OSError,subprocess.CalledProcessError,RuntimeError) as exc:
                print(f'{ident}: GET or installation failed ({exc.__class__.__name__}); check authorized identity',file=sys.stderr)
                state='recovery-failed'
        ok=state.startswith('verified-'); failures+=not ok
        print(f'{ident:12} {state:22} {name} ({size} bytes)')
        report.append({'id':ident,'filename':name,'sha256':sha,'size':size,'status':state,'verified':ok})
    if args.receipt:
        args.receipt.parent.mkdir(parents=True,exist_ok=True)
        # Do not overwrite a previous evidence record silently.
        with args.receipt.open('x',encoding='utf-8') as out:
            json.dump({'catalog':str(catalog_path),'records':report},out,indent=2);out.write('\n')
    print(f'{len(ids)-failures}/{len(ids)} current catalog objects verified locally. Nothing uploaded.')
    return 1 if failures else 0

if __name__=='__main__':
    sys.exit(run())
