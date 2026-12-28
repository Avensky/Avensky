#!/usr/bin/python3 -I
"""Select the installed Garage-connected room on the existing private staging game."""
import argparse
import contextlib
import copy
import ctypes
import fcntl
import hashlib
import json
import os
from pathlib import Path
import re
import runpy
import stat
import subprocess
import sys
import tempfile

STATE = Path("/var/lib/avensky-staging-deploy")
CONFIG = Path("/etc/avensky/staging-game.compose.yaml")
HELPER = Path("/usr/local/lib/avensky/staging_game.py")
PROJECT = "avensky-staging"
VOLUME = "avensky-staging_avensky_staging_data"
PIN = "d9d4cc503932af299a2be07db0b65a7da645462234b87f99931b7e263dda543f"
COLLISION = "3120008244452b3ae9a5c2d899f2563d4e42435ff78ba9e3e4a63b926ee2e14c"
ROOM = "/data/staging/regional-releases/" + PIN + "/normal"
WANTED = {"AVENLAB_STAGING_MIXED_DIR": ROOM, "AVENLAB_STAGING_MIXED_SHA256": PIN,
          "AVENLAB_STAGING_RACE_SHA256": PIN}
LEGACY = "AVENLAB_STAGING_STRAND_DIR"
KEYS = set(WANTED) | {LEGACY}
RECORD = STATE / ("point-loma-switch-" + PIN)
DOCKER = ["/usr/bin/docker", "--host", "unix:///var/run/docker.sock"]
LABEL = "org.avensky.staging-game-inputs"


class SwitchError(Exception):
    pass


def require(condition, message):
    if not condition:
        raise SwitchError(message)


def sha(data):
    return hashlib.sha256(data).hexdigest()


def command(argv, text=None, timeout=90):
    # Compose config and Docker inspect can include secrets. Keep all command output private.
    proc = subprocess.run(argv, input=text, text=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                          timeout=timeout, cwd=STATE)
    require(proc.returncode == 0, "A staging command failed: " + Path(argv[0]).name + " " + argv[-1].split("/")[0][:35])
    return proc.stdout


def compose(path, args, tag=None):
    argv = DOCKER + ["compose", "-p", PROJECT, "-f", str(path)]
    override = None
    if tag:
        argv.extend(["-f", "-"])
        override = json.dumps({"services": {"game": {"image": tag}}})
    return command(argv + args, override)


def resolved(path, tag):
    return json.loads(compose(path, ["config", "--format", "json"], tag))


def safe_path(path, directory=False):
    info = path.lstat()
    require(path.resolve(strict=True) == path and info.st_uid == 0 and not info.st_mode & 0o022
            and (stat.S_ISDIR(info.st_mode) if directory else stat.S_ISREG(info.st_mode)),
            "Expected protected root-owned staging path")


def environment(values):
    return dict(kv.split("=", 1) for kv in values if "=" in kv)


def edit_json_document(raw):
    def unique(pairs):
        mapping = dict(pairs)
        require(len(mapping) == len(pairs), "Duplicate key in JSON Compose configuration")
        return mapping

    try:
        document = json.loads(raw, object_pairs_hook=unique)
    except json.JSONDecodeError:
        return edit_flow_document(raw)
    services = document.get("services") if isinstance(document, dict) else None
    game = services.get("game") if isinstance(services, dict) else None
    require(isinstance(game, dict), "Missing game service in JSON Compose configuration")
    env = game.get("environment")
    if env is None or isinstance(env, dict):
        env = dict(env or {})
        env.pop(LEGACY, None)
        env.update(WANTED)
    else:
        require(isinstance(env, list) and all(isinstance(item, str) for item in env),
                "Expected an environment mapping or string list in JSON Compose configuration")
        env = [item for item in env if item.partition("=")[0] not in KEYS]
        env.extend(k + "=" + v for k, v in WANTED.items())
    if game.get("environment") == env:
        return raw
    # Locate the raw value with the JSON decoder. Keep every byte outside it, including
    # neighboring secrets, interpolation spellings and the operator's formatting.
    decoder = json.JSONDecoder()
    whitespace = re.compile(r"\s*")
    def member(start, name):
        at = whitespace.match(raw, start+1).end()
        while raw[at] != "}":
            key, after_key = decoder.raw_decode(raw, at)
            colon = whitespace.match(raw, after_key).end()
            value = whitespace.match(raw, colon+1).end()
            _, after_value = decoder.raw_decode(raw, value)
            if key == name:
                return value, after_value
            at = whitespace.match(raw, after_value).end()
            if raw[at] == ",":
                at = whitespace.match(raw, at+1).end()
        return None

    services_start, _ = member(whitespace.match(raw).end(), "services")
    game_start, _ = member(services_start, "game")
    existing = member(game_start, "environment")
    text = json.dumps(env, ensure_ascii=False)
    if existing is None:
        pos = game_start+1
        return raw[:pos] + '"environment": ' + text + (", " if game else "") + raw[pos:]
    first, last = existing
    return raw[:first] + text + raw[last:]


