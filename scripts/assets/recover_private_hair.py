#!/usr/bin/env python3
"""Recover exact current catalog objects into a private export directory.
Default is a read-only local check. --fetch performs authorized private GETs
through an existing AWS CLI identity or an encrypted wardrobe ticket.
Never uploads, changes a catalog, retrieves secrets, or overwrites bad files.
"""
from __future__ import annotations
import argparse
import hashlib
from http.client import HTTPException
import json
import os
from pathlib import Path, PurePosixPath
import re
import subprocess
import sys
import tempfile
from urllib.error import HTTPError, URLError
from urllib.request import Request, build_opener

from staging_upload import AssetError
from wardrobe_delivery import NoRedirect, checked_url, error_code

DEFAULT_IDS = [f'hair-{i:02}' for i in range(1,13) if i != 7] + ['Flora_01','Curly_01','Curly_02','Curly_03','Space_Buns']
GET_TIMEOUT = 30


def ticket_gets(ticket, key_file, rows):
    """Decrypt once and accept only current, selected immutable digest GETs."""
    try:
        payload = subprocess.run(
            ['openssl', 'cms', '-decrypt', '-binary', '-inform', 'DER', '-in',
             str(ticket), '-inkey', str(key_file)], capture_output=True, timeout=30)
    except (OSError, subprocess.SubprocessError) as exc:
        raise AssetError('Cannot open the recovery ticket (' + type(exc).__name__ + ')') from None
    if payload.returncode:
        raise AssetError('This private key cannot open the recovery ticket')
    try:
        grants = json.loads(payload.stdout)
    except (ValueError, UnicodeError):
        raise AssetError('The recovery ticket does not contain valid JSON') from None
    if not isinstance(grants, dict):
        raise AssetError('The recovery ticket must contain an object of grants')
    selected = {}
    for row in rows:
        key = 'staging/objects/' + row['sha256']
        grant = grants.get(key)
        if not isinstance(grant, dict) or not isinstance(grant.get('get'), str):
            raise AssetError('Missing current digest GET grant for ' + row['id']
                             + '; request a fresh ticket from current main')
        try:
            if any(ord(char) < 32 or ord(char) == 127 for char in grant['get']):
                raise ValueError('Control character in URL')
            checked_url(grant['get'], key)
        except (AssetError, ValueError):
            raise AssetError('Unexpected recovery GET destination for ' + row['id']) from None
        selected[row['id']] = grant['get']
    return selected


def fetch_ticket_object(url, row, target, opener):
    """Use a GET only; final size and full digest are checked before installation."""
    request = Request(url, method='GET')
    try:
        with opener.open(request, timeout=GET_TIMEOUT) as reply:
            if reply.status != 200:
                raise AssetError(f'Recovery GET returned HTTP {reply.status}')
            try:
                length = int(reply.headers.get('Content-Length', -1))
            except (TypeError, ValueError):
                length = -1
            if length != row['size']:
                raise AssetError('Recovery GET length differs from the current catalog')
            total = 0
            with target.open('xb') as out:
                while chunk := reply.read(min(1024 * 1024, row['size'] - total + 1)):
                    total += len(chunk)
                    if total > row['size']:
                        raise AssetError('Recovery GET exceeds the current catalog length')
                    out.write(chunk)
    except HTTPError as exc:
        with exc:
            raise AssetError(f'Recovery GET returned HTTP {exc.code}{error_code(exc)}') from None

def digest(path):
    h = hashlib.sha256()
    with path.open('rb') as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b''):
            h.update(chunk)
    return h.hexdigest()

def matches(path, row):
    return path.is_file() and path.stat().st_size == row['size'] and digest(path) == row['sha256']

def run(argv=None):
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--repo', type=Path, default=Path.cwd(), help='current Avensky checkout (use merged main)')
    parser.add_argument('--exports', type=Path, required=True, help='private directory, outside public Git')
    parser.add_argument('--only', action='append', help='one exact catalog ID; repeat for batches')
    parser.add_argument('--fetch', action='store_true', help='explicitly allow private S3 GETs through an existing AWS identity or wardrobe ticket')
    parser.add_argument('--profile', help='existing AWS CLI profile; omit to use current authorized identity')
    parser.add_argument('--ticket', type=Path, help='private encrypted wardrobe-ticket CMS file; requires --key and --fetch')
    parser.add_argument('--key', type=Path, help='private recipient key for --ticket; keep outside the repository')
    parser.add_argument('--bucket', default='caring-vegan')
    parser.add_argument('--region', default='us-west-2')
    parser.add_argument('--receipt', type=Path, help='optional private verification receipt (not an upload receipt)')
    args=parser.parse_args(argv)
    repo=args.repo.resolve(); exports=args.exports.resolve()
    if exports == repo or repo in exports.parents:
        parser.error('--exports must be outside the public repository')
    if bool(args.ticket) != bool(args.key):
        parser.error('--ticket and --key must be supplied together')
    if args.ticket:
        if not args.fetch:
            parser.error('--ticket requires --fetch')
        if args.profile:
            parser.error('--ticket cannot be combined with --profile')
        for label, path in [('--ticket', args.ticket), ('--key', args.key)]:
            resolved = path.resolve()
            if resolved == repo or repo in resolved.parents:
                parser.error(label + ' must stay outside public Git')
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
    for ident in ids:
        row=rows[ident]
        sha=row.get('sha256',''); size=row.get('size'); url=row.get('url','')
        name=PurePosixPath(url).name
        if not (isinstance(sha,str) and re.fullmatch(r'[0-9a-f]{64}',sha) and type(size) is int and size>0 and url.startswith('/models/characters/female/') and re.fullmatch(r'[A-Za-z0-9_-]+\.glb',name)):
            raise ValueError(f'Invalid catalog record {ident}')
    gets = None
    if args.ticket:
        try:
            gets = ticket_gets(args.ticket, args.key, [rows[ident] for ident in ids])
        except AssetError as exc:
            print('Recovery ticket rejected: ' + str(exc), file=sys.stderr)
            return 1
    opener = build_opener(NoRedirect()) if gets is not None else None
    exports.mkdir(parents=True,exist_ok=True)
    report=[]; failures=0
    for ident in ids:
        row=rows[ident]
        sha=row.get('sha256',''); size=row.get('size'); url=row.get('url','')
        name=PurePosixPath(url).name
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
                    if gets is not None:
                        fetch_ticket_object(gets[ident], row, temporary, opener)
                    else:
                        cmd=['aws','s3','cp',f's3://{args.bucket}/staging/objects/{sha}',str(temporary),'--region',args.region,'--only-show-errors']
                        if args.profile: cmd.extend(['--profile',args.profile])
                        subprocess.run(cmd,check=True,capture_output=True)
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
            except (AssetError,OSError,URLError,HTTPException,subprocess.SubprocessError,RuntimeError,ValueError) as exc:
                detail = str(exc) if isinstance(exc, AssetError) else exc.__class__.__name__
                print(f'{ident}: GET or installation failed ({detail}); check authorized identity or refresh the ticket',file=sys.stderr)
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
