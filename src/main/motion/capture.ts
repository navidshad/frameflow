import { BrowserWindow, session, type Session } from 'electron'
import { MOTION_CSP, type MotionFrameState } from '@shared/motion'
import { type CaptureLayout, captureLayout, contentPixels, nextStamp, readStamp, stampCode, STAMP_BITS, STAMP_CELL } from './stamp'

/**
 * Draws a motion page frame by frame in a hidden window and hands back pixels.
 *
 * ## Why a hidden window and not an offscreen one
 *
 * Measured on Electron 44 rather than assumed. An OFFSCREEN (`offscreen: true`)
 * window rasterises at 1× but `capturePage()` returns that raster bilinearly
 * UPSCALED to the display's scale factor — a 1-px hairline came back as
 * 58,221,221,58 — and its `paint` event, which does carry the true 1× raster,
 * delivered a stale frame on 12–17% of seeks however the handshake was
 * arranged. `deviceScaleFactor` on the offscreen options is ignored.
 *
 * A normal window that is never shown, with `zoomFactor = 1 / devicePixelRatio`
 * and its content size divided by the same, lays the page out at exactly the
 * sequence's W×H CSS pixels AND rasterises it at exactly W×H device pixels:
 * the same hairline comes back as a single 255. Transparency survives
 * (premultiplied — see `unpremultiplyBgra`).
 *
 * ## How a frame is known to be the one asked for
 *
 * `capturePage` copies whatever the compositor last presented, and nothing
 * orders that copy after the page's newest frame. `__seek` waits for two
 * animation frames, but those are main-thread events: the frame still has to
 * be committed, activated and submitted, in other threads and processes. When
 * one of them is held up (a busy machine), the copy wins the race and returns
 * the PREVIOUS picture — a repeated frame in the export.
 *
 * So each seek also writes its own number, as black and white cells, into a
 * strip below the page. The page sits in a same-process iframe of exactly W×H
 * (its viewport is untouched) and the strip in the document around it. One task
 * changes both, they share one compositor and so one frame: a capture that
 * shows the number shows that seek's page. A capture that shows any other
 * number is taken again. The strip is cut off before anyone sees the pixels.
 *
 * ## Lockdown
 *
 * The page is untrusted (an agent may have written it): sandboxed renderer, no
 * Node, context isolation, no preload, its own in-memory session that cancels
 * every request that is not the page's own data: URL, no navigation, no new
 * windows, no permissions. The page's CSP says the same thing a second time.
 */

const PARTITION = 'frameflow-motion-capture'
let lockedSession: Session | null = null

function captureSession(): Session {
	if (lockedSession) return lockedSession
	const s = session.fromPartition(PARTITION, { cache: false })
	s.webRequest.onBeforeRequest((details, callback) => {
		callback({ cancel: !details.url.startsWith('data:') })
	})
	s.setPermissionRequestHandler((_wc, _permission, callback) => callback(false))
	s.setPermissionCheckHandler(() => false)
	lockedSession = s
	return s
}

export interface MotionCapture {
	/** Draw one instant and return it as premultiplied BGRA, width × height × 4. */
	frame(state: MotionFrameState): Promise<Buffer>
	/** Errors the page logged or threw so far (uncaught exceptions, console.error). */
	errors(): string[]
	/** What the page passed to `frameflow.define`, as it reported it. */
	reportedDefinition(): Promise<unknown>
	close(): void
}

/**
 * The document around the page: the page's frame, and the strip under it.
 * Deliberately not `sandbox`ed — that can move the frame to its own process and
 * compositor, and then the strip would prove nothing. The window itself is the
 * sandbox (see Lockdown). That also puts the shell within the page's reach, so it
 * carries the page's own CSP: without one, `parent.eval` runs what the page may not.
 */
