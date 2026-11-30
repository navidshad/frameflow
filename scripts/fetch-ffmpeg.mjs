#!/usr/bin/env node
/**
 * Fetches the pinned FFmpeg/FFprobe binaries into vendor/ffmpeg/ and refuses to
 * install any build that is not redistributable.
 *
 * Why this replaced ffmpeg-static / ffprobe-static
 * ------------------------------------------------
 * ffmpeg-static resolved a DIFFERENT upstream per platform and never told you
 * which. Its darwin-arm64 binary was built `--enable-gpl --enable-nonfree`, and
 * a --enable-nonfree build cannot be redistributed AT ALL -- so every macOS
 * Apple Silicon installer this project could have shipped would have been
 * illegal to distribute. The other three platforms happened to be clean. Nothing
 * in the toolchain would ever have told us; it took disassembling the binaries.
 *
 * ffmpeg-static is also unmaintained: npm 5.3.0 is the newest release and it
 * pins FFmpeg 6.1.1, two years and several CVEs behind.
 *
 * The rule this file enforces
 * ---------------------------
 * Licensing varies by platform WITHIN a single builder -- martin-riedl's macOS
 * builds are clean GPL while its Linux builds set --enable-nonfree. So a binary
 * is never trusted because of where it came from. Every binary is checked, on
 * every install, by reading the configure line FFmpeg embeds in its own
 * executable: `--enable-gpl` must be present, `--enable-nonfree` must not be.
 * A failure is fatal, not a warning. That check is the whole point of the file.
 *
 * The check reads bytes rather than running `ffmpeg -version`, because CI
 * cross-builds: the macOS x64 leg runs on an arm64 runner, and no leg can
 * execute another platform's binary.
 *
 * Modes
 * -----
 *   node scripts/fetch-ffmpeg.mjs                 install for the current target
 *   node scripts/fetch-ffmpeg.mjs --verify-only   re-check what is installed (CI gate)
 *   node scripts/fetch-ffmpeg.mjs --print-hashes  download + print sha256, for bumping
 *
 * Variants
 * --------
 * The default is the GPL build above, in vendor/ffmpeg, for the DMG.
 *
 * FRAMEFLOW_FFMPEG_VARIANT=lgpl (or npm_config_frameflow_edition=mas) selects
 * the Mac App Store build instead: scripts/ffmpeg-manifest.lgpl.json, installed
 * to vendor/ffmpeg-lgpl so the GPL install is never touched. The App Store's
 * terms conflict with the GPL, and nobody publishes a checksummed LGPL macOS
 * FFmpeg, so that variant is BUILT from pinned official tarballs by
 * scripts/build-ffmpeg-lgpl.sh (~5-10 min, macOS only) rather than downloaded.
 * Its licence gate is this one inverted: --enable-gpl, --enable-nonfree and
 * --enable-version3 are forbidden, and the binary must call itself LGPL 2.1.
 *
 * Target selection honours npm_config_platform / npm_config_arch, which is how
 * the release workflow cross-builds macOS x64 on an arm64 runner. Getting this
 * wrong ships an arm64 ffmpeg inside an x64 app, which fails only at runtime on
 * a user's machine.
 */
import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import zlib from 'node:zlib'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const VARIANT =
	process.env.FRAMEFLOW_FFMPEG_VARIANT === 'lgpl' || process.env.npm_config_frameflow_edition === 'mas'
		? 'lgpl'
		: 'gpl'
const IS_LGPL = VARIANT === 'lgpl'
const MANIFEST = JSON.parse(
	fs.readFileSync(path.join(ROOT, 'scripts', IS_LGPL ? 'ffmpeg-manifest.lgpl.json' : 'ffmpeg-manifest.json'), 'utf8')
)
const VENDOR = path.join(ROOT, IS_LGPL ? MANIFEST.outDir : path.join('vendor', 'ffmpeg'))
const CACHE = path.join(ROOT, 'vendor', '.cache')
const GPL_TEXT = path.join(ROOT, 'build', 'licenses', 'GPL-3.0.txt')
/** Where the configure line is found. A GPL build always has --enable-gpl; an LGPL one never does. */
const CONFIGURE_NEEDLE = MANIFEST.configureNeedle || '--enable-gpl'
const VENDOR_REL = path.relative(ROOT, VENDOR)

