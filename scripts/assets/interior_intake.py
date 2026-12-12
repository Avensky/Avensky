#!/usr/bin/env python3
"""Resumable private interior intake. No publishing or game activation."""
from __future__ import annotations
import argparse
from contextlib import contextmanager
import csv
from datetime import datetime, timezone
import hashlib
import importlib.metadata
import io
import json
import os
from pathlib import Path
import re
import shutil
import socket
import subprocess
import sys
import tempfile
import traceback

from interior_intake_lib.archive import ArchiveError, extract_archive, extractor_identity, safe_member, sha_file

HELPERS = Path(__file__).resolve().parent / 'interior_intake_lib'
SCHEMA = 1
SUPPORTED = {'.rar', '.zip', '.glb', '.blend'}
GENERIC = {'blender', 'blend', 'gltf', 'glb', 'untitled', 'model', 'scene', 'source'}


def canonical(value):
    return json.dumps(value, sort_keys=True, separators=(',', ':'), allow_nan=False).encode()


def digest(value):
    return hashlib.sha256(canonical(value)).hexdigest()


def now():
    return datetime.now(timezone.utc).isoformat()


def write_json(path, value):
    path = Path(path)
    path.write_text(json.dumps(value, indent=2, sort_keys=True, allow_nan=False) + '\n', encoding='utf-8')


def atomic_text(path, value):
    path = Path(path)
    fd, tmp = tempfile.mkstemp(prefix='.' + path.name, dir=path.parent)
    try:
        with os.fdopen(fd, 'w', encoding='utf-8', newline='') as f:
            f.write(value)
            f.flush(); os.fsync(f.fileno())
        os.replace(tmp, path)
    finally:
        if os.path.exists(tmp):
            os.unlink(tmp)


def asset_id(value):
    value = re.sub(r'[^a-z0-9]+', '_', value.lower()).strip('_')
    if not value or len(value) > 120:
        raise ValueError('Asset names must contain letters/numbers and be at most 120 characters')
    return value


def infer_name(path):
    stem = re.sub(r'\s*\(\d+\)$', '', path.stem)
    base = asset_id(stem)
    if base in GENERIC:
        return None, None
    hint = None
    for suffix, role in (('_blender', 'native'), ('_blend', 'native'), ('_gltf', 'gltf'), ('_glb', 'gltf')):
        if base.endswith(suffix):
            base, hint = base[:-len(suffix)], role
            break
    if not base or base in GENERIC:
        return None, hint
    if path.suffix.lower() == '.blend':
        hint = 'native'
    elif path.suffix.lower() == '.glb':
        hint = 'gltf'
    return base, hint


def _inside_git(path):
    return any((part / '.git').exists() for part in (path, *path.parents))


def validate_locations(input_dir, output_dir):
    original_input, original_output = Path(input_dir), Path(output_dir)
    if original_input.is_symlink() or original_output.is_symlink():
        raise ValueError('Input/output directories must not be symlinks')
    input_dir, output_dir = original_input.resolve(), original_output.resolve()
    if not input_dir.is_dir():
        raise ValueError('Input directory does not exist')
    if input_dir == output_dir or input_dir.is_relative_to(output_dir) or output_dir.is_relative_to(input_dir):
        raise ValueError('Input and output directories must be separate, non-nested directories')
    if _inside_git(input_dir) or _inside_git(output_dir):
        raise ValueError('Paid input and output must be outside a Git checkout')
    return input_dir, output_dir


def tool_fingerprint():
    files = [Path(__file__).resolve(), *sorted(HELPERS.glob('*.py'))]
    return digest({str(p.relative_to(Path(__file__).resolve().parent)): sha_file(p) for p in files})


def package_version(name):
    try:
        return importlib.metadata.version(name)
    except importlib.metadata.PackageNotFoundError:
        return 'not-installed'


