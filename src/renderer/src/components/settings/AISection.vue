<template>
	<SectionHeader title="AI" description="The keys FrameFlow uses, and the AI apps that can edit your projects." />

	<SettingsGroup title="Keys">
		<SettingsRow title="Gemini API key" description="Transcripts, scene descriptions, images and FrameFlow’s assistant." top>
			<div class="field gap-2.5">
				<template v-if="saved && !replacing">
					<span class="flex-1 font-mono tracking-wider">{{ masked }}</span>
					<span :class="TAG + ' text-accent bg-accent/10'">Saved</span>
				</template>
				<template v-else>
					<label for="gemini-key" class="sr-only">Gemini API key</label>
					<input id="gemini-key" v-model="draft" type="password" placeholder="Paste your Gemini API key" autocomplete="off"
						spellcheck="false" class="flex-1 bg-transparent outline-none font-mono text-xs" @keydown.enter="save" />
				</template>
			</div>
			<div class="mt-1.5 flex gap-4">
				<button v-if="saved && !replacing" class="btn-text btn-text-primary !px-0" @click="replacing = true">Replace key</button>
				<template v-else>
					<button class="btn-text btn-text-primary !px-0" :disabled="!draft.trim()" @click="save">Save key</button>
					<button v-if="saved" class="btn-text !px-0" @click="cancel">Cancel</button>
				</template>
			</div>
		</SettingsRow>
		<SettingsRow title="ElevenLabs API key" description="Generated voices, sound effects and music. Optional: the built-in synth works without it." top>
			<ElevenLabsKeyField id="ai-el-key" :show-label="false" />
		</SettingsRow>
		<!-- The website build can also chat through the Claude Code CLI; the App Store build cannot run it. -->
		<SettingsRow v-if="features.cliEngines" title="Claude Code">
			<template #aside>
				<div class="font-mono text-[11px] text-zinc-500 dark:text-zinc-400 mt-[3px]">{{ claudeWhere }}</div>
			</template>
			<div class="flex items-center gap-2.5">
				<span :class="[TAG, claudeBadge.cls]">{{ claudeBadge.text }}</span>
				<span v-if="claudeDetection?.status === 'signed-in'" class="text-xs text-zinc-500 dark:text-zinc-400">Pick it from the engine chip in the chat bar</span>
			</div>
		</SettingsRow>
	</SettingsGroup>

	<SettingsGroup title="AI apps">
		<SettingsRow title="Let AI apps edit the open project"
			:description="agent.access?.running ? 'Over MCP. Only this Mac can connect.' : 'Over MCP. Off: nothing is listening.'">
			<div class="flex gap-3.5" role="radiogroup" aria-label="AI apps">
				<button v-for="opt in ([false, true] as const)" :key="String(opt)" role="radio" :aria-checked="enabled === opt"
					class="tab-u !h-7" :class="{ 'tab-u-active': enabled === opt }" :disabled="busy" @click="setEnabled(opt)">{{ opt ? 'On' : 'Off' }}</button>
			</div>
			<p v-if="agent.access?.error" class="mt-2 text-xs text-red-500">{{ agent.access.error }}</p>
		</SettingsRow>
		<div class="pt-4">
			<ConnectAppPanel />
		</div>
		<p class="mt-3.5 text-[11px] text-zinc-500">What an app may do (export, paid audio) and its access token are under Advanced › Agent access.</p>
	</SettingsGroup>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { STATUS_LABEL, STATUS_TONE } from '@shared/engines'
import { useAgentStore } from '../../stores/agentStore'
import { useAudioStore } from '../../stores/audioStore'
import { useEngineStore } from '../../stores/engineStore'
import { useEdition } from '../../composables/useEdition'
import ConnectAppPanel from '../account/ConnectAppPanel.vue'
import ElevenLabsKeyField from './ElevenLabsKeyField.vue'
import SectionHeader from './SectionHeader.vue'
import SettingsGroup from './SettingsGroup.vue'
import SettingsRow from './SettingsRow.vue'

/**
 * Settings › AI, one of the three sections everyone sees: the keys, and AI
 * apps (MCP). Which model does which job, limits and permissions are behind
 * "Show advanced settings".
 */

const TAG = 'text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded whitespace-nowrap '
const TONE: Record<string, string> = {
	green: 'text-accent bg-accent/10',
	zinc: 'text-zinc-500 dark:text-zinc-400 bg-zinc-500/10',
	amber: 'text-amber-600 dark:text-amber-400 bg-amber-500/10',
	red: 'text-red-500 bg-red-500/10'
}

const api = (window as any).api
const { features } = useEdition()
const agent = useAgentStore()
const engine = useEngineStore()

// ===== Gemini key: shown masked; "Replace key" opens an empty field =====
const saved = ref('')
const draft = ref('')
const replacing = ref(false)
const masked = computed(() => `${'•'.repeat(12)}${saved.value.slice(-4)}`)
async function save() {
	const key = draft.value.trim()
	if (!key) return
	await api.setGeminiApiKey(key)
	saved.value = key
	draft.value = ''
	replacing.value = false
}
function cancel() {
	draft.value = ''
	replacing.value = false
}

// ===== Claude Code (website build) =====
const claudeDetection = computed(() => engine.detectionFor('claude-code'))
const claudeBadge = computed(() => {
	const d = claudeDetection.value
	if (!d) return { text: engine.detecting ? '…' : 'Unknown', cls: TONE.zinc }
	return { text: STATUS_LABEL[d.status], cls: TONE[STATUS_TONE[d.status]] }
})
const claudeWhere = computed(() => {
	const d = claudeDetection.value
	if (!d) return 'Looking…'
	if (d.status === 'missing') return 'Not on this computer'
	return [d.version ? `v${d.version}` : null, d.displayPath].filter(Boolean).join(' · ')
})

// ===== AI apps =====
const enabled = computed(() => !!agent.access?.enabled)
const busy = ref(false)
async function setEnabled(on: boolean) {
	if (on === enabled.value) return
	busy.value = true
	try { agent.access = await api.setAgentAccessEnabled(on) } finally { busy.value = false }
}

onMounted(async () => {
	saved.value = (await api.getGeminiApiKey()) || ''
	void useAudioStore().load()
	if (!engine.loaded) await engine.load()
})
</script>
