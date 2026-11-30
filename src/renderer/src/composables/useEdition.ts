import { EDITION_FEATURES, type Edition, type EditionFeatures } from '@shared/edition'

/**
 * The build this window runs in, as the preload read it from `process.mas`.
 * A constant: it never changes while the app runs, so it is not reactive.
 */
const edition: Edition = ((window as any).api?.edition as Edition) || 'direct'

export function useEdition(): { edition: Edition; features: EditionFeatures; isMas: boolean } {
	return { edition, features: EDITION_FEATURES[edition], isMas: edition === 'mas' }
}
