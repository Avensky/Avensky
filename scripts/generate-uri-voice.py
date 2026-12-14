#!/usr/bin/env python3
"""Generate original Uri takes using the same pinned Kokoro model as auditions.

Install kokoro-onnx==0.4.9 and soundfile in a separate environment. Supply the
model-files-v1.0 release's model and stock voice file; neither belongs in Git.
Requires ffmpeg. This uses stock synthetic voices, never reference recordings.
"""
import argparse
import hashlib
import importlib.metadata
import json
from pathlib import Path
import subprocess
import tempfile

MODEL_SHA = "6e742170d309016e5891a994e1ce1559c702a2ccd0075e67ef7157974f6406cb"
VOICES_SHA = "bca610b8308e8d99f32e6fe4197e7ec01679264efed0cac9140fe9c29f1fbf7d"


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--model", required=True, type=Path)
    parser.add_argument("--voices", required=True, type=Path)
    args = parser.parse_args()
    if digest(args.model) != MODEL_SHA or digest(args.voices) != VOICES_SHA:
        raise SystemExit("Use the pinned Kokoro v1.0 int8 model and stock voices.")
    if importlib.metadata.version("kokoro-onnx") != "0.4.9":
        raise SystemExit("Use kokoro-onnx==0.4.9 for this voice recipe.")
    from kokoro_onnx import Kokoro
    import soundfile
    root = Path(__file__).resolve().parents[1]
    catalog = root / "packages/dialogue-catalog/uri-prologue.v1.json"
    lines = json.loads(catalog.read_text())["lines"]
    output = root / "frontend/src/game/dialogue/takes"
    output.mkdir(parents=True, exist_ok=True)
    engine = Kokoro(str(args.model), str(args.voices))
    voice = .65 * engine.get_voice_style("am_michael") + .35 * engine.get_voice_style("am_onyx")
    takes = []
    with tempfile.TemporaryDirectory(prefix="uri-voice-") as temporary:
        for line in lines:
            samples, rate = engine.create(line["text"], voice=voice, speed=.96, lang="en-us")
            wav = Path(temporary) / "take.wav"
            soundfile.write(str(wav), samples, rate)
            target = output / f"uri-workshop-v1-{line['id']}.mp3"
            subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", str(wav),
                            "-af", "loudnorm=I=-19:TP=-2:LRA=11", "-ar", "24000", "-ac", "1", "-codec:a", "libmp3lame", "-b:a", "64k", str(target)], check=True)
            takes.append({"lineId": line["id"], "file": target.name, "sha256": digest(target),
                          "bytes": target.stat().st_size, "durationSeconds": round(len(samples) / rate, 3)})
            print(target.name, takes[-1]["durationSeconds"], target.stat().st_size, flush=True)
    manifest = {
        "version": 1, "voiceProfile": "uri-workshop-v1", "speaker": "Uri", "kind": "synthetic_male_stock_voice_blend",
        "identityReference": None, "sourceText": "uri-prologue.v1.json", "textSha256": digest(catalog),
        "model": {"name": "Kokoro 82M v1.0 int8", "license": "Apache-2.0", "url": "https://huggingface.co/hexgrad/Kokoro-82M", "sha256": MODEL_SHA},
        "voices": {"source": "https://github.com/thewh1teagle/kokoro-onnx/releases/tag/model-files-v1.0", "sha256": VOICES_SHA,
                   "blend": {"am_michael": .65, "am_onyx": .35}},
        "runtime": {name: importlib.metadata.version(name) for name in ["kokoro-onnx", "onnxruntime", "soundfile"]},
        "generation": {"language": "en-us", "speed": .96, "sampleRate": 24000, "mastering": "ffmpeg loudnorm I=-19, TP=-2, LRA=11; mono 64kbps MP3"},
        "takes": takes,
    }
    (root / "packages/dialogue-catalog/uri-voice-provenance.v1.json").write_text(json.dumps(manifest, indent=2) + "\n")


if __name__ == "__main__":
    main()
