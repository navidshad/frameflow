// Turns scrolling into the story.
//
// A use case is a tall section (.chapter) with a frame pinned inside it (.pin). While the frame
// is pinned, how far the section has travelled becomes a number from 0 to 1, and the scene in
// the frame is drawn for that number. The page timeline at the bottom shows the same thing for
// the whole page: every section is a clip, and the playhead is where you are.
(function () {
	'use strict'

	const scenes = window.FrameFlowScenes
	const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches
	const clamp = (n, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, n))
	const px = (name) => parseFloat(getComputedStyle(document.documentElement).getPropertyValue(name)) || 0

	/**
	 * Pacing: how scroll travel through a pinned chapter becomes story progress.
	 *
	 * `travel` is 0 at the moment the frame pins and 1 at the moment it lets go, and it rises
	 * in a straight line with the scrollbar. The return value is the `p` every scene is drawn
	 * for, and the number the beats on the left compare with their `data-at`.
	 */
	function pace(travel) {
		// TODO(human): shape the pacing. Right now the story starts the instant the frame pins
		// and ends the instant it lets go, so the first and last states are never held still.
		return travel
	}

	// ---- build every scene, and keep each one scaled to the room it has ----
	const stages = [...document.querySelectorAll('.stage[data-scene]')].map((el) => {
		const scene = scenes[el.dataset.scene]
		el.style.setProperty('--w', scene.w)
		el.style.setProperty('--h', scene.h)
		const inner = document.createElement('div')
		inner.className = 'stage-in'
		inner.setAttribute('aria-hidden', 'true')
		el.appendChild(inner)
		return { el, scene, render: scene.build(inner), inView: false }
	})
	const fit = new ResizeObserver((entries) => {
		for (const entry of entries) entry.target.style.setProperty('--s', entry.contentRect.width / Number(entry.target.style.getPropertyValue('--w')))
	})
	stages.forEach((stage) => fit.observe(stage.el))

	// Clips play only while their scene is on screen.
	const watch = new IntersectionObserver((entries) => {
		for (const entry of entries) {
			const stage = stages.find((s) => s.el === entry.target)
			stage.inView = entry.isIntersecting
			stage.el.querySelectorAll('video').forEach((v) => {
				if (stage.inView && !calm) v.play().catch(() => {})
				else v.pause()
			})
		}
	}, { rootMargin: '200px 0px' })
	stages.forEach((stage) => watch.observe(stage.el))

	// ---- the hero plays on its own clock ----
	const hero = stages.find((s) => s.scene.plays)
	if (hero) {
		let t = hero.scene.startAt
		let before = 0
		hero.render(calm ? 18.3 : t)
		const tick = (now) => {
			if (hero.inView && before) t = (t + Math.min(0.1, (now - before) / 1000)) % hero.scene.plays
			before = now
			if (hero.inView) hero.render(t)
			requestAnimationFrame(tick)
		}
		if (!calm) requestAnimationFrame(tick)
	}

	// ---- the use cases ----
	const chapters = [...document.querySelectorAll('.chapter')].map((el) => ({
		el,
		pin: el.querySelector('.pin'),
		stage: stages.find((s) => el.contains(s.el)),
		beats: [...el.querySelectorAll('.beats li')].map((li) => ({ li, at: Number(li.dataset.at) })),
		p: -1
	}))

	function drawChapter(chapter, p) {
		if (p === chapter.p) return
		chapter.p = p
		chapter.stage.render(p)
		let now = 0
		chapter.beats.forEach((beat, i) => { if (p >= beat.at) now = i })
		chapter.beats.forEach((beat, i) => {
			const until = chapter.beats[i + 1] ? chapter.beats[i + 1].at : 1
			beat.li.classList.toggle('on', i === now)
			beat.li.classList.toggle('done', i < now)
			beat.li.style.setProperty('--bp', i === now ? clamp((p - beat.at) / (until - beat.at)).toFixed(3) : '')
		})
	}

	// ---- the page timeline ----
	const scrub = document.getElementById('scrub')
	const lane = scrub.querySelector('.lane')
	const head = scrub.querySelector('.head')
	const nowLabel = scrub.querySelector('.now')
	const clips = [...document.querySelectorAll('[data-clip]')].map((section) => {
		const a = document.createElement('a')
		a.href = `#${section.id}`
		a.textContent = section.dataset.clip
		const tone = section.style.getPropertyValue('--tone')
		if (tone) a.style.setProperty('--tone', tone)
		else a.className = 'quiet'
		lane.insertBefore(a, head)
		return { section, a, tone, from: 0, to: 1 }
	})

	let reach = 1 // how far the page can scroll
	function measure() {
		reach = Math.max(1, document.documentElement.scrollHeight - window.innerHeight)
		const top = px('--top')
		clips.forEach((clip) => { clip.from = clamp((clip.section.getBoundingClientRect().top + window.scrollY - top) / reach) })
		clips.forEach((clip, i) => {
			clip.to = clips[i + 1] ? clips[i + 1].from : 1
			clip.a.style.left = `${clip.from * 100}%`
			clip.a.style.width = `calc(${Math.max(0, clip.to - clip.from) * 100}% - 2px)`
			// A clip too short for its name shows as a plain block.
			clip.a.classList.toggle('tight', (clip.to - clip.from) * lane.clientWidth < clip.a.textContent.length * 7 + 18)
		})
	}

	function frame() {
		queued = false
		const at = clamp(window.scrollY / reach)
		head.style.setProperty('--x', `${at * lane.clientWidth}px`)
		let current = clips[0]
		clips.forEach((clip) => { if (at >= clip.from - 0.0005) current = clip })
		clips.forEach((clip) => clip.a.classList.toggle('on', clip === current))
		nowLabel.textContent = current.section.dataset.clip
		nowLabel.style.setProperty('--tone', current.tone || '#71717a')

		if (calm) return
		const top = px('--top')
		for (const chapter of chapters) {
			const box = chapter.el.getBoundingClientRect()
			const run = box.height - chapter.pin.offsetHeight
			if (run <= 0) continue
			if (box.bottom < -200 || box.top > window.innerHeight + 200) continue
			drawChapter(chapter, clamp(pace(clamp((top - box.top) / run))))
		}
	}
	let queued = false
	const ask = () => { if (!queued) { queued = true; requestAnimationFrame(frame) } }

	// Without motion, each scene simply shows where its story ends.
	chapters.forEach((chapter) => drawChapter(chapter, calm ? 1 : 0))
	measure()
	frame()
	window.addEventListener('scroll', ask, { passive: true })
	window.addEventListener('resize', () => { measure(); ask() })
	window.addEventListener('load', () => { measure(); ask() })
	new ResizeObserver(() => { measure(); ask() }).observe(document.body)

	// ---- offer the download for the computer in front of the visitor ----
	const platform = `${(navigator.userAgentData && navigator.userAgentData.platform) || navigator.platform || ''}`.toLowerCase()
	const os = platform.includes('win') ? 'win' : platform.includes('linux') ? 'linux' : 'mac'
	const names = { mac: ['macOS', 'brand-apple'], win: ['Windows', 'brand-windows'], linux: ['Linux', 'brand-ubuntu'] }
	const cta = document.getElementById('hero-cta')
	if (cta && os !== 'mac') {
		cta.querySelectorAll('a').forEach((a) => {
			const [name, icon] = names[a.dataset.os]
			const mine = a.dataset.os === os
			a.className = mine ? 'btn' : 'link'
			a.innerHTML = mine ? `<svg class="ic" aria-hidden="true"><use href="img/icons.svg#${icon}"></use></svg>Download for ${name}` : name
			if (mine) cta.prepend(a)
		})
	}
})()
