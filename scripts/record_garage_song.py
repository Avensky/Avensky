#!/usr/bin/env python3
"""Render the garage song offline in each equipped actor's native language.

Use `guides FOLDER --voices …` to record both phrases, then `master FOLDER`
to write song.zip. Model inputs are offline. The browser loads one recorded MP3.
Use the dialogue renderers' Kokoro/Piper/sherpa-onnx dependencies, pyworld
0.3.5 and SciPy. For Pocket profiles, place the pinned upstream runner on
PYTHONPATH, the english_2026-04 ONNX bundle under --pocket/english_2026-04,
and its four matching built-in .safetensors files directly under --pocket.
"""
import argparse
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
from zipfile import ZipFile, ZipInfo

import numpy as np
from scipy.io import wavfile
from garage_song_score import RATE, LYRICS, JAPANESE_PHONES, perform
from garage_voice_pack import CREDITS, KOKORO_MODEL_SHA, KOKORO_VOICES_SHA, ROOT, verify

PACK = ROOT / "frontend/src/game/dialogue/packs/song.zip"
# The mid-register starting pitch is authored for each cast member, in MIDI notes.
VOICES = {
    "grounded": ("en", 43), "dry": ("en", 47), "quick": ("en", 48), "steady": ("en", 45),
    "spark": ("en", 47), "echo": ("en", 44), "fable": ("en", 46), "warm": ("en", 56),
    "clear": ("en", 56), "bright": ("en", 59), "velvet": ("en", 55), "poised": ("en", 58),
    "ren": ("ja", 45), "sora": ("ja", 48), "daichi": ("ja", 43), "hana": ("ja", 56),
    "yui": ("ja", 58), "mio": ("ja", 61), "mateo": ("es", 46), "gael": ("es", 44),
    "pablo": ("es", 47), "luz": ("es", 57), "alma": ("es", 55), "irene": ("es", 57),
}
POCKET = {"clear": "alba", "bright": "eve", "velvet": "vera", "poised": "azelma"}
# KevinAHM/pocket-tts-onnx 58a6d00, english_2026-04 int8 bundle with upstream
# pocket_tts_onnx.py on PYTHONPATH. Built-in speaker states are from
# kyutai/pocket-tts-without-voice-cloning 0fc1853,
# languages/english_2026-04/embeddings/*.safetensors.
POCKET_STATES = {
    "alba": "1b704240aa9da36ab32ac05c46a8a9172031c82bc07dbab9df834f0063b24985",
    "azelma": "fc41bb9f6f2c692b17d30cf819f7c3a83dd1d70b1effc6728f77527d69941802",
    "eve": "3f4bf7f75c51588dfd8b4f16ba69bdb0edf41f13e33486bcfb653461343b8342",
    "vera": "38e4a2417edf921447b31cca52cd3d4156bd6125c4f7f56336aa86ff1229e8ae",
}
POCKET_CREDIT = {
    "clear": "Alba MacKenna, Casual voice (CC BY 4.0)",
    "bright": "CSTR VCTK Corpus, p361 (CC BY 4.0)",
    "velvet": "CSTR VCTK Corpus, p229 (CC BY 4.0)",
    "poised": "CSTR VCTK Corpus, p303 (CC BY 4.0)",
}
PIPER = {"alma": ("es_AR-daniela-high", None), "irene": ("es_ES-sharvard-medium", "F")}


def kokoro_engine(folder):
    from kokoro_onnx import Kokoro
    import onnxruntime as ort
    model, voices = folder / "kokoro-v1.0.int8.onnx", folder / "voices-v1.0.bin"
    verify(model, KOKORO_MODEL_SHA)
    verify(voices, KOKORO_VOICES_SHA)
    options = ort.SessionOptions()
    options.intra_op_num_threads = 2
    options.inter_op_num_threads = 1
    options.enable_cpu_mem_arena = False
    session = ort.InferenceSession(str(model), options, providers=["CPUExecutionProvider"])
    return Kokoro.from_session(session, str(voices))


def kokoro_style(k, actor):
    from garage_voice_models import japanese_styles
    from record_male_heroes import CAST
    if actor in ("echo", "fable", "luz"):
        return k.get_voice_style({"echo": "am_echo", "fable": "bm_fable", "luz": "ef_dora"}[actor])
    if actor in ("hana", "yui", "mio"):
        return japanese_styles(k)[actor][0]
    if actor == "warm":
        first, second, weight = "af_bella", "af_heart", .78
    else:
        _, _, first, second, weight = CAST[actor]
    return weight * k.get_voice_style(first) + (1 - weight) * k.get_voice_style(second)


def supertonic_renderer(folder):
    import sherpa_onnx as sherpa
    from record_shortlisted_voices import SUPERTONIC
    paths = []
    for name, digest in SUPERTONIC.items():
        path = folder / name
        if not path.is_file() and name.endswith(".onnx"):
            path = folder / name.replace(".onnx", ".int8.onnx")
        verify(path, digest)
        paths.append(str(path))
    model = sherpa.OfflineTtsSupertonicModelConfig(*paths)
    tts = sherpa.OfflineTts(sherpa.OfflineTtsConfig(model=sherpa.OfflineTtsModelConfig(
        supertonic=model, num_threads=2, provider="cpu")))
    config = sherpa.GenerationConfig()
    config.sid, config.num_steps, config.speed, config.extra = 5, 12, .95, {"lang": "en"}

    def render(phrase):
        result = tts.generate(phrase, config)
        return np.asarray(result.samples), result.sample_rate
    return render


