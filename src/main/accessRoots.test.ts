import { describe, expect, it } from 'vitest'
import { addBookmarks, isUnderRoot } from './accessRoots'

describe('isUnderRoot', () => {
	it('accepts the root itself and anything inside it', () => {
		expect(isUnderRoot('/Users/sara/Movies', ['/Users/sara/Movies'])).toBe(true)
		expect(isUnderRoot('/Users/sara/Movies/FrameFlow/a.mp4', ['/Users/sara/Movies'])).toBe(true)
		expect(isUnderRoot('/Users/sara/Movies/', ['/Users/sara/Movies'])).toBe(true)
	})

	it('does not treat a sibling with the same prefix as inside', () => {
		expect(isUnderRoot('/Users/sara/Movies2/a.mp4', ['/Users/sara/Movies'])).toBe(false)
	})

	it('resolves relative segments before comparing', () => {
		expect(isUnderRoot('/Users/sara/Movies/../Desktop/a.mp4', ['/Users/sara/Movies'])).toBe(false)
	})

	it('ignores empty roots', () => {
		expect(isUnderRoot('/a', ['', '/b'])).toBe(false)
	})
})

describe('addBookmarks', () => {
	it('adds new paths, newest last', () => {
		expect(Object.keys(addBookmarks({ '/a': 'A' }, [{ path: '/b', bookmark: 'B' }]))).toEqual(['/a', '/b'])
	})

	it('replaces a path that is picked again and moves it to the end', () => {
		const out = addBookmarks({ '/a': 'A', '/b': 'B' }, [{ path: '/a', bookmark: 'A2' }])
		expect(out).toEqual({ '/b': 'B', '/a': 'A2' })
		expect(Object.keys(out)).toEqual(['/b', '/a'])
	})

	it('skips a file already covered by a kept folder', () => {
		expect(addBookmarks({ '/footage': 'F' }, [{ path: '/footage/day1/a.mp4', bookmark: 'X' }])).toEqual({ '/footage': 'F' })
	})

	it('skips entries without a bookmark', () => {
		expect(addBookmarks({}, [{ path: '/a', bookmark: '' }])).toEqual({})
	})

	it('drops the oldest past the cap', () => {
		const out = addBookmarks({ '/a': 'A', '/b': 'B' }, [{ path: '/c', bookmark: 'C' }], 2)
		expect(out).toEqual({ '/b': 'B', '/c': 'C' })
	})
})
