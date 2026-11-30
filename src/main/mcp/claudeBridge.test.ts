import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { DEFAULT_AGENT_PERMISSIONS } from '@shared/agent'
import { AgentServer } from './server'
import { FakeEditor, TOKEN } from './fakeEditor'

/**
 * The Claude app's path, end to end: an MCP client over stdio (as the Claude
 * desktop app runs an extension) → the built bridge (out/claude-extension) →
 * FrameFlow's real MCP server over HTTP, with the fake editor behind it.
 */

const root = join(__dirname, '..', '..', '..')
const bridge = join(root, 'out', 'claude-extension', 'server', 'index.js')

describe('Claude app extension bridge', () => {
	let server: AgentServer
	let url: string

	beforeAll(async () => {
		execFileSync(process.execPath, [join(root, 'scripts', 'build-claude-extension.mjs')])
		server = new AgentServer({
			bridge: new FakeEditor(), token: () => TOKEN, permissions: () => ({ ...DEFAULT_AGENT_PERMISSIONS }), version: 'test',
			probeMotion: async () => ({ determinism: 'pass' }) as any
		})
		url = `http://127.0.0.1:${await server.start(0)}/mcp`
	}, 60_000)

	afterAll(async () => { await server.stop() })

	const connect = async (token: string) => {
		const client = new Client({ name: 'claude-ai', version: '1.0.0' })
		const transport = new StdioClientTransport({
			command: process.execPath, args: [bridge],
			env: { ...process.env as Record<string, string>, FRAMEFLOW_MCP_URL: url, FRAMEFLOW_TOKEN: token }
		})
		await client.connect(transport)
		return client
	}

	it('passes the tools and their answers through unchanged', async () => {
		const client = await connect(TOKEN)
		try {
			const { tools } = await client.listTools()
			expect(tools.map((t) => t.name)).toContain('get_project')
			const result: any = await client.callTool({ name: 'get_project', arguments: {} })
			expect(result.isError).toBeFalsy()
			expect(result.content[0].type).toBe('text')
		} finally {
			await client.close()
		}
	}, 30_000)

	it('says the token changed when FrameFlow turns it away', async () => {
		await expect(connect('ff_not_the_token')).rejects.toThrow(/access token has changed/)
	}, 30_000)
})
