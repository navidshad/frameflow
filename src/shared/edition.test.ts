import { describe, expect, it } from 'vitest'
import { EDITION_FEATURES, engineForEdition, resolveEdition } from './edition'

describe('resolveEdition', () => {
	it('is mas when Electron says so, whatever the env says', () => {
		expect(resolveEdition(true, {})).toBe('mas')
		expect(resolveEdition(true, { FRAMEFLOW_EDITION: 'direct' })).toBe('mas')
	})

	it('can be switched to mas in a development run', () => {
		expect(resolveEdition(undefined, { FRAMEFLOW_EDITION: 'mas' })).toBe('mas')
	})

	it('is direct otherwise', () => {
		expect(resolveEdition(undefined, {})).toBe('direct')
		expect(resolveEdition(false, { FRAMEFLOW_EDITION: 'anything' })).toBe('direct')
	})
})

describe('EDITION_FEATURES', () => {
	it('keeps everything on in the direct build', () => {
		expect(Object.values(EDITION_FEATURES.direct).every(Boolean)).toBe(true)
	})

	it('turns off what the App Sandbox and App Review do not allow', () => {
		expect(EDITION_FEATURES.mas).toEqual({ cliEngines: false, urlImport: false, ytdlpUpdates: false, envOverrides: false })
	})
})

describe('engineForEdition', () => {
	it('keeps the requested engine where CLI engines exist', () => {
		expect(engineForEdition('claude-code', EDITION_FEATURES.direct)).toBe('claude-code')
		expect(engineForEdition('gemini-api', EDITION_FEATURES.direct)).toBe('gemini-api')
	})

	it('falls back to the Gemini API engine where they do not', () => {
		expect(engineForEdition('claude-code', EDITION_FEATURES.mas)).toBe('gemini-api')
		expect(engineForEdition('gemini-api', EDITION_FEATURES.mas)).toBe('gemini-api')
	})
})
