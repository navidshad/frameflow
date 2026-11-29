<template>
	<!-- ===== Waiting for the browser ===== -->
	<div v-if="waitingFor" class="space-y-3">
		<div class="flex gap-3.5 items-start py-3 hair-b">
			<span class="iconify tabler--loader-2 w-6 h-6 text-primary animate-spin shrink-0"></span>
			<div class="min-w-0">
				<div class="font-semibold text-[13px]">Finish signing in in your browser</div>
				<p class="mt-1 text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
					We opened the FrameFlow sign-in page in your browser. Choose
					<span class="font-semibold text-zinc-700 dark:text-zinc-300">{{ waitingFor === 'apple' ? 'Continue with Apple' : 'Continue with Google' }}</span>
					there. When you’re done, FrameFlow picks it up by itself.
				</p>
			</div>
		</div>
		<div class="flex items-center justify-between text-xs">
			<span class="text-zinc-500 dark:text-zinc-400">Closed the page by mistake?</span>
			<button class="btn-text btn-text-primary !h-auto !px-0" @click="browser(waitingFor)">Open it again</button>
		</div>
		<div class="flex items-center justify-between text-xs">
			<span class="text-zinc-500 dark:text-zinc-400">Want another way in?</span>
			<button class="btn-text btn-text-primary !h-auto !px-0" @click="cancelWaiting">Use Google or email</button>
		</div>
	</div>

	<!-- ===== Email ===== -->
	<form v-else-if="mode !== 'choose'" class="space-y-3.5" @submit.prevent="submitEmail">
		<div role="tablist" aria-label="Account" class="flex gap-[18px]">
			<button type="button" role="tab" :aria-selected="mode === 'sign-in'" class="tab-u !h-7" :class="{ 'tab-u-active': mode === 'sign-in' }"
				@click="setMode('sign-in')">Sign in</button>
			<button type="button" role="tab" :aria-selected="mode === 'create'" class="tab-u !h-7" :class="{ 'tab-u-active': mode === 'create' }"
				@click="setMode('create')">Create account</button>
		</div>
		<div>
			<label for="si-email" class="lbl block">Email</label>
			<input id="si-email" ref="emailEl" v-model="email" type="email" autocomplete="email" required
				class="field mt-1 !text-[13px]" placeholder="you@example.com" />
		</div>
		<div>
			<label for="si-password" class="lbl block">{{ mode === 'create' ? 'Choose a password' : 'Password' }}</label>
			<div class="field mt-1 flex items-center gap-2 !py-0">
				<input id="si-password" v-model="password" :type="showPassword ? 'text' : 'password'" required
					:autocomplete="mode === 'create' ? 'new-password' : 'current-password'"
					class="flex-1 min-w-0 bg-transparent outline-none !text-[13px] h-[34px]" />
				<button type="button" class="btn-text btn-text-primary !h-auto !px-0 !text-[11px]" @click="showPassword = !showPassword">
					{{ showPassword ? 'Hide' : 'Show' }}
				</button>
			</div>
			<p v-if="mode === 'create'" class="mt-1.5 flex items-center gap-1.5 text-[11px]"
				:class="password.length >= MIN_PASSWORD ? 'text-accent-dark dark:text-accent-light' : 'text-zinc-500'">
				<span class="iconify w-3 h-3" :class="password.length >= MIN_PASSWORD ? 'tabler--check' : 'tabler--point'"></span>
				At least {{ MIN_PASSWORD }} characters
			</p>
		</div>
		<button type="submit" class="btn-fill w-full !h-[34px] justify-center" :disabled="store.busy === 'email' || !canSubmit">
			<span v-if="store.busy === 'email'" class="iconify tabler--loader-2 w-3.5 h-3.5 animate-spin"></span>
			{{ mode === 'create' ? `Create account${actionSuffix}` : `Sign in${actionSuffix}` }}
		</button>
		<div class="flex items-center justify-between text-[11px]">
			<button type="button" class="btn-text btn-text-primary !h-auto !px-0 !text-[11px]" @click="setMode('choose')">← Apple or Google</button>
			<button v-if="mode === 'sign-in'" type="button" class="btn-text !h-auto !px-0 !text-[11px]" :disabled="!email.trim()" @click="reset">Forgot password?</button>
			<span v-else class="text-zinc-500">We’ll send one email to confirm the address.</span>
		</div>
		<p v-if="resetSent" class="text-[11px] text-accent-dark dark:text-accent-light" role="status">Check your email for a link to choose a new password.</p>
	</form>

	<!-- ===== Choose a way in ===== -->
	<div v-else>
		<p v-if="lede" class="text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">{{ lede }}</p>
		<div class="mt-4 flex flex-col gap-2">
			<button class="h-10 rounded-md bg-zinc-950 text-white hover:bg-black dark:bg-zinc-50 dark:text-zinc-950 dark:hover:bg-white font-semibold text-[13px] inline-flex items-center justify-center gap-2.5 transition disabled:opacity-60"
				:disabled="!!store.busy" @click="browser('apple')">
				<svg viewBox="0 0 24 24" aria-hidden="true" class="w-4 h-4" fill="currentColor"><path d="M16.4 12.6c0-2.3 1.9-3.4 2-3.5-1.1-1.6-2.8-1.8-3.4-1.8-1.4-.1-2.8.9-3.5.9s-1.8-.9-3-.8c-1.5 0-3 .9-3.8 2.3-1.6 2.8-.4 7 1.2 9.3.8 1.1 1.7 2.4 2.9 2.3 1.2 0 1.6-.7 3-.7s1.8.7 3 .7c1.3 0 2.1-1.1 2.8-2.3.9-1.3 1.3-2.6 1.3-2.6s-2.5-1-2.5-3.8zM14.1 5.8c.6-.8 1.1-1.9 1-3-.9 0-2.1.6-2.7 1.4-.6.7-1.1 1.8-1 2.9 1 .1 2.1-.5 2.7-1.3z"/></svg>
				Continue with Apple
			</button>
			<button class="h-10 rounded-md font-semibold text-[13px] inline-flex items-center justify-center gap-2.5 text-zinc-800 dark:text-zinc-100 hover:bg-zinc-500/10 transition disabled:opacity-60"
				:style="{ boxShadow: 'inset 0 0 0 1px var(--ff-hairline-strong)' }" :disabled="!!store.busy" @click="browser('google')">
				<svg viewBox="0 0 24 24" aria-hidden="true" class="w-4 h-4"><path fill="#4285F4" d="M21.6 12.2c0-.7-.1-1.4-.2-2H12v3.8h5.4a4.6 4.6 0 0 1-2 3v2.5h3.2c1.9-1.7 3-4.3 3-7.3z"/><path fill="#34A853" d="M12 22c2.7 0 5-.9 6.6-2.4l-3.2-2.5c-.9.6-2 1-3.4 1-2.6 0-4.8-1.8-5.6-4.1H3.1v2.6A10 10 0 0 0 12 22z"/><path fill="#FBBC05" d="M6.4 14c-.2-.6-.3-1.3-.3-2s.1-1.4.3-2V7.4H3.1a10 10 0 0 0 0 9.2z"/><path fill="#EA4335" d="M12 5.9c1.5 0 2.8.5 3.8 1.5l2.8-2.8A10 10 0 0 0 3.1 7.4L6.4 10c.8-2.4 3-4.1 5.6-4.1z"/></svg>
				Continue with Google
			</button>
		</div>
		<div class="my-4 flex items-center gap-2.5 text-[11px] text-zinc-500"><span class="flex-1 hair-b"></span>or with email<span class="flex-1 hair-b"></span></div>
		<button class="w-full h-[34px] rounded-md bg-zinc-500/10 text-zinc-700 dark:text-zinc-300 text-xs font-semibold hover:bg-zinc-500/15 transition"
			@click="setMode('sign-in')">Continue with email</button>
	</div>

	<p v-if="store.error" class="mt-3 text-[11px] leading-snug text-red-500" role="alert">{{ store.error }}</p>
	<p class="mt-3.5 text-[10px] leading-snug text-zinc-500">
		Your video stays on this Mac. We keep your email and when you signed in.
		<a href="https://frameflow-prod.web.app/privacy" target="_blank" rel="noreferrer" class="underline decoration-dotted hover:text-zinc-300">Privacy Policy</a>
	</p>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref } from 'vue'
