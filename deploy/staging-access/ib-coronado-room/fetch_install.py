"""Fetch and install the frozen IB–Coronado package through the staging host's read-only identity."""
import hashlib
import os
from pathlib import Path
import pwd
import shutil
import stat
import subprocess
import sys
import tempfile
import zipfile

_FETCH_ZIP_SHA = "3167828443033c6d93775f37415b32ccfa290c4bdd6b116ee332541218f4bc01"
_FETCH_ZIP_SIZE = 107140248
_FETCH_HELPER = "operator/install_frozen_room.py"
_FETCH_HELPER_SHA = "37bad760fe34bbad150d466b63923d6bb0d174598ea01759512921fa8b882f30"
_FETCH_ROOM = "/data/staging/regional-releases/46e8f286c2ce06a270cd74ee6e7d72558b2b0fc2e02d8cf914942291614dddcf/normal"
_FETCH_READER = Path("/usr/local/lib/avensky/staging-verifier/deploy/staging-assets/object-store.mjs")
_FETCH_PATH = "/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin"

# Only object bytes are written to stdout; root owns the private destination file.
_FETCH_NODE = r"""
import {pathToFileURL} from 'node:url';
import {once} from 'node:events';
const [reader, digest, limit] = process.argv.slice(1), size = Number(limit);
try {
  const {signedObjectReader} = await import(pathToFileURL(reader).href);
  const r = await signedObjectReader()('staging/objects/' + digest, {signal: AbortSignal.timeout(180000)});
  if (r.status !== 200 || !r.body || (r.headers.has('content-length') && Number(r.headers.get('content-length')) !== size)) throw Error();
  let count = 0;
  for await (const block of r.body) {
    count += block.length;
    if (count > size) throw Error();
    if (!process.stdout.write(block)) await once(process.stdout, 'drain');
  }
  if (count !== size) throw Error();
} catch { process.exitCode = 1; }
"""

# Python 3.8–3.10 lack hashlib.file_digest. This exact installer only uses it with SHA-256.
_FETCH_BOOTSTRAP = """
import hashlib, runpy, sys
if not hasattr(hashlib, 'file_digest'):
    def file_digest(stream, algorithm):
        result = hashlib.new(algorithm)
        for block in iter(lambda: stream.read(1048576), b''):
            result.update(block)
        return result
    hashlib.file_digest = file_digest
sys.argv = sys.argv[1:]
runpy.run_path(sys.argv[0], run_name='__main__')
"""

def _fetch_archive_into(target, local_zip):
    if local_zip is not None:
        fd = os.open(str(local_zip), os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
        with os.fdopen(fd, "rb") as source:
            info = os.fstat(fd)
            if not stat.S_ISREG(info.st_mode) or info.st_size != _FETCH_ZIP_SIZE:
                raise RuntimeError("The local release ZIP has the wrong type or size.")
            remaining = _FETCH_ZIP_SIZE
            while remaining:
                chunk = source.read(min(remaining, 1048576))
                if not chunk:
                    raise RuntimeError("The local release ZIP ended early.")
                target.write(chunk)
                remaining -= len(chunk)
            if source.read(1):
                raise RuntimeError("The local release ZIP grew during the read.")
        return
    if not _FETCH_READER.is_file():
        raise RuntimeError("The staging object reader is missing. Check the staging-verifier installation.")
    if not shutil.which("aws", path=_FETCH_PATH):
        raise RuntimeError("The staging reader needs the AWS CLI. Install it in /usr/local/bin or /usr/bin, or supply the verified local ZIP.")
    node = shutil.which("node", path=_FETCH_PATH)
    if not node:
        raise RuntimeError("The staging reader needs Node.js. Check the staging-verifier installation.")
    try:
        account = pwd.getpwnam("avensky-assets")
    except KeyError:
        raise RuntimeError("The avensky-assets service account is missing. Check the staging-verifier installation.") from None
    try:
        args = ["/usr/sbin/runuser", "-u", account.pw_name, "--", "/usr/bin/env", "-i",
                "HOME=" + account.pw_dir, "PATH=" + _FETCH_PATH, "AVENSKY_ASSET_BUCKET=caring-vegan",
                "AWS_PROFILE=avensky-staging-reader", node, "--input-type=module", "-e",
                _FETCH_NODE, str(_FETCH_READER), _FETCH_ZIP_SHA, str(_FETCH_ZIP_SIZE)]
        subprocess.run(args, stdin=subprocess.DEVNULL, stdout=target, stderr=subprocess.DEVNULL,
                       env={"PATH": _FETCH_PATH}, timeout=240, check=True)
    except (OSError, subprocess.SubprocessError):
        raise RuntimeError("The staging reader could not retrieve the frozen package. Check the avensky-staging-reader profile, network and object access, or supply the verified local ZIP.") from None

def fetch_install(local_zip=None, verify_only=False):
    """Return the in-container release directory after verification or installation."""
    if sys.version_info < (3, 8):
        raise RuntimeError("Run the activation script with Python 3.8 or newer.")
    with tempfile.TemporaryDirectory(prefix="avensky-ib-", dir="/var/tmp") as temp:
        archive = Path(temp) / "room.zip"
        with archive.open("x+b") as data:
            _fetch_archive_into(data, local_zip)
            data.flush()
            if os.fstat(data.fileno()).st_size != _FETCH_ZIP_SIZE:
                raise RuntimeError("The frozen package size differs.")
            data.seek(0)
            actual = hashlib.sha256()
            for block in iter(lambda: data.read(1048576), b""):
                actual.update(block)
            if actual.hexdigest() != _FETCH_ZIP_SHA:
                raise RuntimeError("The frozen package SHA-256 differs.")
            with zipfile.ZipFile(data) as contents:
                members = [entry for entry in contents.infolist() if entry.filename == _FETCH_HELPER]
                if len(members) != 1 or members[0].file_size != 8438 or stat.S_IFMT(members[0].external_attr >> 16) != stat.S_IFREG:
                    raise RuntimeError("The package has an unexpected installer entry.")
                code = contents.read(members[0])
                if hashlib.sha256(code).hexdigest() != _FETCH_HELPER_SHA:
                    raise RuntimeError("The frozen installer SHA-256 differs.")
        installer = Path(temp) / "install_frozen_room.py"
        with installer.open("xb") as output:
            output.write(code)
        args = [sys.executable, "-I", "-S", "-c", _FETCH_BOOTSTRAP, str(installer), str(archive)]
        if verify_only:
            args.append("--verify-only")
        try:
            subprocess.run(args, cwd=temp, stdin=subprocess.DEVNULL, env={"PATH": _FETCH_PATH},
                           check=True, timeout=300)
        except subprocess.SubprocessError:
            raise RuntimeError("The frozen staging installer failed. Check the preceding staging host or package error.") from None
    return _FETCH_ROOM
