#!/usr/bin/env bash
# Render a short from a content file.
#   ./render.sh content/rdr2-vs-witcher3.json            -> out/rdr2-vs-witcher3.mp4
#   ./render.sh content/my-topic.json out/my-topic.mp4
#   ./render.sh content/my-topic.json --stills 0,90,300  -> out/stills/my-topic/*.png
set -euo pipefail
cd "$(dirname "$0")"

CONTENT="${1:?usage: ./render.sh <content.json> [out.mp4 | --stills f1,f2,...]}"
NAME="$(basename "$CONTENT" .json)"

# Headless Chrome on this machine needs extra shared libraries (libatk etc).
SYSLIBS="${SYSLIBS:-$HOME/.local/share/hyperframes-syslibs/usr/lib/x86_64-linux-gnu}"
if [ -d "$SYSLIBS" ]; then
  export LD_LIBRARY_PATH="$SYSLIBS${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"
fi

if [ "${2:-}" = "--stills" ]; then
  FRAMES="${3:?--stills needs a comma-separated frame list}"
  mkdir -p "out/stills/$NAME"
  npx remotion render Short "out/stills/$NAME" --props="$CONTENT" \
    --frames="$FRAMES" --image-format=png --log=error
  ls "out/stills/$NAME"
  exit 0
fi

OUT="${2:-out/$NAME.mp4}"
# Quality: CRF env var, else meta.crf in the content file, else 18.
CRF="${CRF:-$(node -e 'const m=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")).meta;process.stdout.write(String(m.crf??18))' "$CONTENT")}"
mkdir -p "$(dirname "$OUT")"
time npx remotion render Short "$OUT" --props="$CONTENT" \
  --codec=h264 --crf="$CRF" --pixel-format=yuv420p \
  --concurrency="${CONCURRENCY:-4}" --log=info
