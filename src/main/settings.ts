import { app, safeStorage } from 'electron'
import { join } from 'path'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync, realpathSync } from 'fs'
import os from 'os'
import { randomBytes } from 'crypto'
import { ModelSettings } from '../shared/types'
import { normalizePermissions, TOKEN_PREFIX, type AgentPermissions } from '../shared/agent'
import type { AgentRecentSession } from '../shared/agentFeed'
import { normalizeEngineSettings, type EngineSettings } from '../shared/engines'
import { engineForEdition } from '../shared/edition'
import { features } from './edition'
import { normalizeAudioSettings, type AudioProviderSettings } from '../shared/audioProviders'
import { isSetupComplete } from '../shared/setup'
import { DEFAULT_MODEL_SETTINGS } from './constants/gemini'
import { mergeModelSettings } from './modelSettings'
import { openKey, storeKey, type KeyCrypto, type OpenedKey } from './sealedKeys'

interface Settings {
	tempDir: string
	/** In memory only. On disk it is `geminiApiKeyEnc`. */
	geminiApiKey?: string
	modelSettings?: ModelSettings
	/** MCP agent access. Off unless the user turns it on in Settings. */
	agentAccess?: AgentAccessSettings
	/** In memory only. On disk it is `agentTokenEnc`, encrypted like the API key. */
	agentToken?: string
	/** Which AI edits when the user chats (Gemini API unless they pick a CLI). */
	engine?: EngineSettings
	/** Audio providers: whether Gemini voices are on, and what an agent may spend per turn. */
	audio?: AudioProviderSettings
	/** In memory only. On disk it is `elevenLabsKeyEnc`, encrypted like the Gemini key. */
	elevenLabsKey?: string
	/** Set by the first-launch wizard. Absent for installs that predate it. */
	setupComplete?: boolean
	/** App Store build: security-scoped bookmarks by path, so picked folders and files stay readable after a relaunch. */
	accessBookmarks?: Record<string, string>
}

export interface AgentAccessSettings {
	enabled: boolean
	permissions: AgentPermissions
	recent: AgentRecentSession[]
}

const RECENT_AGENT_SESSIONS = 10

const normalizeAgentAccess = (value: any): AgentAccessSettings => ({
	enabled: value?.enabled === true,
	permissions: normalizePermissions(value?.permissions),
	recent: Array.isArray(value?.recent) ? value.recent.slice(0, RECENT_AGENT_SESSIONS) : []
})

/**
 * The API key, encrypted at rest with the OS keychain.
 *
 * `settings.json` sits in userData with ordinary file permissions: readable by
 * anything running as the user, backed up, and synced by whatever the user has
 * syncing their home directory. A billable key does not belong there in plain
 * text.
 *
 * `safeStorage` is Electron's wrapper over Keychain on macOS, DPAPI on Windows
 * and the desktop keyring on Linux. It can be UNAVAILABLE — a Linux session
 * with no keyring, notably — and the honest fallback there is to keep working
 * with the key in plain text rather than to lose it, because a key that
 * silently stops working is worse than one stored the way it was yesterday.
 * The file records WHICH it is, so a key never gets read back as the wrong one.
 */
const keychain: KeyCrypto = {
	available: () => safeStorage.isEncryptionAvailable(),
	encrypt: (value) => safeStorage.encryptString(value).toString('base64'),
	decrypt: (ciphertext) => safeStorage.decryptString(Buffer.from(ciphertext, 'base64'))
}

/** The secrets settings.json holds, by the name each has in memory. */
type SecretName = 'geminiApiKey' | 'agentToken' | 'elevenLabsKey'

const encryptKey = (key: OpenedKey) =>
	storeKey(key, keychain, (error) => console.warn('[SettingsManager] safeStorage unavailable, key stays in plain text:', error))

class SettingsManager {
	/**
	 * Ciphertexts this launch could not decrypt (written under another app name,
	 * or before a keychain reset), kept so that saving the settings does not
	 * erase them. See sealedKeys.ts.
	 */
	private sealed: Partial<Record<SecretName, string>> = {}
	private settingsPath: string
	private settings: Settings
	private defaultTempDir: string

	constructor() {
		this.defaultTempDir = join(os.tmpdir(), 'FrameFlow')
		this.settings = {
			tempDir: this.defaultTempDir,
			modelSettings: DEFAULT_MODEL_SETTINGS
		}
		// settingsPath will be set in init()
		this.settingsPath = ''
	}

	public init() {
		try {
			const userDataPath = app.getPath('userData')
			this.settingsPath = join(userDataPath, 'settings.json')
			this.settings = this.loadSettings()
			// Migrate a key that predates encryption, on the first launch that
			// can do it. Waiting for the user to change some unrelated setting
			// would leave it in plain text indefinitely.
			if (this.settings.geminiApiKey && this.isKeyEncrypted()) {
				const raw = existsSync(this.settingsPath)
					? JSON.parse(readFileSync(this.settingsPath, 'utf-8'))
					: {}
				if (raw.geminiApiKey) {
					this.saveSettings()
					console.log('[SettingsManager] Encrypted the stored API key at rest.')
				}
			}
			console.log(`[SettingsManager] Initialized with userData: ${userDataPath}`)
		} catch (error) {
			console.error('[SettingsManager] Failed to initialize:', error)
		}
	}