function shellHtml(width: number, height: number): string {
	const { stampColumns, stampTop } = captureLayout({ width, height }, 1)
	return '<!doctype html><meta charset="utf-8">' +
		`<meta http-equiv="Content-Security-Policy" content="${MOTION_CSP}"><style>` +
		'html,body{margin:0;background:transparent;overflow:hidden}' +
		`iframe{position:absolute;left:0;top:0;width:${width}px;height:${height}px;border:0}` +
		`b{position:absolute;width:${STAMP_CELL}px;height:${STAMP_CELL}px}` +
		'</style><iframe id="page"></iframe><script>' +
		`var cells=[];for(var i=0;i<${STAMP_BITS};i++){var c=document.createElement('b');` +
		`c.style.left=(i%${stampColumns})*${STAMP_CELL}+'px';c.style.top=${stampTop}+Math.floor(i/${stampColumns})*${STAMP_CELL}+'px';` +
		'document.body.appendChild(c);cells.push(c)}' +
		'var page=document.getElementById("page");' +
		'function load(html){return new Promise(function(done){page.onload=function(){done(0)};page.srcdoc=html})}' +
		'function stamp(code){for(var i=0;i<cells.length;i++)cells[i].style.background=(code>>>i)&1?"#fff":"#000"}' +
		// The stamp goes in the same task as the page's own seek. `__seek` runs it
		// after `ready`, so wait for that first; the two changes are then one frame.
		'function seek(code,t,settings,opacity){var ff=page.contentWindow.frameflow;' +
		'return ff.ready.then(function(){var drawn=ff.__seek(t,settings,opacity,false);stamp(code);return drawn})' +
		'.then(function(){return 0})}' +
		'</script>'
}

const READY_TIMEOUT_MS = 10_000
const FRAME_TIMEOUT_MS = 10_000

function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
	let timer: ReturnType<typeof setTimeout>
	return Promise.race([
		promise,
		new Promise<T>((_, reject) => { timer = setTimeout(() => reject(new Error(message)), ms) })
	]).finally(() => clearTimeout(timer))
}

/**
 * The hidden windows that draw motion pages. Anything that looks for "the
 * editor window" must skip these: they have no preload and never answer IPC,
 * and one is open whenever a page is being probed or rendered.
 */
const captureWindows = new WeakSet<BrowserWindow>()
export const isCaptureWindow = (win: BrowserWindow): boolean => captureWindows.has(win)

