import type { AccountState } from './account'

/**
 * When does an export need a FrameFlow account?
 *
 * Editing never does. The account is asked for at export, the moment someone
 * has real work worth keeping (decided 2026-11-29 for the App Store launch).
 * Every export funnels through here: the Export dialog (origin 'user') and the
 * chat assistant or an MCP agent asking to export (origin 'agent').
 *
 * When this returns true and no one is signed in:
 * - the Export dialog shows the sign-in panel, then starts the same export;
 * - an agent's export is refused with "sign in first", since an agent cannot
 *   sign in on the person's behalf.
 */

export type ExportOrigin = 'user' | 'agent'

export interface ExportGateRequest {
	/** 'preview' renders the 480p proxies (a draft); 'original' renders from the source files. */
	quality: 'original' | 'preview'
	origin: ExportOrigin
}

/**
 * Every export needs a signed-in account: drafts and full renders alike, from
 * the dialog or from an agent (Navid, 2026-11-29: "require sign-in for every
 * export"). An unverified email still counts as signed in; confirming the
 * address is asked for, not waited on. `request` stays in the signature so a
 * later rule (paid sizes, say) changes only this body.
 */
export function exportNeedsAccount(_request: ExportGateRequest, account: AccountState): boolean {
	return !account.signedIn
}

/** What an agent hears when its export is held for sign-in. */
export const AGENT_EXPORT_NEEDS_ACCOUNT =
	'Exporting needs a FrameFlow account, and nobody is signed in. Ask the person to press Export in FrameFlow once (it asks them to sign in, free), then try again.'
