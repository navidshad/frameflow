import { app, type NativeImage } from 'electron'
import fs from 'fs'
import { ensureMotionJobs, motionConcurrency, renderMotionClip, type MotionJob } from '../index'

/**
 * A minimal Electron main that renders motion jobs and exits.
 *
 * vitest runs in Node and cannot host a BrowserWindow, so the motion test
 * bundles THIS file (with the real capture and encode modules inside it) and
 * spawns the real Electron binary on it. Nothing here is a stand-in: it is the
 * exact `renderMotionClip` the export calls.
 *
 *   electron render-harness.cjs [--stale-captures] [--together] <jobs.json>
 *
 * `--stale-captures` makes the race a busy machine loses now and then happen on
 * every frame: the first capture after each seek returns the picture before it.
 *
 * `--together` renders the jobs as an export does, several windows at once, and
 * makes the first ones set themselves up in lockstep: each has read its
 * devicePixelRatio before any of them changes its zoom. `lockstep` in the
 * result is how many did, so a test can tell if this ever stops happening.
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

const together = process.argv.includes('--together')
let windowsTogether = 0
let lockstep = 0
if (together) {
	const held: (() => void)[] = []
	app.on('browser-window-created', (_event, win) => {
		const contents = win.webContents
		const run = contents.executeJavaScript.bind(contents)
		let first = true
		contents.executeJavaScript = async (code, ...rest) => {
			const result = await run(code, ...rest)
			if (first && code.includes('devicePixelRatio')) {
				first = false
				// Only the first batch: a later window opens while others capture.
				if (lockstep < windowsTogether) {
					lockstep++
					const released = new Promise<void>((release) => held.push(release))
					if (lockstep === windowsTogether) for (const release of held) release()
					await released
				}
			}
			return result
		}
	})
}

const jobsFile = process.argv[process.argv.length - 1]

app.dock?.hide()
app.on('window-all-closed', () => { /* stay alive between jobs */ })

app.whenReady().then(async () => {
	const jobs = JSON.parse(fs.readFileSync(jobsFile, 'utf8')) as MotionJob[]
	const timings: number[] = []
	if (together) {
		windowsTogether = Math.min(jobs.length, motionConcurrency(jobs))
		await ensureMotionJobs(jobs)
	} else {
		for (const job of jobs) {
			const started = Date.now()
			await renderMotionClip(job)
			timings.push(Date.now() - started)
		}
	}
	process.stdout.write(`FRAMEFLOW_RESULT ${JSON.stringify({ timings, lockstep })}\n`)
	app.exit(0)
}).catch((error) => {
	process.stderr.write(`FRAMEFLOW_ERROR ${error?.stack || error}\n`)
	app.exit(1)
})
