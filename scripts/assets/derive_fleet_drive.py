"""Private read-only preflight and exact, create-only publication for approved fleet GLBs."""
from dataclasses import dataclass
import gzip
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile

from derive_mini_texture import BUCKET, checksum, digest, parse_size, require, stream_verified


@dataclass(frozen=True)
class Source:
    sha: str
    size: int
    prefix: int
    images: int
    first_view: int
    resize: tuple


SOURCES = {
    "sprinter": Source("294312cde319bd0895c4ed7a19ad6b100959f1511328fb160fc3ce5a7b0a0381",
                       37398900, 1252592, 9, 112, (0, 1, 2, 3, 4, 5, 6, 7, 8)),
    "camry": Source("f23c0c171ba7cee95b49efec9ed2a274195c0d2fabedaa9d8d1180aa76868690",
                    60849664, 36080820, 18, 1106, (0, 2)),
    "lc300": Source("6cc5dba76283c6790a46a66b221e2b304a3553a1724ef9f97883a37cadbf5891",
                    55356832, 30074956, 10, 6530, (0, 6)),
    "fortuner": Source("0091825e35c28b9b1254774ae5475f7048821fa10c8abcbf66557e65460b460d",
                       55069708, 44590096, 13, 1386, (0,)),
}
FLEET = tuple(SOURCES)
DETAIL = {
    "zx6r": Source("1443076ce24b71edef4bec8f0255c1706e106c747b1129b52a647909b5f8d09b",
                   20529236, 9111088, 13, 441, tuple(range(13))),
    "harlows": Source("aa47571eee0a2c330d7a6f0a39c01afda7b72f6b7b743a7575110259ab2b0500",
                      23370256, 5435912, 33, 293, (12, 13, 18, 20, 22, 28)),
    "ae86": Source("6191489bb5e66be108f93188946191ba860b5eb6b8b9d02d691ed0f18fd3ca6d",
                   5160616, 2791780, 22, 209, (12,)),
}
ROAD = {
    "m3": Source("20749d9f7d42f3fcbc54e43a28cc7a22dc25ad30aaecccc735ba1e75a0fe0e63",
                      6155532, 2031612, 27, 689, (5,)),
    "spec_c": Source("0665cb0cff3286f0835cefffe589f5983cbff17dca4f528194f8df01c5d601a4",
                      5997348, 1081776, 16, 406, (0,)),
    "spoon": Source("54af7aef858b1c3973af6355285b55ff6298b5edefc20b7cbab5fe2ef7f7cfb0",
                      21419368, 12754556, 64, 571, (10,)),
    "rubicon": Source("01bd9097c285407b7148b74194d3dc0fbad73d82d6c9b5620dba68f3a7c285d2",
                      40471140, 27754708, 33, 330, (14, 25,)),
    "sport_s": Source("574a0c91fbd99046fb30040cc6e58ce77aada2fd084dc8316bc8cfcb0caf0ace",
                      36774948, 23218372, 59, 415, (56,)),
}
SOURCES.update(DETAIL)
SOURCES.update(ROAD)
# Geometry-only outputs can be smaller than the original image offset.
# The child verifies the exact number of narrowed index arrays.
PACKED = {
    "miata": (Source("1f44d46be81b18078d6a8a3aac365be89c497e705ae4c988bef6ab33400ceb22",
                       42611340, 37230472, 12, 16, ()), 147),
    "model3real": (Source("ef3ae199a8ee2468f0fd45299c5f1452c217b9573f6ae4574b75abb63dc20461",
                       22854732, 20882456, 22, 25, ()), 176),
    "model3std": (Source("cdf65b2f993d67bfa09c6f299aebfdc82d5e638a51c81184260fafe58a2775ef",
                       15382124, 13728792, 23, 553, ()), 184),
    "trd": (Source("04e7929d2bc63f0a4b6d84ef77a98decaa1214cc3c786e00d079b522d24fb6db",
                       16034672, 14606620, 10, 659, ()), 110),
}
SOURCES.update({name: row[0] for name, row in PACKED.items()})
# Transfer-only compression. MX-5 starts from the verified packed output.
# Each expansion must reproduce every byte of the pinned GLB.
@dataclass(frozen=True)
class Transfer:
    sha: str
    size: int