const argv = process.argv.slice(2)
const VERIFY_ONLY = argv.includes('--verify-only')
const PRINT_HASHES = argv.includes('--print-hashes')

const log = (msg) => console.log(`[ffmpeg] ${msg}`)
const die = (msg) => {
	console.error(`\n[ffmpeg] ERROR: ${msg}\n`)
	process.exit(1)
}

/**
 * npm_config_* is set by npm when a consumer requests a specific target; it is
 * what makes `npm_config_arch=x64 npm ci` on an arm64 runner honest.
 */
function resolveTarget() {
	const platform = process.env.npm_config_platform || process.platform
	const arch = process.env.npm_config_arch || process.arch
	const key = `${platform}-${arch}`
	if (!MANIFEST.targets[key]) {
		die(
			`no pinned FFmpeg build for ${key}.\n` +
				`Supported: ${Object.keys(MANIFEST.targets).join(', ')}.\n` +
				`Add one to scripts/ffmpeg-manifest.json -- and verify its licence before you do.`
		)
	}
	return key
}

// --- licence gate ----------------------------------------------------------

/**
 * Pulls the configure line out of an FFmpeg binary.
 *
 * FFmpeg stores it as one NUL-terminated C string, so we find `--enable-gpl`
 * and expand to the string boundaries. Scanned in overlapping chunks to keep a
 * 160MB ffmpeg.exe off the heap; the overlap is far larger than any real
 * configure line, so the string can never straddle a chunk edge undetected.
 */
function readConfigureLine(binaryPath) {
	const line = readCString(binaryPath, CONFIGURE_NEEDLE)
	// Some builds embed the line as "%sconfiguration: --prefix=..."
	// inside one string; keep only the flags.
	return line === null ? null : line.replace(/^.*?configuration:\s*/, '')
}

/** The NUL-terminated C string in a binary that contains `needle`, or null. */
function readCString(binaryPath, needle) {
	const CHUNK = 8 * 1024 * 1024
	const OVERLAP = 64 * 1024
	const NEEDLE = Buffer.from(needle)
	const fd = fs.openSync(binaryPath, 'r')
	try {
		const size = fs.fstatSync(fd).size
		const buf = Buffer.alloc(Math.min(CHUNK, size))
		// Always advance at least a byte. A file shorter than OVERLAP -- a stub,
		// a truncated download, a text file where a binary should be -- would
		// otherwise drive `pos` negative and throw out of readSync instead of
		// returning null for the caller to report properly.
		const step = Math.max(1, buf.length - OVERLAP)
		let pos = 0
		while (pos < size) {
			const read = fs.readSync(fd, buf, 0, Math.min(buf.length, size - pos), pos)
			if (read <= 0) break
			const slice = buf.subarray(0, read)
			const hit = slice.indexOf(NEEDLE)
			if (hit !== -1) {
				let start = hit
				while (start > 0 && slice[start - 1] !== 0x00) start--
				let end = hit
				while (end < read && slice[end] !== 0x00) end++
				return slice.subarray(start, end).toString('latin1')
			}
			if (pos + read >= size) break
			pos += step
		}
	} finally {
		fs.closeSync(fd)
	}
	return null
}

/**
 * THROWS on anything that is not redistributable -- it must not call die(),
 * because die() is process.exit() and try/catch cannot catch that. The install
 * path deliberately catches this to re-fetch a binary that has been swapped
 * under us; --verify-only lets it reach main().catch and become exit 1. An
 * earlier version exited here, which silently dead-ended that recovery.
 *
 * Never downgrade this to a warning: a warning in a postinstall is a warning
 * nobody reads, and the failure mode is shipping a binary we may not ship.
 */
function assertRedistributable(binaryPath) {
	const name = path.basename(binaryPath)
	const cfg = readConfigureLine(binaryPath)
	if (!cfg) {
		throw new Error(`${name}: no FFmpeg configure line found. Not an FFmpeg build, or it is corrupt.`)
	}
	for (const flag of MANIFEST.forbiddenFlags) {
		if (cfg.includes(flag)) {
			throw new Error(
				`${name} is built with ${flag} and CANNOT BE REDISTRIBUTED.\n` +
					`Pin a different build in scripts/ffmpeg-manifest.json.\n` +
					`configure: ${cfg.slice(0, 400)}...`
			)
		}
	}
	for (const flag of MANIFEST.requiredFlags) {
		if (!cfg.includes(flag)) {
			const why = MANIFEST.requiredFlagsWhy || 'the encoders this app needs would be absent.'
			throw new Error(`${name} is missing ${flag}; ${why}`)
		}
	}
	// libavutil embeds its licence as a string (FFMPEG_LICENSE): the build's own
	// statement of what it is, independent of how the configure line is spelled.
	for (const needle of MANIFEST.requiredStrings || []) {
		if (readCString(binaryPath, needle) === null) {
			throw new Error(`${name} does not describe itself as "${needle}"; it is not the ${MANIFEST.license} build.`)
		}
	}
	return cfg
}

