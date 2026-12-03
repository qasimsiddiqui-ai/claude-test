#!/usr/bin/env bash
# Re-render the RSA short. Usage: ./render.sh [draft]
#   draft: 540x960 preview, out/draft.mp4
#   (none): final 1080x1920, out/rsa-engineered.mp4
# Needs no GPU: WebGL runs on SwiftShader (--gl=swangle).
# Every heavy step runs niced and under a shared lock so parallel jobs take turns.
set -euo pipefail
cd "$(dirname "$0")"
ROOT=../..
LOCK=${RENDER_LOCK:-/tmp/claude-1002/-home-t3-code-claude-test/b40adcb3-018a-4408-b232-4c5155989cc8/scratchpad/render.lock}
mkdir -p out "$(dirname "$LOCK")"
heavy() { nice -n 19 flock "$LOCK" "$@"; }
npx tsx scripts/verify-math.ts > /dev/null
heavy npx tsx scripts/audio.ts out/audio.wav
if [ "${1:-}" = "draft" ]; then
  heavy $ROOT/node_modules/.bin/remotion render src/index.ts RsaEngineered out/draft-silent.mp4 \
    --gl=swangle --concurrency=1 --scale=0.5 --crf=28 --image-format=jpeg --log=error
  heavy ffmpeg -v error -y -i out/draft-silent.mp4 -i out/audio.wav -c:v copy -c:a aac -b:a 160k -shortest out/draft.mp4
  echo "out/draft.mp4"
else
  heavy $ROOT/node_modules/.bin/remotion render src/index.ts RsaEngineered out/video-silent.mp4 \
    --gl=swangle --concurrency=1 --codec=h264 --crf=16 --pixel-format=yuv420p --image-format=png --log=error
  heavy ffmpeg -v error -y -i out/video-silent.mp4 -i out/audio.wav -map 0:v -map 1:a -c:v copy \
    -af "loudnorm=I=-14:TP=-1.5:LRA=11" -ar 48000 -c:a aac -b:a 192k -shortest -movflags +faststart out/rsa-engineered.mp4
  echo "out/rsa-engineered.mp4"
fi
