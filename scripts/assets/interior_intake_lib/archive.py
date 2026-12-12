"""Bounded archive extraction with portable path-tree validation."""
from __future__ import annotations
import ctypes as C
import ctypes.util
import hashlib
import os
from pathlib import Path, PurePosixPath
import re
import shutil
import stat
import sys
import zlib
import unicodedata
import zipfile


class ArchiveError(ValueError):
    pass


def sha_file(path):
    h = hashlib.sha256()
    with Path(path).open('rb') as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b''):
            h.update(chunk)
    return h.hexdigest()


def safe_member(raw):
    raw = raw.replace('\\', '/')
    p = PurePosixPath(raw)
    if (not raw or p.is_absolute() or '..' in p.parts or ':' in raw
            or any(ord(c) < 32 for c in raw) or not p.parts):
        raise ArchiveError(f'Unsafe archive member: {raw!r}')
    for part in p.parts:
        if part.endswith((' ', '.')) or re.fullmatch(r'(?i)(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\..*)?', part):
            raise ArchiveError(f'Nonportable archive member: {raw!r}')
    return p


class PathTree:
    """Include implicit parents when rejecting case/type/normalization collisions."""
    def __init__(self):
        self.paths = {}
        self.explicit = set()

    def add(self, rel, is_dir):
        for count in range(1, len(rel.parts) + 1):
            name = '/'.join(rel.parts[:count])
            key = unicodedata.normalize('NFC', name).casefold()
            kind = 'directory' if count < len(rel.parts) or is_dir else 'file'
            previous = self.paths.get(key)
            if previous and previous != (name, kind):
                raise ArchiveError(f'Colliding archive path: {name}')
            if count == len(rel.parts):
                if key in self.explicit:
                    raise ArchiveError(f'Duplicate archive path: {name}')
                self.explicit.add(key)
            self.paths[key] = (name, kind)


def _target(destination, tree, raw, is_dir):
    rel = safe_member(raw)
    tree.add(rel, is_dir)
    target = destination.joinpath(*rel.parts)
    if not target.resolve().is_relative_to(destination.resolve()):
        raise ArchiveError('Archive path escapes destination')
    return rel.as_posix(), target


def _budget(size, total, destination, max_bytes, reserve_bytes):
    if size < 0 or total + size > max_bytes:
        raise ArchiveError('Archive exceeds expanded-byte limit')
    if size + reserve_bytes > shutil.disk_usage(destination).free:
        raise ArchiveError('Insufficient free space for member plus reserve')
    return total + size


def _extract_zip(source, destination, max_bytes, max_entries, reserve_bytes):
    entries, tree, total = [], PathTree(), 0
    with zipfile.ZipFile(source) as archive:
        members = archive.infolist()
        if len(members) > max_entries:
            raise ArchiveError('Archive exceeds member-count limit')
        for member in members:
            mode = (member.external_attr >> 16) & 0xFFFF
            typ = stat.S_IFMT(mode)
            if typ not in (0, stat.S_IFREG, stat.S_IFDIR) or member.flag_bits & 1:
                raise ArchiveError(f'Encrypted, link or special ZIP member: {member.filename}')
            is_dir = member.is_dir() or typ == stat.S_IFDIR
            name, target = _target(destination, tree, member.filename, is_dir)
            if is_dir:
                if member.file_size:
                    raise ArchiveError('Directory member contains data')
                target.mkdir(parents=True, exist_ok=True)
                continue
            total = _budget(member.file_size, total, destination, max_bytes, reserve_bytes)
            target.parent.mkdir(parents=True, exist_ok=True)
            digest, written = hashlib.sha256(), 0
            with archive.open(member) as src, target.open('xb') as dst:
                while data := src.read(1024 * 1024):
                    written += len(data)
                    if written > member.file_size:
                        raise ArchiveError('Archive member exceeded its declared length')
                    dst.write(data); digest.update(data)
            if written != member.file_size:
                raise ArchiveError(f'Archive member length mismatch: {name}')
            entries.append({'path': name, 'bytes': written, 'sha256': digest.hexdigest()})
    return {'members': entries, 'expanded_bytes': total, 'detected_format': 'ZIP'}



def extractor_identity(source):
    """Fingerprint the selected decoder runtime, including unavailable backends."""
    if zipfile.is_zipfile(source):
        return {'backend': 'stdlib-zipfile', 'python': sys.version,
                'zlib_runtime': zlib.ZLIB_RUNTIME_VERSION}
    library = os.environ.get('INTERIOR_INTAKE_LIBARCHIVE') or ctypes.util.find_library('archive')
    result = {'backend': 'libarchive', 'python': sys.version, 'selected_library': library}
    if not library:
        return {**result, 'availability': 'missing'}
    try:
        lib = C.CDLL(library)
        version = getattr(lib, 'archive_version_details', None) or lib.archive_version_string
        version.restype = C.c_char_p; version.argtypes = []
        result['version'] = version().decode('utf-8', 'replace')
        selected = Path(library)
        if selected.is_file():
            result['resolved_path'] = str(selected.resolve())
            result['library_sha256'] = sha_file(selected)
        result['availability'] = 'available'
    except (OSError, AttributeError) as exc:
        result['availability'] = 'unavailable'
        result['error'] = str(exc)
    return result


