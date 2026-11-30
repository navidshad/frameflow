import { describe, expect, it } from 'vitest'
import { claudeManifest } from './claudeExtension'

describe('claudeManifest', () => {
	const manifest = claudeManifest({ url: 'http://127.0.0.1:47615/mcp', token: 'ff_secret', version: '1.2.3' }) as any

	it('has every field MCPB 0.3 requires', () => {
		for (const key of ['manifest_version', 'name', 'version', 'description', 'author', 'server']) expect(manifest[key]).toBeTruthy()
		expect(manifest.manifest_version).toBe('0.3')
		expect(manifest.author.name).toBeTruthy()
		expect(manifest.version).toBe('1.2.3')
	})

	it('runs the bundled bridge with Node, pointed at this computer', () => {
		expect(manifest.server).toMatchObject({ type: 'node', entry_point: 'server/index.js' })
		expect(manifest.server.mcp_config.args).toEqual(['${__dirname}/server/index.js'])
		expect(manifest.server.mcp_config.env).toEqual({ FRAMEFLOW_MCP_URL: 'http://127.0.0.1:47615/mcp', FRAMEFLOW_TOKEN: 'ff_secret' })
	})

	it('is for macOS', () => {
		expect(manifest.compatibility.platforms).toEqual(['darwin'])
	})
})
