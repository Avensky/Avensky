"""Local source vs #538 vs pose correction. No listening socket or asset publication."""
import argparse
import base64
from collections import Counter
from hashlib import sha256
import json
import math
from pathlib import Path
import subprocess

import numpy as np

from refit_native_glb import parse_glb, position_array, write_glb

REPO = Path(__file__).resolve().parents[3]
FRONT = REPO / "frontend"
CATALOG = REPO / "packages/wardrobe-catalog"
TRIALS = {
    1: ("gorget-outfit-01", ".fit.smoothed", "687fc771b0a4e49099573eb65967e63ba5d58c8c9a66ef2d28b4fa566827c2cd"),
    4: ("vest-outfit-04", ".conservative.smoothed", "af6f148ff0204516f9d07b6b2133b068a4a3bec9ccc0309e567c929427508187"),
    5: ("vest-outfit-05", ".conservative.smoothed", "effbc1d519c596258a6c25a6a2ec4abdae1b7128fff5fda7c4cf01bcde68e359"),
}
ACTORS = {
    "brz.glb": "3f6b5f2ebd6c5bbf7f1badfcc6d4d04e4b97d229dcbfe578516a1df0ece06f9d",
    "dorian-original-06-native.glb": "830d5c6a11a7de2a4e323cec843113a30e5f00675a5cac0edc7e855615eb66e8",
    "rook-dorian.v1.glb": "7d861d0898b603142fcb61c706d65895e1226aaff623f2e1bf9c658b414241ed",
}
NAPE_SHA = "ada8d2179fc76f6b7f07eaf2f5b1e141a50e0598ad7314ba5c752a8d4302dace"


def verify(data, expected):
    if sha256(data).hexdigest() != expected:
        raise ValueError(f"Incorrect asset, expected SHA-256 {expected}")
    return data


def nape_candidate(data):
    """Shorten only the raised collar. Pin input and output to the audited pair."""
    doc, binary = parse_glb(verify(data, TRIALS[1][2]))

    for primitive in doc["meshes"][0]["primitives"]:
        aid = primitive["attributes"]["POSITION"]
        points, _, _ = position_array(doc, binary, aid)
        y = points[:, 1].astype(np.float64)
        points[:, 1] = y - .30*np.maximum(y-1.55, 0)
        doc["accessors"][aid].update(min=points.min(0).tolist(), max=points.max(0).tolist())
    return verify(write_glb(doc, binary), NAPE_SHA)


def inputs(private, objects, trials):
    files = {name: verify((private/name).read_bytes(), digest) for name, digest in ACTORS.items()}
    catalog = json.loads((CATALOG/"rook-medieval-exports.json").read_text())
    hashes = {Path(k).stem: v["sha256"] for k, v in catalog.items()}
    for number, (key, suffix, digest) in TRIALS.items():
        top = f"outfit-{number:02d}"
        report = json.loads((trials/f"{key}{suffix}.report.json").read_text())
        if (report["piece"], report["sourceSha256"], report["companion"], report["companionSourceSha256"],
                report["candidateSha256"]) != (key, hashes[key], top, hashes[top], digest):
            raise ValueError(f"Trial report mismatch for {key}")
        name = key+suffix+".glb"
        files[name] = verify((trials/name).read_bytes(), digest)
        if number == 1:
            files[key+".nape.glb"] = nape_candidate(files[name])
        for piece in [key, top] + (["belt-outfit-01", "pouch-outfit-01"] if number == 1 else []):
            files[piece+".glb"] = verify((objects/hashes[piece]).read_bytes(), hashes[piece])
    return files


