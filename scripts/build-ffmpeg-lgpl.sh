#!/usr/bin/env bash
#
# Builds an LGPL-2.1-or-later FFmpeg + FFprobe for macOS from official source
# tarballs, for the Mac App Store edition.
#
# Why a source build
# ------------------
# The App Store's terms conflict with the GPL, and every prebuilt macOS FFmpeg
# we could find is GPL: martin-riedl.de, evermeet.cx and osxexperts.net each
# publish exactly one configuration, all with --enable-gpl and x264/x265.
# Nobody publishes a checksummed LGPL macOS build, so we make one.
#
# What it contains -- only what the app actually calls
# ----------------------------------------------------
#   VideoToolbox / AudioToolbox   h264/hevc/prores hardware encode + decode
#   libass + freetype + fribidi + harfbuzz   the `subtitles` / `ass` filters
#                                 (captions, titles, synth cards) and drawtext
#   brotli (decoder only)         WOFF2 fonts in freetype: exportInspect.ts
#                                 labels contact sheets with a .woff2 Inter
#   zimg                          the `zscale` colour pipeline (colorPolicy.ts)
#   libvpx + libvorbis/libogg     WebM proxies and WebM exports
#   zlib, bzlib, iconv            system libraries from the macOS SDK
# Every one of these is LGPL-compatible (BSD, MIT, ISC, FTL, WTFPL, LGPL-2.1).
# There is NO --enable-gpl, NO --enable-nonfree and NO --enable-version3, so
# the result is plain LGPL-2.1-or-later. No x264/x265: on macOS the app
# encodes H.264/HEVC through VideoToolbox.
#
# Reproducibility
# ---------------
# Every tarball is pinned by version AND sha256 (below) and the build ignores
# Homebrew/MacPorts entirely: PATH is reset to the system plus tools this
# script builds itself (m4, pkgconf, autotools, nasm), and pkg-config only ever
# sees our own prefix. The only host requirement is Xcode Command Line Tools.
#
# The work tree defaults to /tmp/frameflow-ffmpeg-lgpl so the configure line
# and __FILE__ strings baked into the binary name a neutral path, not your home
# directory. Override with FRAMEFLOW_FFMPEG_BUILD_DIR.
#
# Usage
# -----
#   scripts/build-ffmpeg-lgpl.sh [--arch arm64|x86_64] [--out DIR] [--clean]
#
# Normally you run `FRAMEFLOW_FFMPEG_VARIANT=lgpl node scripts/fetch-ffmpeg.mjs`,
# which calls this, then verifies the licence and installs to vendor/ffmpeg-lgpl.
# x86_64 is cross-compiled on Apple Silicon (and runs under Rosetta).
# A full arm64 build takes ~5-10 min on an M-series Mac.

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
HOST_ARCH="$(uname -m)"
ARCH="$HOST_ARCH"
OUT=""
CLEAN=0
while [ $# -gt 0 ]; do
	case "$1" in
		--arch) ARCH="$2"; shift 2 ;;
		--out) OUT="$2"; shift 2 ;;
		--clean) CLEAN=1; shift ;;
		-h|--help) sed -n '2,45p' "$0"; exit 0 ;;
		*) echo "unknown argument: $1" >&2; exit 2 ;;
	esac
done
case "$ARCH" in
	arm64|aarch64) ARCH=arm64; TRIPLE=aarch64-apple-darwin; FF_ARCH=aarch64; VPX_TARGET=arm64-darwin24-gcc ;;
	x86_64|x64|amd64) ARCH=x86_64; TRIPLE=x86_64-apple-darwin; FF_ARCH=x86_64; VPX_TARGET=x86_64-darwin24-gcc ;;
	*) echo "unsupported --arch $ARCH (arm64 or x86_64)" >&2; exit 2 ;;
esac
[ "$(uname -s)" = Darwin ] || { echo "macOS only" >&2; exit 1; }
xcode-select -p >/dev/null 2>&1 || { echo "Xcode Command Line Tools are required: xcode-select --install" >&2; exit 1; }