TRANSFER = {
    "mx5": Transfer("b07899b24c1fa80741006e02c1b019df82513ac30abb082f9bc1c61482dea6dd", 27829120),
    "sti": Transfer("f5900d22dc56231bb71c2efce29f768e157f70bceaaf7cb5d2e4f181beef9111", 23601548),
    "adventure": Transfer("80c003d7dce2babf8501022ec61e0cffaad94f7812439b5b3b2ffbbd71842743", 21660176),
    "granvia": Transfer("8bc5c3c64c4c9e97219e734b780c45b23499e7cbb54eee9345698ef6d87ba860", 20145076),
    "trueno85": Transfer("6d27fee92ae80e22cc2bb3235acf58cd23ce84f3da692af50a4d18ef5607905b", 14424844),
    "c8": Transfer("4b1a41c287bb09b08391de94a5f0a50c3882f2100029aaa4386c5ea2b5070725", 10207272),
}
SOURCES.update(TRANSFER)

GEOMETRY = {
    "m3": "64c6ead16129a81ec6a60020012864188b6755a5508ea7043e7fc908c0089d2b",
    "spec_c": "7e3c750bc23186242cfed6499d21f8d268806f272f63efc781f99a8055c8ea1b",
    "spoon": "5436e74adaabe35c79aed2be3d21e391f807ca3a0f6da4a96b307c9477f0eb71",
    "rubicon": "43f6fb80cbd3b3776e99324ebd49ab4d56ba566fbef518f8abf6917dfc7c722e",
    "sport_s": "1ff933be489a1d1fc8e19c5f7a111164f3417c7415da2f19e0ebfef90692fc10",
    "zx6r": "b7d58327bcf227c6805bf459ee4c813f9b78d7ac91688e0145bb081fa50eac01",
    "harlows": "827009abbd12816ac0b0c59524d54c25dd17e8c2c79c8322de0d91ad55faa3f0",
    "ae86": "062cc412f45af8ff82f7cca202ddbe638e8d7b766bb2b46665d8ddff25a4655e",
}
PREFIX = "staging/objects/"


def memory_reduction(name):
    # One RGBA8 representation before mipmaps, including non-square maps.
    if name in ROAD:
        edge = 2134 if name == "m3" else 2048
        return round(len(ROAD[name].resize) * (edge**2 - 1024**2) / 262144, 3)
    if name == "harlows":
        return round((3*(4096**2-2048**2) + 2*(2134**2-2048**2) +
                      1600*3200 - 1024*2048) / 262144, 3)
    if name == "ae86":
        return round((4268**2-2048**2) / 262144, 3)
    return 48 * len(SOURCES[name].resize) - (28 if name == "lc300" else 0)


def minimum_size(name):
    src = SOURCES[name]
    if name in TRANSFER:
        return 0  # The decoded file is verified in full.
    return src.size // 2 if name in PACKED else src.prefix


def requests(env):
    require(env.get("GITHUB_REF") == "refs/heads/main", "main only")
    event = env.get("GITHUB_EVENT_NAME")
    require(event in ("push", "workflow_dispatch"), "trigger")
    batch = env.get("BATCH", "fleet")
    groups = {"fleet": FLEET, "detail": tuple(DETAIL), "road": tuple(ROAD), "geometry": tuple(PACKED),
              "transfer": tuple(TRANSFER)}
    require(batch in groups, "unrecognized batch")
    require(batch == "fleet" or event == "workflow_dispatch", "manual batch only")
    group = groups[batch]
    pins = env.get("PINS", "")
    if env.get("MODE") == "dry-run":
        require(not pins, "unexpected pins")
        return dict.fromkeys(group)
    require(event == "workflow_dispatch" and env.get("MODE") == "publish", "manual only")
    plan = {}
    used = {src.sha for src in SOURCES.values()}
    for pin in pins.split(","):
        name, sha, length = pin.split(":")
        require(name in group and name not in plan, "unknown or duplicate vehicle")
        require(re.fullmatch("[0-9a-f]{64}", sha) and sha not in used, "digest")
        size = parse_size(length)
        require(minimum_size(name) < size < SOURCES[name].size, "size")
        plan[name] = (sha, size)
        used.add(sha)
    return plan