def validate_skin_trace(rows):
    """Each 60 Hz skin trace must agree with the independent garment samples."""
    coverage = next((row["doorCoverage"] for row in rows if "doorCoverage" in row), {})
    exposed = {name for name in coverage.get("layers", {}) if name.startswith("Rook_BODY_")}
    exposed.add("Rook_BODY_Visible")
    for kind, last in (("enter", 342), ("exit", 348)):
        next_tick = 0
        for row in rows:
            if row["kind"] != kind:
                continue
            end = round(row["t"] * 60)
            frames = row.get("skin", [])
            if not frames or [f["tick"] for f in frames] != list(range(next_tick, end + 1)):
                raise ValueError(f"Incomplete {kind} skin trace")
            if "Rook_BODY_Shirt" in exposed and any(
                    type(f.get("shirtSkin")) is not int or f["shirtSkin"] < 0 for f in frames):
                raise ValueError("Missing wrist comparison")
            for tag in ("source", "trial"):
                if any(type(f.get(tag)) is not int or f[tag] < 0 for f in frames):
                    raise ValueError(f"Invalid {tag} skin count")
                counts = Counter()
                for key, value in row["pairs"].items():
                    part = key.rsplit("|", 1)[-1]
                    if key.startswith(tag + "|") and part in exposed:
                        counts[part] += value
                if counts.keys() != exposed or sum(counts.values()) != frames[-1][tag]:
                    raise ValueError(f"Inconsistent {tag} skin count")
            next_tick = end + 1
        if next_tick != last + 1:
            raise ValueError(f"Missing {kind} skin endpoint")


def summarize_door(rows):
    """Group validated panel hits by worn layer. Ranges use inclusive 60 Hz ticks."""
    coverage = next((row["doorCoverage"] for row in rows if "doorCoverage" in row), None)
    if not coverage or not coverage.get("layers") or not coverage.get("panels"):
        raise ValueError("Missing door coverage")
    layers = coverage["layers"]
    panels = set(coverage["panels"])
    result = {}
    for kind, start, end in (("enter", 59, 110), ("exit", 256, 308)):
        frames = [frame for row in rows if row["kind"] == kind for frame in row.get("door", [])]
        if [frame["tick"] for frame in frames] != list(range(start, end + 1)):
            raise ValueError(f"Incomplete {kind} door trace")
        counts = {layer: Counter() for layer in sorted(set(layers.values()))}
        for frame in frames:
            for pair, value in frame["pairs"].items():
                mesh, _, panel = pair.partition("|")
                if mesh not in layers or panel not in panels or type(value) is not int or value < 0:
                    raise ValueError(f"Invalid {kind} door pair")
                if value:
                    counts[layers[mesh]][frame["tick"]] += value
        summary = {}
        for layer, ticks in counts.items():
            ranges = []
            for tick in ticks:
                if ranges and ranges[-1][1] + 1 == tick:
                    ranges[-1][1] = tick
                else:
                    ranges.append([tick, tick])
            summary[layer] = {"contactFrames": len(ticks), "ranges": ranges,
                              "peakPairs": max(ticks.values(), default=0),
                              "peakTick": max(ticks, key=ticks.get, default=None)}
        result[kind] = {"sampledTicks": [start, end], "layers": summary}
    return result


def summarize_grip(rows):
    """Keep skin intersections separate from unsigned nearest-surface distances."""
    frames = [f for row in rows if row["kind"] == "enter" for f in row.get("door", []) if 68 <= f["tick"] <= 85]
    if [f["tick"] for f in frames] != list(range(68, 86)):
        raise ValueError("Incomplete full grip")
    samples = [f.get("grip") for f in frames]
    for sample in samples:
        if not isinstance(sample, dict) or not isinstance(sample.get("nearestBone"), str) or not sample["nearestBone"].strip():
            raise ValueError("Missing grip attribution")
        for key in ("handleGapM", "paintGapM"):
            gap = sample.get(key)
            if type(gap) not in (int, float) or not math.isfinite(gap) or gap < 0:
                raise ValueError(f"Invalid {key}")

    def skin_hits(panel):
        return sum(any(pair.startswith("Rook_BODY_") and pair.endswith("|" + panel) and count > 0
                       for pair, count in f["pairs"].items()) for f in frames)

    return {
        "sampledTicks": [68, 85],
        "minHandleGapM": min(s["handleGapM"] for s in samples),
        "maxHandleGapM": max(s["handleGapM"] for s in samples),
        "minPaintGapM": min(s["paintGapM"] for s in samples),
        "nearestBones": dict(Counter(s["nearestBone"] for s in samples)),
        "handleContactFrames": skin_hits("Mesh141_body_0"),
        "paintContactFrames": skin_hits("Mesh140_body_0"),
    }


