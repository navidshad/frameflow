import { contextBridge, ipcRenderer, webUtils } from 'electron'
import type { ThreadType } from '@shared/types'
import { resolveEdition } from '@shared/edition'

const api = {
	/** 'mas' in the Mac App Store build (or FRAMEFLOW_EDITION=mas), else 'direct'. See @shared/edition. */
	edition: resolveEdition((process as { mas?: boolean }).mas, process.env),
	/** The real path of a file dropped on the window. */
	pathForFile: (file: File): string => webUtils.getPathForFile(file),
	selectVideo: () => ipcRenderer.invoke('select-video'),
	// FrameFlow account: Apple/Google sign-in in the browser, and the state main keeps for agents.
	authBrowserSignIn: (provider: 'apple' | 'google') => ipcRenderer.invoke('auth-browser-sign-in', provider),
	authBrowserCancel: () => ipcRenderer.invoke('auth-browser-cancel'),
	setAccountState: (state: unknown) => ipcRenderer.send('auth-state', state),
	fetchVideoFormats: (url: string) => ipcRenderer.invoke('fetch-video-formats', url),
	downloadVideo: (url: string, resolution?: string) => ipcRenderer.invoke('download-video', url, resolution),
	onDownloadProgress: (callback: (percent: number) => void) => {
		const listener = (_event: any, percent: number) => callback(percent)
		ipcRenderer.on('download-progress', listener)
		return () => ipcRenderer.removeListener('download-progress', listener)
	},
	checkSystemRequirements: () => ipcRenderer.invoke('check-system-requirements'),
	startPipeline: (data: { threadId: string; userPromptMessageId: string; newAiMessageId: string; editReferenceMessageId?: string }) =>
		ipcRenderer.invoke('start-pipeline', data),
	abortPipeline: (messageId: string) => ipcRenderer.invoke('abort-pipeline', messageId),
	onPipelineUpdate: (callback: (data: any) => void) => {
		const listener = (_event: any, data: any) => callback(data)
		ipcRenderer.on('pipeline-update', listener)
		return () => ipcRenderer.removeListener('pipeline-update', listener)
	},
	getBackgroundTasks: (threadId: string) => ipcRenderer.invoke('get-background-tasks', threadId),
	debugLog: (...args: any[]) => ipcRenderer.invoke('debug-log', ...args),
	onBackgroundTaskUpdate: (callback: (data: any) => void) => {
		const listener = (_event: any, data: any) => callback(data)
		ipcRenderer.on('background-task-update', listener)
		return () => ipcRenderer.removeListener('background-task-update', listener)
	},
	installDependency: (name: string) => ipcRenderer.invoke('install-dependency', name),
	getDependencyStatus: (name: string) => ipcRenderer.invoke('get-dependency-status', name),
	onDependencyUpdate: (callback: (data: any) => void) => {
		const listener = (_event: any, data: any) => callback(data)
		ipcRenderer.on('dependency-update', listener)
		return () => ipcRenderer.removeListener('dependency-update', listener)
	},
	onThreadUpdated: (callback: (thread: any) => void) => {
		const listener = (_event: any, thread: any) => callback(thread)
		ipcRenderer.on('thread-updated', listener)
		return () => ipcRenderer.removeListener('thread-updated', listener)
	},
	getTempDir: () => ipcRenderer.invoke('get-temp-dir'),
	setTempDir: () => ipcRenderer.invoke('set-temp-dir'),
	resetTempDir: () => ipcRenderer.invoke('reset-temp-dir'),
	openTempDir: () => ipcRenderer.invoke('open-temp-dir'),
	isSetupComplete: () => ipcRenderer.invoke('is-setup-complete'),
	setupState: () => ipcRenderer.invoke('setup-state'),
	setupCheckFolder: (path: string) => ipcRenderer.invoke('setup-check-folder', path),
	setupPickFolder: () => ipcRenderer.invoke('setup-pick-folder'),
	setupTestGeminiKey: (key: string) => ipcRenderer.invoke('setup-test-gemini-key', key),
	setupComplete: (payload: unknown) => ipcRenderer.invoke('setup-complete', payload),
	getGeminiApiKey: () => ipcRenderer.invoke('get-gemini-api-key'),
	isTempDirUnsafe: () => ipcRenderer.invoke('is-temp-dir-unsafe'),
	setGeminiApiKey: (key: string) => ipcRenderer.invoke('set-gemini-api-key', key),
	getModelSettings: () => ipcRenderer.invoke('get-model-settings'),
	setModelSettings: (settings: any) => ipcRenderer.invoke('set-model-settings', settings),
	resetModelSettings: () => ipcRenderer.invoke('reset-model-settings'),
	// Timeline Video Editor
	createEditorProject: (title?: string) => ipcRenderer.invoke('create-editor-project', { title }),
	previewThumbnailBrief: (threadId: string) => ipcRenderer.invoke('preview-thumbnail-brief', { threadId }),
	createThumbnailProject: (threadId: string, options?: { prompt?: string; expectedFrameCount?: number }) =>
		ipcRenderer.invoke('create-thumbnail-project', { threadId, ...options }),
	renameEditorProject: (data: { threadId: string, title: string }) =>
		ipcRenderer.invoke('rename-editor-project', data),
	saveEditorDoc: (data: { threadId: string, patch: any }) =>
		ipcRenderer.invoke('save-editor-doc', data),
	addMediaAsset: (data: { threadId: string, filePath: string, name?: string, discardUnreadable?: boolean }) =>
		ipcRenderer.invoke('add-media-asset', data),
	pickMedia: (options?: { folders?: boolean }) => ipcRenderer.invoke('pick-media', options ?? {}),
	expandMediaPaths: (paths: string[]) => ipcRenderer.invoke('expand-media-paths', { paths }),
	importMediaUrl: (data: { threadId: string, url: string, resolution?: string }) =>
		ipcRenderer.invoke('import-media-url', data),
	removeMediaAsset: (data: { threadId: string, assetId: string }) =>
		ipcRenderer.invoke('remove-media-asset', data),
	ensureProxyTags: (threadId: string) => ipcRenderer.invoke('ensure-proxy-tags', threadId),
	preprocessMedia: (data: { threadId: string, assetId: string, steps?: string[], sensitivity?: number, lane?: 'words' | 'picture' }) =>
		ipcRenderer.invoke('preprocess-media', data),
	findSilence: (data: { threadId: string, assetId: string, noiseDb?: number, minDurationSec?: number }) =>
		ipcRenderer.invoke('find-silence', data),
	buildMulticam: (data: { threadId: string, assetIds: string[], existing?: unknown, name?: string }) =>
		ipcRenderer.invoke('multicam-build', data),
	findSpeakers: (data: { threadId: string, group: unknown, speakers?: number }) =>
		ipcRenderer.invoke('multicam-speakers', data),
	onMulticamProgress: (callback: (data: { threadId: string, fraction: number, label: string }) => void) => {
		const listener = (_event: any, data: any) => callback(data)
		ipcRenderer.on('multicam-progress', listener)
		return () => ipcRenderer.removeListener('multicam-progress', listener)
	},
	getAudioAnalysis: (data: { threadId: string, assetId: string }) =>
		ipcRenderer.invoke('editor-audio-analysis', data),
	audioProviders: () => ipcRenderer.invoke('audio-providers-status'),
	setElevenLabsKey: (key: string) => ipcRenderer.invoke('audio-set-elevenlabs-key', key),
	updateAudioSettings: (patch: unknown) => ipcRenderer.invoke('audio-update-settings', patch),
	estimateAudio: (request: unknown) => ipcRenderer.invoke('audio-estimate', request),
	audioVoices: (provider: string) => ipcRenderer.invoke('audio-voices', provider),
	audioAccount: (provider: string) => ipcRenderer.invoke('audio-account', provider),
	audioModels: (provider: string, refresh = false) => ipcRenderer.invoke('audio-models', { provider, refresh }),
	answerAudioProposal: (id: string, answer: unknown) => ipcRenderer.invoke('audio-proposal-answer', { id, answer }),
	audioNotes: () => ipcRenderer.invoke('audio-notes'),
	removeAudioNote: (target: unknown) => ipcRenderer.invoke('audio-notes-remove', target),
	setProjectAudioAuto: (threadId: string, auto: boolean) => ipcRenderer.invoke('audio-project-auto', { threadId, auto }),
	onAudioProposal: (callback: (proposal: unknown) => void) => {
		const listener = (_event: unknown, proposal: unknown) => callback(proposal)
		ipcRenderer.on('audio-proposal', listener)
		return () => ipcRenderer.removeListener('audio-proposal', listener)
	},
	generateAudio: (data: { threadId: string, request: unknown }) => ipcRenderer.invoke('audio-generate', data),
	previewSound: (data: { threadId: string, recipe: unknown }) =>
		ipcRenderer.invoke('editor-sound-preview', data),
	ensureSoundAsset: (data: { threadId: string, recipe: unknown }) =>
		ipcRenderer.invoke('editor-sound-asset', data),
	clearAssetData: (data: { threadId: string, assetId: string, kind: 'transcript' | 'descriptions' }) =>
		ipcRenderer.invoke('clear-asset-data', data),
	mergeClips: (data: { threadId: string, assetId: string, clipIds: string[] }) =>
		ipcRenderer.invoke('merge-clips', data),
	splitClip: (data: { threadId: string, assetId: string, clipId: string, atSec?: number }) =>
		ipcRenderer.invoke('split-clip', data),
	onEditorImportProgress: (callback: (data: { threadId: string, assetId: string, url?: string, percent: number, phase?: 'updating-ytdlp' | 'retrying' }) => void) => {
		const listener = (_event: any, data: any) => callback(data)
		ipcRenderer.on('editor-import-progress', listener)
		return () => ipcRenderer.removeListener('editor-import-progress', listener)
	},
	onEditorSilenceProgress: (callback: (data: { assetId: string, percent: number }) => void) => {
		const listener = (_event: any, data: any) => callback(data)
		ipcRenderer.on('editor-silence-progress', listener)
		return () => ipcRenderer.removeListener('editor-silence-progress', listener)
	},
	// `doc` = in-memory timeline snapshot at click time (render detaches from the live doc)
	exportEditorTimeline: (data: {
		threadId: string, quality: 'original' | 'preview', doc?: unknown, format?: 'h264' | 'h265' | 'prores', height?: number
	}) =>
		ipcRenderer.invoke('export-editor-timeline', data),
	abortEditorRender: (data: { renderId: string }) =>
		ipcRenderer.invoke('abort-editor-render', data),
	// Draw the project's motion layers in the background so an export finds them ready.
	prerenderMotion: (data: { threadId: string; doc: unknown }) =>
		ipcRenderer.invoke('prerender-motion', data),
	onMotionPrerenderProgress: (callback: (data: { threadId: string; done: number; total: number; running: boolean }) => void) => {
		const listener = (_event: any, data: any) => callback(data)
		ipcRenderer.on('motion-prerender-progress', listener)
		return () => ipcRenderer.removeListener('motion-prerender-progress', listener)
	},
	getEditorTranscripts: (threadId: string) =>
		ipcRenderer.invoke('get-editor-transcripts', threadId),
	// Object tracks (faces, followed things): what a following motion layer is drawn from.
	getObjectTracks: (threadId: string) =>
		ipcRenderer.invoke('get-object-tracks', threadId),
	onObjectTracksChanged: (callback: (data: { threadId: string }) => void) => {
		const listener = (_event: any, data: any) => callback(data)
		ipcRenderer.on('object-tracks-changed', listener)
		return () => ipcRenderer.removeListener('object-tracks-changed', listener)
	},
	getEffectPacks: () => ipcRenderer.invoke('get-effect-packs'),
	renderExactFrame: (data: { threadId: string; doc: unknown; timeSec: number }) =>
		ipcRenderer.invoke('render-exact-frame', data),
	ensureTransitionPreview: (data: {
		threadId: string; doc: unknown; outgoingId: string; incomingId: string
	}) => ipcRenderer.invoke('ensure-transition-preview', data),
	onEditorRenderProgress: (callback: (data: any) => void) => {
		const listener = (_event: any, data: any) => callback(data)
		ipcRenderer.on('editor-render-progress', listener)
		return () => ipcRenderer.removeListener('editor-render-progress', listener)
	},
	captureFramePrompt: (data: { threadId: string; doc: unknown; timeSec: number }) =>
		ipcRenderer.invoke('capture-prompt-frame', data),
	runEditorPrompt: (data: { threadId: string, prompt: string, baseStepId: string, selectedItemIds: string[], playheadSec: number, widen?: string, engine?: string, attachments?: unknown[] }) =>
		ipcRenderer.invoke('run-editor-prompt', data),
	abortEditorPrompt: (data: { threadId: string, turnId: string }) =>
		ipcRenderer.invoke('abort-editor-prompt', data),
	resetEngineConversation: (data: { threadId: string }) =>
		ipcRenderer.invoke('reset-engine-conversation', data),
	updateEditorTurn: (data: { threadId: string, turnId: string, patch: { resultStepId?: string, revisionId?: string } }) =>
		ipcRenderer.invoke('update-editor-turn', data),
	onEditorTurnUpdate: (callback: (data: any) => void) => {
		const listener = (_event: any, data: any) => callback(data)
		ipcRenderer.on('editor-turn-update', listener)
		return () => ipcRenderer.removeListener('editor-turn-update', listener)
	},
	getEditorHistory: (threadId: string) => ipcRenderer.invoke('get-editor-history', threadId),
	pushEditorStep: (data: { threadId: string, step: any, keyframe?: any }) =>
		ipcRenderer.invoke('push-editor-step', data),
	setEditorHistoryPointer: (data: { threadId: string, currentStepId: string }) =>
		ipcRenderer.invoke('set-editor-history-pointer', data),
	clearEditorHistory: (data: { threadId: string }) =>
		ipcRenderer.invoke('clear-editor-history', data),
	getEditorRevisions: (threadId: string) => ipcRenderer.invoke('get-editor-revisions', threadId),
	getEditorRevisionSnapshot: (data: { threadId: string, revisionId: string }) =>
		ipcRenderer.invoke('get-editor-revision-snapshot', data),
	pushEditorRevision: (data: { threadId: string, revision: any }) =>
		ipcRenderer.invoke('push-editor-revision', data),
	replaceEditorRevision: (data: { threadId: string, revision: any }) =>
		ipcRenderer.invoke('replace-editor-revision', data),
	deleteEditorRevisions: (data: { threadId: string, ids: string[] }) =>
		ipcRenderer.invoke('delete-editor-revisions', data),
	// Thread Management
	createThread: (data: { videoPath?: string, videoName: string, imagePaths?: string[], type?: ThreadType }) =>
		ipcRenderer.invoke('create-thread', data),
	getAllThreads: () => ipcRenderer.invoke('get-all-threads'),
	getThread: (id: string) => ipcRenderer.invoke('get-thread', id),
	deleteThread: (id: string, options?: { deleteFiles?: boolean }) => ipcRenderer.invoke('delete-thread', id, options),
	deleteAllThreads: () => ipcRenderer.invoke('delete-all-threads'),
	addMessage: (threadId: string, message: any) =>
		ipcRenderer.invoke('add-message', { threadId, message }),
	saveNodePositions: (threadId: string, positions: Record<string, { x: number; y: number }>) =>
		ipcRenderer.invoke('save-node-positions', { threadId, positions }),
	removeMessage: (threadId: string, messageId: string) =>
		ipcRenderer.invoke('remove-message', { threadId, messageId }),
	removeSingleMessage: (threadId: string, messageId: string) =>
		ipcRenderer.invoke('remove-single-message', { threadId, messageId }),
	updateMessage: (threadId: string, messageId: string, updates: any) =>
		ipcRenderer.invoke('update-message', { threadId, messageId, updates }),
	toggleReferenceFrame: (threadId: string, filePath: string) =>
		ipcRenderer.invoke('toggle-reference-frame', { threadId, filePath }),
	showConfirmation: (options: { title: string, message: string, detail?: string, type?: string, buttons?: string[], defaultId?: number, cancelId?: number }) =>
		ipcRenderer.invoke('show-confirmation', options),
	saveVideo: (sourcePath: string) => ipcRenderer.invoke('save-video', sourcePath),
	openThreadDir: (threadId: string) => ipcRenderer.invoke('open-thread-dir', threadId),
	listEditorExports: (threadId: string) => ipcRenderer.invoke('list-editor-exports', threadId),
	revealEditorExport: (threadId: string, filePath: string) =>
		ipcRenderer.invoke('reveal-editor-export', { threadId, filePath }),
	openEditorExport: (threadId: string, filePath: string) =>
		ipcRenderer.invoke('open-editor-export', { threadId, filePath }),
	getVideoMetadata: (filePath: string) => ipcRenderer.invoke('get-video-metadata', filePath),
	showOpenDialog: (options: any) => ipcRenderer.invoke('show-open-dialog', options),
	upscaleImage: (data: { threadId: string, messageId: string, imagePath: string, upscaleFactor: string }) => 
		ipcRenderer.invoke('upscale-image', data),
	improviseMessage: (threadId: string, messageId: string) =>
		ipcRenderer.invoke('improvise-message', { threadId, messageId }),
	getModelMetadata: () => ipcRenderer.invoke('get-model-metadata'),
	// Custom HTML motion layers: the determinism probe and the saved-template library.
	probeMotionPage: (input: { html: string; definition: any; frame: { width: number; height: number }; kit?: any }) =>
		ipcRenderer.invoke('motion-probe', input),
	listMotionTemplates: () => ipcRenderer.invoke('motion-templates-list'),
	saveMotionTemplate: (input: { label: string; description?: string; html: string; definition?: any; author?: string }) =>
		ipcRenderer.invoke('motion-templates-save', input),
	deleteMotionTemplate: (id: string) => ipcRenderer.invoke('motion-templates-delete', id),
	// Agent access (MCP). The token itself never reaches the renderer.
	getAgentAccess: () => ipcRenderer.invoke('get-agent-access'),
	setAgentAccessEnabled: (enabled: boolean) => ipcRenderer.invoke('set-agent-access-enabled', enabled),
	setAgentPermission: (key: 'edit' | 'html' | 'export' | 'sound' | 'generate', value: boolean | 'off' | 'ask' | 'auto') =>
		ipcRenderer.invoke('set-agent-permission', { key, value }),
	copyAgentToken: () => ipcRenderer.invoke('copy-agent-token'),
	copyAgentSnippet: (kind: 'claude' | 'codex') => ipcRenderer.invoke('copy-agent-snippet', kind),
	newAgentToken: () => ipcRenderer.invoke('new-agent-token'),
	installClaudeExtension: () => ipcRenderer.invoke('install-claude-extension'),
	disconnectAgentSession: (sessionId: string) => ipcRenderer.invoke('disconnect-agent-session', sessionId),
	onAgentAccessState: (callback: (state: any) => void) => {
		const listener = (_event: any, state: any) => callback(state)
		ipcRenderer.on('agent-access-state', listener)
		return () => ipcRenderer.removeListener('agent-access-state', listener)
	},
	onAgentActivity: (callback: (activity: any) => void) => {
		const listener = (_event: any, activity: any) => callback(activity)
		ipcRenderer.on('agent-activity', listener)
		return () => ipcRenderer.removeListener('agent-activity', listener)
	},
	// Rounds: who holds the project, and the MCP conversation the chat shows.
	getAgentRounds: (threadId: string) => ipcRenderer.invoke('get-agent-rounds', threadId),
	stopAgentRound: () => ipcRenderer.invoke('stop-agent-round'),
	onAgentRoundsEvent: (callback: (event: any) => void) => {
		const listener = (_event: any, event: any) => callback(event)
		ipcRenderer.on('agent-rounds-event', listener)
		return () => ipcRenderer.removeListener('agent-rounds-event', listener)
	},
	// AI engine: Gemini API or the user's own CLI.
	getEngines: () => ipcRenderer.invoke('get-engines'),
	detectEngines: () => ipcRenderer.invoke('detect-engines'),
	setEngineSettings: (patch: any) => ipcRenderer.invoke('set-engine-settings', patch),
	onEngineState: (callback: (state: any) => void) => {
		const listener = (_event: any, state: any) => callback(state)
		ipcRenderer.on('engine-state', listener)
		return () => ipcRenderer.removeListener('engine-state', listener)
	},
	/** What FrameFlow's own engine is doing, for the monitor and media list. */
	onEngineActivity: (callback: (activity: any) => void) => {
		const listener = (_event: any, activity: any) => callback(activity)
		ipcRenderer.on('engine-activity', listener)
		return () => ipcRenderer.removeListener('engine-activity', listener)
	},
	// The live-document bridge: main asks, the editor store answers.
	onMcpRequest: (callback: (request: { id: string; kind: string; payload: any }) => void) => {
		const listener = (_event: any, request: any) => callback(request)
		ipcRenderer.on('mcp-request', listener)
		return () => ipcRenderer.removeListener('mcp-request', listener)
	},
	mcpRespond: (response: { id: string; ok: boolean; result?: unknown; error?: string }) =>
		ipcRenderer.send('mcp-response', response)
}

if (process.contextIsolated) {
	try {
		contextBridge.exposeInMainWorld('api', api)
	} catch (error) {
		console.error('[Preload] Failed to expose API:', error)
	}
} else {
	// @ts-ignore
	window.api = api
}