#!/usr/bin/env bash
set -euo pipefail

if [[ $# != 2 ]]; then
  echo "Usage: $0 <source WAV directory> <private output directory>" >&2
  exit 2
fi

source_dir=$1
output=$2
mkdir -p "$output"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

foot="$source_dir/download"
harbor="$source_dir/download(1)"
door="$source_dir/audi a4 allroad 20TFSI foley door open exterior mono NTG3.wav"
belt="$source_dir/Renault Master IV 2.3 DCI 165 Foley 08 - INT seatbelt mono.wav"
engine="$source_dir/Mazda Miata MX5 NBFL 1.6 Modded - 02 - ONB - Designed - on idle gas off.wav"
for wav in "$foot" "$harbor" "$door" "$belt" "$engine"; do
  if [[ ! -f "$wav" ]]; then echo "Missing WAV: $wav" >&2; exit 1; fi
done

clip() {
  local input=$1 start=$2 length=$3 output_name=$4 filters=$5
  ffmpeg -nostdin -hide_banner -loglevel error -y -ss "$start" -i "$input" -t "$length" \
    -map_metadata -1 -af "$filters,alimiter=limit=0.70:level=false:latency=true" -ar 44100 -ac 1 -c:a libmp3lame -q:a 3 "$output/$output_name.mp3"
}

# Preserve the low end of the exhaust while removing subsonic rumble.
clip "$foot" 3.72 0.25 step-left 'volume=10dB,afade=t=in:d=0.009,afade=t=out:st=0.16:d=0.09'
clip "$foot" 4.02 0.25 step-right 'volume=10dB,afade=t=in:d=0.009,afade=t=out:st=0.16:d=0.09'
clip "$door" 2.53 0.72 door 'volume=5dB,afade=t=in:d=0.015,afade=t=out:st=0.53:d=0.19'
clip "$belt" 3.70 0.45 belt 'volume=9dB,afade=t=in:d=0.012,afade=t=out:st=0.30:d=0.15'
clip "$engine" 41.10 9.50 engine-pull 'highpass=f=29,afade=t=in:d=0.42,afade=t=out:st=8.70:d=0.80'

loop() {
  local input=$1 start=$2 length=$3 overlap=$4 channels=$5 output_name=$6 gain=$7
  ffmpeg -nostdin -hide_banner -loglevel error -y -ss "$start" -i "$input" -t "$length" \
    -af "highpass=f=29,volume=${gain}dB" -ar 44100 -ac "$channels" -c:a pcm_s16le "$work/loop.wav"
  python3 - "$work/loop.wav" "$work/seam.wav" "$overlap" <<'PYTHON'
import array
import sys
import wave

input_path, output_path, overlap = sys.argv[1:]
with wave.open(input_path, "rb") as source:
    params = source.getparams()
    samples = array.array("h", source.readframes(params.nframes))
if sys.byteorder == "big":
    samples.byteswap()

# The loop starts after the overlap. Its tail fades into the original head,
# then wraps to the very next sample in that head.
channels = params.nchannels
frames = round(float(overlap) * params.framerate)
width = frames * channels
loop = samples[width:-width]
for frame in range(frames):
    blend = frame / (frames - 1)
    for channel in range(channels):
        index = frame * channels + channel
        loop.append(round(samples[index - width] * (1 - blend) + samples[index] * blend))
if sys.byteorder == "big":
    loop.byteswap()

with wave.open(output_path, "wb") as destination:
    destination.setparams(params)
    destination.writeframes(loop.tobytes())
PYTHON
  ffmpeg -nostdin -hide_banner -loglevel error -y -i "$work/seam.wav" -map_metadata -1 \
    -c:a libmp3lame -q:a 3 "$output/$output_name.mp3"
}

loop "$engine" 52 5 0.4 1 engine-idle 5
loop "$harbor" 18 24 1.5 2 harbor 12
