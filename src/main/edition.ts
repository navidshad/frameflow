import { EDITION_FEATURES, resolveEdition, type Edition, type EditionFeatures } from '@shared/edition'

/** This process's edition. Fixed for the life of the app; see @shared/edition. */
export const edition: Edition = resolveEdition((process as { mas?: boolean }).mas, process.env)

export const features: EditionFeatures = EDITION_FEATURES[edition]

export const isMas = (): boolean => edition === 'mas'
