import { ipcMain } from 'electron'
import { SIGNED_OUT, type AccountState, type BrowserProvider } from '@shared/account'
import { cancelBrowserSignIn, startBrowserSignIn } from './browserSignIn'

/**
 * The account, main-process side: the browser hand-back, and the signed-in
 * state the renderer reports (main needs it to answer an agent's export).
 */

let account: AccountState = SIGNED_OUT

export const currentAccount = (): AccountState => account

export function initAuthIpc(): void {
	ipcMain.handle('auth-browser-sign-in', (_event, provider: BrowserProvider) => startBrowserSignIn(provider))
	ipcMain.handle('auth-browser-cancel', () => cancelBrowserSignIn())
	ipcMain.on('auth-state', (_event, state: AccountState) => {
		account = state && typeof state === 'object' && state.signedIn
			? { signedIn: true, uid: state.uid, email: state.email ?? null, name: state.name ?? null, method: state.method, emailVerified: state.emailVerified }
			: SIGNED_OUT
	})
}
