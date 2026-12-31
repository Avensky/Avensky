"""Render the male hero cast from stock Kokoro styles. Preserve existing voice IDs."""
import argparse
import json
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
from zipfile import ZipFile, ZipInfo

from kokoro_onnx import Kokoro
import numpy as np
import onnxruntime as ort

from garage_voice_pack import CATALOG, ROOT, KOKORO_MODEL_SHA, KOKORO_VOICES_SHA, verify

# Quick and Dry use the Open Line B and C auditions, respectively.
CAST = {
    "quick": ("en-us", 1.01, "am_puck", "am_eric", .70),
    "dry": ("en-gb", .98, "bm_george", "bm_lewis", .72),
    "grounded": ("en-us", .97, "am_michael", "am_fenrir", .74),
    "steady": ("en-us", 1., "am_eric", "am_onyx", .62),
    "ren": ("ja", .99, "jm_kumo", "am_michael", .68),
    "sora": ("ja", 1.045, "jm_kumo", "am_puck", .61),
    "daichi": ("ja", .96, "jm_kumo", "bm_george", .64),
    "mateo": ("es-419", 1.01, "em_santa", "am_puck", .79),
    "gael": ("es-419", .97, "em_alex", "am_michael", .62),
    "pablo": ("es", 1.025, "em_santa", "em_alex", .55),
}
PACKS = ROOT / "frontend/src/game/dialogue/packs"


def catalog(name):
    return json.loads((CATALOG / (name + ".v1.json")).read_text())


def readings(name):
    lang = CAST[name][0][:2]
    english = {e["id"]: e["lines"][0]["text"] for e in catalog("catalog")["entries"] if e["lines"]}
    garage = catalog("garage-ja")
    if lang == "ja":
        variants = catalog("garage-ja-variants")
        garage.update(variants["ren"] | variants[name])
    elif lang == "es":
        script = catalog("garage-es")
        locale = {"gael": "es-419", "mateo": "es-MX", "pablo": "es-ES"}[name]
        localized = script["lines"] | script["regions"].get(locale, {})
        garage = {k: v["male"] if isinstance(v, dict) else v for k, v in localized.items()}
    else:
        garage = {k: english[k] for k in garage if k != "idle.story.brother"}
    social = catalog("social-speech")
    overrides = social["readings"].get(name, {})
    phrases = {i: english[f"command.{i}.001"] for i in social["shared"]}
    if name in social["practice"]["voices"]:
        phrases.update(social["practice"]["en"])
    phrases.update(overrides.get("en", {}))
    if lang != "en":
        yield from (("social-" + name + "-" + lang + "." + i, overrides.get(lang, {}).get(i, row[lang]), lang)
                    for i, row in social["shared"].items())
    yield from (("social-" + name + "-en." + i, line, "en") for i, line in phrases.items())
    yield from ((name + "-" + key, text, lang) for key, text in garage.items())


