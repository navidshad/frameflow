import { describe, expect, it } from 'vitest'
import { exportNeedsAccount } from './accountGate'
import { SIGNED_OUT } from './account'

const signedIn = { signedIn: true, uid: 'u1', email: 'sara@example.com', method: 'password' as const, emailVerified: false }

describe('exportNeedsAccount', () => {
	it('asks for sign-in before any export when nobody is signed in', () => {
		for (const quality of ['original', 'preview'] as const) {
			for (const origin of ['user', 'agent'] as const) {
				expect(exportNeedsAccount({ quality, origin }, SIGNED_OUT)).toBe(true)
			}
		}
	})

	it('lets every export through once someone is signed in, verified or not', () => {
		expect(exportNeedsAccount({ quality: 'original', origin: 'user' }, signedIn)).toBe(false)
		expect(exportNeedsAccount({ quality: 'preview', origin: 'agent' }, signedIn)).toBe(false)
	})
})