MIN_MACOS=13.0 # electron-builder.yml mac.minimumSystemVersion
JOBS="$(sysctl -n hw.ncpu)"
SRC_CACHE="$ROOT/vendor/.cache/ffmpeg-lgpl-src"
WORK_BASE="${FRAMEFLOW_FFMPEG_BUILD_DIR:-/tmp/frameflow-ffmpeg-lgpl}"
TOOLS="$WORK_BASE/tools-$HOST_ARCH"
WORK="$WORK_BASE/$ARCH"
PREFIX="$WORK/prefix"
OUT="${OUT:-$ROOT/vendor/.cache/ffmpeg-lgpl-build/$ARCH}"

# --- pins: name|version|url|sha256 -------------------------------------------
# To bump one: change version+url, download it, `shasum -a 256` it, paste.
# FFmpeg's tarball is additionally signed by the FFmpeg release key
# FCF986EA15E6E293A5644F10B4322F04D67658D8 (https://ffmpeg.org/ffmpeg-devel.asc).
FFMPEG_VERSION=9.0.1 # keep in step with scripts/ffmpeg-manifest.json (the GPL build)
PINS=(
	"ffmpeg|$FFMPEG_VERSION|https://ffmpeg.org/releases/ffmpeg-$FFMPEG_VERSION.tar.xz|cf38e0e28c7e5605942c4a77755349b0145804a397af37eb1fb4c77cb237f635"
	"brotli|1.1.0|https://github.com/google/brotli/archive/refs/tags/v1.1.0.tar.gz|e720a6ca29428b803f4ad165371771f5398faba397edf6778837a18599ea13ff"
	"freetype|2.14.3|https://download.savannah.gnu.org/releases/freetype/freetype-2.14.3.tar.xz|36bc4f1cc413335368ee656c42afca65c5a3987e8768cc28cf11ba775e785a5f"
	"fribidi|1.0.16|https://github.com/fribidi/fribidi/releases/download/v1.0.16/fribidi-1.0.16.tar.xz|1b1cde5b235d40479e91be2f0e88a309e3214c8ab470ec8a2744d82a5a9ea05c"
	"harfbuzz|12.3.2|https://github.com/harfbuzz/harfbuzz/releases/download/12.3.2/harfbuzz-12.3.2.tar.xz|6f6db164359a2da5a84ef826615b448b33e6306067ad829d85d5b0bf936f1bb8"
	"libass|0.17.4|https://github.com/libass/libass/releases/download/0.17.4/libass-0.17.4.tar.xz|78f1179b838d025e9c26e8fef33f8092f65611444ffa1bfc0cfac6a33511a05a"
	"zimg|3.0.6|https://github.com/sekrit-twc/zimg/archive/refs/tags/release-3.0.6.tar.gz|be89390f13a5c9b2388ce0f44a5e89364a20c1c57ce46d382b1fcc3967057577"
	"libvpx|1.15.2|https://github.com/webmproject/libvpx/archive/refs/tags/v1.15.2.tar.gz|26fcd3db88045dee380e581862a6ef106f49b74b6396ee95c2993a260b4636aa"
	"libogg|1.3.6|https://downloads.xiph.org/releases/ogg/libogg-1.3.6.tar.xz|5c8253428e181840cd20d41f3ca16557a9cc04bad4a3d04cce84808677fa1061"
	"libvorbis|1.3.7|https://downloads.xiph.org/releases/vorbis/libvorbis-1.3.7.tar.xz|b33cc4934322bcbf6efcbacf49e3ca01aadbea4114ec9589d1b1e9d20f72954b"
	# build tools only -- none of these end up in the binary
	"m4|1.4.20|https://ftp.gnu.org/gnu/m4/m4-1.4.20.tar.xz|e236ea3a1ccf5f6c270b1c4bb60726f371fa49459a8eaaebc90b216b328daf2b"
	"pkgconf|2.5.1|https://distfiles.ariadne.space/pkgconf/pkgconf-2.5.1.tar.xz|cd05c9589b9f86ecf044c10a2269822bc9eb001eced2582cfffd658b0a50c243"
	"autoconf|2.72|https://ftp.gnu.org/gnu/autoconf/autoconf-2.72.tar.xz|ba885c1319578d6c94d46e9b0dceb4014caafe2490e437a0dbca3f270a223f5a"
	"automake|1.18.1|https://ftp.gnu.org/gnu/automake/automake-1.18.1.tar.xz|168aa363278351b89af56684448f525a5bce5079d0b6842bd910fdd3f1646887"
	"libtool|2.5.4|https://ftp.gnu.org/gnu/libtool/libtool-2.5.4.tar.xz|f81f5860666b0bc7d84baddefa60d1cb9fa6fceb2398cc3baca6afaa60266675"
	"nasm|2.16.03|https://www.nasm.us/pub/nasm/releasebuilds/2.16.03/nasm-2.16.03.tar.xz|1412a1c760bbd05db026b6c0d1657affd6631cd0a63cddb6f73cc6d4aa616148"
)