def edited(original):
    """Edit the operator's raw document, preserving interpolation inputs and file encoding."""
    encoding = "utf-8-sig" if original.startswith(b"\xef\xbb\xbf") else "utf-8"
    raw = original.decode(encoding)
    crlf = "\r\n" in raw
    require(not crlf or "\n" not in raw.replace("\r\n", ""), "Mixed Compose line endings")
    raw = raw.replace("\r\n", "\n")
    if raw.lstrip().startswith("{"):
        result = edit_json_document(raw)
    else:
        try:
            result = edit_yaml_document(raw)
        except SwitchError as exc:
            result = edit_flow_document(raw, exc)
    return (result.replace("\n", "\r\n") if crlf else result).encode(encoding)


def edit_flow_document(raw, previous=None):
    """Use YAML syntax marks to change only selector text in inline mappings/lists."""
    try:
        import yaml
    except ImportError:
        raise SwitchError("Compose layout needs the host Python YAML parser for syntax-aware editing") from None
    try:
        root = yaml.compose(raw, Loader=yaml.BaseLoader)
    except yaml.YAMLError:
        raise SwitchError("Could not parse the operator Compose YAML document") from None

    # A shared anchor or alias must not accidentally change another service.
    seen, shared, pending = set(), set(), [root]
    while pending:
        node = pending.pop()
        if node in seen:
            shared.add(node)
            continue
        seen.add(node)
        if isinstance(node, yaml.MappingNode):
            for key, value in node.value:
                pending.extend((key, value))
        elif isinstance(node, yaml.SequenceNode):
            pending.extend(node.value)

    def field(mapping, name):
        require(isinstance(mapping, yaml.MappingNode) and mapping not in shared,
                "Expected an unshared Compose mapping containing " + name)
        matches = [v for k, v in mapping.value if isinstance(k, yaml.ScalarNode) and k.value == name]
        require(len(matches) <= 1, "Duplicate Compose field " + name)
        return matches[0] if matches else None

    game = field(field(root, "services"), "game")
    env = field(game, "environment")
    if env is None:
        require(game.flow_style and raw[game.start_mark.index:game.start_mark.index+1] == "{",
                "Compose game has no literal environment and is not an inline mapping")
        pos = game.start_mark.index + 1
        return raw[:pos] + '"environment": ' + json.dumps(WANTED) + ", " + raw[pos:]
    sequence = isinstance(env, yaml.SequenceNode)
    if not (isinstance(env, yaml.MappingNode) or sequence) or not env.flow_style:
        if previous is not None:
            raise SwitchError(str(previous) + " (YAML block or scalar environment)") from None
        raise SwitchError("Unsupported Compose environment structure")
    opener, tag = ("[", "seq") if sequence else ("{", "map")
    start, end = env.start_mark.index, env.end_mark.index
    require(env not in shared and raw[start:start+1] == opener and env.tag == "tag:yaml.org,2002:" + tag,
            "Shared, anchored or tagged inline Compose environment requires review")
    edits = []
    selected = {}
    trivia = re.compile(r"\s+|\#[^\n]*")
    for item in env.value:
        key, value = (item, item) if sequence else item
        require(isinstance(key, yaml.ScalarNode), "Non-scalar Compose environment key")
        name, _, inline = key.value.partition("=") if sequence else (key.value, "", "")
        if name not in KEYS:
            continue
        require(name not in selected and isinstance(value, yaml.ScalarNode), "Duplicate or complex room selector")
        selected[name] = inline if sequence else value.value
        first, last = key.start_mark.index, value.end_mark.index
        require(key not in shared and value not in shared and start < first <= last < end,
                "Aliased room selector requires review")
        edits.append((first, last, ""))
        after = last
        while match := trivia.match(raw, after, end):
            after = match.end()
        if raw[after:after+1] == ",":
            edits.append((after, after+1, ""))
    if selected == WANTED:
        return raw
    new = ([json.dumps(k+"="+v) for k, v in WANTED.items()] if sequence else
           [json.dumps(k) + ": " + json.dumps(v) for k, v in WANTED.items()])
    edits.append((start+1, start+1, ", ".join(new) + ", "))
    for first, last, replacement in sorted(edits, reverse=True):
        raw = raw[:first] + replacement + raw[last:]
    return raw


