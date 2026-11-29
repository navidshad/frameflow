import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { initializeApp } from 'firebase/app'
import {
	createUserWithEmailAndPassword, deleteUser, EmailAuthProvider, indexedDBLocalPersistence, initializeAuth,
	OAuthCredential, onAuthStateChanged, reauthenticateWithCredential, sendEmailVerification, sendPasswordResetEmail,
	signInWithCredential, signInWithEmailAndPassword, signOut as fbSignOut, type Auth, type User
} from 'firebase/auth'
import { FIREBASE_CONFIG } from '@shared/firebaseConfig'
import {
	authErrorText, methodFromProviderId, MIN_PASSWORD, SIGNED_OUT,
	type AccountState, type BrowserProvider, type BrowserSignInResult
} from '@shared/account'

/**
 * The FrameFlow account (Firebase Authentication), renderer side.
 *
 * The session lives in IndexedDB, so a signed-in person stays signed in
 * across launches. Every change is reported to main (`auth-state`), which
 * answers agents that ask to export.
 *
 * Apple and Google sign in through the user's browser (main opens the page
 * and hands back the provider's credential, see main/auth/browserSignIn.ts);
 * email and password sign in right here.
 *
 * Instantiated at startup (main.ts), so the session is restored before anyone
 * presses Export.
 */

const api = (window as any).api

let auth: Auth | null = null
function firebaseAuth(): Auth {
	if (!auth) auth = initializeAuth(initializeApp(FIREBASE_CONFIG), { persistence: indexedDBLocalPersistence })
	return auth
}

const stateOf = (user: User | null): AccountState => {
	if (!user) return SIGNED_OUT
	const method = methodFromProviderId(user.providerData[0]?.providerId)
	return { signedIn: true, uid: user.uid, email: user.email, name: user.displayName, method, emailVerified: user.emailVerified }
}

export type AccountBusy = null | 'email' | BrowserProvider | 'delete' | 'sign-out'

export const useAccountStore = defineStore('account', () => {
	const account = ref<AccountState>(SIGNED_OUT)
	/** False until Firebase has said whether a saved session exists. */
	const ready = ref(false)
	const busy = ref<AccountBusy>(null)
	const error = ref('')

	const signedIn = computed(() => account.value.signedIn)

	let readyWaiters: Array<() => void> = []
	onAuthStateChanged(firebaseAuth(), (user) => {
		const next = stateOf(user)
		account.value = next
		ready.value = true
		// The plain object, not the reactive copy: IPC cannot clone a Vue proxy.
		try { api?.setAccountState?.({ ...next }) } catch (e) { console.warn('[account] could not report the state to main:', e) }
		readyWaiters.forEach((resolve) => resolve())
		readyWaiters = []
	})

	/** Resolves once the saved session (if any) is restored. */
	const whenReady = (): Promise<void> => (ready.value ? Promise.resolve() : new Promise((resolve) => readyWaiters.push(resolve)))

	async function run<T>(kind: AccountBusy, task: () => Promise<T>): Promise<T | null> {
		busy.value = kind
		error.value = ''
		try {
			return await task()
		} catch (e: any) {
			error.value = e?.code ? authErrorText(e.code) : e?.message || authErrorText(undefined)
			return null
		} finally {
			busy.value = null
		}
	}

	const signInWithEmail = (email: string, password: string) =>
		run('email', async () => {
			await signInWithEmailAndPassword(firebaseAuth(), email.trim(), password)
			return true
		})

	const createAccount = (email: string, password: string) =>
		run('email', async () => {
			if (password.length < MIN_PASSWORD) throw Object.assign(new Error(), { code: 'auth/weak-password' })
			const made = await createUserWithEmailAndPassword(firebaseAuth(), email.trim(), password)
			// One email to confirm the address; signing in does not wait for it.
			sendEmailVerification(made.user).catch(() => { /* best effort */ })
			return true
		})

	const resetPassword = (email: string) =>
		run('email', async () => {
			await sendPasswordResetEmail(firebaseAuth(), email.trim())
			return true
		})

	/** Apple or Google through the browser. Resolves with the credential, or null (cancelled, failed). */
	async function browserCredential(provider: BrowserProvider): Promise<OAuthCredential | null> {
		const result: BrowserSignInResult = await api.authBrowserSignIn(provider)
		if (!result.ok) {
			if (result.reason === 'timeout') error.value = 'Signing in took too long. Try again.'
			else if (result.reason === 'error') error.value = result.message || authErrorText(undefined)
			return null
		}
		const credential = OAuthCredential.fromJSON(result.credential)
		if (!credential) error.value = 'The sign-in page sent something FrameFlow could not read. Try again.'
		return credential
	}

	const signInWithBrowser = (provider: BrowserProvider) =>
		run(provider, async () => {
			const credential = await browserCredential(provider)
			if (!credential) return null
			await signInWithCredential(firebaseAuth(), credential)
			return true
		})

	const cancelBrowser = () => api.authBrowserCancel()

	const signOut = () => run('sign-out', () => fbSignOut(firebaseAuth()))

	/**
	 * Delete the account. Firebase asks for a recent sign-in first; when it
	 * does, the person confirms who they are (password, or the browser again)
	 * and the delete is retried once.
	 */
	const deleteAccount = (password?: string) =>
		run('delete', async () => {
			const user = firebaseAuth().currentUser
			if (!user) return true
			try {
				await deleteUser(user)
			} catch (e: any) {
				if (e?.code !== 'auth/requires-recent-login') throw e
				const method = methodFromProviderId(user.providerData[0]?.providerId)
				const credential = method === 'password'
					? (password ? EmailAuthProvider.credential(user.email || '', password) : null)
					: method ? await browserCredential(method) : null
				if (!credential) {
					if (method === 'password' && !password) throw Object.assign(new Error(), { code: 'auth/requires-recent-login' })
					return null
				}
				await reauthenticateWithCredential(user, credential)
				await deleteUser(user)
			}
			return true
		})

	const clearError = () => { error.value = '' }

	return {
		account, ready, busy, error, signedIn, whenReady,
		signInWithEmail, createAccount, resetPassword, signInWithBrowser, cancelBrowser, signOut, deleteAccount, clearError
	}
})
