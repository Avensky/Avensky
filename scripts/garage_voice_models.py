"""Stock speaker recipes shared by native and second-language recordings."""
import json
from kokoro_onnx import Kokoro
import numpy as np
import onnxruntime as ort
from piper.config import PiperConfig, SynthesisConfig
from piper.voice import PiperVoice
from garage_voice_pack import KOKORO_MODEL_SHA, KOKORO_VOICES_SHA, verify


def japanese_styles(engine):
    return {
        "hana": (engine.get_voice_style("jf_alpha"), 1.0, 0),
        "yui": (0.68 * engine.get_voice_style("jf_tebukuro") + 0.32 * engine.get_voice_style("jf_alpha"), 1.06, 0),
        "ren": (engine.get_voice_style("jm_kumo"), 1.01, 0),
        "mio": (engine.get_voice_style("jf_tebukuro"), 1.07, 3.5),
        "sora": (0.82 * engine.get_voice_style("jm_kumo") + 0.18 * engine.get_voice_style("jf_alpha"), 1.07, 2.5),
        "daichi": (engine.get_voice_style("jm_kumo"), 0.94, -3),
    }


HUM_PHONES = "mː, mː mː."

# Keyed by upstream filename. Verify both the voice and its phoneme/speaker map.
PIPER = {
    "es_MX-ald-medium": ("019b3803293c93e34a206dd2e53a3889209a514e786fd7144f7b70196c579b63", "5a71498158e04afc8099bfd019c7e87c68eb9d042505a2b1a87e5c1ac2b1a61d"),
    "es_AR-daniela-high": ("7ceb1fc0dab349418c5b54a639ae9ee595212d7c9ea422220d8419163d5cc985", "aedbf69647e1d754c62ecf8e0366ca5f16af3e768e3c6b5329af6eb6bde3852b"),
    "es_ES-sharvard-medium": ("40febfb1679c69a4505ff311dc136e121e3419a13a290ef264fdf43ddedd0fb1", "7438c9b699c72b0c3388dae1b68d3f364dc66a2150fe554a1c11f03372957b2c"),
    "es_ES-davefx-medium": ("6658b03b1a6c316ee4c265a9896abc1393353c2d9e1bca7d66c2c442e222a917", "0e0dda87c732f6f38771ff274a6380d9252f327dca77aa2963d5fbdf9ec54842"),
}
# Name, locale and grammatical speaker form are independent of processing speed.
VOICES = {
    "mateo": ("es-MX", "male", "es_MX-ald-medium", None),
    "luz": ("es-419", "female", "ef_dora", None),
    "gael": ("es-419", "male", "em_alex", None),
    "alma": ("es-AR", "female", "es_AR-daniela-high", None),
    "irene": ("es-ES", "female", "es_ES-sharvard-medium", "F"),
    "pablo": ("es-ES", "male", "es_ES-davefx-medium", None),
}
CREDITS = {
    "alma": "Synthetic Avensky dialogue. Daniela, trained by Larcanio from OpenSLR SLR61 Argentine Spanish. CC BY-SA 4.0: https://creativecommons.org/licenses/by-sa/4.0/ | https://openslr.org/61/",
    "irene": "Synthetic Avensky dialogue. SHARVARD, Vincent Aubanel, Maria Luisa Garcia Lecumberri and Martin Cooke. CC BY 3.0: https://creativecommons.org/licenses/by/3.0/ | https://datashare.ed.ac.uk/handle/10283/574",
}


def spanish_renderer(folder, model, speaker, language=None):
    options = ort.SessionOptions()
    options.intra_op_num_threads = 2
    options.inter_op_num_threads = 1

    def session(path):
        return ort.InferenceSession(str(path), options, providers=["CPUExecutionProvider"])

    if model in PIPER:
        path = folder / (model + ".onnx")
        config = folder / (model + ".onnx.json")
        verify(path, PIPER[model][0])
        verify(config, PIPER[model][1])
        voice = PiperVoice(session=session(path), config=PiperConfig.from_dict(json.loads(config.read_text())))
        if language:
            voice.config.espeak_voice = language
        settings = SynthesisConfig(speaker_id=voice.config.speaker_id_map[speaker] if speaker else None)

        def speak(text):
            # Plain "mmm" is spelled as three letter names by Spanish eSpeak.
            spoken = f"[[{HUM_PHONES}]]" if text == "Mmm, mmm." else text.replace("Mmm. ", "Hum. ")
            chunks = [part.audio_float_array for part in voice.synthesize(spoken, settings)]
            return np.concatenate(chunks), voice.config.sample_rate

        return speak

    path, styles = folder / "kokoro-v1.0.int8.onnx", folder / "voices-v1.0.bin"
    verify(path, KOKORO_MODEL_SHA)
    verify(styles, KOKORO_VOICES_SHA)
    voice = Kokoro.from_session(session(path), str(styles))
    def speak(text):
        if text == "Mmm, mmm.":
            return voice.create(HUM_PHONES, voice=model, is_phonemes=True)
        return voice.create(text.replace("Mmm. ", "Hum. "), voice=model, lang=language or "es-419")

    return speak