def edit_yaml_document(raw):
    require("\r" not in raw and "\t" not in raw and "\0" not in raw, "Unsupported Compose indentation")
    lines = raw.splitlines(keepends=True)
    def indent(i):
        return len(lines[i]) - len(lines[i].lstrip(" "))
    def meaningful(i):
        body = lines[i].strip()
        return bool(body) and not body.startswith("#") and body not in ("---", "...")
    def children(start, end, parent_indent):
        indices = [i for i in range(start, end) if meaningful(i)]
        level = min((indent(i) for i in indices), default=parent_indent + 2)
        return [i for i in indices if indent(i) == level], level
    def block(index, end):
        return next((i for i in range(index+1, end) if meaningful(i) and indent(i) <= indent(index)), end)
    def named(indices, name):
        key = rf"""(?:{name}|'{name}'|"{name}")"""
        candidates = [i for i in indices if re.fullmatch(key + r"\s*: *(?:#.*)?", lines[i].strip())]
        require(len(candidates) == 1, "Use a single literal Compose " + name + " block")
        return candidates[0]
    top, _ = children(0, len(lines), -1)
    s = named(top, "services")
    end = block(s, len(lines))
    services, _ = children(s+1, end, indent(s))
    game = named(services, "game")
    end = block(game, end)
    fields, _ = children(game+1, end, indent(game))
    if not any(re.match(r"(?:['\"]?environment['\"]?)\s*:", lines[i].strip()) for i in fields):
        require(fields, "Empty Compose game definition")
        add = " " * indent(fields[0]) + "environment:\n"
        prefix = "".join(lines[:game+1]).rstrip("\n") + "\n"
        return edit_yaml_document(prefix + add + "".join(lines[game+1:]))
    env = named(fields, "environment")
    end = block(env, end)
    entries, level = children(env+1, end, indent(env))
    sequence = bool(entries and lines[entries[0]].strip().startswith("- "))
    remove = set()
    keys = set()
    for i in entries:
        value = lines[i].strip()
        pattern = (r"- ([A-Za-z_][A-Za-z_0-9]*)(?:=.*|\s*(?:#.*)?)" if sequence
                   else r"""(?:([A-Za-z_][A-Za-z_0-9]*)|'([A-Za-z_][A-Za-z_0-9]*)'|"([A-Za-z_][A-Za-z_0-9]*)")\s*:(?:\s.*)?""")
        match = re.fullmatch(pattern, value)
        require(match is not None, "Use literal environment names in the staging game Compose block")
        key = next(part for part in match.groups() if part is not None)
        require(key not in keys, "Duplicate staging game environment key")
        keys.add(key)
        if key in KEYS:
            require(block(i, end) == i+1 or not any(meaningful(j) for j in range(i+1, block(i,end))),
                    "Unsupported multiline regional selector")
            remove.add(i)
    beginning = "".join(lines[:env+1])
    if not beginning.endswith("\n"):
        beginning += "\n"
    selected = [" " * level + ("- "+k+"="+v if sequence else k+": "+json.dumps(v)) + "\n"
                for k,v in WANTED.items()]
    return beginning + "".join(selected) + "".join(lines[i] for i in range(env+1,len(lines)) if i not in remove)