// --- fetch -----------------------------------------------------------------

const sha256 = (file) => {
	const h = createHash('sha256')
	h.update(fs.readFileSync(file))
	return h.digest('hex')
}

async function download(url, dest) {
	const res = await fetch(url, { redirect: 'follow' })
	if (!res.ok) die(`download failed (HTTP ${res.status}): ${url}`)
	fs.writeFileSync(dest, Buffer.from(await res.arrayBuffer()))
}

/**
 * Reads one member out of a zip, using only node builtins.
 *
 * Not `tar -xf`, even though bsdtar reads zip quite happily. bsdtar is what
 * macOS and Windows 10+ ship, but Linux ships GNU tar, which does not read zip
 * at all -- it fails with "This does not look like a tar archive". That only
 * shows up when a Linux host fetches a macOS or Windows target, which the
 * release matrix never does (each leg builds on its own OS) but the
 * all-targets licence check does, on every run. `unzip` would fix Linux and
 * break Windows, which has no such command. Sixty lines of zip reader is the
 * price of one extractor that behaves the same everywhere.
 *
 * Only what these archives actually use: stored and deflate, no zip64. Reads
 * by offset rather than slurping the file, because ffmpeg.exe arrives inside a
 * 161MB archive.
 */
function readZipMember(archive, member) {
	const fd = fs.openSync(archive, 'r')
	try {
		const size = fs.fstatSync(fd).size

		// End-of-central-directory record, last in the file after an optional
		// comment of up to 64KB.
		const tailLen = Math.min(size, 66 * 1024)
		const tail = Buffer.alloc(tailLen)
		fs.readSync(fd, tail, 0, tailLen, size - tailLen)
		let eocd = -1
		for (let i = tail.length - 22; i >= 0; i--) {
			if (tail.readUInt32LE(i) === 0x06054b50) {
				eocd = i
				break
			}
		}
		if (eocd === -1) throw new Error(`${path.basename(archive)}: not a zip archive`)

		const cdSize = tail.readUInt32LE(eocd + 12)
		const cdOffset = tail.readUInt32LE(eocd + 16)
		if (cdOffset === 0xffffffff || cdSize === 0xffffffff) {
			throw new Error(`${path.basename(archive)}: zip64 archives are not supported`)
		}
		const cd = Buffer.alloc(cdSize)
		fs.readSync(fd, cd, 0, cdSize, cdOffset)

		let p = 0
		while (p + 46 <= cd.length && cd.readUInt32LE(p) === 0x02014b50) {
			const method = cd.readUInt16LE(p + 10)
			const compSize = cd.readUInt32LE(p + 20)
			const nameLen = cd.readUInt16LE(p + 28)
			const extraLen = cd.readUInt16LE(p + 30)
			const commentLen = cd.readUInt16LE(p + 32)
			const localOffset = cd.readUInt32LE(p + 42)
			const name = cd.subarray(p + 46, p + 46 + nameLen).toString('utf8')

			if (name === member) {
				// The local header repeats the name and extra fields, and its extra
				// length may differ from the central directory's -- so the data
				// offset has to come from the local header, not this one.
				const lh = Buffer.alloc(30)
				fs.readSync(fd, lh, 0, 30, localOffset)
				if (lh.readUInt32LE(0) !== 0x04034b50) {
					throw new Error(`${path.basename(archive)}: corrupt local header for ${member}`)
				}
				const dataOffset = localOffset + 30 + lh.readUInt16LE(26) + lh.readUInt16LE(28)
				const raw = Buffer.alloc(compSize)
				fs.readSync(fd, raw, 0, compSize, dataOffset)
				if (method === 0) return raw
				if (method === 8) return zlib.inflateRawSync(raw)
				throw new Error(`${path.basename(archive)}: unsupported compression method ${method}`)
			}
			p += 46 + nameLen + extraLen + commentLen
		}
		return null
	} finally {
		fs.closeSync(fd)
	}
}