class Runner:
    def __init__(self, input_dir, output_dir, *, include=(), manifest=None, native=False,
                 preview=False, blender='blender', retry_failed=False,
                 max_expanded_bytes=2 * 1024**3, max_members=10000,
                 reserve_bytes=128 * 1024**2, timeout=600,
                 glb_processor=None, native_processor=None, processor_version=None,
                 tool_digest=None):
        self.input, self.output = validate_locations(input_dir, output_dir)
        self.include = {asset_id(name) for name in include}
        self.manifest = self._load_manifest(manifest)
        self.native, self.preview = native or preview, preview
        self.blender, self.retry_failed = blender, retry_failed
        if min(max_expanded_bytes, max_members, timeout) <= 0 or reserve_bytes < 0:
            raise ValueError('Limits must be positive; reserve may be zero')
        self.limits = {'max_bytes': max_expanded_bytes, 'max_entries': max_members, 'reserve_bytes': reserve_bytes}
        self.timeout = timeout
        self.glb_processor, self.native_processor = glb_processor, native_processor
        if (glb_processor or native_processor) and not processor_version:
            raise ValueError('Injected processors require a stable processor_version for cache identity')
        self.tool_digest = tool_digest or tool_fingerprint()
        self.processor_version = processor_version
        self.runtime = {'python': sys.version, 'numpy': package_version('numpy'), 'Pillow': package_version('Pillow')}
        self.stats = {'cache_hits': 0, 'cache_builds': 0}
        self._blender_info = None
        self.output.mkdir(parents=True, exist_ok=True)
        marker = self.output / '.interior-intake.json'
        if marker.is_symlink():
            raise ValueError('Output marker must not be a symlink')
        if not marker.exists():
            if any(self.output.iterdir()):
                raise ValueError('Output must be empty or an existing intake output directory')
            write_json(marker, {'schema': SCHEMA, 'purpose': 'private-interior-intake'})
        elif json.loads(marker.read_text()).get('purpose') != 'private-interior-intake':
            raise ValueError('Unrecognized output directory')
        for name in ('sources', '.cache'):
            p = self.output / name
            if p.is_symlink():
                raise ValueError('Output storage directories must not be symlinks')
            p.mkdir(exist_ok=True)

    def _load_manifest(self, manifest):
        if manifest is None:
            return {}
        value = json.loads(Path(manifest).read_text()) if not isinstance(manifest, dict) else manifest
        mapping = value.get('files')
        if not isinstance(mapping, dict):
            raise ValueError('Manifest must contain a files object')
        result = {}
        for raw, spec in mapping.items():
            rel = safe_member(raw)
            if not isinstance(spec, dict) or spec.get('role') not in (None, 'native', 'gltf'):
                raise ValueError('Manifest entries need asset and optional native/gltf role')
            name = asset_id(spec['asset'])
            if rel.suffix.lower() not in SUPPORTED:
                raise ValueError(f'Unsupported manifest source: {raw}')
            result[rel.as_posix()] = {'asset': name, 'role': spec.get('role')}
        return result

    @contextmanager
    def _lock(self):
        path = self.output / '.run-lock'
        try:
            path.mkdir()
        except FileExistsError:
            raise RuntimeError('Another run or an interrupted lock exists. Check no runner is active, then remove .run-lock.')
        try:
            write_json(path / 'owner.json', {'pid': os.getpid(), 'host': socket.gethostname(), 'started_at': now()})
            yield
        finally:
            shutil.rmtree(path)

    def _discover(self):
        candidates = {}
        for p in sorted(self.input.iterdir()):
            if p.suffix.lower() in SUPPORTED and (p.is_file() or p.is_symlink()):
                candidates[p.name] = p
        for rel in self.manifest:
            candidates[rel] = self.input.joinpath(*safe_member(rel).parts)
        groups, unassigned = {}, []
        for rel, path in sorted(candidates.items()):
            spec = self.manifest.get(rel)
            name, hint = (spec['asset'], spec['role']) if spec else infer_name(path)
            if self.include and name not in self.include:
                continue
            if not name:
                unassigned.append({'path': rel, 'status': 'needs_name', 'reason': 'Use an asset-specific filename or explicit manifest mapping.'})
                continue
            groups.setdefault(name, []).append({'path': path, 'relative_path': rel, 'hint': hint})
        for name in self.include:
            groups.setdefault(name, [])
        return groups, unassigned

    def _retain(self, source):
        if source.is_symlink() or not source.is_file() or not source.resolve().is_relative_to(self.input):
            raise ValueError('Input must be a regular non-symlink file inside the input directory')
        # Reject symlink ancestors in a nested manifest path as well.
        current = source.parent
        while current != self.input:
            if current.is_symlink():
                raise ValueError('Source path has a symlink ancestor')
            current = current.parent
        source_sha = sha_file(source)
        parent = self.output / 'sources' / source_sha
        if parent.is_symlink():
            raise ValueError('Retained source directory is a symlink')
        parent.mkdir(exist_ok=True)
        retained = parent / ('source' + source.suffix.lower())
        if retained.is_symlink():
            raise ValueError('Retained source is a symlink')
        if not retained.exists() or sha_file(retained) != source_sha:
            if source.stat().st_size + self.limits['reserve_bytes'] > shutil.disk_usage(parent).free:
                raise ValueError('Insufficient free space to retain source')
            fd, tmp = tempfile.mkstemp(prefix='.source-', dir=parent); os.close(fd)
            try:
                shutil.copyfile(source, tmp)
                if sha_file(tmp) != source_sha or sha_file(source) != source_sha:
                    raise ValueError('Source changed during retention; rerun after upload completes')
                os.replace(tmp, retained)
            finally:
                if os.path.exists(tmp):
                    os.unlink(tmp)
        return retained, source_sha

    def _artifact_manifest(self, folder):
        artifacts = []
        for p in sorted(folder.rglob('*')):
            if p.is_symlink():
                raise ValueError('Stage produced a symlink')
            if p.is_file() and p != folder / 'receipt.json':
                artifacts.append({'path': p.relative_to(folder).as_posix(), 'bytes': p.stat().st_size, 'sha256': sha_file(p)})
        return artifacts

    def _cached(self, folder, identity):
        try:
            if folder.is_symlink() or not folder.is_dir():
                return None
            receipt_path = folder / 'receipt.json'
            if receipt_path.is_symlink():
                return None
            receipt = json.loads(receipt_path.read_text())
            if receipt.get('identity') != identity or receipt.get('schema') != SCHEMA:
                return None
            if receipt['result'].get('status') == 'error' and self.retry_failed:
                return None
            known = set()
            for row in receipt['artifacts']:
                rel = safe_member(row['path']); p = folder.joinpath(*rel.parts)
                if row['path'] in known or p.is_symlink() or not p.is_file() or not p.resolve().is_relative_to(folder.resolve()):
                    return None
                if any(parent.is_symlink() for parent in p.parents if parent != folder and parent.is_relative_to(folder)):
                    return None
                known.add(row['path'])
                if p.stat().st_size != row['bytes'] or sha_file(p) != row['sha256']:
                    return None
            actual = {p.relative_to(folder).as_posix() for p in folder.rglob('*') if p.is_file() and p != folder / 'receipt.json'}
            if actual != known:
                return None
            if any(p.is_symlink() for p in folder.rglob('*')):
                return None
            return receipt
        except (OSError, ValueError, KeyError, TypeError):
            return None

    def _stage(self, kind, inputs, config, operation):
        identity = {'kind': kind, 'inputs': inputs, 'config': config, 'tool_digest': self.tool_digest,
                    'processor_version': self.processor_version, 'schema': SCHEMA}
        key = digest(identity)
        root = self.output / '.cache' / kind
        if root.is_symlink():
            raise ValueError('Stage root is a symlink')
        root.mkdir(exist_ok=True)
        destination = root / key
        receipt = self._cached(destination, identity)
        if receipt:
            self.stats['cache_hits'] += 1
            return {**receipt['result'], 'key': key, 'path': str(destination), 'cache_hit': True}
        self.stats['cache_builds'] += 1
        temp = Path(tempfile.mkdtemp(prefix='.building-', dir=root))
        try:
            try:
                result = operation(temp)
                if not isinstance(result, dict) or not isinstance(result.get('status'), str):
                    raise ValueError('Stage did not return a valid status')
            except Exception as exc:
                # Partial paid output is discarded; the diagnostic is cached, not promoted as a model.
                log = temp / 'process.log'
                diagnostic = log.read_bytes()[-65536:] if log.is_file() and not log.is_symlink() else None
                shutil.rmtree(temp); temp.mkdir()
                if diagnostic is not None:
                    (temp / 'process.log').write_bytes(diagnostic)
                (temp / 'error.txt').write_text(traceback.format_exc(), encoding='utf-8')
                result = {'status': 'error', 'reason': f'{type(exc).__name__}: {exc}'}
            write_json(temp / 'result.json', result)
            receipt = {'schema': SCHEMA, 'identity': identity, 'result': result,
                       'artifacts': self._artifact_manifest(temp), 'created_at': now()}
            write_json(temp / 'receipt.json', receipt)
            if destination.is_symlink():
                raise ValueError('Cache destination is a symlink')
            if destination.exists():
                shutil.rmtree(destination)
            os.replace(temp, destination)
            return {**result, 'key': key, 'path': str(destination), 'cache_hit': False}
        finally:
            if temp.exists():
                shutil.rmtree(temp)

    def _source(self, item):
        path = item['path']
        retained, source_sha = self._retain(path)
        record = {'path': item['relative_path'], 'sha256': source_sha,
                  'bytes': retained.stat().st_size, 'retained_path': str(retained)}
        models = []
        if path.suffix.lower() in {'.rar', '.zip'}:
            def extract(folder):
                payload = folder / 'members'; payload.mkdir()
                result = extract_archive(retained, payload, **self.limits)
                if sha_file(retained) != source_sha:
                    raise ValueError('Retained archive changed during extraction')
                return {'status': 'extracted', **result}
            stage = self._stage('extract', {'source_sha256': source_sha}, {'limits': self.limits, 'extractor': extractor_identity(retained)}, extract)
            record['extraction'] = {'key': stage['key'], 'path': stage['path'], 'cache_hit': stage['cache_hit'], 'status': stage['status']}
            if stage['status'] != 'extracted':
                record['error'] = stage.get('reason', 'Extraction failed')
                return record, []
            record['archive_format'] = stage.get('detected_format')
            root = Path(stage['path']) / 'members'
            bundle_digest = digest(sorted(stage['members'], key=lambda m: m['path']))
            model_members = [m for m in stage['members'] if Path(m['path']).suffix.lower() in {'.glb', '.blend', '.gltf', '.fbx', '.obj'}]
            for member in model_members:
                p = root.joinpath(*safe_member(member['path']).parts)
                models.append({'path': str(p), 'member': member['path'], 'sha256': member['sha256'],
                               'source_root': str(root), 'bundle_sha256': bundle_digest, 'archived': True})
        else:
            models.append({'path': str(retained), 'member': path.name, 'sha256': source_sha,
                           'source_root': str(retained.parent), 'bundle_sha256': source_sha, 'archived': False})
        if not models:
            record['review_reason'] = 'No supported GLB or Blender scene found in actual archive members.'
        for model in models:
            suffix = Path(model['member']).suffix.lower()
            model['role'] = {'.glb': 'gltf', '.blend': 'native'}.get(suffix, 'unsupported')
            model['source_sha256'] = source_sha
            with Path(model['path']).open('rb') as f:
                header = f.read(12)
            if model['role'] == 'gltf' and (len(header) != 12 or header[:4] != b'glTF' or int.from_bytes(header[4:8], 'little') != 2 or int.from_bytes(header[8:12], 'little') != Path(model['path']).stat().st_size):
                model['review_reason'] = 'GLB header/version/declared size is invalid.'
            if model['role'] == 'native' and not header.startswith((b'BLENDER', b'\x1f\x8b', b'\x28\xb5\x2f\xfd')):
                model['review_reason'] = 'Blender member does not have a recognized native/compressed header.'
            if model['role'] == 'unsupported':
                model['review_reason'] = 'Only embedded GLB and native Blender scenes are supported; external .gltf/FBX/OBJ requires a separate conversion review.'
            if item['hint'] and model['role'] != item['hint']:
                model['review_reason'] = 'Named/manifest role does not match actual archive members.'
        for role in ('gltf', 'native'):
            if sum(m['role'] == role for m in models) > 1:
                record['review_reason'] = f'Multiple {role} scene members in one archive require explicit review.'
        record['models'] = [{'member': m['member'], 'role': m['role'], 'sha256': m['sha256']} for m in models]
        return record, models

    def _subprocess(self, command, folder):
        with (folder / 'process.log').open('w', encoding='utf-8') as log:
            proc = subprocess.run(command, stdout=log, stderr=subprocess.STDOUT, timeout=self.timeout, check=False)
        if proc.returncode:
            raise RuntimeError(f'Worker exited {proc.returncode}; inspect stage diagnostic')
        result = folder / 'result.json'
        if not result.is_file():
            raise RuntimeError('Worker did not produce result.json')
        return json.loads(result.read_text())

    def _glb(self, model):
        def operation(folder):
            if self.glb_processor:
                result = self.glb_processor(Path(model['path']), folder)
            else:
                result = self._subprocess([sys.executable, str(HELPERS / 'glb_worker.py'), '--source', model['path'], '--output', str(folder)], folder)
            if sha_file(model['path']) != model['sha256']:
                raise ValueError('Source changed while the GLB worker was running')
            return result
        return self._stage('glb', {'source_sha256': model['sha256']}, {'runtime': self.runtime, 'timeout': self.timeout}, operation)

    def _blender_identity(self):
        if self._blender_info is None:
            executable = shutil.which(self.blender)
            if not executable:
                raise RuntimeError('Blender is unavailable; install Blender or omit --native')
            path = Path(executable).resolve()
            result = subprocess.run([str(path), '--version'], capture_output=True, text=True, timeout=30, check=True)
            self._blender_info = {'path': str(path), 'sha256': sha_file(path), 'version': result.stdout.splitlines()[0]}
        return self._blender_info

    def _native(self, model):
        config = {'preview': self.preview, 'timeout': self.timeout}
        if not self.native_processor:
            try:
                config['blender'] = self._blender_identity()
            except Exception as exc:
                return {'status': 'error', 'reason': str(exc), 'cache_hit': False}
        def operation(folder):
            if self.native_processor:
                result = self.native_processor(Path(model['path']), folder, model)
            else:
                worker = HELPERS / 'native_worker.py'
                if not worker.is_file():
                    raise RuntimeError('Optional native worker is unavailable in this installation')
                command = [config['blender']['path'], '--background', '--factory-startup', '--disable-autoexec', '--threads', '2', '--python', str(worker), '--', '--source', model['path'], '--output', str(folder), '--source-root', model['source_root']]
                if model['archived']:
                    command.append('--archived-source')
                if self.preview:
                    command.append('--preview')
                result = self._subprocess(command, folder)
            if sha_file(model['path']) != model['sha256']:
                raise ValueError('Source changed while the native worker was running')
            return result
        return self._stage('native', {'source_sha256': model['sha256'], 'bundle_sha256': model['bundle_sha256'], 'archived': model['archived']}, config, operation)

    def _asset(self, name, items, previous):
        asset = {'asset': name, 'updated_at': now(), 'status': 'awaiting_sources', 'sources': [], 'stages': {},
                 'semantic_review': 'pending', 'game_ready': False,
                 'integration_review': {'scale': 'pending', 'host_building': 'pending', 'doors_windows': 'pending', 'collision_navigation': 'pending', 'runtime_budget': 'pending'}}
        models, problems = [], []
        for item in items:
            try:
                record, found = self._source(item)
                asset['sources'].append(record)
                if record.get('error'):
                    problems.append(('error', f"{record['path']}: {record['error']}"))
                if record.get('review_reason'):
                    problems.append(('review_required', f"{record['path']}: {record['review_reason']}"))
                models.extend(found)
            except Exception as exc:
                asset['sources'].append({'path': item['relative_path'], 'error': f'{type(exc).__name__}: {exc}'})
                problems.append(('error', f"{item['relative_path']}: {exc}"))
        historical = list(previous.get('source_history', []))
        historical += previous.get('sources', []) + asset['sources']
        history = {}
        for row in historical:
            if row.get('sha256'):
                history[(row.get('path'), row['sha256'])] = row
        asset['source_history'] = list(history.values())
        for model in models:
            if model.get('review_reason'):
                problems.append(('review_required', f"{model['member']}: {model['review_reason']}"))
        selected = {}
        for role in ('gltf', 'native'):
            by_hash = {}
            for model in models:
                if model['role'] == role:
                    identity = (model['sha256'], model['bundle_sha256'] if role == 'native' else None)
                    by_hash.setdefault(identity, []).append(model)
            if len(by_hash) > 1:
                problems.append(('review_required', f'Multiple different {role} scene contents match this asset; provide one explicit source version.'))
            elif by_hash:
                aliases = next(iter(by_hash.values()))
                selected[role] = aliases[0]
                asset.setdefault('roles', {})[role] = {'sha256': aliases[0]['sha256'], 'bundle_sha256': aliases[0]['bundle_sha256'],
                                                       'aliases': [{'source_sha256': m['source_sha256'], 'member': m['member']} for m in aliases]}
        asset['pair_fingerprint'] = digest({role: {'sha256': m['sha256'], 'bundle_sha256': m['bundle_sha256'] if role == 'native' else None} for role, m in selected.items()})
        if problems:
            asset['status'] = 'error' if any(kind == 'error' for kind, _ in problems) else 'review_required'
            asset['reasons'] = [reason for _, reason in problems]
            return asset
        if not items:
            asset['reasons'] = ['No matching sources are currently present in this input directory.']
            return asset
        glb = selected.get('gltf')
        native = selected.get('native')
        if glb:
            stage = self._glb(glb)
            asset['stages']['glb'] = stage
            asset['metrics'] = stage.get('metrics', {})
            if stage['status'] == 'prepared_numerically':
                asset['prepared_file'] = str(Path(stage['path']) / stage['prepared_file'])
                asset['prepared_sha256'] = stage['prepared_sha256']
                asset['status'] = 'prepared_pending_native_audit' if native else 'prepared_awaiting_native'
            else:
                asset['status'] = stage['status']
                asset['reasons'] = [stage.get('reason', 'GLB stage needs review')]
        else:
            asset['status'] = 'awaiting_gltf'
        if native and self.native:
            stage = self._native(native)
            asset['stages']['native'] = stage
            if stage['status'] != 'audited_native':
                asset['status'] = 'error' if stage['status'] == 'error' else 'review_required'
                asset.setdefault('reasons', []).append(stage.get('reason', 'Native stage needs review'))
            elif glb and asset['stages']['glb']['status'] == 'prepared_numerically':
                asset['status'] = 'prepared_pending_visual_review'
        return asset

    def _reports(self, inventory):
        inventory['updated_at'] = now()
        inventory['last_run'] = {'input_directory': str(self.input), 'selected_assets': sorted(self.include), 'processed_assets': sorted(self.processed_assets), **self.stats}
        atomic_text(self.output / 'inventory.json', json.dumps(inventory, indent=2, sort_keys=True, allow_nan=False) + '\n')
        rows = sorted(inventory['assets'].values(), key=lambda row: row['asset'])
        buffer = io.StringIO(newline='')
        columns = ['asset', 'status', 'checked_this_run', 'semantic_review', 'game_ready', 'source_count', 'glb_bytes', 'prepared_glb_bytes', 'saved_bytes', 'triangles', 'prepared_sha256', 'reasons']
        writer = csv.DictWriter(buffer, fieldnames=columns); writer.writeheader()
        for row in rows:
            metrics = row.get('metrics', {})
            writer.writerow({'asset': row['asset'], 'status': row['status'], 'checked_this_run': row.get('checked_this_run', False), 'semantic_review': row['semantic_review'],
                             'game_ready': False, 'source_count': len(row['sources']), 'glb_bytes': metrics.get('glb_bytes'),
                             'prepared_glb_bytes': metrics.get('prepared_glb_bytes'), 'saved_bytes': metrics.get('saved_bytes'),
                             'triangles': metrics.get('triangles_node_placements_default_scene'),
                             'prepared_sha256': row.get('prepared_sha256'), 'reasons': ' | '.join(row.get('reasons', []))})
        atomic_text(self.output / 'inventory.csv', buffer.getvalue())
        lines = ['# Interior intake status', '', 'Prepared numerically means the scoped audit and exact repack passed. Semantic appearance, scale, building fit, openings, collisions/navigation and runtime budgets still need review. No asset is marked game ready.', '', '| Asset | Status | Checked this run | Original GLB bytes | Prepared bytes |', '| --- | --- | --- | ---: | ---: |']
        for row in rows:
            m = row.get('metrics', {})
            lines.append(f"| {row['asset']} | {row['status']} | {'yes' if row.get('checked_this_run') else 'no'} | {m.get('glb_bytes', '—')} | {m.get('prepared_glb_bytes', '—')} |")
        if inventory.get('unassigned_sources'):
            lines += ['', '## Files needing names', '']
            lines += [f"- `{row['path']}`: {row['reason']}" for row in inventory['unassigned_sources']]
        for row in rows:
            if row.get('reasons'):
                lines += ['', f"## {row['asset']}", '']
                lines += ['- ' + reason for reason in row['reasons']]
        lines += ['', f"Last run: {self.stats['cache_hits']} cache hits; {self.stats['cache_builds']} stage builds.", '', 'Run the same command after new files arrive. There is no unattended watcher or daemon. Sources are retained by SHA256; no model is published or activated.', '']
        atomic_text(self.output / 'STATUS.md', '\n'.join(lines))

    def run(self):
        with self._lock():
            state = self.output / 'inventory.json'
            if state.is_symlink():
                raise ValueError('Inventory must not be a symlink')
            inventory = json.loads(state.read_text()) if state.exists() else {'schema': SCHEMA, 'assets': {}, 'unassigned_sources': []}
            if inventory.get('schema') != SCHEMA or not isinstance(inventory.get('assets'), dict):
                raise ValueError('Unsupported inventory schema')
            self.stats = {'cache_hits': 0, 'cache_builds': 0}
            self.processed_assets = set()
            for prior in inventory['assets'].values():
                prior['checked_this_run'] = False
            groups, unassigned = self._discover()
            if not self.include:
                inventory['unassigned_sources'] = unassigned
            for name, items in sorted(groups.items()):
                try:
                    row = self._asset(name, items, inventory['assets'].get(name, {}))
                except Exception as exc:
                    row = {'asset': name, 'updated_at': now(), 'status': 'error', 'sources': [], 'stages': {}, 'semantic_review': 'pending', 'game_ready': False, 'reasons': [f'{type(exc).__name__}: {exc}']}
                row['checked_this_run'] = True
                self.processed_assets.add(name)
                inventory['assets'][name] = row
                self._reports(inventory)
                print(f"{name}: {row['status']}", flush=True)
            self._reports(inventory)
            return inventory