def extract_archive(source, destination, *, max_bytes, max_entries, reserve_bytes):
    """Extract into a new temporary directory; caller promotes only on success.

    ZIP uses the standard library. RAR uses the system libarchive. Links,
    special files, duplicate/case-colliding paths and unbounded expansion are
    rejected. Original input is never modified. The directory must be empty.
    """
    source, destination = Path(source), Path(destination)
    if any(destination.iterdir()):
        raise ArchiveError('Extraction destination must be empty')
    if zipfile.is_zipfile(source):
        return _extract_zip(source, destination, max_bytes, max_entries, reserve_bytes)
    library = os.environ.get('INTERIOR_INTAKE_LIBARCHIVE') or ctypes.util.find_library('archive')
    if not library:
        raise ArchiveError('libarchive is required for RAR input; install it or set INTERIOR_INTAKE_LIBARCHIVE')
    lib = C.CDLL(library)
    def bind(name, result, args):
        fn = getattr(lib, name); fn.restype = result; fn.argtypes = args
        return fn
    new = bind('archive_read_new', C.c_void_p, [])
    filters = bind('archive_read_support_filter_all', C.c_int, [C.c_void_p])
    formats = bind('archive_read_support_format_all', C.c_int, [C.c_void_p])
    openf = bind('archive_read_open_filename', C.c_int, [C.c_void_p, C.c_char_p, C.c_size_t])
    nextheader = bind('archive_read_next_header', C.c_int, [C.c_void_p, C.POINTER(C.c_void_p)])
    pathname = bind('archive_entry_pathname', C.c_char_p, [C.c_void_p])
    filetype = bind('archive_entry_filetype', C.c_uint, [C.c_void_p])
    filesize = bind('archive_entry_size', C.c_int64, [C.c_void_p])
    symlink = bind('archive_entry_symlink', C.c_char_p, [C.c_void_p])
    hardlink = bind('archive_entry_hardlink', C.c_char_p, [C.c_void_p])
    read = bind('archive_read_data', C.c_ssize_t, [C.c_void_p, C.c_void_p, C.c_size_t])
    skip = bind('archive_read_data_skip', C.c_int, [C.c_void_p])
    free = bind('archive_read_free', C.c_int, [C.c_void_p])
    error = bind('archive_error_string', C.c_char_p, [C.c_void_p])
    fmt = bind('archive_format_name', C.c_char_p, [C.c_void_p])
    h = new(); filters(h); formats(h)
    entries, tree, total, headers = [], PathTree(), 0, 0
    buf = C.create_string_buffer(1024 * 1024)
    def fail():
        value = error(h)
        return ArchiveError(value.decode('utf-8', 'replace') if value else 'Archive read failed')
    try:
        if openf(h, os.fsencode(source), 65536) != 0:
            raise fail()
        while True:
            entry = C.c_void_p(); status = nextheader(h, C.byref(entry))
            if status == 1:
                break
            if status < 0:
                raise fail()
            headers += 1
            if headers > max_entries:
                raise ArchiveError('Archive exceeds member-count limit')
            raw_name = pathname(entry)
            if raw_name is None:
                raise ArchiveError('Archive member has no pathname')
            if symlink(entry) or hardlink(entry):
                raise ArchiveError('Archive links are not accepted')
            typ, size = filetype(entry), filesize(entry)
            if typ not in (stat.S_IFDIR, stat.S_IFREG):
                raise ArchiveError('Archive special file is not accepted')
            name, target = _target(destination, tree, raw_name.decode('utf-8', 'strict'), typ == stat.S_IFDIR)
            if typ == stat.S_IFDIR:
                target.mkdir(parents=True, exist_ok=True)
                if skip(h) < 0:
                    raise fail()
                continue
            total = _budget(size, total, destination, max_bytes, reserve_bytes)
            target.parent.mkdir(parents=True, exist_ok=True)
            digest, written = hashlib.sha256(), 0
            with target.open('xb') as stream:
                while True:
                    n = read(h, buf, len(buf))
                    if n == 0:
                        break
                    if n < 0:
                        raise fail()
                    written += n
                    if written > size:
                        raise ArchiveError('Archive member exceeded its declared length')
                    data = buf.raw[:n]; stream.write(data); digest.update(data)
            if written != size:
                raise ArchiveError(f'Archive member length mismatch: {name}')
            entries.append({'path': name, 'bytes': size, 'sha256': digest.hexdigest()})
        detected = fmt(h)
        detected = detected.decode('utf-8', 'replace') if detected else ''
        if not detected.upper().startswith('RAR'):
            raise ArchiveError(f'Unsupported archive format: {detected or "unknown"}; use RAR or ZIP')
        return {'members': entries, 'expanded_bytes': total, 'detected_format': detected}
    finally:
        free(h)
