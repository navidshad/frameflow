// The shared parts of the app pieces, and the whole editor shown in the hero.
//
// Every scene is { w, h, build(root) }. build() draws the piece once, at the app's own pixel
// size, and returns render(p): a pure function from progress (0 to 1) to what is on screen.
// Nothing in a scene knows about scrolling; scroll.js decides what p is.
(function () {
	'use strict'

	// ---- small helpers ----
	const ic = (name, cls = '') => `<svg class="ic ${cls}" aria-hidden="true"><use href="img/icons.svg#${name}"></use></svg>`
	const clamp = (n, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, n))
	const span = (p, a, b) => clamp((p - a) / (b - a))
	const inOut = (u) => (u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2)
	const out = (u) => 1 - Math.pow(1 - u, 3)
	const clock = (s) => { const m = Math.floor(s / 60); const r = s - m * 60; return `${m}:${r < 10 ? '0' : ''}${r.toFixed(1)}` }
	const video = (name) => `<video muted loop playsinline preload="none" poster="media/${name}.webp" src="media/${name}.mp4"></video>`
	const show = (el, u, lift = 0) => {
		el.style.opacity = u.toFixed(3)
		el.style.visibility = u <= 0 ? 'hidden' : 'visible'
		if (lift) el.style.transform = `translateY(${((1 - u) * lift).toFixed(1)}px)`
	}
	// Sets text only when it changed, so a scroll frame that changes nothing touches nothing.
	const text = (el, value) => { if (el.textContent !== value) el.textContent = value }

	// A waveform as one SVG path: loud inside the spoken stretches, a murmur between them.
	function wave(w, h, total, speech, seed, gain = 1) {
		let s = seed
		const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647
		let d = ''
		for (let x = 2; x < w; x += 3) {
			const t = (x / w) * total
			const on = speech.some(([a, b]) => t >= a && t <= b)
			const amp = (on ? 0.3 + 0.65 * rnd() : 0.04 + 0.06 * rnd()) * gain
			const half = Math.max(0.8, (amp * h) / 2)
			d += `M${x} ${(h / 2 - half).toFixed(1)}V${(h / 2 + half).toFixed(1)}`
		}
		return `<svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true"><path d="${d}" stroke="#4fbf95" stroke-width="1.6" stroke-linecap="round" fill="none"/></svg>`
	}

	// ---- parts shared by several scenes ----
	const topBar = (title, cost, mode) => `
		<div class="ff-top ff-row ff-hair-b">
			${ic('chevron-left', 'ff-dim')}
			<span class="title">${title}</span><span class="cost">${cost}</span>
			<span class="ff-grow"></span>
			<span class="ff-mode"><span class="${mode === 'Light' ? 'on' : ''}">Light</span><span class="${mode === 'Pro' ? 'on' : ''}">Pro</span></span>
			<span class="ff-iconbtn">${ic('settings')}</span><span class="ff-iconbtn">${ic('sun')}</span>
			<span class="thumb">${ic('photo-ai')}Thumbnail</span>
			<span class="ff-fill">${ic('file-export')}Export</span>
		</div>`
	const chatHead = (on = 'Chat') => `
		<div class="head ff-row ff-hair-b">
			${['Chat', 'Revisions', 'Exports'].map((t) => `<span class="ff-tab ${t === on ? 'on' : ''}">${t}</span>`).join('')}
			<span class="ff-grow"></span>${ic('layout-sidebar-right', 'ff-dim')}
		</div>`
	const composer = (scope) => `
		<div class="ff-composer ff-hair-t">
			<div class="field" data-k="field">Message Claude Code…</div>
			<div class="foot ff-row">
				<span class="ff-engine">Opus 5.5</span>${ic('camera')}${ic('copy')}
				<span class="ff-scope">${ic('focus-2')}${scope}</span>
				<span class="ff-send" data-k="send">${ic('send')}</span>
			</div>
		</div>`
	const transport = () => `
		<div class="ff-transport ff-row ff-hair-t">
			${ic('player-track-prev-filled')}<span class="ff-play">${ic('player-play-filled')}</span>${ic('player-track-next-filled')}
			<span class="ff-time"><span data-k="time">0:00.0</span> <i>/ <span data-k="total">0:00.0</span></i></span>
			<span class="ff-scrub ff-grow" data-k="scrub"><b></b></span>
			${ic('camera')}${ic('pin')}${ic('grid-dots')}${ic('maximize')}
		</div>`
	const tlBar = (note) => `
		<div class="bar ff-row ff-hair-b">
			<span class="ff-tab caps">Timeline</span><span class="ff-tab caps on">Filmstrip</span><span class="ff-tab caps">Context</span>
			<span class="ff-note ff-row" data-k="note">${note}</span>
			<span class="tools ff-row">
				${['arrow-back-up', 'arrow-forward-up'].map((n) => `<span class="ff-iconbtn">${ic(n)}</span>`).join('')}<span class="ff-sep"></span>
				${['eraser', 'trash', 'arrow-ramp-right', 'copy'].map((n) => `<span class="ff-iconbtn">${ic(n)}</span>`).join('')}
				<span class="ff-iconbtn on">${ic('magnet')}</span>
				${['badge-cc', 'wave-sine', 'bookmarks'].map((n) => `<span class="ff-iconbtn">${ic(n)}</span>`).join('')}<span class="ff-sep"></span>
				${['zoom-out', 'zoom-in', 'arrows-horizontal'].map((n) => `<span class="ff-iconbtn">${ic(n)}</span>`).join('')}
			</span>
		</div>`
	const ruler = (pps, from, to, step = 5) => {
		let marks = ''
		for (let t = Math.ceil(from / step) * step; t <= to; t += step) marks += `<span style="left:${((t - from) * pps).toFixed(1)}px">${t}s</span>`
		return `<div class="ff-ruler" style="--pps:${pps}">${marks}</div>`
	}
	const trackHead = (name, kind) => `
		<div class="hd ff-row">${kind === 'motion' ? ic('sparkles') : ''}<b>${name}</b>${kind === 'motion' ? '' : ic('volume')}${ic('lock-open')}${ic('eye')}</div>`
	const keys = (root) => {
		const map = {}
		root.querySelectorAll('[data-k]').forEach((el) => { map[el.dataset.k] = el })
		return map
	}

	// A motion layer is a page of its own. It is asked for one frame at a time, like in the app.
	function motionLayer(frame) {
		let ready = false
		let last = null
		const send = () => { if (ready && last) frame.contentWindow.postMessage({ type: 'frameflow:seek', t: last.t, settings: last.settings }, '*') }
		window.addEventListener('message', (e) => {
			if (e.source !== frame.contentWindow || !e.data || e.data.type !== 'frameflow:defined') return
			ready = true
			send()
		})
		return (t, settings) => {
			if (last && last.t === t && last.accent === (settings && settings.accent)) return
			last = { t, settings, accent: settings && settings.accent }
			send()
		}
	}

	const SPOKEN = 'Hey everyone, welcome back. Today I am going to show you how I plan a whole week of videos in about one hour. First thing I do is, I write down every idea. Even the bad ones. The second step is picking just three ideas. Not ten. Three. What I mean is, three is enough for one week. Okay. The third step is the one most people skip. I record all the intros in a single session, back to back, so my energy stays the same. And that is kind of it, really.'
	const REPLY = 'I tightened the take from 63.9 s to 35.3 s, and everything kept is still in its original order. I cut the false start, so the video now opens on the clean retake. I also cut the "Uh, where was I, right?" aside and the fillers: "So, um", "you know", the first of the two "Basically"s and the "um" in "And, um, that is kind of it". Every pause of a second or more is now trimmed to a short breath. If any cut sounds wrong, you can go back to the uncut version with one click, since the whole edit is a single revision (V2).'
	const ASK_CUT = 'Cut the filler words, the false start and the long pauses. Keep everything else in order.'

	// ================================================================== the whole editor (hero)
	// Not driven by scroll: it plays. render(t) takes seconds on the project's own clock.
	const editor = {
		w: 1280, h: 800, plays: 35.2, startAt: 9.4,
		build(root) {
			const PPS = 22.5
			const cuts = [0, 6.9, 8.3, 11.7, 16.2, 19.5, 23.0, 29.1, 29.7, 32.3, 35.2]
			const words = SPOKEN.split(' ')
			const rows = []
			for (let i = 0; i < words.length; i += 3) rows.push({ t: (i / words.length) * 35.2, text: words.slice(i, i + 3).join(' ') })
			const v1 = cuts.slice(0, -1).map((a, i) => `<div class="ff-clip" style="left:${a * PPS + 1}px;width:${(cuts[i + 1] - a) * PPS - 2}px;background-image:url(media/talk-strip.jpg);background-position:${-a * PPS}px 0"><span class="nm">take-1.mp4</span></div>`).join('')

			root.innerHTML = `
				${topBar('Plan a week of videos in one hour', '$0.0065', 'Light')}
				<div class="ff-row ff-grow" style="align-items:stretch">
					<div class="ff-col ff-grow">
						<div class="ff-row" style="height:490px;align-items:stretch">
							<div class="ff-rail ff-col ff-hair-r">${ic('folder')}<span class="on">${ic('list-details')}</span><span class="ff-grow"></span>${ic('keyboard')}<span style="height:8px"></span></div>
							<div class="ff-words ff-col ff-hair-r" style="width:256px">
								<div class="head ff-row ff-hair-b"><span class="ff-tab on">Words</span><span class="ff-tab">Inspect</span><span class="ff-grow"></span>${ic('layout-sidebar', 'ff-dim')}</div>
								<div class="count ff-row"><span class="ff-lbl">Transcript</span><span class="ff-lbl ff-mono">${rows.length}</span></div>
								<div class="ff-search">Find a word…</div>
								<div class="ff-grow" style="overflow:hidden"><div data-k="rows">${rows.map((r) => `<div class="ff-word ff-row"><span class="t">${clock(r.t).slice(0, 4)}</span>${r.text}</div>`).join('')}</div></div>
							</div>
							<div class="ff-mon ff-col ff-grow">
								<div class="head ff-row ff-hair-b"><span class="ff-tab caps">Source</span><span class="ff-tab caps on">Timeline</span><span class="ff-grow"></span><span class="meta ff-row"><span>take-1.mp4</span><span class="exact">Motion · exact</span><span>720p 1280×720</span></span></div>
								<div class="ff-screen ff-grow"><div class="ff-pic" style="width:100%">
									${video('talk')}
									<div data-k="broll" style="position:absolute;inset:0;opacity:0">${video('broll')}</div>
									<iframe data-k="layer" src="motion/week-board.html" title="" tabindex="-1" loading="lazy" style="transform:scale(${641 / 1920});opacity:0"></iframe>
									<div data-k="third" style="position:absolute;left:28px;bottom:26px;opacity:0">
										<div style="font:700 22px/1 var(--display);color:#fff;letter-spacing:-.01em">Sam Rivera</div>
										<div style="margin-top:6px;padding-top:6px;border-top:2px solid var(--amber);font-size:12px;color:#fff">Plans a week of videos in one hour</div>
									</div>
								</div></div>
								${transport()}
							</div>
						</div>
						<div class="ff-tl ff-col ff-grow ff-hair-t">
							${tlBar('')}
							<div class="ff-lanes ff-grow">
								${ruler(PPS, 0, 36)}
								<div class="ff-track motion" style="height:54px">${trackHead('M1', 'motion')}<div class="lane">
									<div class="ff-clip mo" style="left:${0.8 * PPS}px;width:${4 * PPS}px">Lower third · Sam…</div>
									<div class="ff-clip mo" style="left:${11.65 * PPS}px;width:${7.85 * PPS}px">Week board · Desk tour, Q&amp;A, Top…</div>
								</div></div>
								<div class="ff-track" style="height:54px">${trackHead('V2')}<div class="lane">
									<div class="ff-clip" style="left:${11.65 * PPS}px;width:${7.85 * PPS}px;background-image:url(media/broll-strip.jpg)"><span class="nm">surf-broll.mp4</span></div>
								</div></div>
								<div class="ff-track" style="height:62px">${trackHead('V1')}<div class="lane">${v1}</div></div>
								<div class="ff-track" style="height:40px">${trackHead('A2')}<div class="lane">
									${[0.8, 4.8, 11.65, 14.2, 16.6, 19.5].map((t) => `<div class="ff-clip au" style="left:${t * PPS}px;width:14px;top:12px;bottom:12px;border-radius:7px"></div>`).join('')}
								</div></div>
								<div class="ff-head" data-k="head"></div>
							</div>
						</div>
					</div>
					<div class="ff-chat ff-col ff-hair-l" style="width:340px">
						${chatHead()}
						<div class="log ff-col ff-grow">
							<div class="ff-bubble">${ASK_CUT}</div>
							<div class="ff-stamp ff-row">10:13 ${ic('copy')}</div>
							<div class="ff-reply ff-row">${ic('sparkles')}<div class="body">${REPLY}
								<div class="ff-chips"><span class="ff-chip v">V2</span><span class="ff-chip">+9 added</span><span class="ff-chip">1 changed</span></div>
								<div class="ff-by">Claude Code · subscription</div></div></div>
							<div class="ff-bubble" style="margin-top:10px">Add an animated week planner over the surf shot.</div>
							<div class="ff-stamp ff-row">10:21 ${ic('copy')}</div>
							<div class="ff-reply ff-row">${ic('sparkles')}<div class="body">Added a week board on M1 over the surf cutaway, from 0:11.7 for 7.85 s. The speaker is off screen there, so it never covers a face.
								<div class="ff-chips"><span class="ff-chip v">V3</span><span class="ff-chip">+2 added</span></div></div></div>
						</div>
						${composer('Whole timeline · 17 clips')}
					</div>
				</div>`

			const k = keys(root)
			const rowEls = [...k.rows.children]
			const seek = motionLayer(k.layer)
			text(k.total, clock(35.2))
			return (t) => {
				text(k.time, clock(t))
				k.scrub.style.setProperty('--at', `${(t / 35.2) * 100}%`)
				k.head.style.setProperty('--x', (t * PPS).toFixed(1))
				let now = 0
				for (let i = 0; i < rows.length; i++) if (rows[i].t <= t) now = i
				rowEls.forEach((el, i) => el.classList.toggle('now', i === now))
				k.rows.style.transform = `translateY(${-Math.max(0, now - 5) * 29}px)`
				const cutaway = t >= 11.65 && t < 19.5
				k.broll.style.opacity = cutaway ? 1 : 0
				k.layer.style.opacity = cutaway ? 1 : 0
				if (cutaway) seek(Math.round((t - 11.65) * 30) / 30)
				k.third.style.opacity = (span(t, 0.8, 1.2) * (1 - span(t, 4.4, 4.8))).toFixed(2)
			}
		}
	}

	// The use cases live in usecases.js; they are built from the same parts.
	window.FrameFlowKit = { ic, clamp, span, inOut, out, clock, video, show, text, wave, keys, ruler, motionLayer, ASK_CUT }
	window.FrameFlowScenes = { editor }
})()
