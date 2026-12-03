"""Render one optional family message with an original three-note hummed signature."""
import argparse
import json
from pathlib import Path
import numpy as np
import onnxruntime as ort
from kokoro_onnx import Kokoro
from misaki.ja import JAG2P
from garage_family_hum import motif
from garage_voice_pack import CATALOG, KOKORO_MODEL_SHA, KOKORO_VOICES_SHA, verify, write_pack

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--models", required=True, type=Path)
    args = parser.parse_args()
    ort.disable_telemetry_events()
    model, styles = args.models / "kokoro-v1.0.int8.onnx", args.models / "voices-v1.0.bin"
    verify(model, KOKORO_MODEL_SHA)
    verify(styles, KOKORO_VOICES_SHA)
    opts = ort.SessionOptions()
    opts.intra_op_num_threads = 2
    k = Kokoro.from_session(ort.InferenceSession(str(model), opts, providers=["CPUExecutionProvider"]), str(styles))
    sister = .45 * k.get_voice_style("jf_alpha") + .35 * k.get_voice_style("ef_dora") + .2 * k.get_voice_style("af_heart")
    hum, rate = k.create("mː, mː.", voice=sister, is_phonemes=True)
    melody = motif(hum)
    ja = JAG2P()
    def speak(pair):
        lang, text = pair
        if lang == "ja":
            phones, _ = ja(text.replace("私", "わたし"))
            audio, _ = k.create(phones, voice=sister, is_phonemes=True)
        else:
            audio, _ = k.create(text, voice=sister, lang="es-419" if lang == "es" else "en-us")
        return np.concatenate([melody, np.zeros(round(.22 * rate)), audio]), rate
    texts = json.loads((CATALOG / "sister-message.v1.json").read_text())
    write_pack("sister", {f"{lang}.message": (lang, text) for lang, text in texts.items()}, speak)

if __name__ == "__main__":
    main()
