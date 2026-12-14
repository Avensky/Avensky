#!/usr/bin/env python3
"""Record English garage dialogue for the three selected male auditions."""
import argparse
import json
import re
from pathlib import Path

import numpy as np

from garage_voice_pack import CATALOG, KOKORO_MODEL_SHA, KOKORO_VOICES_SHA, ROOT, verify, write_pack

# Keep the approved performances in the direct-take collection, including the timing of the joke.
AUDITION_LINES = {"garage.enter.001", "vehicle.select.003", "idle.solo.003", "idle.story.socket_joke"}
RETIRED_LINES = {"garage.origin.shop", "idle.story.hum"}
KOKORO_STYLES = {"echo": ("am_echo", "en-us"), "fable": ("bm_fable", "en-gb")}
SUPERTONIC = {
    "duration_predictor.onnx": "c3eb91414d5ff8a7a239b7fe9e34e7e2bf8a8140d8375ffb14718b1c639325db",
    "text_encoder.onnx": "c7befd5ea8c3119769e8a6c1486c4edc6a3bc8365c67621c881bbb774b9902ff",
    "vector_estimator.onnx": "20cd86fa5c6effedfda0e7cffe5b0569ca401c440a0c3a1d72bf39286c0db3fd",
    "vocoder.onnx": "e923d60f53f95eb1ce235f1dc33ec56d9c057823c96fa6f8acf98f32b0da6152",
    "tts.json": "42078d3aef1cd43ab43021f3c54f47d2d75ceb4e75f627f118890128b06a0d09",
    "unicode_indexer.bin": "8402ca48e5189a8950138580b0fff64db6f072f24ac07cd54ba8b2fbb9883b30",
    "voice.bin": "67d5209b0ee8ce6c74105ffbe12fe6a7628aea3b4ba2fcb308a4a67938a93ce8",
}


def speaker(voice, models):
    if voice == "spark":
        import sherpa_onnx as sherpa
        for name, digest in SUPERTONIC.items():
            verify(models / name, digest)
        model = sherpa.OfflineTtsSupertonicModelConfig(*[str(models / path) for path in SUPERTONIC])
        engine = sherpa.OfflineTts(sherpa.OfflineTtsConfig(
            model=sherpa.OfflineTtsModelConfig(supertonic=model, num_threads=2, provider="cpu"),
            max_num_sentences=3))
        config = sherpa.GenerationConfig()
        config.sid = 5  # M1 in the verified speaker table (F1–F5, M1–M5).
        config.num_steps = 12
        config.speed = 1.0
        config.extra = {"lang": "en"}

        def render(text):
            audio = engine.generate(text, config)
            return np.asarray(audio.samples, dtype=np.float32), audio.sample_rate

        return render

    from kokoro_onnx import Kokoro
    import onnxruntime as ort
    model, styles = models / "kokoro-v1.0.int8.onnx", models / "voices-v1.0.bin"
    verify(model, KOKORO_MODEL_SHA)
    verify(styles, KOKORO_VOICES_SHA)
    options = ort.SessionOptions()
    options.enable_cpu_mem_arena = False
    options.intra_op_num_threads = 2
    options.inter_op_num_threads = 1
    engine = Kokoro.from_session(ort.InferenceSession(str(model), options, providers=["CPUExecutionProvider"]), str(styles))
    style, locale = KOKORO_STYLES[voice]
    def render(text):
        # Bound inference memory on multi-sentence story lines and retain a short breath between sentences.
        phrases = re.split(r"(?<=[.!?…])\s+", text)
        samples = []
        for phrase in phrases:
            audio, rate = engine.create(phrase, voice=style, lang=locale, speed=1.0)
            if samples:
                samples.append(np.zeros(round(0.16 * rate), dtype=np.float32))
            samples.append(audio)
        return np.concatenate(samples), rate

    return render


def record(voice, models):
    def load(name):
        return json.loads((CATALOG / f"{name}.v1.json").read_text())

    english = {e["id"]: e["lines"][0]["text"] for e in load("catalog")["entries"] if e["lines"]}
    garage_ids = set(load("garage-ja")) - AUDITION_LINES - RETIRED_LINES
    garage_ids -= {"idle.story.brother", "garage.origin.song", "idle.story.song"}
    takes = ROOT / "frontend/src/game/dialogue/takes"
    for line in AUDITION_LINES:
        if not (takes / f"{voice}-{line}.mp3").is_file():
            raise FileNotFoundError(f"Missing approved {voice} audition for {line}")
    social_ids = load("social-speech")["shared"]
    render = speaker(voice, models)
    write_pack(voice, {line: english[line] for line in sorted(garage_ids)}, render)
    write_pack("social-" + voice, {"en." + key: english[f"command.{key}.001"] for key in social_ids}, render)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("voice", choices=["spark", *KOKORO_STYLES])
    parser.add_argument("models", type=Path)
    args = parser.parse_args()
    record(args.voice, args.models)
