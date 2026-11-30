/**
 * The number a captured frame carries to prove which seek drew it, and the
 * window that has room for it. See capture.ts for why; no Electron here, so
 * all of it is tested in an ordinary vitest run.
 */

/** Cell size in device pixels. Read at its centre, so an edge may blur. */
export const STAMP_CELL = 8
/** Sequence numbers are 16 bits; each is written twice, see `stampCode`. */
const NUMBER_BITS = 16
export const STAMP_BITS = NUMBER_BITS * 2

/** Seeks wrap here; far more than could ever be in flight at once. */
export const nextStamp = (n: number): number => (n + 1) % (1 << NUMBER_BITS)

/**
 * The cells for number `n`, lowest bit first: the number, then its complement.
 * A strip that is blank, half drawn or all one colour is therefore never a
 * valid number. Returned as an unsigned 32-bit value.
 */
export const stampCode = (n: number): number => {
	const low = n & 0xffff
	return ((~low << NUMBER_BITS) | low) >>> 0
}

/**
 * The number in a captured BGRA image's strip, or null when it holds none.
 *
 * Black and white only, with a wide band between them that reads as neither:
 * the capture passes through the display's colour profile, which moves other
 * colours by a step or two but cannot turn one of these into the other.
 */
export function readStamp(image: Buffer, imageWidth: number, layout: CaptureLayout): number | null {
	let code = 0
	for (let i = 0; i < STAMP_BITS; i++) {
		const x = Math.min(imageWidth - 1, (i % layout.stampColumns) * STAMP_CELL + STAMP_CELL / 2)
		const y = layout.stampTop + Math.floor(i / layout.stampColumns) * STAMP_CELL + STAMP_CELL / 2
		const at = (y * imageWidth + x) * 4
		if (at + 3 >= image.length || image[at + 3] !== 255) return null
		const value = image[at + 1]
		if (value > 192) code += 2 ** i
		else if (value >= 64) return null
	}
	const n = code & 0xffff
	return stampCode(n) === code ? n : null
}

export interface CaptureLayout {
	/** The window's content size, in display points. */
	window: { width: number; height: number }
	/** What the window captures as, in device pixels. At least the page plus its strip. */
	image: { width: number; height: number }
	/** Cells per row: a frame narrower than the strip wraps it. */
	stampColumns: number
	/** First pixel row of the strip. */
	stampTop: number
}

/**
 * A window big enough for the page and its strip that is a whole number of
 * device pixels. On a fractional display (1.25×, 1.5×) an arbitrary number of
 * points is not, and the capture would come back resampled.
 */
export function captureLayout(frame: { width: number; height: number }, scale: number): CaptureLayout {
	const stampColumns = Math.max(1, Math.floor(frame.width / STAMP_CELL))
	const stampTop = frame.height
	const height = stampTop + Math.ceil(STAMP_BITS / stampColumns) * STAMP_CELL
	const fit = (pixels: number): { points: number; pixels: number } => {
		const least = Math.ceil(pixels / scale - 1e-6)
		// 1.25 needs a multiple of 4 and 1.75 the same; an odd custom scale may
		// have no whole answer nearby, and then the smallest window has to do.
		for (let points = least; points < least + 20; points++) {
			const got = points * scale
			if (Math.abs(got - Math.round(got)) < 1e-4) return { points, pixels: Math.round(got) }
		}
		return { points: least, pixels: Math.ceil(least * scale) }
	}
	const w = fit(frame.width)
	const h = fit(height)
	return {
		window: { width: w.points, height: h.points },
		image: { width: w.pixels, height: h.pixels },
		stampColumns,
		stampTop
	}
}

/** The page's own width × height pixels, cut from the top left of a capture. */
export function contentPixels(image: Buffer, imageWidth: number, frame: { width: number; height: number }): Buffer {
	const row = frame.width * 4
	// The usual case, and no copy: the strip is simply the rows after the page.
	if (imageWidth === frame.width) return image.subarray(0, row * frame.height)
	const out = Buffer.allocUnsafe(row * frame.height)
	for (let y = 0; y < frame.height; y++) image.copy(out, y * row, y * imageWidth * 4, y * imageWidth * 4 + row)
	return out
}
