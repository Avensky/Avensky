#!/usr/bin/env python3
"""Set a three-note family tune in each existing actor's own recorded hum."""
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
from zipfile import ZipFile, ZipInfo

import numpy as np
import parselmouth
from parselmouth.praat import call

from garage_voice_pack import ROOT
from garage_voice_models import CREDITS

PACKS = ROOT / "frontend/src/game/dialogue/packs"
RATE = 24000


def decode(data):
    pcm = subprocess.check_output(["ffmpeg", "-v", "error", "-i", "pipe:0", "-ar", str(RATE), "-ac", "1",
                                   "-f", "f32le", "pipe:1"], input=data)
    return np.frombuffer(pcm, dtype="<f4")


def motif(hum):
    sound = parselmouth.Sound(hum.astype(float), RATE)
    pitch = sound.to_pitch(time_step=.008, pitch_floor=60, pitch_ceiling=680)
    frequencies = pitch.selected_array["frequency"]
    voiced = np.flatnonzero(frequencies > 0)
    if not len(voiced):
        raise ValueError("Expected a voiced hum")
    runs = np.split(voiced, np.where(np.diff(voiced) > 1)[0] + 1)
    run = max(runs, key=len)
    base = float(np.median(frequencies[run]))
    start = max(0., pitch.xs()[run[0]] - .012)
    end = min(sound.duration, pitch.xs()[run[-1]] + .012, start + .45)
    vowel = sound.extract_part(from_time=start, to_time=end)
    pieces = []
    for semitones, seconds, pause in [(0, .24, .055), (3, .28, .08), (-2, .40, .0)]:
        note = call(vowel, "Change gender", 60., 680., 1., base * 2 ** (semitones / 12), .12, seconds / vowel.duration)
        pcm = note.values[0].copy()
        ramp = min(round(.042 * RATE), len(pcm) // 2)
        curve = np.sin(np.linspace(0, np.pi / 2, ramp)) ** 2
        pcm[:ramp] *= curve
        pcm[-ramp:] *= curve[::-1]
        pieces.extend([pcm, np.zeros(round(pause * RATE))])
    melody = np.concatenate(pieces)
    return melody * (.24 / max(np.max(np.abs(melody)), .001))


def main():
    with TemporaryDirectory(dir=PACKS) as tmp:
        target = Path(tmp) / "family.zip"
        with ZipFile(target, "w") as out:
            for pack in sorted(PACKS.glob("*.zip")):
                voice = pack.stem
                with ZipFile(pack) as z:
                    hum = f"{voice}-idle.story.hum.mp3"
                    if hum not in z.namelist():
                        continue
                    tune = motif(decode(z.read(hum)))
                    origin = decode(z.read(f"{voice}-garage.origin.shop.mp3"))
                    pcm = np.concatenate([tune, np.zeros(round(.36 * RATE)), origin])
                    # Keep the source take's attribution when combining recordings.
                    credit = CREDITS.get(voice)
                    command = ["ffmpeg", "-v", "error", "-f", "f32le", "-ar", str(RATE), "-ac", "1", "-i", "pipe:0",
                               "-c:a", "libmp3lame", "-b:a", "64k", *(["-metadata", "comment=" + credit] if credit else []), "-f", "mp3", "pipe:1"]
                    hum_audio = subprocess.check_output(command, input=tune.astype("<f4").tobytes())
                    out.writestr(ZipInfo(f"family-{voice}-idle.story.hum.mp3"), hum_audio)
                    audio = subprocess.check_output(command, input=pcm.astype("<f4").tobytes())
                    out.writestr(ZipInfo(f"family-{voice}-garage.origin.shop.mp3"), audio)
        target.replace(PACKS / "family.zip")


if __name__ == "__main__":
    main()