def check_plan(before, after):
    """Compare complete resolved configurations while allowing just the four target selectors."""
    expected = copy.deepcopy(before)
    env = expected["services"]["game"]["environment"]
    env.pop(LEGACY, None)
    env.update(WANTED)
    require(expected == after, "The resolved Compose change affects more than the room selectors")
    service = after["services"]["game"]
    require(env.get("AVENLAB_ENV") == "staging", "Compose service is not private staging")
    ports = service.get("ports", [])
    require(len(ports) == 1 and ports[0].get("host_ip") == "127.0.0.1" and str(ports[0].get("published")) == "9002"
            and str(ports[0].get("target")) == "9001" and ports[0].get("protocol","tcp") == "tcp",
            "Compose port does not match the private staging listener")
    mounts = [v for v in service.get("volumes", []) if v.get("target") == "/data" or v.get("target","").startswith("/data/")]
    require(len(mounts) == 1 and mounts[0].get("target") == "/data" and mounts[0].get("type") == "volume"
            and after.get("volumes",{}).get(mounts[0]["source"],{}).get("name") == VOLUME,
            "Compose must use the existing staging data volume")


def inspect_one(args):
    rows = json.loads(command(DOCKER + args))
    require(isinstance(rows, list) and len(rows) == 1, "Expected a single staging resource")
    return rows[0]


def current():
    cid = compose(CONFIG, ["ps", "-q", "game"]).strip()
    require(re.fullmatch("[0-9a-f]{12,64}", cid), "Expected one running staging game")
    item = inspect_one(["inspect", cid])
    vol = inspect_one(["volume","inspect",VOLUME])
    labels = item["Config"]["Labels"]
    env = environment(item["Config"].get("Env", []))
    require(item["State"]["Running"] and labels.get("com.docker.compose.project") == PROJECT
            and labels.get("com.docker.compose.service") == "game" and env.get("AVENLAB_ENV") == "staging",
            "Running game did not match private staging")
    require(vol.get("Driver") == "local" and vol.get("Name") == VOLUME and not vol.get("Options"),
            "Unexpected staging volume driver")
    mounts = [m for m in item["Mounts"] if m["Destination"] == "/data" or m["Destination"].startswith("/data/")]
    require(len(mounts) == 1 and mounts[0]["Destination"] == "/data" and mounts[0]["Type"] == "volume"
            and mounts[0].get("Name") == VOLUME and mounts[0]["Source"] == vol["Mountpoint"], "Unexpected active staging mount")
    published = {k:v for k,v in item["NetworkSettings"]["Ports"].items() if v}
    require(published == {"9001/tcp":[{"HostIp":"127.0.0.1","HostPort":"9002"}]}, "Unexpected active staging port")
    tag = item["Config"]["Image"]
    require(re.fullmatch(r"avensky-staging-game:(?:[0-9a-f]{64}|rollback)",tag), "Unrecognized active game image tag")
    image = inspect_one(["image","inspect",tag])
    require(image["Id"] == item["Image"] and re.fullmatch(r"sha256:[0-9a-f]{64}",item["Image"]),
            "Active game image tag moved")
    return cid, tag, item["Image"], env, labels.get(LABEL), environment(image["Config"].get("Env",[])), labels.get("com.docker.compose.config-hash")


def game_can_search(cid, path):
    probe = subprocess.run(DOCKER + ["exec", cid, "sh", "-c", 'test -x "$1"', "sh", path],
                           stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=15)
    require(probe.returncode in (0, 1), "Docker could not check game-user access to " + path)
    return probe.returncode == 0


