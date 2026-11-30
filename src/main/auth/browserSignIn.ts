import http from 'node:http'
import { randomBytes } from 'node:crypto'
import { app, BrowserWindow, shell } from 'electron'
import { SIGN_IN_PAGE } from '@shared/firebaseConfig'
import { isBrowserProvider, type BrowserProvider, type BrowserSignInResult } from '@shared/account'

/**
 * Sign in with Apple or Google, in the user's own browser.
 *
 * Google refuses sign-in inside an app's embedded browser, and the user's
 * browser is where their Apple and Google sessions already are. So the app
 * opens the sign-in page on Firebase Hosting (landing/auth.html) with a port
 * and a one-time `state`, and listens on 127.0.0.1 for the page to hand back
 * the provider's credential. The renderer then signs in to Firebase with it.
 *
 * Only a request carrying the exact `state` is accepted, so another local page
 * cannot slip in a credential. The listener lives until the hand-back, a
 * cancel, or five minutes, and then closes.
 */

const PAGE_ORIGINS = new Set(['https://frameflow-prod.web.app', 'https://frameflow-prod.firebaseapp.com'])
const TIMEOUT_MS = 5 * 60_000
const MAX_BODY = 64 * 1024

interface Pending {
	server: http.Server
	timer: NodeJS.Timeout
	settle: (result: BrowserSignInResult) => void
}

let pending: Pending | null = null

function finish(result: BrowserSignInResult): void {
	const p = pending
	if (!p) return
	pending = null
	clearTimeout(p.timer)
	p.server.close()
	p.settle(result)
}

function bringAppForward(): void {
	const win = BrowserWindow.getAllWindows().find((w) => !w.isDestroyed())
	if (!win) return
	if (win.isMinimized()) win.restore()
	win.show()
	if (process.platform === 'darwin') app.focus({ steal: true })
	win.focus()
}

function cors(req: http.IncomingMessage, res: http.ServerResponse): boolean {
	const origin = String(req.headers.origin || '')
	if (!PAGE_ORIGINS.has(origin)) return false
	res.setHeader('Access-Control-Allow-Origin', origin)
	res.setHeader('Vary', 'Origin')
	res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS')
	res.setHeader('Access-Control-Allow-Headers', 'Content-Type')
	// Chrome's Private Network Access: a public page may reach 127.0.0.1 only if it says yes.
	res.setHeader('Access-Control-Allow-Private-Network', 'true')
	return true
}

/** Opens the sign-in page and resolves with the credential, or with why there is none. */
export function startBrowserSignIn(provider: BrowserProvider): Promise<BrowserSignInResult> {
	if (!isBrowserProvider(provider)) return Promise.resolve({ ok: false, reason: 'error', message: 'Unknown sign-in method.' })
	finish({ ok: false, reason: 'cancelled' })

	return new Promise((resolve) => {
		const state = randomBytes(16).toString('hex')
		const server = http.createServer((req, res) => {
			const allowed = cors(req, res)
			if (req.method === 'OPTIONS') {
				res.writeHead(allowed ? 204 : 403).end()
				return
			}
			if (req.method !== 'POST' || !req.url?.startsWith('/callback') || !allowed) {
				res.writeHead(404).end()
				return
			}
			let body = ''
			req.on('data', (chunk) => {
				body += chunk
				if (body.length > MAX_BODY) req.destroy()
			})
			req.on('end', () => {
				let parsed: any
				try { parsed = JSON.parse(body) } catch { parsed = null }
				if (!parsed || parsed.state !== state) {
					res.writeHead(403, { 'Content-Type': 'application/json' }).end(JSON.stringify({ ok: false }))
					return
				}
				res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ ok: true }))
				if (parsed.error) {
					finish({ ok: false, reason: 'error', message: String(parsed.error).slice(0, 300) })
				} else if (parsed.credential && typeof parsed.credential === 'object') {
					finish({ ok: true, provider, credential: parsed.credential })
				} else {
					finish({ ok: false, reason: 'error', message: 'The sign-in page sent nothing usable.' })
				}
				bringAppForward()
			})
		})
		server.on('error', (error) => finish({ ok: false, reason: 'error', message: `Could not start sign-in: ${error.message}` }))
		server.listen(0, '127.0.0.1', () => {
			const address = server.address()
			const port = typeof address === 'object' && address ? address.port : 0
			const url = `${SIGN_IN_PAGE}?provider=${provider}&port=${port}&state=${state}`
			shell.openExternal(url).catch((error) => finish({ ok: false, reason: 'error', message: `Could not open your browser: ${error.message}` }))
		})
		pending = {
			server,
			timer: setTimeout(() => finish({ ok: false, reason: 'timeout' }), TIMEOUT_MS),
			settle: resolve
		}
	})
}

export function cancelBrowserSignIn(): void {
	finish({ ok: false, reason: 'cancelled' })
}