def write_guides(args):
    from garage_voice_models import spanish_renderer
    k = pocket = None
    for actor in args.voices:
        language, _ = VOICES[actor]
        destination = args.folder / actor
        destination.mkdir(exist_ok=True, parents=True)
        if actor in POCKET:
            from pocket_tts_onnx import PocketTTSOnnx
            preset = args.pocket / (POCKET[actor] + ".safetensors")
            verify(preset, POCKET_STATES[POCKET[actor]])
            if pocket is None:
                pocket = PocketTTSOnnx(models_dir=str(args.pocket), language="english_2026-04",
                                       precision="int8", device="cpu", temperature=.65, lsd_steps=1)
        elif actor == "spark":
            render = supertonic_renderer(args.supertonic)
        elif actor in PIPER:
            render = spanish_renderer(args.piper, *PIPER[actor])
        else:
            if k is None:
                k = kokoro_engine(args.kokoro)
            style = kokoro_style(k, actor)
        with TemporaryDirectory(dir=destination) as temp:
            for i, phrase in enumerate(LYRICS[language]):
                path = Path(temp) / f"{i}.wav"
                if actor in POCKET:
                    np.random.seed(42 + i)
                    sound = pocket.generate(phrase, voice=preset, max_frames=100)
                    rate = pocket.sample_rate
                elif actor == "spark" or actor in PIPER:
                    sound, rate = render(phrase)
                elif language == "ja":
                    sound, rate = k.create(JAPANESE_PHONES[i], voice=style, speed=.88, is_phonemes=True)
                else:
                    locale = {"dry": "en-gb", "fable": "en-gb", "pablo": "es"}.get(
                        actor, "es-419" if language == "es" else "en-us")
                    sound, rate = k.create(phrase, voice=style, speed=.88, lang=locale)
                if not np.isfinite(sound).all() or np.max(abs(sound)) < .005:
                    raise ValueError(f"Empty guide for {actor}/{phrase}")
                wavfile.write(path, rate, np.asarray(sound * .85 / max(abs(sound)), dtype="float32"))
            for path in Path(temp).glob("*.wav"):
                path.replace(destination / path.name)
        print(f"Recorded {actor}", flush=True)


def encode(song, actor):
    credit = CREDITS.get(actor)
    if actor in POCKET_CREDIT:
        credit = "Synthetic Avensky singing. Pocket TTS. " + POCKET_CREDIT[actor]
    return subprocess.check_output(["ffmpeg", "-nostdin", "-v", "error", "-f", "f32le", "-ar", str(RATE),
                                    "-ac", "1", "-i", "pipe:0", "-af", "loudnorm=I=-19:TP=-2:LRA=11",
                                    "-ar", str(RATE), "-ac", "1", "-codec:a", "libmp3lame", "-b:a", "80k",
                                    *(["-metadata", "comment=" + credit] if credit else []),
                                    "-f", "mp3", "pipe:1"], input=song.astype("<f4").tobytes())


def master(args):
    args.output.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=args.output.parent) as temp:
        archive = Path(temp) / "song.zip"
        with ZipFile(archive, "w") as pack:
            for actor, (language, base) in VOICES.items():
                if actor == "steady" and args.steady_master:
                    rate, samples = wavfile.read(args.steady_master)
                    if rate != RATE or samples.ndim != 1 or samples.dtype != np.int16:
                        raise ValueError("Expected the original mono 24 kHz int16 Steady master")
                    song = samples.astype(float) / 32768
                else:
                    guides = []
                    for i in range(len(LYRICS[language])):
                        rate, samples = wavfile.read(args.folder / actor / f"{i}.wav")
                        guides.append((samples, rate))
                    song = perform(guides, base)
                pack.writestr(ZipInfo(f"song-{actor}-tide.mp3"), encode(song, actor))
        archive.replace(args.output)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="action", required=True)
    sources = commands.add_parser("guides")
    sources.add_argument("folder", type=Path)
    sources.add_argument("--voices", nargs="+", choices=sorted(VOICES), default=list(VOICES))
    sources.add_argument("--kokoro", type=Path, default=Path("."))
    sources.add_argument("--piper", type=Path, default=Path("."))
    sources.add_argument("--supertonic", type=Path, default=Path("."))
    sources.add_argument("--pocket", type=Path, default=Path("."))
    final = commands.add_parser("master")
    final.add_argument("folder", type=Path)
    final.add_argument("--output", type=Path, default=PACK)
    final.add_argument("--steady-master", type=Path, help="Use the selected Steady audition WAV verbatim before mastering")
    args = parser.parse_args()
    if args.action == "guides":
        write_guides(args)
    else:
        master(args)


if __name__ == "__main__":
    main()