/**
 * Pulls one member out of an archive and drops it at `dest`, executable.
 * zip is handled in-process (see above); tar.xz goes through `tar`, which is
 * only ever the Linux target, where GNU tar handles .xz natively.
 */
function extractMember(archive, member, dest) {
	fs.mkdirSync(path.dirname(dest), { recursive: true })

	if (archive.endsWith('.zip')) {
		const buf = readZipMember(archive, member)
		if (!buf) die(`${member} not found inside ${path.basename(archive)}`)
		fs.writeFileSync(dest, buf)
		fs.chmodSync(dest, 0o755)
		return
	}

	const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ffmpeg-extract-'))
	try {
		const r = spawnSync('tar', ['-xf', archive, '-C', tmp, member], { encoding: 'utf8' })
		if (r.status !== 0) die(`extracting ${member} failed: ${r.stderr || r.stdout}`)
		const from = path.join(tmp, member)
		if (!fs.existsSync(from)) die(`${member} not found inside ${path.basename(archive)}`)
		fs.copyFileSync(from, dest)
		fs.chmodSync(dest, 0o755)
	} finally {
		fs.rmSync(tmp, { recursive: true, force: true })
	}
}

function installedTarget() {
	const f = path.join(VENDOR, '.target')
	return fs.existsSync(f) ? fs.readFileSync(f, 'utf8').trim() : null
}

function expectedBinaries(target) {
	const spec = MANIFEST.targets[target]
	return spec.binaries || spec.archives.flatMap((a) => Object.keys(a.members))
}

/**
 * The LGPL variant's install: build from source (or reuse a finished build of
 * the same version), then copy into VENDOR. Returns the provenance lines for
 * the sources it was built from.
 */
function buildFromSource(target, spec) {
	if (process.platform !== 'darwin') {
		die(`the ${MANIFEST.license} build of ${target} is compiled from source and needs a macOS host.`)
	}
	const stage = path.join(CACHE, 'ffmpeg-lgpl-build', spec.build.arch)
	const sourcesFile = path.join(stage, 'SOURCES.txt')
	const staged = () =>
		spec.binaries.every((b) => fs.existsSync(path.join(stage, b))) &&
		fs.existsSync(sourcesFile) &&
		fs.readFileSync(sourcesFile, 'utf8').includes(`\nffmpeg ${MANIFEST.ffmpegVersion}\n`)

	if (staged()) {
		log(`reusing the finished build in ${path.relative(ROOT, stage)}`)
	} else {
		log(`building FFmpeg ${MANIFEST.ffmpegVersion} (${MANIFEST.license}) for ${target} from source -- this takes several minutes`)
		const r = spawnSync('bash', [path.join(ROOT, spec.build.script), '--arch', spec.build.arch, '--out', stage], {
			stdio: 'inherit'
		})
		if (r.status !== 0) die(`${spec.build.script} failed (exit ${r.status ?? r.signal}).`)
		if (!staged()) die(`${spec.build.script} finished but ${path.relative(ROOT, stage)} does not hold FFmpeg ${MANIFEST.ffmpegVersion}.`)
	}

	fs.rmSync(VENDOR, { recursive: true, force: true })
	fs.mkdirSync(VENDOR, { recursive: true })
	for (const b of spec.binaries) {
		fs.copyFileSync(path.join(stage, b), path.join(VENDOR, b))
		fs.chmodSync(path.join(VENDOR, b), 0o755)
	}
	// LGPL compliance: FFmpeg's own LGPL-2.1 text, plus every bundled library's
	// licence, travel with the binaries they cover.
	if (!fs.existsSync(path.join(stage, 'LICENSE.txt'))) die('the build did not stage the LGPL text (LICENSE.txt).')
	fs.copyFileSync(path.join(stage, 'LICENSE.txt'), path.join(VENDOR, 'LICENSE.txt'))
	fs.cpSync(path.join(stage, 'licenses'), path.join(VENDOR, 'licenses'), { recursive: true })
	return fs.readFileSync(sourcesFile, 'utf8').trimEnd().split('\n')
}