def parser():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--input', type=Path, required=True, help='Private source directory outside Git; top-level files scanned')
    p.add_argument('--output', type=Path, required=True, help='Separate private output directory outside Git')
    p.add_argument('--include', action='append', default=[], metavar='ASSET', help='Only process this asset name; repeat as needed')
    p.add_argument('--manifest', type=Path, help='JSON files-to-asset/role mapping for generic or nested filenames')
    p.add_argument('--native', action='store_true', help='Serial read-only Blender native audit')
    p.add_argument('--preview', action='store_true', help='Request optional native preview; implies --native')
    p.add_argument('--blender', default='blender', help='Blender executable name/path')
    p.add_argument('--retry-failed', action='store_true', help='Retry cached execution errors; corrected content always creates a new cache entry')
    p.add_argument('--max-expanded-bytes', type=int, default=2 * 1024**3)
    p.add_argument('--max-members', type=int, default=10000)
    p.add_argument('--reserve-bytes', type=int, default=128 * 1024**2)
    p.add_argument('--timeout', type=int, default=600, help='Per-worker timeout in seconds')
    return p


def main():
    args = parser().parse_args()
    try:
        runner = Runner(args.input, args.output, include=args.include, manifest=args.manifest,
                        native=args.native, preview=args.preview, blender=args.blender, retry_failed=args.retry_failed,
                        max_expanded_bytes=args.max_expanded_bytes, max_members=args.max_members,
                        reserve_bytes=args.reserve_bytes, timeout=args.timeout)
        inventory = runner.run()
    except Exception as exc:
        print(f'Intake could not run: {type(exc).__name__}: {exc}', file=sys.stderr)
        return 1
    selected = set(inventory['last_run']['processed_assets'])
    rows = [row for name, row in inventory['assets'].items() if name in selected]
    print(f"Reports: {runner.output / 'STATUS.md'}", flush=True)
    return 2 if any(row['status'] in {'error', 'review_required'} for row in rows) or (not args.include and inventory.get('unassigned_sources')) else 0


if __name__ == '__main__':
    raise SystemExit(main())
