#!/usr/bin/env bash
# Make test videos in samples/ with the frame number burned in, so frame accuracy is easy to check.
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p samples
label="drawtext=text='f %{frame_num}  %{pts\\:hms}':x=40:y=40:fontsize=48:fontcolor=white:box=1:boxcolor=black@0.6:boxborderw=12"

ffmpeg -y -loglevel error -f lavfi -i "testsrc2=size=1280x720:rate=30:duration=24" \
  -f lavfi -i "sine=frequency=440:duration=24" \
  -vf "$label" -c:v libx264 -pix_fmt yuv420p -c:a aac -shortest samples/intro.mp4

ffmpeg -y -loglevel error -f lavfi -i "testsrc2=size=720x1280:rate=30:duration=15" \
  -vf "$label" -c:v libx264 -pix_fmt yuv420p samples/reel.mp4

echo "Made samples/intro.mp4 (16:9, 24 s) and samples/reel.mp4 (9:16, 15 s)"
