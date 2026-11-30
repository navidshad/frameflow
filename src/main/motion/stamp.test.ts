import { describe, expect, it } from 'vitest'
import { captureLayout, contentPixels, nextStamp, readStamp, stampCode, STAMP_BITS, STAMP_CELL, type CaptureLayout } from './stamp'

/** A capture as the window would return it, its strip showing `code`. */
function capture(layout: CaptureLayout, code: number, shades = { off: 0, on: 255 }): Buffer {
	const { width, height } = layout.image
	const image = Buffer.alloc(width * height * 4)
	for (let i = 0; i < STAMP_BITS; i++) {
		const left = (i % layout.stampColumns) * STAMP_CELL
		const top = layout.stampTop + Math.floor(i / layout.stampColumns) * STAMP_CELL
		const value = Math.floor(code / 2 ** i) % 2 ? shades.on : shades.off
		for (let y = top; y < top + STAMP_CELL; y++) {
			for (let x = left; x < Math.min(width, left + STAMP_CELL); x++) {
				image.set([value, value, value, 255], (y * width + x) * 4)
			}
		}
	}
	return image
}

describe('the number a captured frame carries', () => {
	const layout = captureLayout({ width: 640, height: 360 }, 2)

	it('reads back every kind of number, and through a colour profile', () => {
		for (const n of [0, 1, 2, 0x5555, 0x8000, 0xffff]) {
			expect(readStamp(capture(layout, stampCode(n)), 640, layout)).toBe(n)
			expect(readStamp(capture(layout, stampCode(n), { off: 12, on: 240 }), 640, layout)).toBe(n)
		}
	})

	it('never takes an empty, flat, grey or half-drawn strip for a number', () => {
		const { width, height } = layout.image
		expect(readStamp(Buffer.alloc(width * height * 4), width, layout)).toBeNull()
		expect(readStamp(capture(layout, 0), width, layout)).toBeNull()
		expect(readStamp(capture(layout, 0xffffffff), width, layout)).toBeNull()
		expect(readStamp(capture(layout, stampCode(7), { off: 0, on: 128 }), width, layout)).toBeNull()
		// Low half from one frame, high half from another.
		const torn = (stampCode(7) & 0xffff) + (stampCode(8) >>> 16) * 0x10000
		expect(readStamp(capture(layout, torn), width, layout)).toBeNull()
		// Too short to hold a strip at all.
		expect(readStamp(Buffer.alloc(width * 360 * 4, 255), width, layout)).toBeNull()
	})

	it('counts on past its largest number', () => {
		expect(nextStamp(1)).toBe(2)
		expect(nextStamp(0xffff)).toBe(0)
	})

	it('wraps the strip under a frame too narrow for one row', () => {
		for (const width of [2, 8, 100]) {
			const narrow = captureLayout({ width, height: 50 }, 1)
			expect(narrow.image.width).toBe(width)
			expect(readStamp(capture(narrow, stampCode(0x1234)), width, narrow)).toBe(0x1234)
		}
	})
})

describe('the window a frame is captured in', () => {
	it('is the page plus one row of cells on 1× and 2× displays', () => {
		expect(captureLayout({ width: 1920, height: 1080 }, 1).window).toEqual({ width: 1920, height: 1088 })
		expect(captureLayout({ width: 1920, height: 1080 }, 2).window).toEqual({ width: 960, height: 544 })
		expect(captureLayout({ width: 1920, height: 1080 }, 2).image).toEqual({ width: 1920, height: 1088 })
	})

	it('is a whole number of pixels, and no smaller, on fractional displays', () => {
		for (const scale of [1.25, 1.5, 1.75]) {
			for (const [width, height] of [[1920, 1080], [1080, 1920], [854, 480], [641, 361]]) {
				const layout = captureLayout({ width, height }, scale)
				expect(layout.window.width * scale).toBe(layout.image.width)
				expect(layout.window.height * scale).toBe(layout.image.height)
				expect(layout.image.width).toBeGreaterThanOrEqual(width)
				expect(layout.image.height).toBeGreaterThanOrEqual(height + STAMP_CELL)
			}
		}
	})

	it('gives back only the page, whatever is beside and below it', () => {
		const frame = { width: 2, height: 2 }
		const pixel = (n: number) => [n, n, n, 255]
		const page = Buffer.from([1, 2, 3, 4].flatMap(pixel))
		expect(contentPixels(Buffer.concat([page, Buffer.from(pixel(9)), Buffer.from(pixel(9))]), 2, frame)).toEqual(page)
		const wider = Buffer.from([1, 2, 9, 3, 4, 9, 9, 9, 9].flatMap(pixel))
		expect(contentPixels(wider, 3, frame)).toEqual(page)
	})
})
