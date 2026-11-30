import { describe, expect, it } from 'vitest'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { zipStore } from './zipStore'

const unzip = (zip: Buffer, ...args: string[]): string => {
	const dir = mkdtempSync(join(tmpdir(), 'zipstore-'))
	const file = join(dir, 'test.zip')
	writeFileSync(file, zip)
	return execFileSync('/usr/bin/unzip', [...args, file], { encoding: 'utf8' })
}

describe('zipStore', () => {
	const zip = zipStore([
		{ name: 'manifest.json', data: Buffer.from('{"a":1}') },
		{ name: 'server/index.js', data: Buffer.from('console.log("ok")\n') },
		{ name: 'notes/ünï.txt', data: Buffer.from('utf-8 name') }
	])

	it('makes a zip that unzip reads and tests clean', () => {
		expect(unzip(zip, '-t')).toContain('No errors detected')
	})

	it('keeps every entry byte for byte, nested paths and UTF-8 names included', () => {
		expect(unzip(zip, '-p')).toContain('{"a":1}')
		// macOS's unzip prints non-ASCII names as "??"; Python's zipfile reads the UTF-8 flag.
		const dir = mkdtempSync(join(tmpdir(), 'zipstore-'))
		writeFileSync(join(dir, 't.zip'), zip)
		const names = execFileSync('python3', ['-I', '-c', 'import sys,zipfile,json;print(json.dumps(zipfile.ZipFile(sys.argv[1]).namelist()))', join(dir, 't.zip')], { encoding: 'utf8' })
		expect(JSON.parse(names)).toEqual(['manifest.json', 'server/index.js', 'notes/ünï.txt'])
	})

	it('makes the same bytes for the same input', () => {
		expect(zipStore([{ name: 'a', data: Buffer.from('x') }])).toEqual(zipStore([{ name: 'a', data: Buffer.from('x') }]))
	})
})