def validate_samples(rows, *, vest_trial=False):
    counts = {"idle": 1, "walk": 16, "run": 16, "crouch-probe": 8,
              "sit": 1, "steer": 17, "enter": 30, "exit": 30}
    if Counter(row["kind"] for row in rows) != counts:
        raise ValueError("Incomplete pose matrix")
    samples = [(row["kind"], row["t"]) for row in rows]
    if len(set(samples)) != len(samples) or any(not row["pairs"] for row in rows):
        raise ValueError("Duplicate pose or empty comparison")
    for kind, field, start, end in (("enter", "reach", 39, 114), ("enter", "door", 59, 110),
                                    ("exit", "door", 256, 308)):
        frames = [frame for row in rows if row["kind"] == kind for frame in row.get(field, [])]
        if [frame["tick"] for frame in frames] != list(range(start, end+1)):
            raise ValueError(f"Incomplete {kind} {field} trace")
        if field == "door" and any(not isinstance(frame.get("pairs"), dict) for frame in frames):
            raise ValueError(f"Missing {kind} door measurement")
    if vest_trial:
        validate_skin_trace(rows)
    return samples


def run(args):
    from playwright.sync_api import sync_playwright

    out = args.output.resolve()
    if out.is_relative_to(REPO):
        raise ValueError("Private review output must be outside the repository")
    files = inputs(args.private, args.objects, args.trials)
    out.mkdir(mode=0o700, parents=True, exist_ok=False)
    (out/"gorget-outfit-01.nape.glb").write_bytes(files["gorget-outfit-01.nape.glb"])
    (out/"hashes.json").write_text(json.dumps({k: sha256(v).hexdigest() for k, v in files.items()}, indent=2))
    bundle = subprocess.check_output(["node", "scripts/rook-fit/build.mjs"], cwd=FRONT)
    routes = {"/private/"+k: ("model/gltf-binary", v) for k, v in files.items()}
    routes["/"] = ("text/html", b"<!doctype html><title>Local Rook review</title>")
    routes["/audit.js"] = ("text/javascript", bundle)
    decoder = FRONT/"node_modules/three/examples/jsm/libs/draco/gltf"
    for name in ["draco_wasm_wrapper.js", "draco_decoder.js", "draco_decoder.wasm"]:
        routes["/draco/"+name] = ("application/wasm" if name.endswith(".wasm") else "text/javascript",
                                  (decoder/name).read_bytes())
    origin = "https://rook.invalid"

    def local_only(route):
        url = route.request.url
        if not url.startswith(origin+"/") or url[len(origin):] not in routes:
            return route.abort()
        mime, data = routes[url[len(origin):]]
        route.fulfill(content_type=mime, body=data)

    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=args.chromium, args=["--enable-unsafe-swiftshader"])
        for number in args.pieces:
            for correct in [False, True]:
                variant = "preview" if correct else "trial"
                label = f"{number:02d}-{variant}"
                page = browser.new_page(service_workers="block")
                page.route("**/*", local_only)
                page.goto(origin+"/")
                suffix = ".nape" if correct and number == 1 else TRIALS[number][1]
                page.expose_function("snapshot", lambda name, data: (
                    out / (label+"-"+Path(name).name+".jpg")).write_bytes(base64.b64decode(data.split(",")[1])))
                rows = page.evaluate("""async params => (await import('/audit.js')).review(...params)""",
                                     [number, suffix, correct, not args.no_images])
                samples = validate_samples(rows, vest_trial=not correct and number in (4, 5))
                if not correct:
                    baseline = samples
                elif samples != baseline:
                    raise ValueError("Preview and trial pose order differs")
                findings = summarize_door(rows)
                findings["fullGrip"] = summarize_grip(rows)
                (out/(label+".door.json")).write_text(json.dumps(findings, indent=2))
                (out/(label+".json")).write_text(json.dumps(rows, indent=2))
                page.close()
                print(label, len(rows), "samples, visual review required", flush=True)
        browser.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    for key in ("private", "objects", "trials", "output"):
        parser.add_argument("--"+key, type=Path, required=True)
    parser.add_argument("--chromium")
    parser.add_argument("--no-images", action="store_true")
    parser.add_argument("--pieces", nargs="+", type=int, choices=TRIALS, default=list(TRIALS))
    run(parser.parse_args())