export async function openMotionCapture(
	html: string,
	frame: { width: number; height: number },
	options: { readyTimeoutMs?: number } = {}
): Promise<MotionCapture> {
	const { width, height } = frame
	const win = new BrowserWindow({
		width, height,
		show: false,
		transparent: true,
		frame: false,
		hasShadow: false,
		useContentSize: true,
		enableLargerThanScreen: true,
		paintWhenInitiallyHidden: true,
		skipTaskbar: true,
		focusable: false,
		backgroundColor: '#00000000',
		webPreferences: {
			session: captureSession(),
			sandbox: true,
			contextIsolation: true,
			nodeIntegration: false,
			webSecurity: true,
			backgroundThrottling: false,
			spellcheck: false,
			// This window's zoom is its own. By default Chromium keeps one zoom
			// per URL host (for a `data:` URL, the whole URL) for the session, so
			// every window with the same shell would share it: opening one would
			// resize the others, even in the middle of a capture.
			zoomMode: 'isolated'
		}
	})
	captureWindows.add(win)
	const contents = win.webContents
	contents.setWindowOpenHandler(() => ({ action: 'deny' }))
	contents.on('will-frame-navigate', (event) => event.preventDefault())
	contents.setAudioMuted(true)

	let crashed: string | null = null
	contents.on('render-process-gone', (_event, details) => { crashed = details.reason })

	// An uncaught exception in the page surfaces here as an error-level console
	// message — the one place a failure at LOAD (before the runtime can report
	// anything) is visible. Electron changed this event's shape between versions.
	const logged: string[] = []
	contents.on('console-message', (...args: any[]) => {
		const first = args[0]
		const level = first && typeof first === 'object' && 'level' in first ? first.level : args[1]
		const message = first && typeof first === 'object' && 'message' in first ? first.message : args[2]
		if ((level === 'error' || level === 3) && typeof message === 'string') logged.push(message)
	})

	let layout: CaptureLayout
	const close = () => { if (!win.isDestroyed()) win.destroy() }

	try {
		await contents.loadURL(`data:text/html;base64,${Buffer.from(shellHtml(width, height), 'utf8').toString('base64')}`)
		await contents.executeJavaScript(`load(${JSON.stringify(html)})`)

		// Layout at W×H CSS px, raster at W×H device px — see the header.
		// devicePixelRatio is the display's scale times the zoom. The two reads
		// come from different processes and only agree because nothing else can
		// change this window's zoom between them (see `zoomMode` above).
		const dpr = Number(await contents.executeJavaScript('window.devicePixelRatio')) || 1
		const scale = dpr / (contents.getZoomFactor() || 1)
		contents.setZoomFactor(1 / scale)
		layout = captureLayout(frame, scale)
		win.setContentSize(layout.window.width, layout.window.height)
		await withTimeout(
			contents.executeJavaScript('page.contentWindow.frameflow ? page.contentWindow.frameflow.ready : Promise.reject(new Error("no runtime"))'),
			options.readyTimeoutMs ?? READY_TIMEOUT_MS,
			'The motion page never called frameflow.define(), so it cannot be rendered.'
		)
		// The resize and the zoom land asynchronously and independently — read
		// once and the page may have one but not the other (it was seen at 2×
		// and at ½× in the same run). Wait until the shell has both. The page's
		// own viewport is its iframe, which is W×H throughout.
		const { image } = layout
		const settled = ([w, h, ratio]: number[]) =>
			Math.abs(w - image.width) <= 1 && Math.abs(h - image.height) <= 1 && Math.abs(ratio - 1) < 0.01
		let viewport: number[] = []
		for (let attempt = 0; attempt < 100; attempt++) {
			viewport = await contents.executeJavaScript('[innerWidth, innerHeight, devicePixelRatio]') as number[]
			if (settled(viewport)) break
			await new Promise((r) => setTimeout(r, 20))
		}
		if (!settled(viewport)) {
			throw new Error(`The motion window laid out at ${viewport[0]}×${viewport[1]} (${viewport[2]}×) instead of ${image.width}×${image.height}.`)
		}
	} catch (error) {
		close()
		// A script that threw while loading never reached define(); what it threw
		// is the useful answer, not that define() went uncalled.
		if (logged.length) throw new Error(logged[0])
		throw error
	}

	let stamp = 0

	return {
		async frame(state) {
			if (crashed) throw new Error(`The motion page crashed (${crashed}).`)
			stamp = nextStamp(stamp)
			const wanted = stamp
			const call = `seek(${stampCode(wanted)}, ${JSON.stringify(state.t)}, ${JSON.stringify(state.settings)}, ${JSON.stringify(state.opacity)})`
			await withTimeout(contents.executeJavaScript(call), FRAME_TIMEOUT_MS, 'The motion page stopped responding.')
			// Usually the first capture. When it lost the race, the next one is
			// itself the wait: each is a round trip through the compositor the
			// new frame is on its way to.
			const deadline = Date.now() + FRAME_TIMEOUT_MS
			for (;;) {
				let image = await withTimeout(
					contents.capturePage(undefined, { stayHidden: true }),
					FRAME_TIMEOUT_MS, 'The motion page could not be captured.'
				)
				const size = image.getSize()
				// Only a display scale `captureLayout` found no whole size for.
				if (size.width !== layout.image.width || size.height !== layout.image.height) {
					image = image.resize({ ...layout.image, quality: 'best' })
				}
				const bitmap = image.toBitmap()
				if (readStamp(bitmap, layout.image.width, layout) === wanted) {
					return contentPixels(bitmap, layout.image.width, frame)
				}
				if (crashed) throw new Error(`The motion page crashed (${crashed}).`)
				// A missing frame is an error the person sees; a wrong one is not.
				if (Date.now() > deadline) throw new Error('The motion page drew a frame that never reached the screen capture.')
			}
		},
		errors: () => [...logged],
		reportedDefinition: async () => {
			try {
				return JSON.parse(await contents.executeJavaScript('JSON.stringify(page.contentWindow.frameflow && page.contentWindow.frameflow.own || null)'))
			} catch {
				return null
			}
		},
		close
	}
}
