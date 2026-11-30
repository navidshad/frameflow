/**
 * Which build of FrameFlow this is.
 *
 * - `direct`: the notarized DMG from the website and GitHub. Everything on.
 * - `mas`: the Mac App Store build. It runs in Apple's App Sandbox and goes
 *   through App Review, so a few features that cannot work there are off:
 *   the user's own CLIs (a sandboxed child cannot read `~/.claude` or run a
 *   login shell), URL import (it runs yt-dlp, which updates itself by
 *   downloading code, against guideline 2.5.2), and environment overrides
 *   that point the app at binaries outside its bundle.
 *
 * Electron sets `process.mas` in a MAS build. `FRAMEFLOW_EDITION=mas` turns
 * the same switches on in a development run, so the MAS experience can be
 * tried without signing a MAS build.
 */

export type Edition = 'direct' | 'mas'

export interface EditionFeatures {
	/** Run the user's installed CLIs (Claude Code) as a chat engine. */
	cliEngines: boolean
	/** Import a video from a link (yt-dlp). */
	urlImport: boolean
	/** Download newer yt-dlp builds at runtime. */
	ytdlpUpdates: boolean
	/** Honour FRAMEFLOW_FFMPEG_DIR, FRAMEFLOW_MODELS_DIR and the agent token file path. */
	envOverrides: boolean
}

export const EDITION_FEATURES: Record<Edition, EditionFeatures> = {
	direct: { cliEngines: true, urlImport: true, ytdlpUpdates: true, envOverrides: true },
	mas: { cliEngines: false, urlImport: false, ytdlpUpdates: false, envOverrides: false }
}

/** What a URL import answers in an edition without it. */
export const URL_IMPORT_UNAVAILABLE =
	'Importing from a link isn’t available in the App Store edition of FrameFlow. Download the video, then import the file.'

/**
 * The engine a turn actually runs on. In an edition without CLI engines a
 * saved or requested CLI engine falls back to the Gemini API engine, so an
 * old settings file or a stale chip never strands a turn.
 */
export function engineForEdition<T extends string>(requested: T, features: EditionFeatures): T | 'gemini-api' {
	return !features.cliEngines && requested !== 'gemini-api' ? 'gemini-api' : requested
}

export function resolveEdition(mas: boolean | undefined, env: Record<string, string | undefined>): Edition {
	if (mas) return 'mas'
	return env.FRAMEFLOW_EDITION === 'mas' ? 'mas' : 'direct'
}