def host_game_uid(cid):
    uid = command(DOCKER + ["exec", cid, "id", "-u"]).strip()
    require(uid == "10001", "Unexpected staging game UID; review the image before granting access")
    pid = inspect_one(["inspect", cid])["State"]["Pid"]
    require(type(pid) is int and pid > 0, "Staging game process is unavailable")
    for line in Path(f"/proc/{pid}/uid_map").read_text().splitlines():
        first, mapped, count = map(int, line.split())
        if first <= int(uid) < first + count:
            host_uid = mapped + int(uid) - first
            require(host_uid > 0, "Unexpected root mapping for the staging game")
            return host_uid
    raise SwitchError("Could not map the staging game UID on this host")


def grant_game_search(fd, child, uid, label):
    info = os.fstat(fd)
    require(info.st_uid == 0 and info.st_gid == 0 and stat.S_IMODE(info.st_mode) == 0o700
            and not any(a.startswith("system.posix_acl_") for a in os.listxattr(fd)),
            "Unexpected owner, mode or ACL on " + label + "; operator review needed")
    require(os.listdir(fd) == [child] and stat.S_ISDIR(os.stat(child, dir_fd=fd, follow_symlinks=False).st_mode),
            "Unexpected contents in " + label + "; operator review needed")
    # A named access ACL preserves owner/group/other rights. Nothing is inherited by new files.
    try:
        acl = ctypes.CDLL("libacl.so.1", use_errno=True)
    except OSError:
        raise SwitchError("The staging host needs libacl.so.1 to grant game-user traversal") from None
    acl.acl_from_text.argtypes = [ctypes.c_char_p]
    acl.acl_from_text.restype = ctypes.c_void_p
    acl.acl_set_fd.argtypes = [ctypes.c_int, ctypes.c_void_p]
    acl.acl_free.argtypes = [ctypes.c_void_p]
    entries = acl.acl_from_text(f"u::rwx,u:{uid}:--x,g::---,m::--x,o::---".encode())
    require(entries, "Could not construct game-user access ACL")
    try:
        if acl.acl_set_fd(fd, entries) != 0:
            raise SwitchError("Could not grant game-user traversal on " + label + ": " + os.strerror(ctypes.get_errno()))
    finally:
        acl.acl_free(entries)
    os.fsync(fd)


def check_room_access(cid, repair):
    path = "/data"
    require(game_can_search(cid, path), "Staging game cannot traverse its existing /data mount")
    mount = Path(inspect_one(["volume", "inspect", VOLUME])["Mountpoint"])
    require(mount.is_absolute() and mount.resolve(strict=True) == mount, "Unexpected staging volume path")
    flags = os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW
    with contextlib.ExitStack() as stack:
        fd = os.open(mount, flags)
        stack.callback(os.close, fd)
        device = os.fstat(fd).st_dev
        directory = mount
        for name, child in (("staging", "regional-releases"), ("regional-releases", PIN)):
            path += "/" + name
            directory = directory / name
            fd = os.open(name, flags, dir_fd=fd)
            stack.callback(os.close, fd)
            require(os.fstat(fd).st_dev == device and not directory.is_mount(), "Unexpected mount on " + path)
            if not game_can_search(cid, path):
                require(repair, "Staging game cannot traverse " + path + "; run --apply to repair installer-created access")
                grant_game_search(fd, child, host_game_uid(cid), path)
                require(game_can_search(cid, path), "Staging game still cannot traverse " + path)


def check_release(cid, label, repair=False):
    git = ["/usr/bin/git","--git-dir",str(STATE/"source.git")]
    tree = subprocess.run(git+["ls-tree","-z","FETCH_HEAD","--",".dockerignore","avenlab-server","packages/wardrobe-catalog"],
                          stdout=subprocess.PIPE,stderr=subprocess.PIPE,check=True).stdout
    require(tree and sha(tree)==label, "Running game differs from its last fetched deployment source")
    source = command(git+["show","FETCH_HEAD:avenlab-server/src/world/regional_mixed_room.rs"])
    require(('const POINT_LOMA_MANIFEST: &str = "'+PIN+'";') in source, "Running game is not built for this frozen room")
    check_room_access(cid, repair)
    paths = [ROOM + "/manifest.json", ROOM + "/collision.bin"]
    try:
        hashes = command(DOCKER+["exec",cid,"sha256sum",*paths]).splitlines()
    except SwitchError:
        raise SwitchError("In-container sha256sum could not read the installed room manifest and collision as the staging game user") from None
    require(hashes == [h+"  "+p for h,p in zip([PIN,COLLISION],paths)], "Installed room or collision differs inside game")


