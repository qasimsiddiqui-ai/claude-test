#!/usr/bin/env bash
# Re-render the Gates farmland short. Usage: ./render.sh [tts|draft|final]
#   tts:   re-voice vo-lines.txt into public/vo (per-line WAVs + timings.json)
#   draft: 540x960 preview, out/draft.mp4
#   final: (default) 1080x1920, out/gates-farmland.mp4 (H.264 + AAC, yuv420p)
# No GPU needed: WebGL runs on SwiftShader (--gl=swangle). Every heavy step
# runs niced and under a shared lock so parallel jobs take turns.
set -euo pipefail
cd "$(dirname "$0")"
ROOT=../..
LOCK=${RENDER_LOCK:-/tmp/claude-1002/-home-t3-code-claude-test/b40adcb3-018a-4408-b232-4c5155989cc8/scratchpad/render.lock}
mkdir -p out "$(dirname "$LOCK")"
heavy() { nice -n 19 flock "$LOCK" "$@"; }
MODE=${1:-final}

if [ "$MODE" = "tts" ]; then
  heavy /home/t3/.local/share/kokoro-tts/say vo-lines.txt public/vo --voice am_michael --speed 1.1
  exit 0
fi

heavy npx tsx scripts/audio.ts out/audio.wav
if [ "$MODE" = "draft" ]; then
  heavy $ROOT/node_modules/.bin/remotion render src/index.ts GatesFarmland out/draft-silent.mp4 \
    --gl=swangle --concurrency=1 --scale=0.5 --crf=28 --image-format=jpeg --log=error
  heavy ffmpeg -v error -y -i out/draft-silent.mp4 -i out/audio.wav -map 0:v -map 1:a -c:v copy -c:a aac -b:a 160k -shortest out/draft.mp4
  echo "out/draft.mp4"
else
  heavy $ROOT/node_modules/.bin/remotion render src/index.ts GatesFarmland out/video-silent.mp4 \
    --gl=swangle --concurrency=1 --codec=h264 --crf=17 --pixel-format=yuv420p --image-format=jpeg --jpeg-quality=95 --log=error
  heavy ffmpeg -v error -y -i out/video-silent.mp4 -i out/audio.wav -map 0:v -map 1:a -c:v copy \
    -c:a aac -b:a 192k -ar 48000 -shortest -movflags +faststart out/gates-farmland.mp4
  echo "out/gates-farmland.mp4"
fi
