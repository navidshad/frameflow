<template>
  <div class="h-full flex flex-col bg-ground overflow-hidden">
    <AppTopBar title="Settings" show-back :show-settings="false" @back="router.back()" />

    <div class="flex-1 min-h-0 flex">
      <nav aria-label="Settings sections" class="w-[248px] shrink-0 box-border px-4 py-6 hair-r flex flex-col gap-0.5">
        <template v-for="s in visibleSections" :key="s.id">
        <div v-if="s.id === ADVANCED[0].id" class="lbl px-3 mt-[18px] mb-1.5">Advanced</div>
        <button type="button"
          class="flex items-center gap-3 h-[38px] px-3 rounded-md text-[13px] text-left transition"
          :class="section === s.id
            ? 'font-semibold text-zinc-900 dark:text-zinc-50 bg-zinc-500/10 shadow-[inset_2px_0_0_rgb(var(--primary))]'
            : 'font-medium text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200'"
          :aria-current="section === s.id ? 'page' : undefined" @click="section = s.id">
          <span class="iconify w-4 h-4 shrink-0" :class="s.icon"></span>{{ s.label }}
        </button>
        </template>
        <div class="flex-1"></div>
        <div class="pt-3.5 px-3 pb-1 hair-t">
          <button type="button" role="switch" :aria-checked="advanced"
            class="w-full flex items-center gap-2.5 text-xs font-semibold text-zinc-700 dark:text-zinc-300" @click="advanced = !advanced">
            <span class="w-[30px] h-[18px] rounded-full relative shrink-0 transition-colors" :class="advanced ? 'bg-primary' : 'bg-zinc-500/25'">
              <span class="absolute top-[2px] w-[14px] h-[14px] rounded-full bg-white transition-all" :class="advanced ? 'left-[14px]' : 'left-[2px]'"></span>
            </span>
            Show advanced settings
          </button>
          <p class="mt-1.5 text-[11px] leading-snug text-zinc-500">{{ advanced ? 'Hides these sections again. Nothing changes.' : 'Models, limits, agent permissions and prices.' }}</p>
        </div>
      </nav>

      <main class="flex-1 min-w-0 overflow-y-auto custom-scrollbar flat-fields">
        <div class="max-w-[820px] pl-[72px] pr-10 pt-10 pb-12 max-lg:pl-10 box-content">
          <AccountSection v-if="section === 'account'" />
          <AISection v-else-if="section === 'ai'" />
          <GeneralSection v-else-if="section === 'projects'" :advanced="advanced" />
          <VideoSection v-else-if="section === 'video'" />
          <ImageSection v-else-if="section === 'image'" />
          <AudioSection v-else-if="section === 'audio'" />
          <AgentSection v-else-if="section === 'agent'" />
          <UsageSection v-else />
        </div>
      </main>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import AppTopBar from '../components/AppTopBar.vue'
import AccountSection from '../components/settings/AccountSection.vue'
import AISection from '../components/settings/AISection.vue'
import GeneralSection from '../components/settings/GeneralSection.vue'
import VideoSection from '../components/settings/VideoSection.vue'
import ImageSection from '../components/settings/ImageSection.vue'
import AudioSection from '../components/settings/AudioSection.vue'
import AgentSection from '../components/settings/AgentSection.vue'
import UsageSection from '../components/settings/UsageSection.vue'
import { useModelSettings } from '../components/settings/useModelSettings'

// What everyone sees, then what "Show advanced settings" adds. People come to do the
// job fast: the first look is three sections; models, limits, permissions and
// prices are one switch away (Navid, 2026-11-29).
const SIMPLE = [
  { id: 'account', label: 'Account', icon: 'tabler--user-circle' },
  { id: 'ai', label: 'AI', icon: 'tabler--sparkles' },
  { id: 'projects', label: 'Projects', icon: 'tabler--folder' }
] as const
const ADVANCED = [
  { id: 'video', label: 'Video editing', icon: 'tabler--movie' },
  { id: 'image', label: 'Image editing', icon: 'tabler--photo' },
  { id: 'audio', label: 'Audio', icon: 'tabler--wave-square' },
  { id: 'agent', label: 'Agent access', icon: 'tabler--plug' },
  { id: 'usage', label: 'Usage and pricing', icon: 'tabler--receipt' }
] as const
const SECTIONS = [...SIMPLE, ...ADVANCED]
type SectionId = (typeof SECTIONS)[number]['id']

const router = useRouter()

// The last section stays open between visits. Storage can be blocked, so it is optional.
const STORAGE_KEY = 'frameflow.settings.section'
const remembered = (): SectionId => {
  try {
    const v = localStorage.getItem(STORAGE_KEY)
    return SECTIONS.some((s) => s.id === v) ? (v as SectionId) : 'account'
  } catch {
    return 'account'
  }
}

// The switch is remembered on this Mac. Off for everyone the first time.
const ADVANCED_KEY = 'frameflow.settings.advanced'
const advanced = ref((() => { try { return localStorage.getItem(ADVANCED_KEY) === '1' } catch { return false } })())
const visibleSections = computed(() => (advanced.value ? SECTIONS : SIMPLE))

const section = ref<SectionId>(remembered())
// A remembered advanced section opens only while advanced is on.
if (!advanced.value && !SIMPLE.some((s) => s.id === section.value)) section.value = 'account'
watch(section, (v) => {
  try { localStorage.setItem(STORAGE_KEY, v) } catch { /* not remembered */ }
})
watch(advanced, (on) => {
  try { localStorage.setItem(ADVANCED_KEY, on ? '1' : '0') } catch { /* not remembered */ }
  if (!on && !SIMPLE.some((s) => s.id === section.value)) section.value = 'ai'
})

onMounted(() => useModelSettings().load())
</script>
