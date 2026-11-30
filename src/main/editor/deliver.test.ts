import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({
	mas: false,
	/** One entry per encode deliver() starts; a string entry makes that encode fail. */
	outcomes: [] as (string | null)[],
	encodes: [] as string[][]
}))

vi.mock('./render', () => ({
	// fluent-ffmpeg keeps a command's output options in _currentOutput.options.
	runCommand: async (command: { _currentOutput?: { options?: { get?: () => string[] } } }) => {
		h.encodes.push(command._currentOutput?.options?.get?.() ?? [])
		const failure = h.outcomes.shift()
		if (failure) throw new Error(failure)
	}
}))
vi.mock('../edition', () => ({ isMas: () => h.mas }))
vi.mock('../ffmpeg/binaries', () => ({
	getFFmpegBinaryPath: () => {
		throw new Error('the App Store edition must not need to probe ffmpeg')
	}
}))

import {
	DELIVERY, HEVC_HARDWARE, HEVC_SOFTWARE, NO_SOFTWARE_HEVC,
	deliver, deliveryOptions, deliveryPath, hasSoftwareHevc
} from './deliver'

const pair = (opts: string[], flag: string) => opts[opts.indexOf(flag) + 1]

describe('delivery recipes', () => {
	it('H.264 needs no pass at all', () => {
		expect(DELIVERY.h264).toBeNull()
		expect(deliveryOptions('h264', true)).toBeNull()
	})

	it('H.265 is tagged hvc1 on both encoders, so QuickTime plays it', () => {
		for (const hardware of [true, false]) {
			const opts = deliveryOptions('h265', hardware)!
			expect(pair(opts, '-tag:v')).toBe('hvc1')
			expect(pair(opts, '-pix_fmt')).toBe('yuv420p')
			// The AAC the render already made is carried over, not encoded twice.
			expect(pair(opts, '-c:a')).toBe('copy')
			expect(opts).toContain('+faststart')
		}
	})

	it('H.265 uses the hardware encoder when there is one, x265 otherwise', () => {
		expect(pair(deliveryOptions('h265', true)!, '-c:v')).toBe('hevc_videotoolbox')
		expect(pair(deliveryOptions('h265', false)!, '-c:v')).toBe('libx265')
		expect(pair(HEVC_HARDWARE, '-q:v')).toBe('65')
		expect(pair(HEVC_SOFTWARE, '-crf')).toBe('23')
	})

	it('ProRes is 422 HQ in a mov with PCM audio, whatever the hardware', () => {
		for (const hardware of [true, false]) {
			const opts = deliveryOptions('prores', hardware)!
			expect(pair(opts, '-c:v')).toBe('prores_ks')
			expect(pair(opts, '-profile:v')).toBe('3')
			expect(pair(opts, '-pix_fmt')).toBe('yuv422p10le')
			expect(pair(opts, '-c:a')).toBe('pcm_s16le')
		}
		expect(DELIVERY.prores!.extension).toBe('.mov')
	})

	it('writes beside the source, and an H.265 mp4 never lands on the H.264 one', () => {
		const source = '/tmp/exports/Cut_ab12cd34.mp4'
		const h265 = deliveryPath(source, DELIVERY.h265!)
		expect(h265).toBe('/tmp/exports/Cut_ab12cd34_h265.mp4')
		expect(h265).not.toBe(source)
		expect(deliveryPath(source, DELIVERY.prores!)).toBe('/tmp/exports/Cut_ab12cd34.mov')
	})
})

describe('H.265 without a software encoder (the App Store edition)', () => {
	const signal = new AbortController().signal
	const sourcePath = '/tmp/exports/Cut.mp4'
	const codecOf = (opts: string[]) => opts[opts.indexOf('-c:v') + 1]

	beforeEach(() => {
		h.mas = false
		h.outcomes = []
		h.encodes = []
	})

	it('never falls back to x265 in the App Store edition', async () => {
		h.mas = true
		await expect(hasSoftwareHevc()).resolves.toBe(false)
	})

	it('fails with a clear message instead of trying libx265 when the hardware pass fails', async () => {
		h.outcomes = ['VideoToolbox session failed']
		await expect(deliver({ sourcePath, format: 'h265', signal, hardware: true, softwareHevc: false }))
			.rejects.toThrow(NO_SOFTWARE_HEVC)
		expect(h.encodes.map(codecOf)).toEqual(['hevc_videotoolbox'])
	})

	it('still falls back to x265 where the bundled ffmpeg has it', async () => {
		h.outcomes = ['VideoToolbox session failed', null]
		await expect(deliver({ sourcePath, format: 'h265', signal, hardware: true, softwareHevc: true }))
			.resolves.toBe('/tmp/exports/Cut_h265.mp4')
		expect(h.encodes.map(codecOf)).toEqual(['hevc_videotoolbox', 'libx265'])
	})

	it('refuses up front when there is neither a hardware nor a software encoder', async () => {
		await expect(deliver({ sourcePath, format: 'h265', signal, hardware: false, softwareHevc: false }))
			.rejects.toThrow(NO_SOFTWARE_HEVC)
		expect(h.encodes).toHaveLength(0)
	})

	it('a hardware pass that works needs no software encoder', async () => {
		h.mas = true
		await expect(deliver({ sourcePath, format: 'h265', signal, hardware: true })).resolves.toBe('/tmp/exports/Cut_h265.mp4')
		expect(h.encodes).toHaveLength(1)
	})

	it('ProRes is unaffected', async () => {
		h.mas = true
		await expect(deliver({ sourcePath, format: 'prores', signal, hardware: true })).resolves.toBe('/tmp/exports/Cut.mov')
		expect(h.encodes).toHaveLength(1)
	})
})
