#!/usr/bin/env bash
# Render stills at given seconds into out/stills/, then a contact sheet out/stills/sheet.png.
# Usage: scripts/stills.sh 0 2.5 5.5 ...
set -e
cd "$(dirname "$0")/.."
mkdir -p out/stills
BIN=../../node_modules/.bin/remotion
LOCK=/tmp/claude-1002/-home-t3-code-claude-test/b40adcb3-018a-4408-b232-4c5155989cc8/scratchpad/render.lock
files=()
for s in "$@"; do
  f=$(python3 -c "print(round($s*30))")
  nice -n 19 flock $LOCK $BIN still src/index.ts RsaEngineered out/stills/t$s.png --frame=$f --gl=swangle --concurrency=1 --log=error
  files+=("out/stills/t$s.png")
done
n=${#files[@]}
if [ "$n" -lt 2 ]; then cp "${files[0]}" out/stills/sheet.png; exit 0; fi
inputs=(); for f in "${files[@]}"; do inputs+=(-i "$f"); done
nice -n 19 flock $LOCK ffmpeg -v error -y "${inputs[@]}" -filter_complex "$(for i in $(seq 0 $((n-1))); do printf "[$i]"; done)hstack=$n,scale=$((n*360)):-1" out/stills/sheet.png
