<template>
	<SectionHeader title="Account" description="Your FrameFlow account. You need it to export; editing works without it." />

	<template v-if="!store.ready">
		<p class="mt-9 text-xs text-zinc-500">Loading…</p>
	</template>

	<template v-else-if="!store.signedIn">
		<SettingsGroup title="Sign in">
			<div class="max-w-[400px] pt-4">
				<SignInPanel lede="Free. Your videos stay on this Mac." />
			</div>
		</SettingsGroup>
	</template>

	<template v-else>
		<SettingsGroup title="Signed in">
			<div class="flex items-center gap-3.5 py-[18px] hair-b">
				<span class="w-10 h-10 rounded-full bg-zinc-500/15 flex items-center justify-center font-heading font-bold text-base text-zinc-600 dark:text-zinc-300">{{ initial }}</span>
				<div class="flex-1 min-w-0">
					<div v-if="account.name" class="font-semibold text-sm truncate">{{ account.name }}</div>
					<div class="font-mono text-xs text-zinc-500 dark:text-zinc-400 truncate" :class="account.name ? 'mt-0.5' : ''">{{ account.email || 'No email shared' }}</div>
				</div>
				<span class="text-xs text-zinc-500 dark:text-zinc-400">{{ METHOD[account.method || 'password'] }}</span>
			</div>
			<SettingsRow title="Sign out" description="Projects stay on this Mac. You sign in again the next time you export.">
				<button class="h-[30px] px-3.5 rounded-md text-xs font-semibold text-zinc-800 dark:text-zinc-100 ring-1 ring-inset ring-zinc-500/30 hover:bg-zinc-500/10"
					:disabled="!!store.busy" @click="store.signOut()">Sign out</button>
			</SettingsRow>
		</SettingsGroup>

		<SettingsGroup title="Delete account">
			<SettingsRow title="Delete your FrameFlow account"
				description="Removes the account and its sign-in for good. Your projects and videos on this Mac are not touched.">
				<button class="h-[30px] px-3.5 rounded-md text-xs font-semibold text-red-500 dark:text-red-400 ring-1 ring-inset ring-red-400/50 hover:bg-red-500/10"
					:disabled="!!store.busy" @click="confirmOpen = true">Delete account…</button>
			</SettingsRow>
		</SettingsGroup>

		<AppDialog v-model="confirmOpen" title="Delete your FrameFlow account?" size="sm">
			<div class="space-y-2.5 text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
				<p>Your account <span class="font-mono text-zinc-700 dark:text-zinc-300">{{ account.email || 'without an email' }}</span>
					is removed for good<template v-if="account.method === 'apple'">, and Sign in with Apple is disconnected</template>. This can’t be undone.</p>
				<p>Projects, footage and exports on this Mac stay where they are. Your AI keys stay in your Keychain.</p>
				<template v-if="account.method === 'password'">
					<p>Enter your password to confirm.</p>
					<input v-model="password" type="password" autocomplete="current-password" class="field !text-[13px]" aria-label="Password" @keydown.enter="remove" />
				</template>
				<p v-else>For your safety, {{ account.method === 'apple' ? 'Apple' : 'Google' }} may ask you to confirm who you are in your browser first.</p>
				<p v-if="store.error" class="text-red-500" role="alert">{{ store.error }}</p>
			</div>
			<template #footer>
				<button class="btn-text" @click="confirmOpen = false">Cancel</button>
				<button class="h-7 px-4 rounded-md bg-red-600 hover:bg-red-700 text-white text-xs font-semibold disabled:opacity-50"
					:disabled="store.busy === 'delete' || (account.method === 'password' && !password)" @click="remove">
					{{ store.busy === 'delete' ? 'Deleting…' : 'Delete account' }}
				</button>
			</template>
		</AppDialog>
	</template>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { SignInMethod } from '@shared/account'
import { useAccountStore } from '../../stores/accountStore'
import AppDialog from '../AppDialog.vue'
import SignInPanel from '../account/SignInPanel.vue'
import SectionHeader from './SectionHeader.vue'
import SettingsGroup from './SettingsGroup.vue'
import SettingsRow from './SettingsRow.vue'

/** Settings › Account: who is signed in, sign out, and delete the account (App Review 5.1.1(v)). */

const METHOD: Record<SignInMethod, string> = { apple: 'Signed in with Apple', google: 'Signed in with Google', password: 'Signed in with email' }

const store = useAccountStore()
const account = computed(() => store.account)
const initial = computed(() => (account.value.name || account.value.email || '?').trim().charAt(0).toUpperCase())

const confirmOpen = ref(false)
const password = ref('')
watch(confirmOpen, (open) => {
	password.value = ''
	if (open) store.clearError()
})

async function remove() {
	if (await store.deleteAccount(password.value || undefined)) confirmOpen.value = false
}
</script>