def syncdir(directory):
    fd = os.open(directory, os.O_RDONLY | os.O_DIRECTORY)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)


@contextlib.contextmanager
def staged(path, data, mode, uid, gid):
    fd, name = tempfile.mkstemp(prefix=".regional-switch-",dir=path.parent)
    candidate = Path(name)
    try:
        with os.fdopen(fd,"wb") as out:
            out.write(data)
            os.fchown(out.fileno(),uid,gid)
            os.fchmod(out.fileno(),mode)
            out.flush()
            os.fsync(out.fileno())
        yield candidate
    finally:
        candidate.unlink(missing_ok=True)


def write_file(path, data, metadata=None):
    info = metadata or path.parent.stat()
    mode = stat.S_IMODE(info.st_mode) if metadata else 0o600
    with staged(path,data,mode,info.st_uid,info.st_gid) as candidate:
        if metadata:
            for attribute in os.listxattr(path):
                os.setxattr(candidate,attribute,os.getxattr(path,attribute))
        os.replace(candidate,path)
        syncdir(path.parent)


def up(tag, image_id):
    require(inspect_one(["image","inspect",tag])["Id"] == image_id, "Game image tag moved before recreation")
    compose(CONFIG,["up","-d","--no-deps","--no-build","--pull","never","game"],tag)


def verify_live(tag, image_id, expected, health):
    cid, active_tag, image, env, label, _, _ = current()
    require((active_tag,image)==(tag,image_id) and env==expected, "Recreated staging game identity or environment differs")
    health()
    return cid, label