import { MIN_PASSWORD, type BrowserProvider } from '@shared/account'
import { useAccountStore } from '../../stores/accountStore'

/**
 * The three ways into a FrameFlow account: Apple and Google (finished in the
 * browser), or email. Used by the export dialog and Settings › Account. It
 * emits `signed-in` once Firebase reports the new session.
 */

withDefaults(defineProps<{
	/** Line above the buttons on the first view. */
	lede?: string
	/** Added to the email button ("Sign in and export"). */
	actionSuffix?: string
}>(), { lede: '', actionSuffix: '' })
const emit = defineEmits<{ (e: 'signed-in'): void }>()

const store = useAccountStore()
type Mode = 'choose' | 'sign-in' | 'create'
const mode = ref<Mode>('choose')
const email = ref('')
const password = ref('')
const showPassword = ref(false)
const resetSent = ref(false)
const waitingFor = ref<BrowserProvider | null>(null)
const emailEl = ref<HTMLInputElement | null>(null)

const canSubmit = computed(() => !!email.value.trim() && (mode.value === 'create' ? password.value.length >= MIN_PASSWORD : !!password.value))

function setMode(next: Mode) {
	mode.value = next
	resetSent.value = false
	store.clearError()
	if (next !== 'choose') nextTick(() => emailEl.value?.focus())
}

async function browser(provider: BrowserProvider) {
	waitingFor.value = provider
	const ok = await store.signInWithBrowser(provider)
	// A newer attempt (Open it again) owns the waiting state now.
	if (waitingFor.value === provider && !store.busy) waitingFor.value = null
	if (ok) emit('signed-in')
}

function cancelWaiting() {
	store.cancelBrowser()
	waitingFor.value = null
}

async function submitEmail() {
	if (!canSubmit.value) return
	const ok = mode.value === 'create'
		? await store.createAccount(email.value, password.value)
		: await store.signInWithEmail(email.value, password.value)
	if (ok) emit('signed-in')
}

async function reset() {
	resetSent.value = !!(await store.resetPassword(email.value))
}

onBeforeUnmount(() => {
	if (waitingFor.value) store.cancelBrowser()
})

</script>
