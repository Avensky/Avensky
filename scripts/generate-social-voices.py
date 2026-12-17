#!/usr/bin/env python3
"""Render social lines in each equipped voice's native language and English."""
import argparse
import json
from pathlib import Path
import subprocess
import tempfile

from kokoro_onnx import Kokoro
from misaki.ja import JAG2P
import onnxruntime as ort
import numpy as np

from garage_voice_models import CREDITS, VOICES, japanese_styles, spanish_renderer
from garage_voice_pack import CATALOG, KOKORO_MODEL_SHA, KOKORO_VOICES_SHA, verify, write_pack

POCKET = {"clear": "alba", "dry": "javert", "quick": "marius", "poised": "azelma",
          "steady": "charles", "velvet": "vera", "bright": "eve"}
# Short rehearsal lines use sounds attested in the monolingual Piper checkpoints.
# The script and caption retain the ordinary English spelling.
PRACTICE_PHONES = {"Hey, hello!": "ˈei, xelˈou!", "Hey, how are you?": "ˈei, ˈau aɾ ju?",
                  "I’m sorry.": "ˈaim sˈoɾi.", "Yes, yes.": "jˈes, jˈes.", "No, no.": "nˈou, nˈou.",
                  "Good luck!": "ɡˈud lˈak!", "Bye-bye!": "bˈai bˈai!",
                  "Thanks a lot!": "θˈaŋks a lˈot!"}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--models", type=Path, required=True)
    parser.add_argument("--pocket-dir", type=Path)
    parser.add_argument("--crispasr", type=Path)
    parser.add_argument("--only", nargs="+", required=True)
    args = parser.parse_args()
    ort.disable_telemetry_events()
    model = args.models / "kokoro-v1.0.int8.onnx"
    styles = args.models / "voices-v1.0.bin"
    verify(model, KOKORO_MODEL_SHA)
    verify(styles, KOKORO_VOICES_SHA)
    options = ort.SessionOptions()
    options.intra_op_num_threads = 2
    k = Kokoro.from_session(ort.InferenceSession(str(model), options, providers=["CPUExecutionProvider"]), str(styles))
    ja = japanese_styles(k)
    script = json.loads((CATALOG / "social-speech.v1.json").read_text())
    native = script["shared"]
    catalog = json.loads((CATALOG / "catalog.v1.json").read_text())
    english = {i: next(e["lines"][0]["text"] for e in catalog["entries"] if e["id"] == f"command.{i}.001") for i in native}
    jp_phones = JAG2P() if set(args.only).intersection(ja) else None
    for name in args.only:
        pitch = 0
        language = "en"
        if name == "inez":
            readings = json.loads((CATALOG / "inez-speech.v1.json").read_text())
            # One stock bilingual performance for the existing parts-shop owner.
            lines = {f"{lang}.{key}": (line[lang], lang) for key, line in readings.items() for lang in ("en", "es")}
            style = .7 * k.get_voice_style("ef_dora") + .3 * k.get_voice_style("af_sarah")
            write_pack("inez", lines, lambda pair: k.create(pair[0], voice=style, speed=.96,
                       lang="es-419" if pair[1] == "es" else "en-us"), semitones=-1.5)
            continue
        if name in ja:
            language = "ja"
            style, speed, pitch = ja[name]
            def render(text, lang):
                if lang == "ja":
                    phones, _ = jp_phones(text)
                    return k.create(phones, voice=style, speed=speed, is_phonemes=True)
                return k.create(text, voice=style, speed=speed, lang="en-us")
        elif name in VOICES:
            language = "es"
            _, _, model_name, speaker = VOICES[name]
            renderers = {lang: spanish_renderer(args.models, model_name, speaker, lang_arg)
                         for lang, lang_arg in [("es", None), ("en", "en-us")]}
            def render(text, lang):
                if lang == "en" and name in script["practice"]["voices"]:
                    phones = "nˈais wˈeɾk!" if (name, text) == ("alma", "Nice work!") else PRACTICE_PHONES.get(text)
                    if phones:
                        return renderers["es"]("[[" + phones + "]]")
                return renderers[lang](text)
        elif name in {"grounded", "warm"}:
            style = (.8 * k.get_voice_style("am_onyx") + .2 * k.get_voice_style("am_michael") if name == "grounded"
                     else .78 * k.get_voice_style("af_bella") + .22 * k.get_voice_style("af_heart"))
            def render(text, lang):
                return k.create(text, voice=style, lang="en-us")
        elif name in POCKET and args.pocket_dir and args.crispasr:
            def render(text, lang):
                with tempfile.TemporaryDirectory() as tmp:
                    output = Path(tmp) / "line.wav"
                    subprocess.run([args.crispasr, "--backend", "pocket-tts", "-m", args.pocket_dir / "pocket-tts-english-novc-f16.gguf",
                                    "--voice", args.pocket_dir / (POCKET[name] + ".safetensors"), "--threads", "2",
                                    "--seed", "34", "--tts", text, "--tts-output", output], check=True)
                    pcm = subprocess.check_output(["ffmpeg", "-v", "error", "-i", str(output), "-ar", "24000", "-ac", "1", "-f", "f32le", "pipe:1"])
                    return np.frombuffer(pcm, dtype="<f4"), 24000
        else:
            parser.error(f"Unknown voice or missing Pocket assets for {name}")
        readings = script["readings"].get(name, {})
        spoken_en = english | (script["practice"]["en"] if name in script["practice"]["voices"] else {}) | readings.get("en", {})
        lines = {f"en.{intent}": (text, "en") for intent, text in spoken_en.items()}
        if language != "en":
            for intent, localized in native.items():
                text = readings.get(language, {}).get(intent, localized[language])
                lines[f"{language}.{intent}"] = (text, language)
        write_pack("social-" + name, lines, lambda pair: render(*pair), pitch, CREDITS.get(name))


if __name__ == "__main__":
    main()