def switch(mode, health):
    original = CONFIG.read_bytes()
    info = CONFIG.stat()
    pending = RECORD/"pending.json"
    last = RECORD/"last.json"
    restored = RECORD/"restored.json"
    if mode == "rollback" or pending.exists():
        require(mode != "check", "An interrupted room change needs recovery")
        entry = pending if pending.exists() else last
        if not entry.exists() and restored.is_file():
            prior = json.loads(restored.read_bytes())
            cid,tag,image_id,env,_,_,_ = current()
            require(sha(original)==prior["before"] and image_id==prior["image"] and tag==prior["tag"]
                    and sha(json.dumps(env,sort_keys=True).encode())==prior["env_sha"],
                    "Staging changed since the last restoration")
            health()
            print("The previously saved staging selection is already active.")
            return
        require(entry.is_file(), "No saved room selection to restore")
        record = json.loads(entry.read_bytes())
        backup_path = RECORD/("before-"+record["before"])
        safe_path(backup_path)
        backup = backup_path.read_bytes()
        require(sha(backup)==record["before"] and sha(original) in (record["before"],record["after"]),
                "Compose changed after this selection; restore requires operator review")
        tag, image_id = record["tag"], record["image"]
        current_ids = compose(CONFIG, ["ps","-q","game"]).strip()
        if current_ids:
            require(current()[1:3] == (tag,image_id), "Running image changed since the selection")
        require(inspect_one(["image","inspect",tag])["Id"] == image_id, "Previous image tag moved")
        # Before restoration verify the old source still projects the original environment.
        with staged(CONFIG,backup,0o600,info.st_uid,info.st_gid) as prior:
            plan = resolved(prior,tag)
            require(sha(json.dumps(plan,sort_keys=True).encode()) == record["plan_sha"], "Operator Compose inputs changed since backup")
            image_env = environment(inspect_one(["image","inspect",tag])["Config"].get("Env",[]))
            old_env = {**image_env, **plan["services"]["game"]["environment"]}
            old_env = {k:v for k,v in old_env.items() if v is not None}
            require(sha(json.dumps(old_env,sort_keys=True).encode()) == record["env_sha"], "Operator environment changed since backup")
        write_file(CONFIG,backup,info)
        up(tag,image_id)
        verify_live(tag,image_id,old_env,health)
        write_file(restored,json.dumps(record).encode())
        pending.unlink(missing_ok=True)
        last.unlink(missing_ok=True)
        syncdir(RECORD)
        print("Restored the previous staged game configuration and checked its WebSocket listener.")
        if mode == "rollback":
            return
        original = CONFIG.read_bytes()
    cid,tag,image_id,env,label,image_env,active_config_hash = current()
    declared_hash = compose(CONFIG, ["config","--hash","game"], tag).strip().split()
    require(re.fullmatch(r"[0-9a-f]{64}", active_config_hash or "") and
            declared_hash in (["game",active_config_hash],[active_config_hash]),
            "Running game differs from the resolved operator Compose configuration")
    health()
    check_release(cid,label,mode == "apply")
    updated = edited(original)
    plan = resolved(CONFIG,tag)
    with staged(CONFIG,updated,0o600,info.st_uid,info.st_gid) as temp:
        check_plan(plan,resolved(temp,tag))
    expected_live = {**image_env, **plan["services"]["game"]["environment"]}
    expected_live = {k:v for k,v in expected_live.items() if v is not None}
    require(expected_live == env, "Running game and resolved operator environment differ; reconcile before switching")
    expected = {**env, **WANTED}
    expected.pop(LEGACY,None)
    if env == expected:
        print("The running game already has the frozen native selection and a healthy staging listener.")
        return
    if mode == "check":
        print("Verified staging service, image, mounted manifest, collision, and proposed Compose configuration.")
        return
    record = {"before":sha(original),"after":sha(updated),"tag":tag,"image":image_id,
              "env_sha":sha(json.dumps(env,sort_keys=True).encode()),
              "plan_sha":sha(json.dumps(plan,sort_keys=True).encode())}
    write_file(RECORD/("before-"+record["before"]),original)
    write_file(pending,json.dumps(record).encode())
    try:
        require(CONFIG.read_bytes()==original, "Operator configuration changed while preparing activation")
        write_file(CONFIG,updated,info)
        up(tag,image_id)
        cid, label = verify_live(tag,image_id,expected,health)
        check_release(cid,label)
    except (Exception,KeyboardInterrupt):
        switch("rollback",health)
        raise SwitchError("Activation failed. The previous service was restored.") from None
    os.replace(pending,last)
    restored.unlink(missing_ok=True)
    syncdir(RECORD)
    print("Activated the frozen native room and verified its mounted manifest and staging WebSocket listener.")


def main():
    p=argparse.ArgumentParser(description=__doc__)
    group=p.add_mutually_exclusive_group(required=True)
    for action in ("check","apply","rollback"):
        group.add_argument("--"+action,dest="mode",action="store_const",const=action)
    args=p.parse_args()
    require(os.geteuid()==0,"Run on the private staging host as root")
    os.umask(0o077)
    for path in (CONFIG.parent,STATE,HELPER.parent):
        safe_path(path,True)
    for path in (CONFIG,HELPER):
        safe_path(path)
    RECORD.mkdir(mode=0o700,exist_ok=True)
    safe_path(RECORD,True)
    trusted=runpy.run_path(str(HELPER),run_name="avensky_operator_helper")
    require((trusted.get("PROJECT"),trusted.get("COMPOSE"),trusted.get("VOLUME"),trusted.get("PORT"))
            ==(PROJECT,str(CONFIG),VOLUME,9002), "Installed release helper targets a different service")
    with (STATE/"deploy.lock").open("a") as lock:
        fcntl.flock(lock,fcntl.LOCK_EX)
        safe_path(CONFIG)
        require(not (STATE/"pending.json").exists(),"The normal staging publisher must finish its pending deployment first")
        switch(args.mode,trusted["wait_ready"])


if __name__=="__main__":
    try:
        main()
    except SwitchError as exc:
        sys.exit(str(exc))
    except Exception:
        sys.exit("Room switch could not finish; the protected recovery record is retained when recovery is necessary.")