def policy(plan):
    arn = "arn:aws:s3:::" + BUCKET + "/" + PREFIX
    rules = [dict(Effect="Allow", Action="s3:GetObject",
                  Resource=[arn + SOURCES[name].sha for name in plan])]
    outputs = [arn + pin[0] for pin in plan.values() if pin]
    if outputs:
        rules.append(dict(Effect="Allow", Action=["s3:GetObject", "s3:PutObject", "s3:PutObjectAcl"],
                          Resource=outputs))
    return {"Version": "2012-10-17", "Statement": rules}


def verify_candidate(name, pin, path, receipt):
    src = SOURCES[name]
    data = path.read_bytes()
    sha, size = digest(data), len(data)
    require(minimum_size(name) < size < src.size and sha != src.sha, "no size reduction")
    require(pin is None or pin == (sha, size), "changed export")
    if name in TRANSFER:
        require(receipt == dict(vehicle=name, sha256=sha, size=size, saved=src.size - size,
                                expanded=src.sha), "transfer receipt")
        expanded = gzip.decompress(data)
        require(len(expanded) == src.size and digest(expanded) == src.sha, "transfer mismatch")
        return
    if name in PACKED:
        require(set(receipt) == {"vehicle", "sha256", "size", "geometry", "saved", "narrowed"} and
                receipt["vehicle"] == name and receipt["sha256"] == sha and receipt["size"] == size and
                receipt["saved"] == src.size - size and receipt["narrowed"] == PACKED[name][1] and
                re.fullmatch("[0-9a-f]{64}", receipt["geometry"]), "geometry receipt")
        return
    keys = {"vehicle", "sha256", "size", "geometry", "maps", "saved", "mib"}
    if name in GEOMETRY:
        require(receipt["geometry"] == GEOMETRY[name], "geometry")
    masks = {"zx6r": {"0", "7"}, "rubicon": {"25"}, "sport_s": {"56"}}.get(name)
    if masks:
        keys.add("masks")
        edge = 2048 if name in ROAD else 4096
        require(set(receipt["masks"]) == masks, "missing cutout")
        for threshold, before, after in receipt["masks"].values():
            require(threshold == 128 and 0 <= before <= edge**2 and 0 <= after <= (edge//2)**2
                    and abs(before - 4*after) <= 2, "cutout area")
    require(set(receipt) == keys and
            receipt["vehicle"] == name and receipt["sha256"] == sha and receipt["size"] == size and
            receipt["maps"] == len(src.resize) and receipt["saved"] == src.size - size and
            receipt["mib"] == memory_reduction(name) and
            re.fullmatch("[0-9a-f]{64}", receipt["geometry"]), "receipt")


def publish(client, name, pin, path, receipt):
    from botocore.exceptions import ClientError

    require(pin is not None, "missing pin")
    verify_candidate(name, pin, path, receipt)
    sha, size = pin
    src = SOURCES[name]
    key = PREFIX + sha
    recipe = "fleet-detail-2k-v1" if name in DETAIL else "fleet-drive-linear-2k-v1"
    if name in ROAD:
        recipe = "fleet-road-selective-1k-v1"
    if name in PACKED:
        recipe = "fleet-lossless-geometry-v1"
    metadata = {"sha256": sha, "derived-from": src.sha}
    if name in TRANSFER:
        metadata["derivation"] = "fleet-transfer-gzip-v1"
    else:
        metadata.update({"derivation": recipe, "geometry-sha256": receipt["geometry"]})
    try:
        client.put_object(Bucket=BUCKET, Key=key, Body=path.read_bytes(), IfNoneMatch="*",
                          ACL="bucket-owner-full-control", ServerSideEncryption="AES256",
                          ContentType="application/octet-stream" if name in TRANSFER else "model/gltf-binary",
                          ChecksumAlgorithm="SHA256",
                          ChecksumSHA256=checksum(sha), Metadata=metadata)
    except ClientError as exc:
        # A previously verified item from an interrupted batch is never overwritten.
        if exc.response.get("Error", {}).get("Code") not in ("412", "PreconditionFailed"):
            raise
    h = client.head_object(Bucket=BUCKET, Key=key, ChecksumMode="ENABLED")
    require(h.get("ContentLength") == size and h.get("ChecksumSHA256") == checksum(sha)
            and h.get("Metadata") == metadata and h.get("ServerSideEncryption") == "AES256", "readback")
    stream_verified(client, key, size, sha)


def compress_transfer(name, original, candidate):
    src = TRANSFER[name]
    raw = original.read_bytes()
    require(len(raw) == src.size and digest(raw) == src.sha and raw[:8] == b"glTF\x02\x00\x00\x00"
            and int.from_bytes(raw[8:12], "little") == src.size, "transfer input")
    content = gzip.compress(raw, compresslevel=6, mtime=0)
    with candidate.open("xb") as out:
        out.write(content)
    return dict(vehicle=name, sha256=digest(content), size=len(content), expanded=src.sha,
                saved=src.size - len(content))


def run(plan):
    import boto3
    client = boto3.client("s3", region_name="us-west-2")
    with tempfile.TemporaryDirectory(prefix="fleet-drive-", dir=os.environ.get("RUNNER_TEMP")) as work:
        staged = {}
        for name, pin in plan.items():
            src = SOURCES[name]
            original = Path(work) / (name + ".glb")
            script = "fleet_geometry.py" if name in PACKED else "fleet_drive_maps.py"
            converter = Path(__file__).resolve().with_name(script)
            candidate = Path(work) / (name + "-driving.glb")
            stream_verified(client, PREFIX + src.sha, src.size, src.sha, original)
            print("Verified input " + name, flush=True)
            if name in TRANSFER:
                report = compress_transfer(name, original, candidate)
            else:
                # Decode in an isolated process with no cloud or checkout environment.
                child = subprocess.run([sys.executable, "-I", str(converter), name, str(original), str(candidate)],
                                       cwd=work, capture_output=True, timeout=240, text=True,
                                       env={"LANG": "C.UTF-8", "OPENBLAS_NUM_THREADS": "1", "JSIMD_FORCENONE": "1"})
                if child.returncode:
                    code = child.stdout.strip()
                    if re.fullmatch(r"stage=[0-9]{1,4}(?: detail=[0-9]{1,4})?", code):
                        print(name + " " + code, flush=True)
                    continue
                report = json.loads(child.stdout)
            verify_candidate(name, pin, candidate, report)
            staged[name] = (candidate, report)
            print("Checked " + json.dumps(report, separators=(",", ":"), sort_keys=True), flush=True)
        # No writes until the entire requested batch matches its reviewed pins.
        require(len(staged) == len(plan), "partial conversion")
        for name, (path, report) in staged.items():
            if plan[name]:
                publish(client, name, plan[name], path, report)
                print("Read back " + name + " " + report["sha256"], flush=True)


if __name__ == "__main__":
    try:
        plan = requests(os.environ)
        require(sys.argv[1:] in (["policy"], ["run"]), "invalid operation")
        if sys.argv[1] == "policy":
            print(json.dumps(policy(plan), separators=(",", ":")))
        else:
            run(plan)
    except Exception:
        print("Fleet check stopped. Verify any preceding readbacks before retry.", file=sys.stderr)
        sys.exit(1)
