#!/usr/bin/python3 -I
"""Install the game image for the staging frontend's main commit on Vultr."""
import base64
import fcntl
import hashlib
import http.client
import json
import os
from pathlib import Path
import pwd
import re
import shutil
import subprocess
import sys
import tempfile
import time


STATE = Path("/var/lib/avensky-staging-deploy")
COMPOSE = "/etc/avensky/staging-game.compose.yaml"
PROJECT = "avensky-staging"
VOLUME = "avensky-staging_avensky_staging_data"
PORT = 9002
READY_TIMEOUT = 40
IMAGE = "avensky-staging-game"
INPUTS = (".dockerignore", "avenlab-server", "packages/wardrobe-catalog")
LABEL = "org.avensky.staging-game-inputs"
MALL_DESCRIPTOR = "avenlab-server/src/assets/models/shopping-mall.json"
MALL_MAX_BYTES = 64 * 1024 * 1024
ASSET_STATE = Path("/var/lib/avensky-staging-assets")
OBJECT_READER = Path("/usr/local/lib/avensky/staging-verifier/deploy/staging-assets/object-store.mjs")

# The trusted helper uses the same read-only identity and exact-object reader as
# auto_activate.py. Neither the game nor the gateway receives storage write access.
MALL_DOWNLOAD = r"""
import {pathToFileURL} from 'node:url';
import {createWriteStream} from 'node:fs';
import {unlink} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {Readable, Transform} from 'node:stream';
import {pipeline} from 'node:stream/promises';
const [reader, digest, sizeText, destination] = process.argv.slice(1);
try {
  const {signedObjectReader} = await import(pathToFileURL(reader).href);
  const response = await signedObjectReader()('staging/objects/' + digest, {signal: AbortSignal.timeout(180000)});
  const size = Number(sizeText), hash = createHash('sha256');
  if (response.status !== 200 || !response.body) throw Error('object unavailable');
  if (response.headers.has('content-length') && Number(response.headers.get('content-length')) !== size) throw Error('length mismatch');
  let received = 0;
  await pipeline(Readable.fromWeb(response.body), new Transform({transform(chunk, encoding, done) {
    received += chunk.length;
    if (received > size) { done(Error('length mismatch')); return; }
    hash.update(chunk); done(null, chunk);
  }}), createWriteStream(destination, {flags:'wx', mode:0o600}));
  if (received !== size || hash.digest('hex') !== digest) throw Error('digest mismatch');
} catch {
  await unlink(destination).catch(() => {});
  console.error('The exact private mall collision object could not be verified');
  process.exitCode = 1;
}
"""


def output(*args):
    return subprocess.check_output(args, text=True).strip()


def mall_collision_record(value):
    if (not isinstance(value, dict) or value.get("format") != "avensky-shopping-mall-catalog"
            or value.get("version") != 1 or type(value.get("ready")) is not bool):
        raise ValueError("Invalid shopping mall descriptor")
    if not value["ready"]:
        return None
    record = value.get("collision")
    assets = value.get("assets")
    if (not isinstance(record, dict)
            or not isinstance(record.get("url"), str)
            or not re.fullmatch(r"/models/world/shopping-mall/[a-z0-9._-]+\.bin", record["url"])
            or not isinstance(record.get("sha256"), str)
            or not re.fullmatch("[0-9a-f]{64}", record["sha256"])
            or type(record.get("size")) is not int or not 0 < record["size"] <= MALL_MAX_BYTES
            or not isinstance(assets, list) or len(assets) != 1
            or not isinstance(assets[0], dict) or assets[0].get("id") != "shopping-mall-galleria"):
        raise ValueError("Invalid private mall collision object")
    return {key: record[key] for key in ("url", "sha256", "size")}


