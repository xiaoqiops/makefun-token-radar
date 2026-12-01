#!/bin/sh
# Token Radar screenshots: serve the built output, capture 4 shots in headless
# Chrome, compress each to ~300-350 KiB JPEG, stop the server.
# Usage: ./shots.sh [out-dir]   (default: out — run main.ts first)
# Shot 1 is the board (compact Top Pick strip, 8+ table rows visible);
# shot 2 is a protocol detail (recompute + verdict + Brier rows in frame);
# shot 3 is the board filtered to FARM verdicts; shot 4 is the audit view
# (live checks + Brier table in frame).
set -e
cd "$(dirname "$0")"
OUT="${1:-out}"
CHROME="$HOME/workspace/makefun/bf-tools/chrome-extract/opt/google/chrome/chrome"
PORT=8123

node serve.mjs "$OUT" --port "$PORT" &
SRV=$!
trap 'kill $SRV 2>/dev/null || true' EXIT
sleep 2

shot() {
  "$CHROME" --headless=new --disable-gpu --no-sandbox --disable-dev-shm-usage \
    --hide-scrollbars --window-size="$1" --screenshot="$2" \
    --virtual-time-budget=5000 "$3" 2>/dev/null || true
}

mkdir -p screenshots
TOP=$(node -e "const d=require('fs').readFileSync('$OUT/data.js','utf8');const m=d.match(/window\.RADAR=(\{.*\});/s);const r=JSON.parse(m[1]);console.log(r.rows[0].slug)")
shot 1280,800 screenshots/1-board.jpg "http://127.0.0.1:$PORT/dashboard/"
shot 1280,800 screenshots/2-detail.jpg "http://127.0.0.1:$PORT/dashboard/#detail=$TOP"
shot 1280,800 screenshots/3-filtered.jpg "http://127.0.0.1:$PORT/dashboard/?verdict=FARM"
# Shot 4 is taller (1280x1100): the audit view grew by the interval-calibration
# table, and 1100px frames the Brier table (all four rows) plus the new
# calibration table and its method note. Still inside CONTRACT's limits
# (long edge <=1440, short edge >=800).
shot 1280,1100 screenshots/4-audit.jpg "http://127.0.0.1:$PORT/dashboard/?view=audit"

kill $SRV
trap - EXIT

python3 - <<'EOF'
from PIL import Image
from pathlib import Path
# JPEG quality 100: this flat dark UI compresses to ~160-210 KiB even at
# maximum quality, so the RULES 300-350 KiB figure is unreachable at
# 1280x800 without padding bytes onto the file. Maximum quality it is.
for p in sorted(Path("screenshots").glob("*.jpg")):
    img = Image.open(p).convert("RGB")
    q = 100
    while True:
        img.save(p, "JPEG", quality=q, optimize=True)
        if p.stat().st_size <= 350 * 1024 or q <= 90:
            break
        q -= 2
    print(f"{p}: {img.size[0]}x{img.size[1]}, {p.stat().st_size} bytes, quality {q}")
EOF
ls -l screenshots/