	private mergeModelSettings(existing: ModelSettings): ModelSettings {
		return mergeModelSettings(existing)
	}

	private loadSettings(): Settings {
		try {
			if (existsSync(this.settingsPath)) {
				const data = readFileSync(this.settingsPath, 'utf-8')
				const parsed = JSON.parse(data)
				const open = (name: SecretName, enc?: string, plain?: string): string | undefined => {
					const key = openKey({ enc, plain }, keychain, (error) =>
						console.error(`[SettingsManager] Could not decrypt the stored ${name}; it is kept as it is, unread:`, error))
					if (key.sealed) this.sealed[name] = key.sealed
					return key.value
				}
				return {
					tempDir: parsed.tempDir || this.defaultTempDir,
					geminiApiKey: open('geminiApiKey', parsed.geminiApiKeyEnc, parsed.geminiApiKey),
					modelSettings: this.mergeModelSettings(parsed.modelSettings || DEFAULT_MODEL_SETTINGS),
					agentAccess: normalizeAgentAccess(parsed.agentAccess),
					agentToken: open('agentToken', parsed.agentTokenEnc, parsed.agentToken),
					engine: normalizeEngineSettings(parsed.engine),
					audio: normalizeAudioSettings(parsed.audio),
					elevenLabsKey: open('elevenLabsKey', parsed.elevenLabsKeyEnc, parsed.elevenLabsKey),
					setupComplete: typeof parsed.setupComplete === 'boolean' ? parsed.setupComplete : undefined,
					accessBookmarks: parsed.accessBookmarks && typeof parsed.accessBookmarks === 'object' ? parsed.accessBookmarks : undefined
				}
			}
		} catch (error) {
			console.error('Failed to load settings:', error)
		}

		return {
			tempDir: this.defaultTempDir,
			modelSettings: DEFAULT_MODEL_SETTINGS
		}
	}

	private saveSettings(): boolean {
		try {
			if (!this.settingsPath) {
				console.error('Failed to save settings: settingsPath is unset (init() did not run)')
				return false
			}
			// The key is written encrypted under its own name and NEVER under the
			// plaintext one — otherwise an upgrade would leave the old copy behind
			// beside the new one.
			const { geminiApiKey, agentToken, elevenLabsKey, ...rest } = this.settings
			const { enc, plain } = encryptKey({ value: geminiApiKey, sealed: this.sealed.geminiApiKey })
			// The agent token follows the same rule: encrypted where the OS can.
			const token = encryptKey({ value: agentToken, sealed: this.sealed.agentToken })
			const eleven = encryptKey({ value: elevenLabsKey, sealed: this.sealed.elevenLabsKey })
			// Written beside and renamed over: a quit or kill mid-write must never
			// leave an empty settings.json (which loses the key, the projects folder
			// and agent access on the next launch).
			const temp = `${this.settingsPath}.tmp`
			writeFileSync(temp, JSON.stringify({
				...rest,
				...(enc ? { geminiApiKeyEnc: enc } : {}),
				...(plain ? { geminiApiKey: plain } : {}),
				...(token.enc ? { agentTokenEnc: token.enc } : {}),
				...(token.plain ? { agentToken: token.plain } : {}),
				...(eleven.enc ? { elevenLabsKeyEnc: eleven.enc } : {}),
				...(eleven.plain ? { elevenLabsKey: eleven.plain } : {})
			}, null, 2))
			renameSync(temp, this.settingsPath)
			return true
		} catch (error) {
			console.error('Failed to save settings:', error)
			return false
		}
	}

	getTempDir(): string {
		const dir = this.settings.tempDir
		if (!existsSync(dir)) {
			mkdirSync(dir, { recursive: true })
		}
		return dir
	}

	isTempDirUnsafe(): boolean {
		try {
			const currentDir = this.getTempDir()
			const systemTemp = os.tmpdir()

			// On macOS, /var is often a symlink to /private/var.
			// Resolving both paths ensures accurate comparison.
			const resolvedCurrent = realpathSync(currentDir)
			const resolvedSystem = realpathSync(systemTemp)

			return resolvedCurrent.startsWith(resolvedSystem)
		} catch (error) {
			console.error('Failed to check if temp dir is unsafe:', error)
			// Fallback to simpler check if realpath fails
			return this.settings.tempDir.startsWith(os.tmpdir())
		}
	}

	/**
	 * Returns false if the new location could not be persisted — in which case
	 * the previous one is kept. Silently accepting it would leave the running app
	 * writing projects somewhere it forgets on restart.
	 */
	setTempDir(path: string): boolean {
		const previous = this.settings.tempDir
		this.settings.tempDir = path
		if (!this.saveSettings()) {
			this.settings.tempDir = previous
			return false
		}

		if (!existsSync(path)) {
			mkdirSync(path, { recursive: true })
		}
		return true
	}

