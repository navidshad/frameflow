<template>
	<div role="tablist" aria-label="AI app" class="flex gap-[18px]">
		<button v-for="c in CLIENTS" :key="c.id" type="button" role="tab" :aria-selected="client === c.id"
			class="tab-u !h-7" :class="{ 'tab-u-active': client === c.id }" @click="client = c.id">{{ c.label }}</button>
	</div>

	<!-- Claude app: one click, through a Claude extension -->
	<div v-if="client === 'claude-app'" class="mt-3 hair-t">
		<div class="flex items-center gap-3 py-3 hair-b">
			<span class="step" :class="claudeConnected || added ? 'step-done' : 'step-todo'">{{ claudeConnected || added ? '✓' : '1' }}</span>
			<div class="flex-1 min-w-0">
				<div class="font-semibold text-[13px]">Add FrameFlow to the Claude app</div>
				<div class="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">Opens Claude, which asks you to install the FrameFlow extension.</div>
			</div>
			<button v-if="claudeConnected || added" class="btn-text btn-text-primary !h-auto !px-0" :disabled="adding" @click="addToClaude">Add again</button>
			<button v-else class="btn-fill !h-8 !px-3.5 !text-xs" :disabled="adding" @click="addToClaude">
				<span v-if="adding" class="iconify tabler--loader-2 w-3.5 h-3.5 animate-spin"></span>Add to Claude
			</button>
		</div>
		<div class="flex items-center gap-3 py-3 hair-b">
			<span class="step" :class="claudeConnected ? 'step-done' : 'step-todo'">{{ claudeConnected ? '✓' : '2' }}</span>
			<div class="flex-1 min-w-0">
				<div class="font-semibold text-[13px]">Ask Claude to edit</div>
				<div class="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">Try “cut the pauses out of my latest FrameFlow project”. Each change lands as a revision you can undo.</div>
			</div>
		</div>
		<p v-if="addError" class="mt-2 text-[11px] text-red-500" role="alert">{{ addError }}</p>
	</div>

	<!-- Claude Code and Codex: one command in a terminal -->
	<div v-else-if="client === 'claude' || client === 'codex'" class="mt-3">
		<div class="py-2.5 hair-t hair-b flex gap-3 items-start">
			<code class="flex-1 font-mono text-[11px] leading-[1.7] text-zinc-700 dark:text-zinc-300 whitespace-pre-wrap break-all">{{ snippet }}</code>
		</div>
		<p class="mt-1.5 text-[11px] text-zinc-500">
			{{ CONNECT_HINTS[client] }}
			<button class="btn-text btn-text-primary !h-auto !px-1 !text-[11px] align-baseline" @click="copySnippet">{{ copied === 'snippet' ? 'Copied' : 'Copy' }}</button>
		</p>
	</div>

	<!-- Any other MCP app: the address and the token -->
	<div v-else class="mt-3 hair-t">
		<div class="flex items-center gap-3 py-2.5 hair-b text-xs">
			<span class="w-24 shrink-0 text-zinc-500 dark:text-zinc-400">Address</span>
			<span class="flex-1 font-mono truncate">{{ address }}</span>
		</div>
		<div class="flex items-center gap-3 py-2.5 hair-b text-xs">
			<span class="w-24 shrink-0 text-zinc-500 dark:text-zinc-400">Access token</span>
			<span class="flex-1 font-mono truncate">{{ agent.access?.tokenMasked }}</span>
			<button class="btn-text btn-text-primary !h-auto !px-0 !text-[11px]" @click="copyToken">{{ copied === 'token' ? 'Copied' : 'Copy' }}</button>
		</div>
		<p class="mt-1.5 text-[11px] text-zinc-500">For any app that connects to an MCP server over HTTP. Send the token as <span class="font-mono">Authorization: Bearer …</span></p>
	</div>

	<div v-if="lastCall" class="mt-3 flex items-center gap-2 text-xs">
		<span class="w-[7px] h-[7px] rounded-full bg-accent shrink-0"></span>
		<span class="font-semibold text-accent-dark dark:text-accent-light">Connected</span>
		<span class="text-zinc-500 dark:text-zinc-400">· {{ lastCall }}</span>
	</div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { CONNECT_HINTS, connectSnippet } from '@shared/agent'