log() { printf '\n[ffmpeg-lgpl] %s\n' "$*"; }
die() { printf '\n[ffmpeg-lgpl] ERROR: %s\n' "$*" >&2; exit 1; }

pin() { # pin <name> <field: version|url|sha>
	local p
	for p in "${PINS[@]}"; do
		IFS='|' read -r n v u s <<<"$p"
		if [ "$n" = "$1" ]; then
			case "$2" in version) echo "$v" ;; url) echo "$u" ;; sha) echo "$s" ;; esac
			return
		fi
	done
	die "no pin for $1"
}

fetch() { # fetch <name> -> prints the verified tarball path
	local url sha file
	url="$(pin "$1" url)"; sha="$(pin "$1" sha)"
	file="$SRC_CACHE/$(basename "$url")"
	mkdir -p "$SRC_CACHE"
	if [ ! -f "$file" ] || [ "$(shasum -a 256 "$file" | cut -c1-64)" != "$sha" ]; then
		echo "[ffmpeg-lgpl] downloading $url" >&2
		curl -fsSL --retry 3 -o "$file.part" "$url"
		mv "$file.part" "$file"
	fi
	local got
	got="$(shasum -a 256 "$file" | cut -c1-64)"
	[ "$got" = "$sha" ] || { rm -f "$file"; die "sha256 mismatch for $url: expected $sha, got $got"; }
	echo "$file"
}

unpack() { # unpack <name> <dest-parent> -> prints the source dir
	local tarball dir
	tarball="$(fetch "$1")"
	dir="$2/$1"
	rm -rf "$dir"; mkdir -p "$dir"
	tar -xf "$tarball" -C "$dir" --strip-components 1
	echo "$dir"
}

done_mark() { [ -f "$1/.done-$2" ]; }
mark_done() { touch "$1/.done-$2"; }

if [ "$CLEAN" = 1 ]; then rm -rf "$WORK"; fi
mkdir -p "$TOOLS/bin" "$WORK/src" "$PREFIX/lib/pkgconfig" "$PREFIX/include"

# A clean environment: nothing from Homebrew or MacPorts may leak into the link.
export PATH="$TOOLS/bin:/usr/bin:/bin:/usr/sbin:/sbin"
unset CPATH C_INCLUDE_PATH CPLUS_INCLUDE_PATH LIBRARY_PATH PKG_CONFIG_PATH DYLD_LIBRARY_PATH CFLAGS CXXFLAGS LDFLAGS CPPFLAGS || true
export MACOSX_DEPLOYMENT_TARGET="$MIN_MACOS"

# --- host build tools ----------------------------------------------------------
build_tool() { # autotools-style host tool
	local name="$1"; shift
	done_mark "$TOOLS" "$name" && return 0
	log "tool: $name $(pin "$name" version)"
	local src
	src="$(unpack "$name" "$TOOLS/src")"
	(cd "$src" && ./configure --prefix="$TOOLS" "$@" >/dev/null && make -j"$JOBS" >/dev/null && make install >/dev/null)
	mark_done "$TOOLS" "$name"
}
build_tool pkgconf --disable-shared --with-pkg-config-dir=/nonexistent
ln -sf pkgconf "$TOOLS/bin/pkg-config"
build_tool m4 # macOS ships GNU m4 1.4.6; autoconf 2.72 needs >= 1.4.8
build_tool autoconf
build_tool automake
build_tool libtool --program-prefix=g
# g-prefixed so GNU libtool never shadows Apple's /usr/bin/libtool archiver.
ln -sf glibtoolize "$TOOLS/bin/libtoolize"
if [ "$ARCH" = x86_64 ]; then
	if ! done_mark "$TOOLS" nasm; then
		log "tool: nasm $(pin nasm version)"
		src="$(unpack nasm "$TOOLS/src")"
		(cd "$src" && ./configure --prefix="$TOOLS" >/dev/null && make -j"$JOBS" nasm ndisasm >/dev/null && cp nasm ndisasm "$TOOLS/bin/")
		mark_done "$TOOLS" nasm
	fi
