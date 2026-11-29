import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { app, shell } from 'electron'
import { zipStore } from './zipStore'

/**
 * "Add FrameFlow to the Claude app": a Claude desktop extension (.mcpb) made
 * for this computer, then handed to the Claude app, which asks the person to
 * install it. The bundle holds the stdio bridge (src/extension/claudeBridge.ts,
 * prebuilt by scripts/build-claude-extension.mjs) and a manifest that tells it
 * where FrameFlow listens and with which token.
 *
 * The token is in the bundle so the install is one click, with nothing to
 * paste. A new token (Settings › Advanced › Agent access) disconnects the
 * extension like any other client; "Add again" makes a fresh one.
 */

export type ClaudeExtensionResult =
	| { ok: true }
	| { ok: false; reason: 'no-claude' | 'no-bridge' | 'error'; message: string }

/** The extension's manifest (MCPB manifest_version 0.3). Pure, for tests. */
export function claudeManifest(options: { url: string; token: string; version: string }): Record<string, unknown> {
	return {
		manifest_version: '0.3',
		name: 'frameflow',
		display_name: 'FrameFlow',
		version: options.version,
		description: 'Edit the video project open in FrameFlow: cut, add motion graphics and sound, and export, from Claude.',
		long_description:
			'Connects Claude to FrameFlow on this Mac. Claude can read the open project (media, transcripts, frames) and edit ' +
			'its timeline; each change is a revision you can undo in FrameFlow. What Claude may do is set in FrameFlow, ' +
			'Settings › Advanced › Agent access. FrameFlow has to be open, with AI apps turned on in Settings › AI.',
		author: { name: 'CodeBridger Ltd', url: 'https://frameflow-prod.web.app' },
		homepage: 'https://frameflow-prod.web.app',
		support: 'https://frameflow-prod.web.app/support',
		privacy_policies: ['https://frameflow-prod.web.app/privacy'],
		server: {
			type: 'node',
			entry_point: 'server/index.js',
			mcp_config: {
				command: 'node',
				args: ['${__dirname}/server/index.js'],
				env: { FRAMEFLOW_MCP_URL: options.url, FRAMEFLOW_TOKEN: options.token }
			}
		},
		compatibility: { platforms: ['darwin'], runtimes: { node: '>=18.0.0' } }
	}
}

/** Where the prebuilt bridge is: resources in a packaged app, out/ in development. */
function bridgePath(): string | null {
	const candidates = [
		process.resourcesPath ? join(process.resourcesPath, 'claude-extension', 'server', 'index.js') : '',
		join(app.getAppPath(), 'out', 'claude-extension', 'server', 'index.js')
	]
	return candidates.find((p) => p && existsSync(p)) || null
}

export function buildClaudeExtension(options: { url: string; token: string }): Buffer | null {
	const bridge = bridgePath()
	if (!bridge) return null
	const manifest = claudeManifest({ ...options, version: app.getVersion() })
	return zipStore([
		{ name: 'manifest.json', data: Buffer.from(JSON.stringify(manifest, null, 2)) },
		{ name: 'server/index.js', data: readFileSync(bridge) },
		// Node must read the bridge as CommonJS wherever the Claude app unpacks it.
		{ name: 'server/package.json', data: Buffer.from(JSON.stringify({ type: 'commonjs' }) + '\n') }
	])
}

export async function installClaudeExtension(options: { url: string; token: string }): Promise<ClaudeExtensionResult> {
	const bundle = buildClaudeExtension(options)
	if (!bundle) return { ok: false, reason: 'no-bridge', message: 'The Claude extension is missing from this copy of FrameFlow. Reinstall FrameFlow.' }
	const file = join(app.getPath('temp'), 'FrameFlow.mcpb')
	try {
		writeFileSync(file, bundle, { mode: 0o600 })
	} catch (error: any) {
		return { ok: false, reason: 'error', message: `Could not write the extension: ${error?.message || error}` }
	}
	// Opens with whatever handles .mcpb: the Claude app, which shows its install prompt.
	const failure = await shell.openPath(file)
	if (!failure) return { ok: true }
	return /no application|not found|-10814/i.test(failure)
		? { ok: false, reason: 'no-claude', message: 'The Claude app isn’t on this Mac. Get it from claude.ai/download, then press Add again.' }
		: { ok: false, reason: 'error', message: failure }
}
