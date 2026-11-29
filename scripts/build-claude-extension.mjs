#!/usr/bin/env node
/**
 * Builds the Claude desktop extension's server: src/extension/claudeBridge.ts
 * and the MCP SDK parts it uses, bundled into one CommonJS file the Claude app
 * runs with its own Node. The app packs it into a .mcpb per computer at run
 * time (src/main/claudeExtension.ts); electron-builder ships it as
 * resources/claude-extension.
 *
 *   node scripts/build-claude-extension.mjs   → out/claude-extension/server/index.js
 */
import { build } from 'esbuild'
import { writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')

await build({
	entryPoints: [join(root, 'src/extension/claudeBridge.ts')],
	outfile: join(root, 'out/claude-extension/server/index.js'),
	bundle: true,
	platform: 'node',
	target: 'node18',
	format: 'cjs',
	minify: true,
	legalComments: 'eof',
	logLevel: 'warning'
})
// CommonJS whatever surrounds it: this repo's package.json says "module", and the
// Claude app's install folder says nothing. The .mcpb carries this file too.
writeFileSync(join(root, 'out/claude-extension/server/package.json'), JSON.stringify({ type: 'commonjs' }) + '\n')
console.log('[claude-extension] built out/claude-extension/server/index.js')