def verified_mall_file(path, record):
    if path.is_symlink() or not path.is_file() or path.stat().st_size != record["size"]:
        return False
    digest = hashlib.sha256()
    with path.open("rb") as source:
        for block in iter(lambda: source.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest() == record["sha256"]


def download_mall_collision(record, destination):
    if not OBJECT_READER.is_file():
        raise ValueError("Trusted staging object reader is not installed")
    account = pwd.getpwnam("avensky-assets")
    with tempfile.TemporaryDirectory(prefix="mall-", dir=ASSET_STATE) as directory:
        workspace = Path(directory)
        os.chown(workspace, account.pw_uid, account.pw_gid)
        downloaded = workspace / "collision.bin"
        command = ["runuser", "-u", account.pw_name, "--", "env",
                   "HOME=" + account.pw_dir, "AVENSKY_ASSET_BUCKET=caring-vegan",
                   "AWS_PROFILE=avensky-staging-reader", "/usr/bin/node", "--input-type=module",
                   "-e", MALL_DOWNLOAD, str(OBJECT_READER), record["sha256"], str(record["size"]), str(downloaded)]
        try:
            subprocess.run(command, check=True, timeout=240, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
        except subprocess.SubprocessError:
            # Suppress signed upstream addresses or AWS details from exceptions.
            raise RuntimeError("Private mall collision download failed verification") from None
        if not verified_mall_file(downloaded, record):
            raise ValueError("Private mall collision download failed verification")
        with downloaded.open("rb") as source, destination.open("wb") as target:
            shutil.copyfileobj(source, target, 1024 * 1024)
            target.flush()
            os.fsync(target.fileno())


def install_mall_collision(record, data):
    data = data.resolve(strict=True)
    directory = data / "staging" / "mall"
    for folder in (directory.parent, directory):
        if folder.is_symlink():
            raise ValueError("Private mall directory must stay in the staging volume")
        if not folder.exists():
            folder.mkdir(mode=0o755)
            folder.chmod(0o755)
        if not folder.is_dir() or not folder.resolve(strict=True).is_relative_to(data):
            raise ValueError("Private mall directory must stay in the staging volume")
    target = directory / (record["sha256"] + ".bin")
    if target.is_symlink():
        raise ValueError("Private mall collision file must not be a symlink")
    if verified_mall_file(target, record):
        os.chown(target, 10001, 10001)
        target.chmod(0o440)
        return target
    # Hydration completes before the running game stops. Existing digest files
    # remain intact, including the prior server's revision used during rollback.
    with tempfile.NamedTemporaryFile(prefix=".mall-", dir=directory, delete=False) as file:
        temporary = Path(file.name)
    try:
        download_mall_collision(record, temporary)
        if not verified_mall_file(temporary, record):
            raise ValueError("Private mall collision digest mismatch")
        os.chown(temporary, 10001, 10001)
        temporary.chmod(0o440)
        os.replace(temporary, target)
    finally:
        temporary.unlink(missing_ok=True)
    return target


def hydrate_mall(git, commit, data):
    # Older main commits and the existing disposable deployment fixtures may not
    # contain a mall descriptor. A pending descriptor never fetches private bytes.
    if not subprocess.check_output([*git, "ls-tree", "-z", commit, "--", MALL_DESCRIPTOR]):
        return
    payload = subprocess.check_output([*git, "show", commit + ":" + MALL_DESCRIPTOR])
    if len(payload) > 1024 * 1024:
        raise ValueError("Shopping mall descriptor is too large")
    record = mall_collision_record(json.loads(payload))
    if record:
        install_mall_collision(record, data)
        print("Verified private mall collision in the staging data volume.", flush=True)


def compose(*args, image=None):
    command = ["docker", "compose", "-p", PROJECT, "-f", COMPOSE]
    override = None
    if image:
        command.extend(["-f", "-"])
        override = json.dumps({"services": {"game": {"image": image}}})
    subprocess.run([*command, *args], input=override, text=True, check=True)


def wait_ready():
    deadline = time.monotonic() + READY_TIMEOUT
    while time.monotonic() < deadline:
        connection = http.client.HTTPConnection("127.0.0.1", PORT, timeout=2)
        key = base64.b64encode(os.urandom(16)).decode()
        accept = base64.b64encode(hashlib.sha1(
            (key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").encode()
        ).digest()).decode()
        try:
            connection.request("GET", "/ws/", headers={
                "Connection": "Upgrade", "Upgrade": "websocket", "Sec-WebSocket-Key": key,
                "Sec-WebSocket-Version": "13", "Origin": "https://staging.avensky.com",
            })
            response = connection.getresponse()
            if response.status == 101 and response.getheader("Sec-WebSocket-Accept") == accept:
                return
        except (OSError, http.client.HTTPException):
            pass
        finally:
            connection.close()
        time.sleep(1)
    raise RuntimeError("Staging did not complete a WebSocket handshake")


def volume_path():
    volume, = json.loads(output("docker", "volume", "inspect", VOLUME))
    if volume["Driver"] != "local" or volume.get("Options") or volume["Name"] != VOLUME:
        raise ValueError("Expected the existing local staging data volume")
    return Path(volume["Mountpoint"]).resolve(strict=True)


def sync_volume(source, destination):
    subprocess.run(["rsync", "-aHAXx", "--numeric-ids", "--delete",
                    str(source) + "/", str(destination) + "/"], check=True)


def record(state):
    temporary = STATE / "pending.tmp"
    temporary.write_text(json.dumps(state))
    temporary.replace(STATE / "pending.json")


def activate(image):
    compose("up", "-d", "--no-deps", "--no-build", "--pull", "never", "game", image=image)
    wait_ready()


PORTAL = "avensky-alpha-access.service"


def portal_running():
    return Path("/run/systemd/system").is_dir() and subprocess.run(
        ["systemctl", "is-active", "--quiet", PORTAL], check=False).returncode == 0


def recover():
    pending = STATE / "pending.json"
    state = json.loads(pending.read_text())
    if state.get("portal_active"):
        subprocess.run(["systemctl", "stop", PORTAL], check=True)
    if state["snapshot_complete"]:
        compose("stop", "game")
        sync_volume((STATE / "snapshot").resolve(strict=True), volume_path())
        activate(IMAGE + ":rollback")
    else:
        subprocess.run(["docker", "start", state["container"]], check=True)
        wait_ready()
    if state.get("portal_active"):
        subprocess.run(["systemctl", "start", PORTAL], check=True)
    pending.unlink()
    print("Recovered the previous staging game", flush=True)


def deploy(commit):
    if (STATE / "pending.json").exists():
        recover()
    git = ["git", "--git-dir", str(STATE / "source.git")]
    subprocess.run([*git, "fetch", "--no-tags", "--depth=1", "origin", "refs/heads/main"], check=True)
    if output(*git, "rev-parse", "FETCH_HEAD") != commit:
        raise ValueError("The requested commit is no longer the head of main")
    tree = subprocess.check_output([*git, "ls-tree", "-z", commit, "--", *INPUTS])
    digest = hashlib.sha256(tree).hexdigest()
    container = output("docker", "compose", "-p", PROJECT, "-f", COMPOSE, "ps", "-q", "game")
    current, = json.loads(output("docker", "inspect", container))
    labels = current["Config"]["Labels"]
    data = volume_path()
    if (labels.get("com.docker.compose.project") != PROJECT
            or labels.get("com.docker.compose.service") != "game"
            or "AVENLAB_ENV=staging" not in current["Config"]["Env"]
            or not any(m.get("Name") == VOLUME and m["Destination"] == "/data"
                       and m["Source"] == str(data) for m in current["Mounts"])
            or current["NetworkSettings"]["Ports"].get("9001/tcp") != [
                {"HostIp": "127.0.0.1", "HostPort": str(PORT)}]):
        raise ValueError("Running service does not match the staging project, port and data volume")
    wait_ready()
    hydrate_mall(git, commit, data)
    if labels.get(LABEL) == digest:
        print("Staging game already matches. Active sessions continue.", flush=True)
        return

    candidate = IMAGE + ":" + digest
    with tempfile.TemporaryFile(dir=STATE) as archive:
        subprocess.run([*git, "archive", commit, "--", *INPUTS], stdout=archive, check=True)
        archive.seek(0)
        subprocess.run(["docker", "build", "--label", LABEL + "=" + digest, "-t", candidate,
                        "-f", "avenlab-server/Dockerfile", "-"], stdin=archive, check=True)
    # Keep the old image and a cold copy of the whole volume, including SQLite and career files.
    subprocess.run(["docker", "tag", current["Image"], IMAGE + ":rollback"], check=True)
    backup = STATE / "snapshot"
    backup.mkdir(exist_ok=True)
    state = {"container": current["Id"], "snapshot_complete": False, "portal_active": portal_running()}
    record(state)
    try:
        if state["portal_active"]:
            subprocess.run(["systemctl", "stop", PORTAL], check=True)
        compose("stop", "game")
        sync_volume(data, backup)
        state["snapshot_complete"] = True
        record(state)
        activate(candidate)
        if state["portal_active"]:
            subprocess.run(["systemctl", "start", PORTAL], check=True)
    except (OSError, subprocess.SubprocessError, RuntimeError, KeyboardInterrupt):
        recover()
        raise
    (STATE / "pending.json").unlink()
    print("Staging game is accepting WebSockets on the new image.", flush=True)


def main():
    if len(sys.argv) != 2 or not re.fullmatch("[0-9a-f]{40}", sys.argv[1]):
        sys.exit("Supply one full main commit SHA")
    os.umask(0o077)
    os.chdir(STATE)
    with (STATE / "deploy.lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        deploy(sys.argv[1])


if __name__ == "__main__":
    main()
