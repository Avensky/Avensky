"""Original garage song, 'Tide Rolls In'. WORLD keeps the actor's vowel resonances."""
import math
import numpy as np
import pyworld
from scipy.signal import butter, resample_poly, sosfilt

RATE = 24000
BPM = 84
BEAT = 60 / BPM
FRAME = .005
LEAD = .18
LENGTH = round((LEAD + 8 * BEAT + .19) * RATE)

# The three native lyrics share the same seven-note melody.
LYRICS = {
    "en": ("Sun goes down.", "The tide rolls in."),
    "es": ("Cae el sol.", "Sube la marea."),
    "ja": ("日が沈む。", "潮が満ちる。"),
}
# Kokoro's Japanese frontend uses these morae for ひがしずむ and しおがみちる.
JAPANESE_PHONES = ("çi ɡa ɕizɨmɯ.", "ɕio ɡa mʲiʨiɾɯ.")
# Start, individual note onsets, semitone offsets and release (in beats).
PHRASES = ((0., (0., .96, 1.73), (0., 3., 5.), 3.34),
           (3.75, (0., .37, 1.27, 2.04), (3., 7., 5., 0.), 4.0))


def analyze(samples, rate):
    """Find the active breath, voiced nucleus and consonant release of a guide phrase."""
    x = np.asarray(samples, dtype="float64")
    if x.ndim != 1 or not np.isfinite(x).all() or not x.size or np.max(np.abs(x)) < .0001:
        raise ValueError("Expected a nonempty mono vocal guide")
    x = x / np.max(np.abs(x))
    if rate != RATE:
        common = math.gcd(rate, RATE)
        x = resample_poly(x, RATE // common, rate // common)
    # Work beyond the final consonant so short fricatives survive the pitch edit.
    power = np.sqrt(np.maximum(0., np.convolve(x * x, np.ones(120) / 120, "same")))
    audible = np.flatnonzero(power > .009 * power.max())
    start = max(0, audible[0] - 220)
    stop = min(len(x), audible[-1] + 320)
    x = np.ascontiguousarray(x[start:stop])
    pitch, t = pyworld.dio(x, RATE, f0_floor=55., f0_ceil=675., frame_period=FRAME * 1000)
    pitch = pyworld.stonemask(x, pitch, t, RATE)
    if np.count_nonzero(pitch) < 3:
        pitch, t = pyworld.harvest(x, RATE, f0_floor=55., f0_ceil=675., frame_period=FRAME * 1000)
    voiced = t[pitch > 0]
    if len(voiced) < 3:
        raise ValueError("A lyric needs voiced samples to carry a note")
    spectrum = pyworld.cheaptrick(x, pitch, t, RATE)
    noise = pyworld.d4c(x, pitch, t, RATE)
    return t, pitch, spectrum, noise, voiced


def interpolate_frames(matrix, positions):
    indices = np.clip(positions / FRAME, 0, len(matrix) - 1)
    low = indices.astype(int)
    high = np.minimum(low + 1, len(matrix) - 1)
    blend = (indices - low)[:, None]
    return np.ascontiguousarray(matrix[low] * (1 - blend) + matrix[high] * blend)


def sing_phrase(guide, base, onsets, steps, beats):
    t, source_f0, spectrum, noise, voiced = guide
    duration = beats * BEAT
    out = np.arange(round(duration / FRAME) + 1) * FRAME
    # Lengthen stable vowels while retaining plosives, consonant releases and
    # the speaker's original transitions between words.
    energy = np.log(np.maximum(1e-10, spectrum[:, :100]))
    flux = np.mean(abs(np.diff(energy, axis=0, prepend=energy[:1])), axis=1)
    stability = np.exp(-flux / max(.05, np.median(flux)))
    weights = (source_f0 > 0) * (.18 + stability ** 2)
    # Let the final vowel carry the cadence. Preserve the end of its consonant.
    weights *= 1 + 1.4 * np.exp(-((t - np.quantile(voiced, .83)) / .13) ** 2)
    natural = min(1., .80 * duration / t[-1])
    extra = max(0., duration - natural * t[-1])
    cumulative = np.insert(np.cumsum(weights[:-1]), 0, 0.)
    stretched = natural * t + extra * cumulative / max(1e-8, cumulative[-1])
    positions = np.interp(out, stretched, t)
    pitch = np.full(out.shape, base + steps[0], dtype=float)
    for onset, old, new in zip(onsets[1:], steps, steps[1:]):
        phase = np.clip((out - onset * BEAT + .024) / .066, 0., 1.)
        pitch += (new - old) * phase * phase * (3 - 2 * phase)
    # Carry a little of the actor's intonation; the score determines the melody.
    spoken = np.interp(positions, voiced, 12 * np.log2(source_f0[source_f0 > 0]))
    pitch += .09 * np.clip(spoken - np.median(spoken), -2.2, 2.2)
    pitch -= .50 * np.exp(-out / .065) + .21 * np.exp(-(duration - out) / .055)
    note_frames = np.rint(np.asarray(onsets) * BEAT / FRAME).astype(int)
    current_note = np.searchsorted(note_frames, np.arange(len(out)), side="right") - 1
    since_note = out - out[note_frames[current_note]]
    pitch += .115 * np.clip((since_note - .23) / .28, 0, 1) * np.sin(2 * np.pi * (4.9 * out + .14 * out ** 2))
    hz = 440 * np.exp2((pitch - 69) / 12)
    hz[np.interp(positions, t, (source_f0 > 0).astype(float)) < .5] = 0
    sung = pyworld.synthesize(hz, interpolate_frames(spectrum, positions),
                              interpolate_frames(noise, positions), RATE, frame_period=FRAME * 1000)
    attack, release = round(.009 * RATE), round(.017 * RATE)
    sung[:attack] *= np.sin(np.linspace(0, np.pi / 2, attack)) ** 2
    sung[-release:] *= np.cos(np.linspace(0, np.pi / 2, release)) ** 2
    return sung * min(2.5, .14 / max(.001, np.sqrt(np.mean(sung ** 2))))


def perform(guides, base):
    song = np.zeros(LENGTH)
    for (start, onsets, steps, beats), guide in zip(PHRASES, guides, strict=True):
        sung = sing_phrase(analyze(*guide), base, onsets, steps, beats)
        offset = round((LEAD + start * BEAT) * RATE)
        song[offset:offset + len(sung)] += sung
    song = sosfilt(butter(2, 42, fs=RATE, btype="highpass", output="sos"), song)
    return (song * (.82 / max(.001, np.max(abs(song))))).astype("<f4")