def record(models, output, names):
    model = models / "kokoro-v1.0.int8.onnx"
    voices = models / "voices-v1.0.bin"
    verify(model, KOKORO_MODEL_SHA)
    verify(voices, KOKORO_VOICES_SHA)
    opts = ort.SessionOptions()
    opts.intra_op_num_threads = 2
    opts.inter_op_num_threads = 1
    opts.enable_cpu_mem_arena = False
    engine = Kokoro.from_session(ort.InferenceSession(str(model), opts, providers=["CPUExecutionProvider"]), str(voices))
    japanese = None
    if any(CAST[n][0] == "ja" for n in names):
        from misaki.cutlet import Cutlet
        japanese = Cutlet()
    output.mkdir(exist_ok=True, parents=True)
    for name in names:
        locale, speed, first, second, weight = CAST[name]
        style = weight * engine.get_voice_style(first) + (1 - weight) * engine.get_voice_style(second)
        for key, text, lang in readings(name):
            path = output / (key + ".mp3")
            if path.exists():
                continue
            if key.endswith("idle.story.hum"):
                phones = "mː, mː mː."
            elif lang == "ja":
                spoken = text.replace("お兄ちゃん", "おにいちゃん").replace("兄ちゃん", "にいちゃん")
                phones, _ = japanese(spoken.replace("私", "わたし").replace("僕", "ぼく"))
            else:
                phones = engine.tokenizer.phonemize(text, "en-us" if lang == "en" and locale != "en-gb" else locale)
            rate = speed * (.975 if "story." in key or "origin." in key else 1.)
            samples, hz = engine.create(phones, voice=style, speed=rate, is_phonemes=True)
            if not np.isfinite(samples).all() or max(abs(samples)) < .01:
                raise ValueError(key)
            temp = path.with_suffix(".tmp")
            subprocess.run([
                "ffmpeg", "-nostdin", "-loglevel", "error", "-f", "f32le", "-ar", str(hz),
                "-ac", "1", "-i", "pipe:0", "-af", "loudnorm=I=-19:TP=-2:LRA=11",
                "-ar", "24000", "-ac", "1", "-c:a", "libmp3lame", "-b:a", "64k", "-f", "mp3", "-y", str(temp),
            ], input=samples.astype("<f4").tobytes(), check=True)
            temp.replace(path)
            print(key, round(len(samples) / hz, 2), flush=True)


def install(output):
    from garage_family_hum import decode, motif

    entries = {key + ".mp3": (output / (key + ".mp3")).read_bytes()
               for name in CAST for key, _, _ in readings(name)}
    if len(entries) != 574 or not all(entries.values()):
        raise ValueError("Incomplete recording session")
    # Rebuild the two priority takes from the new voice rather than reusing an old hum.
    family = {}
    for voice in CAST:
        tune = motif(decode(entries[voice + "-idle.story.hum.mp3"]))
        speech = decode(entries[voice + "-garage.origin.shop.mp3"])
        combined = np.concatenate([tune, np.zeros(round(.36 * 24000)), speech])
        for line, samples in [("idle.story.hum", tune), ("garage.origin.shop", combined)]:
            family[f"family-{voice}-{line}.mp3"] = subprocess.check_output([
                "ffmpeg", "-v", "error", "-f", "f32le", "-ar", "24000", "-ac", "1", "-i", "pipe:0",
                "-c:a", "libmp3lame", "-b:a", "64k", "-f", "mp3", "pipe:1",
            ], input=samples.astype("<f4").tobytes())
    with TemporaryDirectory(dir=PACKS) as temp:
        staged = Path(temp)
        for pack in sorted(PACKS.glob("*.zip")):
            if (pack.stem not in CAST and pack.stem.removeprefix("social-") not in CAST
                    and pack.stem != "family" and not pack.stem.startswith("banter-")):
                continue
            with ZipFile(pack) as src, ZipFile(staged / pack.name, "w") as dest:
                for filename in src.namelist():
                    key = filename.removeprefix(pack.stem + "-") if pack.stem.startswith("banter-") else filename
                    if filename in family:
                        data = family.pop(filename)
                    elif key in entries:
                        data = entries.pop(key)
                    else:
                        data = src.read(filename)
                    dest.writestr(ZipInfo(filename), data)
        # English starter lines are direct Vite imports.
        if family or len(entries) != 32 or not all((PACKS.parent / "takes" / f).is_file() for f in entries):
            raise ValueError("Unexpected pack layout")
        for archive in staged.glob("*.zip"):
            archive.replace(PACKS / archive.name)
        for filename, data in entries.items():
            (PACKS.parent / "takes" / filename).write_bytes(data)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("models", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--only", nargs="+", choices=CAST, default=list(CAST))
    parser.add_argument("--install", action="store_true", help="Install only a complete cast")
    args = parser.parse_args()
    record(args.models, args.output, args.only)
    if args.install:
        install(args.output)
