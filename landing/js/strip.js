// The "whatever you film" tiles. Each clip loops; the edit it was given switches on partway
// through every loop and off again before the loop restarts, so the before and after both show.
// The moments are read from the clip's own clock, so they stay in step however the clip plays.
(function () {
	'use strict'
	const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches

	// When the edit is on, in seconds of each clip. The skate clip is the trick at full speed for
	// 3.3 s, then the same trick at half speed: tools/make-media.sh joins them at that point.
	const ON = { vertical: [2, 7], speed: [3.3, 99], title: [1.8, 7.2], clean: [2.6, 7.4] }

	// A vocal take as bars: loud while singing, and a floor that is either crowd noise or near silence.
	function bars(svg, floor) {
		const W = 400
		const H = 60
		let s = 7
		const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647
		let d = ''
		for (let x = 2; x < W; x += 4) {
			const sung = Math.sin(x / 31) > -0.35 && Math.sin(x / 9.7) > -0.8
			const amp = sung ? 0.35 + 0.6 * rnd() : floor * (0.6 + 0.8 * rnd())
			const half = Math.max(0.6, (amp * H) / 2)
			d += `M${x} ${(H / 2 - half).toFixed(1)}V${(H / 2 + half).toFixed(1)}`
		}
		svg.setAttribute('viewBox', `0 0 ${W} ${H}`)
		svg.innerHTML = `<path d="${d}" stroke="${floor > 0.1 ? '#a1a1aa' : '#4fbf95'}" stroke-width="2.2" stroke-linecap="round" fill="none"/>`
	}

	const tiles = [...document.querySelectorAll('.reel[data-reel]')].map((el) => {
		const kind = el.dataset.reel
		const video = el.querySelector('video')
		const speed = el.querySelector('[data-speed]')
		const clean = el.querySelector('[data-clean]')
		if (kind === 'clean') {
			bars(el.querySelector('.noisy'), 0.3)
			bars(el.querySelector('.clean'), 0.03)
		}
		const set = (on) => {
			if (el.classList.contains('on') === on) return
			el.classList.toggle('on', on)
			if (speed) speed.textContent = on ? '0.5×' : '1×'
			if (clean) clean.textContent = on ? 'Denoised' : 'Crowd noise'
		}
		const [from, to] = ON[kind]
		video.addEventListener('timeupdate', () => set(video.currentTime >= from && video.currentTime < to))
		return { el, video, set }
	})

	if (calm) {
		tiles.forEach((tile) => tile.set(true))
		return
	}
	const watch = new IntersectionObserver((entries) => {
		for (const entry of entries) {
			const tile = tiles.find((t) => t.el === entry.target)
			if (entry.isIntersecting) tile.video.play().catch(() => {})
			else tile.video.pause()
		}
	}, { rootMargin: '120px 0px' })
	tiles.forEach((tile) => watch.observe(tile.el))
})()