import { useAgentStore } from '../../stores/agentStore'

/**
 * How an AI app gets to edit FrameFlow projects, per app. Shown in onboarding
 * and in Settings › AI, the same in both. The Claude app installs an extension
 * (main/claudeExtension.ts); Claude Code and Codex run one command; any other
 * MCP app takes the address and token. The token stays in main: copying asks
 * main to put it on the clipboard.
 */

type Client = 'claude-app' | 'claude' | 'codex' | 'other'
const CLIENTS: { id: Client; label: string }[] = [
	{ id: 'claude-app', label: 'Claude app' },
	{ id: 'claude', label: 'Claude Code' },
	{ id: 'codex', label: 'Codex' },
	{ id: 'other', label: 'Other app' }
]

const api = (window as any).api
const agent = useAgentStore()
const client = ref<Client>('claude-app')

const address = computed(() => agent.access?.url || 'http://127.0.0.1:47615/mcp')
const snippet = computed(() =>
	client.value === 'claude' || client.value === 'codex' ? connectSnippet(client.value, address.value, agent.access?.tokenShort || 'ff_••••') : '')

const copied = ref<'token' | 'snippet' | null>(null)
let copiedTimer: ReturnType<typeof setTimeout> | undefined
const flash = (what: 'token' | 'snippet') => {
	copied.value = what
	clearTimeout(copiedTimer)
	copiedTimer = setTimeout(() => { copied.value = null }, 1500)
}
const copySnippet = async () => {
	if (client.value !== 'claude' && client.value !== 'codex') return
	await api.copyAgentSnippet(client.value)
	flash('snippet')
}
const copyToken = async () => {
	await api.copyAgentToken()
	flash('token')
}

// ===== Claude app =====
const adding = ref(false)
const added = ref(false)
const addError = ref('')
async function addToClaude() {
	adding.value = true
	addError.value = ''
	try {
		const result = await api.installClaudeExtension()
		if (result?.ok) added.value = true
		else addError.value = result?.message || 'Could not add FrameFlow to the Claude app.'
		await agent.refresh()
	} finally {
		adding.value = false
	}
}

/** Claude (app or Code) is or was connected: every Claude client names itself "claude…". */
const claudeSession = computed(() =>
	agent.access?.sessions.find((s) => /claude/i.test(s.clientName)) ??
	agent.access?.recent.find((r) => /claude/i.test(r.clientName)))
const claudeConnected = computed(() => !!claudeSession.value)

const ago = (t: number) => {
	const s = Math.max(0, Math.round((Date.now() - t) / 1000))
	if (s < 60) return 'a moment ago'
	if (s < 3600) return `${Math.round(s / 60)} min ago`
	const d = new Date(t)
	return d.toDateString() === new Date().toDateString()
		? `today ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
		: d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

/** The latest app that called in, live sessions first. */
const lastCall = computed(() => {
	const live = agent.access?.sessions[0]
	if (live) return `${live.clientName} called in ${ago(live.connectedAt)}`
	const past = agent.access?.recent[0]
	return past ? `${past.clientName} called in ${ago(past.startedAt)}` : ''
})

onMounted(() => agent.refresh())
</script>

<style scoped>
.step { @apply w-[22px] h-[22px] rounded-full shrink-0 flex items-center justify-center text-[11px] font-bold font-mono; }
.step-done { @apply bg-accent/15 text-accent-dark dark:text-accent-light; }
.step-todo { @apply bg-zinc-900/[0.07] dark:bg-white/[0.08] text-zinc-500 dark:text-zinc-400; }
</style>
