import { app, type NativeImage } from 'electron'
import fs from 'fs'
import { renderMotionClip, type MotionJob } from '../index'

/**
 * A minimal Electron main that renders motion jobs and exits.
 *
 * vitest runs in Node and cannot host a BrowserWindow, so the motion test
 * bundles THIS file (with the real capture and encode modules inside it) and
 * spawns the real Electron binary on it. Nothing here is a stand-in: it is the
 * exact `renderMotionClip` the export calls.
 *
 *   electron render-harness.cjs [--stale-captures] <jobs.json>
 *
 * `--stale-captures` makes the race a busy machine loses now and then happen on
 * every frame: the first capture after each seek returns the picture before it.
 *
 * Prints one `FRAMEFLOW_RESULT {json}` line on success.
 */
if (process.argv.includes('--stale-captures')) {
	app.on('browser-window-created', (_event, win) => {
		const contents = win.webContents
		const capture = contents.capturePage.bind(contents)
		const run = contents.executeJavaScript.bind(contents)
		let seeked = false
		let last: NativeImage | null = null
		contents.executeJavaScript = (...args) => {
			seeked = true
			return run(...args)
		}
		contents.capturePage = async (...args) => {
			const stale = seeked ? last : null
			seeked = false
			return stale ?? (last = await capture(...args))
		}
	})
}

const jobsFile = process.argv[process.argv.length - 1]

app.dock?.hide()
app.on('window-all-closed', () => { /* stay alive between jobs */ })

app.whenReady().then(async () => {
	const jobs = JSON.parse(fs.readFileSync(jobsFile, 'utf8')) as MotionJob[]
	const timings: number[] = []
	for (const job of jobs) {
		const started = Date.now()
		await renderMotionClip(job)
		timings.push(Date.now() - started)
	}
	process.stdout.write(`FRAMEFLOW_RESULT ${JSON.stringify({ timings })}\n`)
	app.exit(0)
}).catch((error) => {
	process.stderr.write(`FRAMEFLOW_ERROR ${error?.stack || error}\n`)
	app.exit(1)
})
