// afterPack hook for the Mac App Store build (electron-builder.mas.yml).
//
// Runs once the app is assembled and before it is signed. It fails the build unless
// the FFmpeg in the bundle is exactly the LGPL build in vendor/ffmpeg-lgpl and no
// yt-dlp binary came along. Both have gone wrong silently before: a config that
// `extends` the base file merged the base's GPL vendor/ffmpeg into the same
// Resources/ffmpeg path, which left a mixed binary codesign rejected after twenty
// minutes of signing everything else.
const { createHash } = require('node:crypto')
const { createReadStream, existsSync, readFileSync, readdirSync, statSync } = require('node:fs')
const path = require('node:path')

const sha256 = (file) =>
	new Promise((resolve, reject) => {
		const hash = createHash('sha256')
		createReadStream(file)
			.on('data', (chunk) => hash.update(chunk))
			.on('error', reject)
			.on('end', () => resolve(hash.digest('hex')))
	})

function* walk(dir) {
	for (const entry of readdirSync(dir, { withFileTypes: true })) {
		const full = path.join(dir, entry.name)
		if (entry.isDirectory()) yield* walk(full)
		else yield full
	}
}

exports.default = async function checkMasBundle(context) {
	if (context.electronPlatformName !== 'mas') return
	const app = path.join(context.appOutDir, `${context.packager.appInfo.productFilename}.app`)
	const bundled = path.join(app, 'Contents/Resources/ffmpeg')
	const vendor = path.join(context.packager.projectDir, 'vendor/ffmpeg-lgpl')
	const problems = []

	for (const name of ['ffmpeg', 'ffprobe', 'LICENSE.txt']) {
		const inApp = path.join(bundled, name)
		const source = path.join(vendor, name)
		if (!existsSync(inApp)) problems.push(`${name} is missing from the bundle`)
		else if (!existsSync(source)) problems.push(`vendor/ffmpeg-lgpl/${name} is missing: run FRAMEFLOW_FFMPEG_VARIANT=lgpl node scripts/fetch-ffmpeg.mjs`)
		else if (statSync(inApp).size !== statSync(source).size || (await sha256(inApp)) !== (await sha256(source)))
			problems.push(`${name} in the bundle is not vendor/ffmpeg-lgpl/${name} (a second extraResources entry writing to Resources/ffmpeg?)`)
	}

	// Info.plist is built from the `mac:` block, not `mas:`; values set only under mas:
	// silently never arrive (it happened to both of these).
	const plist = readFileSync(path.join(app, 'Contents/Info.plist'), 'utf8')
	const plistValue = (key) => {
		const m = plist.match(new RegExp(`<key>${key}</key>\\s*(?:<string>([^<]*)</string>|<(true|false)\\s*/>)`))
		return m ? (m[1] ?? m[2]) : undefined
	}
	if (plistValue('LSApplicationCategoryType') !== 'public.app-category.video')
		problems.push(`Info.plist LSApplicationCategoryType is ${plistValue('LSApplicationCategoryType')}, expected public.app-category.video (set it under mac:)`)
	if (plistValue('ITSAppUsesNonExemptEncryption') !== 'false')
		problems.push('Info.plist lacks ITSAppUsesNonExemptEncryption = false (set it under mac.extendInfo)')

	for (const file of walk(app)) {
		if (/yt-?dlp/i.test(path.basename(file))) problems.push(`yt-dlp binary in the bundle: ${path.relative(app, file)}`)
	}

	if (problems.length) throw new Error(`Mac App Store bundle check failed:\n  - ${problems.join('\n  - ')}`)
	console.log('  • MAS bundle check  ffmpeg, ffprobe and licence match vendor/ffmpeg-lgpl; no yt-dlp; Info.plist category + encryption key set')
}