	resetTempDir(): string {
		this.settings.tempDir = this.defaultTempDir
		this.saveSettings()

		if (!existsSync(this.defaultTempDir)) {
			mkdirSync(this.defaultTempDir, { recursive: true })
		}

		return this.defaultTempDir
	}

	getThreadTempDir(threadId: string): string {
		const baseDir = this.getTempDir()
		const threadDir = join(baseDir, threadId)
		if (!existsSync(threadDir)) {
			mkdirSync(threadDir, { recursive: true })
		}
		return threadDir
	}

	getGeminiApiKey(): string | undefined {
		return this.settings.geminiApiKey
	}

	setGeminiApiKey(key: string): void {
		delete this.sealed.geminiApiKey
		this.settings.geminiApiKey = key
		this.saveSettings()
	}

	/** Whether the key on disk is encrypted, so Settings can say which it is. */
	isKeyEncrypted(): boolean {
		try {
			return safeStorage.isEncryptionAvailable()
		} catch {
			return false
		}
	}

	getModelSettings(): ModelSettings {
		return this.settings.modelSettings || DEFAULT_MODEL_SETTINGS
	}

	setModelSettings(settings: ModelSettings): void {
		this.settings.modelSettings = this.mergeModelSettings(settings)
		this.saveSettings()
	}

	resetModelSettings(): ModelSettings {
		this.settings.modelSettings = DEFAULT_MODEL_SETTINGS
		this.saveSettings()
		return DEFAULT_MODEL_SETTINGS
	}

	// ===== Agent access (MCP) =====

	getAgentAccess(): AgentAccessSettings {
		return this.settings.agentAccess || normalizeAgentAccess(undefined)
	}

	updateAgentAccess(patch: Partial<AgentAccessSettings>): AgentAccessSettings {
		this.settings.agentAccess = normalizeAgentAccess({ ...this.getAgentAccess(), ...patch })
		this.saveSettings()
		return this.settings.agentAccess
	}

	/** Most recent first, capped. */
	recordAgentSession(entry: AgentRecentSession): void {
		const access = this.getAgentAccess()
		const recent = [entry, ...access.recent.filter((r) => r.startedAt !== entry.startedAt || r.clientName !== entry.clientName)]
		this.updateAgentAccess({ recent: recent.slice(0, RECENT_AGENT_SESSIONS) })
	}

	/** Generated on first use, per install. */
	getAgentToken(): string {
		if (!this.settings.agentToken) return this.newAgentToken()
		return this.settings.agentToken
	}

	newAgentToken(): string {
		delete this.sealed.agentToken
		this.settings.agentToken = `${TOKEN_PREFIX}${randomBytes(24).toString('hex')}`
		this.saveSettings()
		return this.settings.agentToken
	}

	// ===== Audio providers =====

	getAudioSettings(): AudioProviderSettings {
		return normalizeAudioSettings(this.settings.audio)
	}

	updateAudioSettings(patch: Partial<AudioProviderSettings>): AudioProviderSettings {
		this.settings.audio = normalizeAudioSettings({ ...this.getAudioSettings(), ...patch })
		this.saveSettings()
		return this.settings.audio
	}

	getElevenLabsKey(): string | undefined {
		return this.settings.elevenLabsKey || undefined
	}

	/** An empty key removes it. */
	setElevenLabsKey(key: string): void {
		delete this.sealed.elevenLabsKey
		this.settings.elevenLabsKey = key.trim() || undefined
		this.saveSettings()
	}

	// ===== First-launch setup =====

	/**
	 * A fresh install has no settings file and so no flag; it is the missing key
	 * that sends it through the wizard. Someone with a key and a safe folder from
	 * before the wizard existed has no flag either, and is left alone.
	 */
	isSetupComplete(): boolean {
		return isSetupComplete({
			hasKey: !!this.settings.geminiApiKey,
			tempUnsafe: this.isTempDirUnsafe(),
			flag: this.settings.setupComplete
		})
	}

	getAccessBookmarks(): Record<string, string> {
		return { ...(this.settings.accessBookmarks || {}) }
	}

	setAccessBookmarks(bookmarks: Record<string, string>): void {
		this.settings.accessBookmarks = bookmarks
		this.saveSettings()
	}

	markSetupComplete(): void {
		this.settings.setupComplete = true
		this.saveSettings()
	}

	// ===== AI engine =====

	getEngineSettings(): EngineSettings {
		const saved = normalizeEngineSettings(this.settings.engine)
		return { ...saved, engine: engineForEdition(saved.engine, features) }
	}

	updateEngineSettings(patch: Partial<EngineSettings>): EngineSettings {
		const current = this.getEngineSettings()
		this.settings.engine = normalizeEngineSettings({
			...current, ...patch,
			models: { ...current.models, ...(patch.models || {}) },
			efforts: { ...current.efforts, ...(patch.efforts || {}) }
		})
		this.saveSettings()
		return this.settings.engine
	}
}

export const settingsManager = new SettingsManager()