async function main() {
	const target = resolveTarget()
	const spec = MANIFEST.targets[target]
	const stamp = `${target}@${MANIFEST.ffmpegVersion}${IS_LGPL ? '+lgpl' : ''}`

	if (PRINT_HASHES && spec.build) {
		log(`the ${MANIFEST.license} build is compiled from source; its pinned hashes live in ${spec.build.script}.`)
		return
	}
	if (PRINT_HASHES) {
		fs.mkdirSync(CACHE, { recursive: true })
		for (const a of spec.archives) {
			const tmp = path.join(CACHE, path.basename(new URL(a.url).pathname))
			if (!fs.existsSync(tmp)) await download(a.url, tmp)
			console.log(`${sha256(tmp)}  ${a.url}`)
		}
		return
	}

	const present = expectedBinaries(target).every((b) => fs.existsSync(path.join(VENDOR, b)))

	if (VERIFY_ONLY) {
		if (!present) {
			die(`nothing installed in ${VENDOR_REL}. Run: ${IS_LGPL ? 'FRAMEFLOW_FFMPEG_VARIANT=lgpl ' : ''}node scripts/fetch-ffmpeg.mjs`)
		}
		if (installedTarget() !== stamp) die(`installed ${installedTarget()}, expected ${stamp}`)
		for (const b of expectedBinaries(target)) assertRedistributable(path.join(VENDOR, b))
		log(`verified ${stamp}: ${MANIFEST.license}, no forbidden flags`)
		return
	}

	// Re-verify rather than trusting the stamp: the binaries may have been
	// swapped under us, and this check is cheap next to a 160MB download.
	if (present && installedTarget() === stamp) {
		try {
			for (const b of expectedBinaries(target)) assertRedistributable(path.join(VENDOR, b))
			log(`${stamp} already installed and verified.`)
			return
		} catch {
			log('installed binaries failed verification; refetching.')
		}
	}

	fs.mkdirSync(VENDOR, { recursive: true })
	fs.mkdirSync(CACHE, { recursive: true })
	log(`installing FFmpeg ${MANIFEST.ffmpegVersion} for ${target} (${spec.builder})`)

	const provenance = [
		`FFmpeg ${MANIFEST.ffmpegVersion} (${MANIFEST.license})`,
		`target:  ${target}`,
		`builder: ${spec.builder} <${spec.builderUrl}>`,
		`source:  ${MANIFEST.sourceUrl}`,
		''
	]

	if (spec.build) provenance.push(...buildFromSource(target, spec))

	for (const a of spec.archives || []) {
		const cached = path.join(CACHE, `${a.sha256.slice(0, 16)}-${path.basename(new URL(a.url).pathname)}`)
		if (!fs.existsSync(cached) || sha256(cached) !== a.sha256) {
			log(`downloading ${path.basename(new URL(a.url).pathname)}`)
			await download(a.url, cached)
		}
		const got = sha256(cached)
		if (got !== a.sha256) {
			fs.rmSync(cached, { force: true })
			die(`checksum mismatch for ${a.url}\n  expected ${a.sha256}\n  got      ${got}`)
		}
		provenance.push(`archive: ${a.url}`, `sha256:  ${a.sha256}`)
		for (const [outName, member] of Object.entries(a.members)) {
			extractMember(cached, member, path.join(VENDOR, outName))
		}
	}

	for (const b of expectedBinaries(target)) {
		const cfg = assertRedistributable(path.join(VENDOR, b))
		provenance.push('', `${b} configure:`, cfg)
	}

	// GPL compliance: the licence text travels with the binary it covers.
	// (The LGPL build already copied its own LGPL-2.1 text in buildFromSource.)
	if (!IS_LGPL) {
		if (fs.existsSync(GPL_TEXT)) {
			fs.copyFileSync(GPL_TEXT, path.join(VENDOR, 'LICENSE.txt'))
		} else {
			die(`missing ${path.relative(ROOT, GPL_TEXT)} -- the GPL text must ship alongside the binaries.`)
		}
	}

	fs.writeFileSync(path.join(VENDOR, 'PROVENANCE.txt'), provenance.join('\n') + '\n')
	fs.writeFileSync(path.join(VENDOR, '.target'), stamp + '\n')
	log(`installed and verified ${stamp} (${MANIFEST.license}) in ${VENDOR_REL}`)
}

main().catch((err) => die(process.env.DEBUG ? err?.stack || String(err) : err?.message || String(err)))
