/**
 * The FrameFlow extension for the Claude desktop app.
 *
 * Claude runs local MCP servers over stdio; FrameFlow serves MCP over HTTP on
 * 127.0.0.1 (src/main/mcp/server.ts). This is the pipe between them, and
 * nothing else: every JSON-RPC message from Claude goes to FrameFlow as it is,
 * and every answer comes back as it is. The tools, their checks and the
 * permissions all stay in FrameFlow.
 *
 * Built into one file by scripts/build-claude-extension.mjs and packed into a
 * .mcpb by src/main/claudeExtension.ts, which sets FRAMEFLOW_MCP_URL and
 * FRAMEFLOW_TOKEN for this computer.
 */

import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import type { JSONRPCMessage } from '@modelcontextprotocol/sdk/types.js'

const url = process.env.FRAMEFLOW_MCP_URL || 'http://127.0.0.1:47615/mcp'
const token = process.env.FRAMEFLOW_TOKEN || ''

const STALE_TOKEN =
	'FrameFlow turned this connection away: its access token has changed. In FrameFlow, open Settings › AI, choose Claude app, and press Add again.'
const NOT_RUNNING =
	'FrameFlow is not reachable. Open FrameFlow, and in Settings › AI turn on “Let AI apps edit the open project”. Then try again.'

const claude = new StdioServerTransport()
let frameflow: StreamableHTTPClientTransport | null = null

function connect(): StreamableHTTPClientTransport {
	const transport = new StreamableHTTPClientTransport(new URL(url), {
		requestInit: { headers: { Authorization: `Bearer ${token}` } }
	})
	transport.onmessage = (message) => { void claude.send(message) }
	transport.onerror = (error) => { process.stderr.write(`[frameflow] ${error.message}\n`) }
	transport.onclose = () => { frameflow = null }
	return transport
}

/** A request FrameFlow could not take is answered here, so Claude shows why instead of hanging. */
function refuse(message: JSONRPCMessage, why: string): void {
	if (!('id' in message) || !('method' in message)) return
	void claude.send({ jsonrpc: '2.0', id: message.id, error: { code: -32000, message: why } })
}

claude.onmessage = async (message) => {
	try {
		if (!frameflow) {
			frameflow = connect()
			await frameflow.start()
		}
		await frameflow.send(message)
	} catch (error: any) {
		process.stderr.write(`[frameflow] ${error?.message || error}\n`)
		frameflow = null
		// A 401/403 means FrameFlow answered but no longer knows this token.
		const status = Number(error?.code)
		refuse(message, status === 401 || status === 403 || /\b(401|403)\b|access token/i.test(String(error?.message)) ? STALE_TOKEN : NOT_RUNNING)
	}
}

claude.onclose = () => {
	void frameflow?.close()
	process.exit(0)
}

void claude.start()