fi

# --- target libraries (static) -----------------------------------------------------
export PKG_CONFIG="$TOOLS/bin/pkgconf"
export PKG_CONFIG_LIBDIR="$PREFIX/lib/pkgconfig" # replaces the default search path entirely
ARCHFLAGS="-arch $ARCH -mmacosx-version-min=$MIN_MACOS"
export CC="clang" CXX="clang++"
export CFLAGS="$ARCHFLAGS -O2 -I$PREFIX/include"
export CXXFLAGS="$ARCHFLAGS -O2 -I$PREFIX/include"
export LDFLAGS="$ARCHFLAGS -L$PREFIX/lib"
AUTOCONF_TARGET=(--host="$TRIPLE" --prefix="$PREFIX" --disable-shared --enable-static --with-pic)

build_lib() { # build_lib <name> <function>
	done_mark "$WORK" "$1" && return 0
	log "lib: $1 $(pin "$1" version) ($ARCH)"
	local src
	src="$(unpack "$1" "$WORK/src")"
	(cd "$src" && "$2")
	mark_done "$WORK" "$1"
}

b_brotli() {
	# Only the decoder, and only for freetype. Brotli builds with CMake; its
	# decoder is ten plain C files, so they are compiled directly.
	local f
	for f in c/common/*.c c/dec/*.c; do
		clang $CFLAGS -Ic/include -c "$f" -o "${f%.c}.o"
	done
	ar rcs "$PREFIX/lib/libbrotlicommon.a" c/common/*.o
	ar rcs "$PREFIX/lib/libbrotlidec.a" c/dec/*.o
	mkdir -p "$PREFIX/include/brotli"
	cp c/include/brotli/*.h "$PREFIX/include/brotli/"
	local v
	v="$(pin brotli version)"
	cat >"$PREFIX/lib/pkgconfig/libbrotlicommon.pc" <<-EOF
		prefix=$PREFIX
		Name: libbrotlicommon
		Description: Brotli common dictionary library
		Version: $v
		Libs: -L\${prefix}/lib -lbrotlicommon
		Cflags: -I\${prefix}/include
	EOF
	cat >"$PREFIX/lib/pkgconfig/libbrotlidec.pc" <<-EOF
		prefix=$PREFIX
		Name: libbrotlidec
		Description: Brotli decoder library
		Version: $v
		Requires.private: libbrotlicommon >= $v
		Libs: -L\${prefix}/lib -lbrotlidec
		Cflags: -I\${prefix}/include
	EOF
}
b_freetype() {
	./configure "${AUTOCONF_TARGET[@]}" --with-zlib=no --with-bzip2=no --with-png=no \
		--with-harfbuzz=no --with-brotli=yes --with-librsvg=no >/dev/null
	make -j"$JOBS" >/dev/null && make install >/dev/null
}
b_fribidi() {
	./configure "${AUTOCONF_TARGET[@]}" --disable-debug --disable-deprecated >/dev/null
	make -j"$JOBS" >/dev/null && make install >/dev/null
}
b_harfbuzz() {
	# HarfBuzz dropped autotools; its supported single-file ("amalgamated") build
	# needs only a C++ compiler, which keeps meson/ninja/python out of the chain.
	clang++ $CXXFLAGS -std=c++17 -fno-exceptions -fno-rtti -fvisibility-inlines-hidden \
		-DHAVE_FREETYPE=1 -DHAVE_PTHREAD=1 -I"$PREFIX/include/freetype2" \
		-c src/harfbuzz.cc -o harfbuzz.o
	ar rcs "$PREFIX/lib/libharfbuzz.a" harfbuzz.o
	mkdir -p "$PREFIX/include/harfbuzz"
	cp src/hb.h src/hb-*.h "$PREFIX/include/harfbuzz/"
	cat >"$PREFIX/lib/pkgconfig/harfbuzz.pc" <<-EOF
		prefix=$PREFIX
		libdir=\${prefix}/lib
		includedir=\${prefix}/include
		Name: harfbuzz
		Description: HarfBuzz text shaping library (amalgamated static build)
		Version: $(pin harfbuzz version)
		Requires.private: freetype2
		Libs: -L\${libdir} -lharfbuzz
		Libs.private: -lc++
		Cflags: -I\${includedir}/harfbuzz
	EOF
}
b_libass() {
	# CoreText is the font provider: system fonts without fontconfig.
	./configure "${AUTOCONF_TARGET[@]}" --disable-fontconfig --enable-coretext \
		--disable-libunibreak --disable-test --disable-compare --disable-profile --disable-fuzz >/dev/null
	make -j"$JOBS" >/dev/null && make install >/dev/null
}
b_zimg() {
	./autogen.sh >/dev/null 2>&1
	./configure "${AUTOCONF_TARGET[@]}" >/dev/null
	make -j"$JOBS" >/dev/null && make install >/dev/null
}
b_libvpx() {
	local asm=()
	[ "$ARCH" = x86_64 ] && asm=(--as=nasm)
	./configure --target="$VPX_TARGET" --prefix="$PREFIX" ${asm[@]+"${asm[@]}"} \
		--disable-shared --enable-static --enable-pic --enable-vp8 --enable-vp9 \
		--enable-vp9-highbitdepth --disable-examples --disable-tools --disable-docs \
		--disable-unit-tests --disable-install-bins >/dev/null
	make -j"$JOBS" >/dev/null && make install >/dev/null
}
b_libogg() {
	./configure "${AUTOCONF_TARGET[@]}" >/dev/null
	make -j"$JOBS" >/dev/null && make install >/dev/null
}
b_libvorbis() {
	# 1.3.7's configure passes -force_cpusubtype_ALL on Darwin, which Apple's
	# current toolchain rejects outright.
	sed -i '' 's/-force_cpusubtype_ALL//g' configure
	./configure "${AUTOCONF_TARGET[@]}" --with-ogg="$PREFIX" --disable-docs --disable-examples --disable-oggtest >/dev/null
	make -j"$JOBS" >/dev/null && make install >/dev/null
}

build_lib brotli b_brotli
build_lib freetype b_freetype
build_lib fribidi b_fribidi
build_lib harfbuzz b_harfbuzz
build_lib libass b_libass
build_lib zimg b_zimg
build_lib libvpx b_libvpx
build_lib libogg b_libogg
build_lib libvorbis b_libvorbis

# --- FFmpeg ----------------------------------------------------------------------
# --disable-autodetect: nothing is linked because it happened to be lying around
# on the build machine; every external is named below. The --prefix is never
# installed to -- it only has to be neutral, because the configure line is
# baked into the binary (and the fetch script's licence gate reads it).
FF_CONFIGURE=(
	--prefix=/opt/frameflow-ffmpeg
	--extra-version=frameflow-lgpl
	--arch="$FF_ARCH" --target-os=darwin
	--cc=clang --cxx=clang++
	--extra-cflags="$ARCHFLAGS"
	--extra-ldflags="$ARCHFLAGS"
	--extra-libs=-lc++
	--pkg-config=pkgconf --pkg-config-flags=--static
	--disable-shared --enable-static
	--disable-autodetect
	--disable-debug --disable-doc --disable-ffplay
	--enable-videotoolbox --enable-audiotoolbox
	--enable-zlib --enable-bzlib --enable-iconv --enable-securetransport
	--enable-libass --enable-libfreetype --enable-libfribidi --enable-libharfbuzz
	--enable-libzimg --enable-libvpx --enable-libvorbis
)
[ "$ARCH" != "$HOST_ARCH" ] && FF_CONFIGURE+=(--enable-cross-compile)
[ "$ARCH" = x86_64 ] && FF_CONFIGURE+=(--x86asmexe=nasm)

if ! done_mark "$WORK" ffmpeg; then
	log "ffmpeg $FFMPEG_VERSION ($ARCH)"
	src="$(unpack ffmpeg "$WORK/src")"
	(
		cd "$src"
		# FFmpeg reads only --extra-*flags; the library flags reach it via pkg-config.
		unset CFLAGS CXXFLAGS LDFLAGS
		./configure "${FF_CONFIGURE[@]}" >configure.out 2>&1 || { tail -40 ffbuild/config.log; die "ffmpeg configure failed"; }
		make -j"$JOBS" ffmpeg ffprobe >/dev/null
	)
	mark_done "$WORK" ffmpeg
fi
FFSRC="$WORK/src/ffmpeg"

# --- stage the result ---------------------------------------------------------------
log "staging into $OUT"
rm -rf "$OUT"; mkdir -p "$OUT/licenses"
cp "$FFSRC/ffmpeg" "$FFSRC/ffprobe" "$OUT/"
chmod 755 "$OUT/ffmpeg" "$OUT/ffprobe"
# Apple Silicon refuses to run unsigned code; strip/cp can leave the linker's
# ad-hoc signature stale. Release signing replaces this with the real identity.
codesign --force --sign - "$OUT/ffmpeg" "$OUT/ffprobe" >/dev/null 2>&1 || true

cp "$FFSRC/COPYING.LGPLv2.1" "$OUT/LICENSE.txt"
cp "$FFSRC/COPYING.LGPLv2.1" "$OUT/licenses/ffmpeg-$FFMPEG_VERSION-LGPL-2.1.txt"
cp "$WORK/src/brotli/LICENSE" "$OUT/licenses/brotli-$(pin brotli version)-MIT.txt"
cp "$WORK/src/freetype/docs/FTL.TXT" "$OUT/licenses/freetype-$(pin freetype version)-FTL.txt"
cp "$WORK/src/fribidi/COPYING" "$OUT/licenses/fribidi-$(pin fribidi version)-LGPL-2.1.txt"
cp "$WORK/src/harfbuzz/COPYING" "$OUT/licenses/harfbuzz-$(pin harfbuzz version)-MIT.txt"
cp "$WORK/src/libass/COPYING" "$OUT/licenses/libass-$(pin libass version)-ISC.txt"
cp "$WORK/src/zimg/COPYING" "$OUT/licenses/zimg-$(pin zimg version)-WTFPL.txt"
cp "$WORK/src/libvpx/LICENSE" "$OUT/licenses/libvpx-$(pin libvpx version)-BSD-3-Clause.txt"
cp "$WORK/src/libvpx/PATENTS" "$OUT/licenses/libvpx-$(pin libvpx version)-PATENTS.txt"
cp "$WORK/src/libogg/COPYING" "$OUT/licenses/libogg-$(pin libogg version)-BSD-3-Clause.txt"
cp "$WORK/src/libvorbis/COPYING" "$OUT/licenses/libvorbis-$(pin libvorbis version)-BSD-3-Clause.txt"

{
	echo "Built by scripts/build-ffmpeg-lgpl.sh for $ARCH (macOS >= $MIN_MACOS)"
	echo "Corresponding source: the tarballs below, unmodified except libvorbis's"
	echo "configure (-force_cpusubtype_ALL removed), plus this build script."
	echo
	for p in "${PINS[@]}"; do
		IFS='|' read -r n v u s <<<"$p"
		case "$n" in m4|pkgconf|autoconf|automake|libtool|nasm) continue ;; esac
		printf '%s %s\n  %s\n  sha256 %s\n' "$n" "$v" "$u" "$s"
	done
	echo
	echo "ffmpeg configure:"
	printf '%q ' "${FF_CONFIGURE[@]}"; echo
} >"$OUT/SOURCES.txt"

# --- self-check, where this machine can run the result --------------------------------
if [ "$ARCH" = "$HOST_ARCH" ] || arch -x86_64 /usr/bin/true 2>/dev/null; then
	run=("$OUT/ffmpeg"); [ "$ARCH" != "$HOST_ARCH" ] && run=(arch "-$ARCH" "$OUT/ffmpeg")
	cfg="$("${run[@]}" -hide_banner -buildconf 2>&1)"
	lic="$("${run[@]}" -hide_banner -L 2>&1)"
	enc="$("${run[@]}" -hide_banner -encoders 2>&1)"
	for bad in --enable-gpl --enable-nonfree --enable-version3 libx264 libx265; do
		if grep -q -- "$bad" <<<"$cfg"; then die "built binary has $bad in its configuration"; fi
	done
	for need in h264_videotoolbox hevc_videotoolbox prores_videotoolbox libvpx-vp9 libvorbis; do
		grep -q " $need " <<<"$enc" || die "built binary lacks the $need encoder"
	done
	grep -q "GNU Lesser General Public" <<<"$lic" || die "built binary does not report the LGPL"
	log "self-check passed: LGPL, VideoToolbox encoders present, no x264/x265"
fi
log "done: $OUT"
