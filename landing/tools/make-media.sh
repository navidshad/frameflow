#!/bin/sh
# Builds every picture and clip the landing page shows, from free stock videos.
# To change the cast, point the variables below at other files and run this again:
#   sh tools/make-media.sh
# Needs ffmpeg. Output goes to ../media (small, muted, looping MP4s, posters and filmstrips).
set -e
cd "$(dirname "$0")/.."
# The sources are free stock clips (Pexels License, Mixkit Free License), kept outside the repository.
SRC="${FF_FOOTAGE:-$HOME/.frameflow-readme-demo/footage/landing-cast}"

TALK="$SRC/pexels-8048249.mp4"   # one person talking to the camera
BROLL="$SRC/pexels-4611886.mp4"  # a cutaway with calm, empty space (the motion scene sits over it)
OLD="${FF_OLD_FOOTAGE:-$HOME/.frameflow-readme-demo/footage}"  # the README demo clips (Mixkit Free License)
CAM1="$OLD/44029-720.mp4"         # three angles of one conversation
CAM2="$OLD/44046-720.mp4"
CAM3="$OLD/44042-720.mp4"
THUMB="$SRC/pexels-8047354.mp4"  # the person on the thumbnail
DANCE="$SRC/pexels-8111840.mp4"  # the "whatever you film" strip: dance,
SKATE="$SRC/pexels-33996198.mp4" # skate,
FOOD="$SRC/pexels-8902154.mp4"   # food,
GIG="$SRC/pexels-6274273.mp4"    # and live music

OUT=media
mkdir -p "$OUT"

# clip <in> <name> <start> <seconds> : a muted loop, its poster and a 12-frame filmstrip
clip() {
	ffmpeg -y -loglevel error -ss "$3" -t "$4" -i "$1" -an -vf "scale=640:360:flags=lanczos,fps=24" \
		-c:v libx264 -preset slow -crf 30 -pix_fmt yuv420p -movflags +faststart "$OUT/$2.mp4"
	ffmpeg -y -loglevel error -ss "$3" -i "$1" -frames:v 1 -vf "scale=960:540:flags=lanczos" -c:v libwebp -quality 72 "$OUT/$2.webp"
	ffmpeg -y -loglevel error -ss "$3" -t "$4" -i "$1" -vf "fps=12/$4,scale=160:90:flags=lanczos,tile=12x1" -frames:v 1 -q:v 5 "$OUT/$2-strip.jpg"
}

clip "$TALK"  talk  1 8
clip "$BROLL" broll 2 8
clip "$CAM1"  cam1  0 8
clip "$CAM2"  cam2  0 8
clip "$CAM3"  cam3  0 8

# Three frames the thumbnail maker "picks" from its video, and the person lifted out of each one
# (cut1..3), so the example thumbnails can put words behind them. The cutout tool needs macOS.
tmp=$(mktemp -d)
command -v swiftc >/dev/null && swiftc -O tools/cutout.swift -o "$tmp/cutout"
n=1
for t in 5 6.5 3; do
	ffmpeg -y -loglevel error -ss "$t" -i "$THUMB" -frames:v 1 "$tmp/frame.png"
	ffmpeg -y -loglevel error -i "$tmp/frame.png" -vf "scale=960:540:flags=lanczos" -c:v libwebp -quality 78 "$OUT/pick$n.webp"
	if [ -x "$tmp/cutout" ]; then
		"$tmp/cutout" "$tmp/frame.png" "$tmp/cut.png"
		ffmpeg -y -loglevel error -i "$tmp/cut.png" -vf "scale=960:540:flags=lanczos" -c:v libwebp -quality 84 "$OUT/cut$n.webp"
	fi
	n=$((n + 1))
done
rm -rf "$tmp"

# The strip: one short loop per topic, plus its poster.
tile() {
	ffmpeg -y -loglevel error -ss "$3" -t "$4" -i "$1" -an -vf "scale=640:360:flags=lanczos,fps=24" \
		-c:v libx264 -preset slow -crf 29 -pix_fmt yuv420p -movflags +faststart "$OUT/$2.mp4"
	ffmpeg -y -loglevel error -ss "$3" -i "$1" -frames:v 1 -vf "scale=640:360:flags=lanczos" -c:v libwebp -quality 72 "$OUT/$2.webp"
}
tile "$DANCE" dance 1.2 8
tile "$FOOD" food 1.2 8
tile "$GIG" gig 2 8
# The skate tile shows the trick at full speed, then again at half speed: the second half is
# slowed with motion interpolation so it stays smooth. The page times its "0.5x" badge to the join.
tmp=$(mktemp -d)
ffmpeg -y -loglevel error -ss 0.3 -t 3.3 -i "$SKATE" -an -vf "scale=640:360:flags=lanczos,fps=24" -c:v libx264 -crf 18 "$tmp/a.mp4"
ffmpeg -y -loglevel error -ss 1.2 -t 2.4 -i "$SKATE" -an -vf "scale=640:360:flags=lanczos,minterpolate=fps=48:mi_mode=mci,setpts=2*PTS,fps=24" -c:v libx264 -crf 18 "$tmp/b.mp4"
printf "file '%s'\nfile '%s'\n" "$tmp/a.mp4" "$tmp/b.mp4" > "$tmp/list.txt"
ffmpeg -y -loglevel error -f concat -safe 0 -i "$tmp/list.txt" -c:v libx264 -preset slow -crf 29 -pix_fmt yuv420p -movflags +faststart "$OUT/skate.mp4"
ffmpeg -y -loglevel error -ss 2.2 -i "$SKATE" -frames:v 1 -vf "scale=640:360:flags=lanczos" -c:v libwebp -quality 72 "$OUT/skate.webp"
rm -rf "$tmp"

ls -la "$OUT"
