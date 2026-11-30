import path from 'node:path'

/**
 * Pure helpers for sandbox access (see ./access.ts). No Electron, so tests run them.
 */

/** Is `target` one of `roots` or inside one? Paths are compared resolved, and case-sensitively. */
export function isUnderRoot(target: string, roots: Iterable<string>): boolean {
	const t = path.resolve(target)
	for (const root of roots) {
		if (!root) continue
		const r = path.resolve(root)
		if (t === r || t.startsWith(r.endsWith(path.sep) ? r : r + path.sep)) return true
	}
	return false
}

/** Most bookmarks a settings file keeps. Each is a few hundred bytes. */
export const MAX_BOOKMARKS = 400

/**
 * The bookmark list after adding `entries`: newest last, one per path, and
 * capped so a settings file cannot grow without end. A path that is already
 * inside a kept root is not added: the root's bookmark already covers it.
 */
export function addBookmarks(
	saved: Record<string, string>,
	entries: Array<{ path: string; bookmark: string }>,
	max = MAX_BOOKMARKS
): Record<string, string> {
	const out: Record<string, string> = { ...saved }
	for (const { path: p, bookmark } of entries) {
		if (!bookmark) continue
		const others = Object.keys(out).filter((k) => k !== p)
		if (isUnderRoot(p, others)) continue
		delete out[p]
		out[p] = bookmark
	}
	const keys = Object.keys(out)
	for (const k of keys.slice(0, Math.max(0, keys.length - max))) delete out[k]
	return out
}
