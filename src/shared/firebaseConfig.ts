/**
 * The Firebase web app "FrameFlow desktop" in project frameflow-prod.
 *
 * These are public identifiers, not secrets: every Firebase web client ships them.
 * What a client may do is decided by Firebase Authentication's own settings
 * (enabled providers, authorized domains), not by keeping these hidden.
 * Regenerate with: firebase apps:sdkconfig WEB <appId> --project frameflow-prod
 */
export const FIREBASE_CONFIG = {
	apiKey: "AIzaSyCt2Ef1bvOn8Ar7lRSzbI0mx5KcM3_qseg",
	authDomain: "frameflow-prod.firebaseapp.com",
	projectId: "frameflow-prod",
	appId: "1:430394082949:web:b88d6daa7e45bc14524bec",
	messagingSenderId: "430394082949"
} as const

/** Where the browser sign-in page lives (landing/auth.html on Firebase Hosting). */
export const SIGN_IN_PAGE = 'https://frameflow-prod.web.app/auth'
