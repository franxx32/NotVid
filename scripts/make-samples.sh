#!/usr/bin/env bash
# Make test files in samples/: videos with the frame number burned in (so frame accuracy is easy
# to check), still images in several formats, and sounds in several formats.
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p samples
label="drawtext=text='f %{frame_num}  %{pts\\:hms}':x=40:y=40:fontsize=48:fontcolor=white:box=1:boxcolor=black@0.6:boxborderw=12"

ffmpeg -y -loglevel error -f lavfi -i "testsrc2=size=1280x720:rate=30:duration=24" \
  -f lavfi -i "sine=frequency=440:duration=24" \
  -vf "$label" -c:v libx264 -pix_fmt yuv420p -c:a aac -shortest samples/intro.mp4

ffmpeg -y -loglevel error -f lavfi -i "testsrc2=size=720x1280:rate=30:duration=15" \
  -vf "$label" -c:v libx264 -pix_fmt yuv420p samples/reel.mp4

# Images: one test picture, saved as PNG, JPEG and WebP (and a tall one).
ffmpeg -y -loglevel error -f lavfi -i "testsrc2=size=1200x800:rate=1" -frames:v 1 samples/poster.png
ffmpeg -y -loglevel error -f lavfi -i "smptehdbars=size=1280x720:rate=1" -frames:v 1 -q:v 3 samples/bars.jpg
ffmpeg -y -loglevel error -f lavfi -i "testsrc=size=800x1000:rate=1" -frames:v 1 samples/card.webp

# Sounds: a beep every other second (so the waveform shows where sound is), as MP3, WAV and OGG.
beeps="aevalsrc=0.6*sin(2*PI*440*t)*mod(floor(t)\\,2):s=44100:d=12"
ffmpeg -y -loglevel error -f lavfi -i "$beeps" -c:a libmp3lame -q:a 4 samples/beeps.mp3
ffmpeg -y -loglevel error -f lavfi -i "sine=frequency=330:duration=8,volume=0.5" samples/tone.wav
ffmpeg -y -loglevel error -f lavfi -i "$beeps" -c:a libvorbis -q:a 4 samples/beeps.ogg

echo "Made samples/: intro.mp4 (16:9, 24 s), reel.mp4 (9:16, 15 s),"
echo "  poster.png, bars.jpg, card.webp, beeps.mp3 (12 s), tone.wav (8 s), beeps.ogg (12 s)"
