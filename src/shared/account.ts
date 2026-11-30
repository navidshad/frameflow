/**
 * The FrameFlow account: who is signed in, as both processes see it.
 *
 * Firebase Authentication runs in the renderer (it keeps the session in
 * IndexedDB). The renderer reports the signed-in state to main, which needs it
 * to answer an agent that asks to export.
 */

export type BrowserProvider = 'apple' | 'google'

export const isBrowserProvider = (value: unknown): value is BrowserProvider => value === 'apple' || value === 'google'

export type SignInMethod = BrowserProvider | 'password'

export interface AccountState {
	signedIn: boolean
	uid?: string
	email?: string | null
	name?: string | null
	method?: SignInMethod
	emailVerified?: boolean
}

export const SIGNED_OUT: AccountState = { signedIn: false }

/** What the browser hand-back produced. `credential` is OAuthCredential.toJSON() from the sign-in page. */
export type BrowserSignInResult =
	| { ok: true; provider: BrowserProvider; credential: Record<string, unknown> }
	| { ok: false; reason: 'cancelled' | 'timeout' | 'error'; message?: string }

/** The provider id Firebase uses for each method. */
export const PROVIDER_IDS: Record<SignInMethod, string> = {
	apple: 'apple.com',
	google: 'google.com',
	password: 'password'
}

export function methodFromProviderId(id: string | undefined): SignInMethod | undefined {
	return (Object.keys(PROVIDER_IDS) as SignInMethod[]).find((m) => PROVIDER_IDS[m] === id)
}

/**
 * A Firebase Auth error code as a sentence a person can act on. Unknown codes
 * fall back to a generic line; the code itself is never shown.
 */
export function authErrorText(code: string | undefined): string {
	switch (code) {
		case 'auth/invalid-email': return 'That email address doesn’t look right.'
		case 'auth/missing-password': return 'Enter a password.'
		case 'auth/weak-password': return 'Choose a password with at least 8 characters.'
		case 'auth/email-already-in-use': return 'There’s already an account with this email. Sign in instead.'
		case 'auth/invalid-credential':
		case 'auth/wrong-password':
		case 'auth/user-not-found': return 'The email or password isn’t right.'
		case 'auth/too-many-requests': return 'Too many tries. Wait a minute, then try again.'
		case 'auth/network-request-failed': return 'FrameFlow couldn’t reach the sign-in service. Check your connection.'
		case 'auth/account-exists-with-different-credential': return 'This email already signs in another way. Use the method you used before.'
		case 'auth/user-disabled': return 'This account has been turned off. Email info@codebridger.co.uk for help.'
		case 'auth/requires-recent-login': return 'For your safety, sign in again first.'
		default: return 'Signing in didn’t work. Try again.'
	}
}

/** Minimum password length FrameFlow asks for (Firebase's own minimum is 6). */
export const MIN_PASSWORD = 8
