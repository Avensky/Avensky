#!/usr/bin/env python3
"""Recreate the frozen GE02 private native test inputs; never register or upload.

Run from the GE02 branch on an authorized private runner. The output must be
outside the repository. Requires the exact saved archive, Python dependencies
of the existing recipes, and Node. This command is offline preparation only.
"""
import argparse
import hashlib
import io
import json
import os
from pathlib import Path, PurePosixPath
import shutil
import stat
import subprocess
import sys
import zipfile

ARCHIVE_SHA = '3ba8da395f9c132b6ff553ace5f3cd42ebb8affbd76db990e91c10b4a3edf5ae'
RECIPE_BLOBS = {
    'prepare_ge02_composite.py': 'c9e999f5bb8c113d2d2870c57b42665dfbd5017a',
    'prepare_ge02_shop.py': 'd24693c4e974795ca7c061fe4029031921191f5e',
    'prepare_ge02_runtime_resources.mjs': '29cda5cf91cacb75ebab430dea4f37472b0731d5',
}
OUTPUT_SHA = {
    'signed/GE02-Static.v1.glb': 'a3ee28d8f350a37638ca6be6696f7adeb78b021250fcfb78f29e2d2f3ed43efc',
    'signed/GE02-Hinged-Leaf.v1.glb': 'bf23c760e6cf6242c7baf1a70c5e4a8f84a0abe9463ad9979fbc1f92e9bcd02f',
    'signed/GE02-Closed-Review.glb': 'f77492284b06b24a15830614c423c38f00d3583ed943a7275fe6d46fe45c6478',
    'signed/GE02-Open-Review.glb': '5d9656d2cafae3cca66e849270ba1be31138e618c250e6565659d4e8a05b2260',
    'signed/receipt.json': '96c674295db2d312923628dfc3d334207b3131a5358a9973d49f634bb4c06dba',
    'furnished/GE02-Original-Furnishings.glb': '6abc8291ef7d726c440767c24fc2e067ce0b76db6e20e61ccc1e0b76a5be1a48',
    'furnished/receipt.json': '4495ec23257cbc329e6e41a2845e7df4293f8067d40f9b918ddc7e5a3155c17a',
    'GE02-Runtime-Resources.json': '8cd6e9728bba706b3d39a7a99c26b0e477eec1e1b4de5183113a29e479ac4395',
}


def need(ok, message):
    if not ok:
        raise ValueError(message)


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def git_blob(raw):
    return hashlib.sha1(b'blob ' + str(len(raw)).encode() + b'\0' + raw).hexdigest()


def verify_recipes(folder):
    for name, digest in RECIPE_BLOBS.items():
        path = folder / name
        need(path.is_file() and git_blob(path.read_bytes()) == digest,
             'recipe revision mismatch: ' + name)


def verify_archive(raw, dest):
    need(sha(raw) == ARCHIVE_SHA, 'wrong private archive digest')
    with zipfile.ZipFile(io.BytesIO(raw)) as z:
        names = z.namelist()
        need(len(names) == len(set(names)) == 63, 'wrong archive members')
        for info in z.infolist():
            p = PurePosixPath(info.filename)
            mode = stat.S_IFMT(info.external_attr >> 16)
            need(not p.is_absolute() and '..' not in p.parts and '\\' not in info.filename
                 and not info.is_dir() and mode in (0, stat.S_IFREG), 'unsafe archive member')
        need(z.testzip() is None, 'archive CRC failed')
        manifest = json.loads(z.read('PACKAGE-MANIFEST.json'))
        need(manifest['candidateId'] == 'shopping-mall-ge02-hinged-door-pilot-v1'
             and manifest['doorId'] == 'sd-plaza-bonita/GE02/entry-01', 'archive identity')
        rows = manifest['files']
        need(len(rows) == 62 and set(names) == {'PACKAGE-MANIFEST.json'} | {x['path'] for x in rows},
             'archive manifest membership')
        for row in rows:
            data = z.read(row['path'])
            need(len(data) == row['bytes'] and sha(data) == row['sha256'], 'archive member digest')
        dest.mkdir(mode=0o700)
        z.extractall(dest)
    return len(names)


def run(archive, dest, recipe_folder):
    repo = recipe_folder.parents[1]
    dest = dest.resolve()
    need(dest != repo and repo not in dest.parents and dest not in repo.parents,
         'private output must be outside the repository')
    need(not dest.exists() and dest.parent.is_dir(), 'use a fresh output in an existing directory')
    need(archive.resolve() != dest and dest not in archive.resolve().parents, 'archive overlaps output')
    raw = archive.read_bytes()
    need(sha(raw) == ARCHIVE_SHA, 'wrong private archive digest')
    verify_recipes(recipe_folder)
    node = shutil.which('node')
    need(node is not None, 'Node required')
    # Restrict this run's private files. Never place them in a worktree or CI artifacts.
    old_mask = os.umask(0o077)
    try:
        dest.mkdir(mode=0o700)
        try:
            count = verify_archive(raw, dest / 'source')
            source, signed, furnished = (dest / n for n in ('source', 'signed', 'furnished'))
            runtime = dest / 'GE02-Runtime-Resources.json'
            for command in (
                [sys.executable, str(recipe_folder / 'prepare_ge02_composite.py'), str(source), str(signed)],
                [sys.executable, str(recipe_folder / 'prepare_ge02_shop.py'), str(source), str(furnished), str(signed)],
                [node, str(recipe_folder / 'prepare_ge02_runtime_resources.mjs'), str(source), str(signed), str(furnished), str(runtime)],
            ):
                subprocess.run(command, check=True, stdout=subprocess.DEVNULL)
            outputs = {}
            for name, digest in OUTPUT_SHA.items():
                data = (dest / name).read_bytes()
                need(sha(data) == digest, 'restored artifact differs: ' + name)
                outputs[name] = {'sha256': digest, 'bytes': len(data)}
            manifest = json.loads(runtime.read_bytes())
            need(all(manifest['admission'][key] is False for key in ('active', 'registered', 'nativeAccepted')),
                 'unexpected candidate activation')
            receipt = {
                'evidence': 'exact private offline restoration; no native test executed',
                'archiveSha256': ARCHIVE_SHA,
                'archiveMembersVerified': count,
                'recipeGitBlobs': RECIPE_BLOBS,
                'outputs': outputs,
                'nativeAccepted': False,
                'activation': False,
                'nativeEnvironment': {
                    'AVENSKY_GE02_PRIVATE_ROOT': 'source',
                    'AVENSKY_GE02_ASSEMBLY_RECEIPT': 'furnished/receipt.json',
                    'AVENSKY_GE02_RUNTIME_MANIFEST': 'GE02-Runtime-Resources.json',
                },
            }
            (dest / 'restore-receipt.json').write_text(json.dumps(receipt, indent=2) + '\n')
            return receipt
        except BaseException:
            # Only remove the directory this invocation created. Never touch original archive or repo.
            shutil.rmtree(dest)
            raise
    finally:
        os.umask(old_mask)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('archive', type=Path)
    parser.add_argument('private_output', type=Path)
    args = parser.parse_args()
    result = run(args.archive, args.private_output, Path(__file__).resolve().parent)
    print(json.dumps(result, indent=2))
