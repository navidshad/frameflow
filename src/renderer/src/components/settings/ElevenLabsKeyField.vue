<template>
	<label :for="id" :class="showLabel ? 'lbl block' : 'sr-only'">{{ showLabel ? 'API key' : 'ElevenLabs API key' }}</label>
	<input :id="id" v-model="draft" type="password" class="field font-mono" autocomplete="off" spellcheck="false"
		:placeholder="saved ? 'A key is saved. Paste a new one to replace it.' : 'Paste your ElevenLabs key'"
		@keydown.enter="save" />
	<div class="mt-1.5 flex gap-4">
		<button class="btn-text btn-text-primary !px-0" :disabled="!draft.trim() || busy" @click="save">Save</button>
		<button v-if="saved" class="btn-text !px-0" :disabled="busy" @click="remove">Remove</button>
	</div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useAudioStore } from '../../stores/audioStore'

/**
 * The ElevenLabs key: paste, save, remove. One control, shown in Settings › AI
 * and in Settings › Audio, so the same key looks and works the same in both.
 */

withDefaults(defineProps<{ id?: string; /** Off where the row's title already names it. */ showLabel?: boolean }>(), { id: 'el-key', showLabel: true })

const audio = useAudioStore()
const draft = ref('')
const busy = ref(false)
const saved = computed(() => !!audio.statusOf('elevenlabs')?.keySaved)

async function save() {
	const key = draft.value.trim()
	if (!key || busy.value) return
	busy.value = true
	try {
		await audio.saveElevenLabsKey(key)
		draft.value = ''
	} finally {
		busy.value = false
	}
}

async function remove() {
	busy.value = true
	try { await audio.saveElevenLabsKey('') } finally { busy.value = false }
}
</script>
