"""Shared mastering and atomic packaging for pre-recorded garage voices."""
import hashlib
from pathlib import Path
import subprocess
import tempfile
from zipfile import ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parents[1]
CATALOG = ROOT / "packages/dialogue-catalog"
KOKORO_MODEL_SHA = "6e742170d309016e5891a994e1ce1559c702a2ccd0075e67ef7157974f6406cb"
KOKORO_VOICES_SHA = "bca610b8308e8d99f32e6fe4197e7ec01679264efed0cac9140fe9c29f1fbf7d"


def verify(path, expected):
    with path.open("rb") as stream:
        if hashlib.file_digest(stream, "sha256").hexdigest() != expected:
            raise ValueError(f"Unexpected SHA-256 for {path}")


def write_pack(name, lines, render, semitones=0, credit=None, output_dir=None):
    packs = output_dir or ROOT / "frontend/src/game/dialogue/packs"
    filters = ["loudnorm=I=-19:TP=-2:LRA=11"]
    if semitones:
        filters.insert(0, f"rubberband=pitch={2 ** (semitones / 12):.6f}:formant=preserved")
    with tempfile.TemporaryDirectory(dir=packs) as temp:
        archive = Path(temp) / f"{name}.zip"
        take = Path(temp) / "line.mp3"
        with ZipFile(archive, "w") as bundle:
            for line, text in lines.items():
                samples, rate = render(text)
                if len(samples) == 0:
                    raise ValueError(f"Empty recording: {name}/{line}")
                subprocess.run(["ffmpeg", "-nostdin", "-loglevel", "error", "-y", "-f", "f32le", "-ar", str(rate),
                                "-ac", "1", "-i", "pipe:0", "-af", ",".join(filters), "-ar", "24000", "-ac", "1",
                                "-c:a", "libmp3lame", "-b:a", "64k", *(["-metadata", "comment=" + credit] if credit else []),
                                str(take)], check=True, input=samples.astype("<f4").tobytes())
                bundle.writestr(ZipInfo(f"{name}-{line}.mp3"), take.read_bytes())
        archive.replace(packs / archive.name)
    print(f"Recorded {len(lines)} takes for {name}", flush=True)
