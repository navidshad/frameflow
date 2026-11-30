<template>
	<div class="flex flex-col min-h-0 overflow-hidden">
		<div class="px-3 pt-3 pb-1 flex items-center justify-between shrink-0">
			<span class="lbl whitespace-nowrap truncate">Media files</span>
			<div class="flex items-center gap-1">
				<SlimTooltip :text="addFilesTip" placement="bottom">
					<button
						class="w-7 h-7 flex items-center justify-center rounded-lg text-zinc-500 hover:text-primary hover:bg-primary/10 transition active:scale-95"
						@click="editorStore.addLocalMedia()">
						<span class="iconify tabler--plus w-4 h-4"></span>
					</button>
				</SlimTooltip>
				<SlimTooltip text="Add a folder" placement="bottom">
					<button
						class="w-7 h-7 flex items-center justify-center rounded-lg text-zinc-500 hover:text-primary hover:bg-primary/10 transition active:scale-95"
						@click="editorStore.addLocalMedia({ folders: true })">
						<span class="iconify tabler--folder-plus w-4 h-4"></span>
					</button>
				</SlimTooltip>
				<SlimTooltip v-if="features.urlImport" text="Import from URL" placement="bottom">
					<button
						class="w-7 h-7 flex items-center justify-center rounded-lg text-zinc-500 hover:text-primary hover:bg-primary/10 transition active:scale-95"
						@click="showImportModal = true">
						<span class="iconify tabler--link w-4 h-4"></span>
					</button>
				</SlimTooltip>
			</div>
		</div>

		<!-- Asset list -->
		<div class="flex-1 min-h-0 overflow-y-auto custom-scrollbar px-3 pb-2">
			<!-- Empty state -->
			<BulkImportCard />

			<div v-if="editorStore.isEmpty && !hasActiveImports && !editorStore.bulkImport"
				class="h-full flex flex-col items-center justify-center text-center gap-4 py-8">
				<div
					class="w-14 h-14 rounded-2xl bg-primary/10 flex items-center justify-center text-primary">
					<span class="iconify tabler--movie w-7 h-7"></span>
				</div>
				<div>
					<p class="text-sm font-bold text-zinc-800 dark:text-zinc-200">No media yet</p>
					<p class="text-xs text-zinc-500 dark:text-zinc-400 mt-1 leading-relaxed px-2">
						Add video or audio, or drop files and folders anywhere. It will be broken into selectable pieces.
					</p>
				</div>
				<div class="flex flex-col gap-2 w-full px-2">
					<button
						class="w-full px-3 py-2 rounded-xl bg-primary text-white text-xs font-bold shadow-md shadow-primary/20 hover:bg-primary-dark transition active:scale-95"
						@click="editorStore.addLocalMedia()">
						Add local media
					</button>
					<button
						class="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-bold text-zinc-600 dark:text-zinc-300 hover:border-primary/40 hover:text-primary transition active:scale-95"
						@click="editorStore.addLocalMedia({ folders: true })">
						Add a folder
					</button>
					<button v-if="features.urlImport"
						class="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-bold text-zinc-600 dark:text-zinc-300 hover:border-primary/40 hover:text-primary transition active:scale-95"
						@click="showImportModal = true">
						Import from URL
					</button>
				</div>
			</div>

			<template v-else>
				<!-- In-flight URL imports (no asset row yet) -->
				<div v-for="(imp, assetId) in editorStore.urlImports" :key="'imp-' + assetId"
					class="mb-2 p-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white/50 dark:bg-zinc-900/50">
					<p class="text-xs font-medium text-zinc-600 dark:text-zinc-300 truncate">{{ imp.url || 'Downloading…' }}</p>
					<div class="mt-2 h-1.5 rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
						<div class="h-full rounded-full transition-all duration-300"
							:class="imp.phase === 'updating-ytdlp' ? 'bg-amber-500 animate-pulse w-full' : 'bg-primary'"
							:style="imp.phase === 'updating-ytdlp' ? undefined : { width: `${imp.percent}%` }"></div>
					</div>
					<p class="mt-1 text-[10px] font-mono"
						:class="imp.phase ? 'text-amber-500' : 'text-zinc-400'">
						{{ importStatusLabel(imp) }}
					</p>
				</div>

				<!-- Several cameras of one moment: suggestions, syncing, groups -->
				<CameraGroups />

				<AssetRow v-for="asset in importedAssets" :key="asset.id" :asset="asset"
					:active="asset.id === editorStore.selectedAssetId"
					@select="editorStore.selectAsset(asset.id)" />

				<!-- Sounds the app made itself (the synth): kept apart from your footage -->
				<template v-if="generatedAssets.length">
					<div class="lbl px-1 pt-3 pb-1">Generated</div>
					<AssetRow v-for="asset in generatedAssets" :key="asset.id" :asset="asset"
						:active="asset.id === editorStore.selectedAssetId"
						@select="editorStore.selectAsset(asset.id)" />
				</template>
			</template>
		</div>

		<!-- Clip tray for the selected asset -->
		<ClipTray v-if="editorStore.selectedAsset" class="shrink-0" />

		<ImportMediaModal v-model="showImportModal" />
	</div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import SlimTooltip from '../../components/SlimTooltip.vue'
import { useEditorStore } from '../../stores/editorStore'
import AssetRow from './AssetRow.vue'
import BulkImportCard from './BulkImportCard.vue'
import CameraGroups from './CameraGroups.vue'
import ClipTray from './ClipTray.vue'
import ImportMediaModal from './ImportMediaModal.vue'
import { useEdition } from '../../composables/useEdition'

const { features } = useEdition()

defineProps<{ collapsed?: boolean }>()
defineEmits<{ (e: 'update:collapsed', value: boolean): void }>()

const editorStore = useEditorStore()
const showImportModal = ref(false)
// macOS chooses files and folders in one panel; elsewhere files and folders have their own buttons.
const addFilesTip = navigator.userAgent.includes('Mac') ? 'Add files or folders' : 'Add files'

/** Footage and audio you brought; and what the synth made. */
const importedAssets = computed(() => editorStore.assets.filter((a) => !a.synth))
/** Only sounds something still uses: a re-rolled sound's old take stays for undo, out of sight. */
const generatedAssets = computed(() => {
	const used = new Set((editorStore.doc?.timeline ?? []).map((i) => i.sourceAssetId))
	return editorStore.assets.filter((a) => !!a.synth && used.has(a.id))
})

const hasActiveImports = computed(() => Object.keys(editorStore.urlImports).length > 0)

const importStatusLabel = (imp: { percent: number; phase?: string }): string => {
	if (imp.phase === 'updating-ytdlp') return 'Updating downloader…'
	if (imp.phase === 'retrying') return 'Downloader updated — retrying…'
	return `${Math.round(imp.percent)}%`
}
</script>
