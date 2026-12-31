"""Fetch and install the frozen IB–Coronado package through the staging host's read-only identity."""
import hashlib
import os
from pathlib import Path
import pwd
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
_FETCH_PATH = "/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin"

# Run after dropping privileges, since runuser can reset file size limits.
# stdout is the ZIP descriptor opened by the operator, never a path under /root.
_FETCH_EXEC = """
import os, resource, sys
limit = int(sys.argv[1])
resource.setrlimit(resource.RLIMIT_FSIZE, (limit, limit))
try:
    os.execvp("aws", sys.argv[2:])
except FileNotFoundError:
    sys.exit(127)
except PermissionError:
    sys.exit(126)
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
    try:
        account = pwd.getpwnam("avensky-assets")
    except KeyError:
        raise RuntimeError("The avensky-assets staging reader account is missing.") from None
    args = ["/usr/sbin/runuser", "-u", account.pw_name, "--", "/usr/bin/env", "-i",
            "HOME=" + account.pw_dir, "PATH=/usr/local/bin:/usr/bin:/bin",
            "AWS_PROFILE=avensky-staging-reader", "AWS_PAGER=",
            "/usr/bin/python3", "-I", "-S", "-c", _FETCH_EXEC, str(_FETCH_ZIP_SIZE),
            "aws", "s3", "cp", "s3://caring-vegan/staging/objects/" + _FETCH_ZIP_SHA, "-",
            "--region", "us-west-2", "--only-show-errors"]
    try:
        # Keep signed URLs and credential details out of console errors.
        result = subprocess.run(args, cwd="/", stdin=subprocess.DEVNULL, stdout=target,
                                stderr=subprocess.DEVNULL, env={"PATH": _FETCH_PATH}, timeout=240)
    except subprocess.TimeoutExpired:
        raise RuntimeError("The staging ZIP download timed out after 240 seconds.") from None
    except OSError:
        raise RuntimeError("Could not start runuser for the staging ZIP download.") from None
    if result.returncode in (126, 127):
        raise RuntimeError("The staging reader cannot run the AWS CLI. Check /usr/local/bin/aws or /usr/bin/aws.")
    if result.returncode:
        raise RuntimeError(
            f"The read-only staging ZIP download failed (exit {result.returncode}). "
            "Check the avensky-staging-reader profile or retry with --archive and the verified ZIP."
        )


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
