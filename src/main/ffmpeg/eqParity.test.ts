import { describe, expect, it } from 'vitest'
import { execFile } from 'child_process'
import { promisify } from 'util'
import { getFFmpegBinaryPath } from './binaries'
import { effectChain } from '@shared/effects'

/**
 * The Adjust effects used ffmpeg's `eq`, which only GPL builds have. They are
 * now `lutyuv` with eq's arithmetic (effects.ts, eqLut), so the App Store's
 * LGPL FFmpeg renders them too. This holds them to eq's output, level for
 * level, on a ramp of every 8-bit value. The tables were measured from
 * `eq=<name>=<amount>` on FFmpeg 9.0.1 (2026-11-29); lutyuv is in every
 * build, so this runs against whichever FFmpeg the checkout has.
 */

const execFileAsync = promisify(execFile)
const LEVELS = [0, 16, 40, 64, 100, 128, 160, 200, 235, 255]

/** eq's output at LEVELS, by `kind:amount`, on luma (or chroma for saturation). */
const EQ: Record<string, number[]> = {
	'exposure:-0.3': [0, 0, 0, 0, 20, 48, 80, 120, 155, 175],
	'exposure:0.29': [71, 87, 111, 135, 171, 199, 231, 255, 255, 255],
	'contrast:1.8': [0, 0, 0, 12, 76, 127, 184, 255, 255, 255],
	'contrast:0.6': [51, 60, 74, 89, 110, 127, 146, 170, 191, 203],
	'saturation:0.45': [70, 77, 87, 98, 114, 127, 141, 159, 175, 184],
	'saturation:2.2': [0, 0, 0, 0, 65, 127, 197, 255, 255, 255],
	'gamma:2.2': [0, 72, 110, 136, 167, 187, 207, 229, 246, 255],
	'gamma:0.5': [0, 1, 6, 16, 39, 64, 100, 157, 217, 255]
}

async function ramp(fragment: string): Promise<Buffer> {
	const { stdout } = await execFileAsync(getFFmpegBinaryPath(), [
		'-v', 'error', '-f', 'lavfi', '-i', 'nullsrc=s=256x1:d=0.04,format=yuv444p,geq=lum=X:cb=X:cr=X',
		'-vf', fragment, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'yuv444p', '-'
	], { encoding: 'buffer' })
	return stdout as Buffer
}

describe('Adjust effects match eq', () => {
	it.each(Object.keys(EQ))('%s', async (key) => {
		const [kind, amount] = key.split(':')
		const [fragment] = effectChain([{ id: 'x', kind, params: { amount: Number(amount) } }], 'video')
		const out = await ramp(fragment)
		const plane = kind === 'saturation' ? 1 : 0
		expect(LEVELS.map((v) => out[plane * 256 + v])).toEqual(EQ[key])
		// The other planes are left exactly as they were.
		for (const p of [0, 1, 2].filter((p) => p !== plane && !(kind === 'saturation' && p === 2))) {
			expect(LEVELS.map((v) => out[p * 256 + v])).toEqual(LEVELS)
		}
	}, 30_000)
})
