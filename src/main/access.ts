import { realpathSync } from 'node:fs'
import { app, dialog, type BrowserWindow, type OpenDialogOptions, type OpenDialogReturnValue } from 'electron'
import { settingsManager } from './settings'
import { isMas } from './edition'
import { addBookmarks, isUnderRoot } from './accessRoots'

/**
 * File access that lasts beyond one launch, for the App Store build.
 *
 * In the App Sandbox the app may read a file or folder only while the user
 * has handed it over: picked in an open panel, or dropped on the window. That
 * grant ends when the app quits. A security-scoped bookmark, made by the open
 * panel and saved, brings it back on the next launch. So:
 *
 * - every open panel goes through `openPanel`, which asks for bookmarks and
 *   keeps them (in settings, next to the projects folder);
 * - `restoreAccess` reopens them all at launch, before any project is read;
 * - `hasLastingAccess` tells an import whether a path will still be readable
 *   next time; a file that will not (dropped, or named by an agent) is copied
 *   into the project instead of referenced.
 *
 * Outside the sandbox (the website build) every path is always readable and
 * all of this is a pass-through.
 */

const opened = new Map<string, () => void>()

const real = (p: string): string => {
	try { return realpathSync(p) } catch { return p }
}

function startAccess(root: string, bookmark: string): boolean {
	if (opened.has(root)) return true
	try {
		const stop = app.startAccessingSecurityScopedResource(bookmark) as unknown as () => void
		opened.set(root, typeof stop === 'function' ? stop : () => {})
		return true
	} catch (error) {
		console.warn(`[access] could not reopen ${root}:`, error)
		return false
	}
}

/** Reopen every saved bookmark. Call once at startup, before projects are scanned. */
export function restoreAccess(): void {
	if (!isMas()) return
	const saved = settingsManager.getAccessBookmarks()
	const kept: Record<string, string> = {}
	for (const [root, bookmark] of Object.entries(saved)) {
		if (startAccess(root, bookmark)) kept[root] = bookmark
	}
	// A bookmark that no longer opens (the folder was deleted) is forgotten.
	if (Object.keys(kept).length !== Object.keys(saved).length) settingsManager.setAccessBookmarks(kept)
}

/** dialog.showOpenDialog, keeping access to whatever the user picks. */
export async function openPanel(options: OpenDialogOptions, parent?: BrowserWindow): Promise<OpenDialogReturnValue> {
	const opts: OpenDialogOptions = isMas() ? { ...options, securityScopedBookmarks: true } : options
	const result = parent ? await dialog.showOpenDialog(parent, opts) : await dialog.showOpenDialog(opts)
	if (isMas() && !result.canceled && result.bookmarks?.length) {
		const entries = result.filePaths.map((path, i) => ({ path, bookmark: result.bookmarks?.[i] || '' }))
		settingsManager.setAccessBookmarks(addBookmarks(settingsManager.getAccessBookmarks(), entries))
		for (const { path, bookmark } of entries) if (bookmark) startAccess(path, bookmark)
	}
	return result
}

/** Will `target` still be readable after a relaunch? Always true outside the sandbox. */
export function hasLastingAccess(target: string): boolean {
	if (!isMas()) return true
	const roots = [settingsManager.getTempDir(), app.getPath('videos'), ...opened.keys()]
	const all = [...roots, ...roots.map(real)]
	return isUnderRoot(target, all) || isUnderRoot(real(target), all)
}
