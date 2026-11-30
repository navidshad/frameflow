// The five use cases. Each scene takes ONE part of the app out of the window, enlarges it,
// and shows how it works: no top bars, no side panels, only the parts that carry the idea.
//
// Same contract as scenes.js: { w, h, build(root) }, and build() returns render(p), p from 0 to 1.
(function () {
	'use strict'
	const { ic, clamp, span, inOut, out, clock, video, show, text, wave, keys, ruler, motionLayer, ASK_CUT } = window.FrameFlowKit
	const W = 888 // the working width inside a 960 stage with 36px margins

	// ================================================================== 1 · clean up a talking video
	// The part: the words and the timeline, which are the same thing seen twice.
	const talk = {
		w: 960, h: 600,
		build(root) {
			const PPS = 24.4
			// The take, in order. A stretch with `cut` is one the assistant removes.
			const takes = [
				{ d: 11.2, cut: 'false start', say: 'Hey everyone, welcome back to the channel. Um, so today I want to talk about. Sorry. Let me start that again.' },
				{ d: 7.7, say: 'Hey everyone, welcome back. Today I am going to show you how I plan a whole week of videos in about one hour.' },
				{ d: 1.5, cut: 'so, um', say: 'So, um,' },
				{ d: 2.1, say: 'the first thing I do is,' },
				{ d: 0.9, cut: 'you know', say: 'you know,' },
				{ d: 3.5, say: 'I write down every idea. Even the bad ones.' },
				{ d: 4.2, cut: 'where was I', say: 'Uh, where was I. Right.' },
				{ d: 5.1, say: 'The second step is picking just three ideas. Not ten. Three.' },
				{ d: 1.3, cut: 'basically', say: 'Basically,' },
				{ d: 3.6, say: 'basically what I mean is, three is enough for one week.' },
				{ d: 1.9, cut: 'pause', quiet: true },
				{ d: 10.8, say: 'Okay. The third step is the one most people skip. I record all the intros in a single session, back to back, so my energy stays the same.' },
				{ d: 1.6, cut: 'pause', quiet: true },
				{ d: 0.5, say: 'And,' },
				{ d: 0.7, cut: 'um', say: 'um,' },
				{ d: 2.0, say: 'that is kind of it, really.' },
				{ d: 5.3, cut: 'dead air', quiet: true }
			]
			let at = 0
			let nth = 0
			takes.forEach((s) => { s.at = at; at += s.d; if (s.cut) s.n = nth++ })
			const FULL = at

			const said = (s) => (s.quiet ? [`${s.d.toFixed(1)}s of silence`] : s.say.split(' ')).map((w) => `<span class="w${s.quiet ? ' hush' : ''}">${w} </span>`).join('')
			const seg = (s, lane) => {
				const w = s.d * PPS
				const inner = lane === 'v'
					? (s.cut ? `<i class="mark"><em>${w > 60 ? s.cut : ''}</em></i>` : '<span class="ff-ai">AI</span>')
					: wave(Math.max(6, Math.round(w)), 46, s.d, s.quiet ? [] : [[0.15, s.d - 0.15]], 7 + s.at * 13) + (s.cut ? '<i class="mark"></i>' : '')
				return `<div class="seg ${s.cut ? 'cut' : 'keep'}" style="width:${w}px;${lane === 'v' ? `background-position:${-s.at * PPS}px 0` : ''}">${inner}</div>`
			}

			root.innerHTML = `
				<style>
					.tk { position: absolute; inset: 0; }
					.tk .ask { position: absolute; left: 36px; top: 30px; width: 520px; padding: 13px 16px; border-radius: 16px 16px 16px 4px; font-size: 17px; line-height: 1.4; color: #fafafa; box-shadow: inset 0 0 0 1px var(--hair-strong); min-height: 78px; transition: background .25s, box-shadow .25s; }
					.tk .ask.sent { background: var(--primary); box-shadow: none; }
					.tk .ask.typing::after { content: ''; display: inline-block; width: 2px; height: 19px; margin-left: 1px; vertical-align: -3px; background: var(--line); }
					.tk .ask i { font-style: normal; color: #71717a; }
					.tk .len { position: absolute; right: 36px; top: 26px; text-align: right; }
					.tk .len b { display: block; margin-top: 2px; font: 600 62px/1 var(--display); letter-spacing: -.04em; color: #fafafa; font-variant-numeric: tabular-nums; }
					.tk .len .ff-chips { justify-content: flex-end; margin-top: 8px; }
					.tk .words { position: absolute; left: 36px; right: 36px; top: 138px; font-size: 18px; line-height: 30px; color: #d4d4d8; }
					.tk .take { --m: 0; --c: 0; }
					.tk .w { display: inline-block; white-space: pre; vertical-align: bottom; overflow: hidden; }
					.tk .take.x .w { max-width: calc(var(--mw, 400) * (1 - var(--c)) * 1px); opacity: calc(1 - var(--c)); color: color-mix(in srgb, #c4b5fd calc(var(--m) * 100%), #d4d4d8); background: rgba(139, 92, 246, calc(var(--m) * .28)); text-decoration: line-through; text-decoration-color: rgba(196, 181, 253, var(--m)); }
					.tk .w.hush { font: 12.5px/30px var(--mono); color: #71717a; }
					.tk .lanes { position: absolute; left: 36px; top: 398px; width: ${W}px; overflow: hidden; }
					.tk .segs { display: flex; --cut: 0; }
					.tk .seg { position: relative; flex: none; overflow: hidden; }
					.tk .segs.v { height: 84px; }
					.tk .segs.v .seg { background: #1f2937 url(media/talk-strip.jpg) repeat-x; background-size: auto 100%; }
					.tk .segs.a { height: 46px; margin-top: 6px; }
					.tk .segs.a .seg { background: #2b3231; }
					.tk .segs.a .seg svg { position: absolute; inset: 0; width: 100%; height: 100%; }
					.tk .seg.keep { border-radius: calc(7px * var(--cut)); margin-right: calc(2px * var(--cut)); }
					.tk .segs.v .seg.keep::after { content: ''; position: absolute; inset: 0; border-radius: 7px; box-shadow: inset 0 0 0 1.5px #9d8cf0; opacity: var(--cut); }
					.tk .seg .ff-ai { opacity: var(--tag, 0); }
					.tk .mark { position: absolute; inset: 0; opacity: var(--m, 0); background: repeating-linear-gradient(135deg, rgba(139,92,246,.6) 0 6px, rgba(139,92,246,.26) 6px 12px); box-shadow: inset 0 0 0 1.5px #a78bfa; display: flex; align-items: center; justify-content: center; }
					.tk .mark em { font: normal 700 10.5px var(--mono); color: #fff; white-space: nowrap; }
					.tk .ff-ruler { margin-left: 0; border-left: 0; }
					.tk .grab { position: absolute; top: 24px; height: 84px; width: 4px; margin-left: -3px; border-radius: 2px; background: #fff; box-shadow: 0 0 0 3px rgba(74,96,230,.55); }
					.tk .grab .ic { position: absolute; left: 4px; top: 46px; width: 22px; height: 22px; color: #fff; filter: drop-shadow(0 1px 2px #000); }
				</style>
				<div class="tk">
					<div class="ask" data-k="ask"></div>
					<div class="len"><span class="ff-lbl">Length</span><b data-k="len">1:03.9</b>
						<div class="ff-chips" data-k="chips"><span class="ff-chip v">V2</span><span class="ff-chip" data-k="less"></span><span class="ff-chip">9 cuts</span></div></div>
					<div class="words" data-k="words">${takes.map((s) => `<span class="take${s.cut ? ' x' : ''}">${said(s)}</span>`).join('')}</div>
					<div class="lanes">
						${ruler(PPS, 0, 37)}
						<div class="segs v" data-k="v">${takes.map((s) => seg(s, 'v')).join('')}</div>
						<div class="segs a" data-k="a">${takes.map((s) => seg(s, 'a')).join('')}</div>
						<div class="grab" data-k="grab">${ic('pointer')}</div>
					</div>
				</div>`

			const k = keys(root)
			const vSegs = [...k.v.children]
			const aSegs = [...k.a.children]
			const takeEls = [...k.words.children]
			// A word that is cut closes to nothing; for that it has to know how wide it was.
			let measured = false
			const measure = () => {
				root.querySelectorAll('.take.x .w').forEach((el) => { el.style.maxWidth = 'none'; el.style.setProperty('--mw', el.offsetWidth + 1); el.style.maxWidth = '' })
				measured = true
			}
			if (document.fonts && document.fonts.ready) document.fonts.ready.then(measure)

			return (p) => {
				if (!measured) measure()
				// The sentence is typed, then sent.
				const typed = span(p, 0.03, 0.22)
				const sent = p >= 0.25
				const writing = typed > 0 && !sent
				if (sent || writing) text(k.ask, sent ? ASK_CUT : ASK_CUT.slice(0, Math.round(ASK_CUT.length * typed)))
				else if (k.ask.firstChild === null || k.ask.firstChild.nodeType !== 1) k.ask.innerHTML = '<i>Message Claude Code…</i>'
				k.ask.classList.toggle('typing', writing)
				k.ask.classList.toggle('sent', sent)

				// Each slip is marked in the words and on the timeline, then both close over it.
				let gone = 0
				takes.forEach((s, i) => {
					if (!s.cut) return
					const mark = span(p, 0.3 + s.n * 0.012, 0.38 + s.n * 0.012)
					const close = inOut(span(p, 0.46 + s.n * 0.022, 0.6 + s.n * 0.022))
					gone += s.d * close
					takeEls[i].style.setProperty('--m', mark.toFixed(3))
					takeEls[i].style.setProperty('--c', close.toFixed(3))
					for (const el of [vSegs[i], aSegs[i]]) {
						el.style.setProperty('--m', (mark * (1 - close * 0.6)).toFixed(3))
						el.style.width = `${(s.d * PPS * (1 - close)).toFixed(2)}px`
					}
				})
				const apart = span(p, 0.46, 0.52).toFixed(3)
				k.v.style.setProperty('--cut', apart)
				k.a.style.setProperty('--cut', apart)
				k.v.style.setProperty('--tag', span(p, 0.72, 0.78).toFixed(3))
				text(k.len, clock(FULL - gone))
				text(k.less, `−${gone.toFixed(1)}s`)
				show(k.chips, span(p, 0.47, 0.5))

				// It is still an ordinary timeline: an edge can be dragged.
				const pull = Math.sin(Math.PI * span(p, 0.84, 0.98)) * 22
				vSegs[1].style.width = aSegs[1].style.width = `${(takes[1].d * PPS + pull).toFixed(2)}px`
				show(k.grab, span(p, 0.8, 0.84))
				k.grab.style.left = `${(takes[1].d * PPS + pull).toFixed(1)}px`
			}
		}
	}

	// ================================================================== 2 · a podcast on several cameras
	// The part: the angle strip, and the lane the shots land on.
	const multicam = {
		w: 960, h: 600,
		build(root) {
			const END = 55.5
			const PPS = W / END
			const speech = [[0.6, 11.06], [11.56, 15.43], [16.03, 18.54], [19.04, 26.95], [27.55, 29.29], [29.69, 35.62], [36.32, 39.58], [40.08, 47.55], [48.2, 55]]
			// Who is on screen from when: [start, camera].
			const shots = [[0, 1], [4, 3], [11.3, 2], [15.8, 1], [18.8, 2], [27.3, 1], [29.5, 2], [33, 3], [36, 1], [39.8, 2], [47.8, 1], [51, 3]]
			// How late each camera started rolling, in seconds: what syncing has to find.
			const late = [0, 2.4, -1.6]
			const ASK = 'Cut between the cameras so we always see whoever is speaking.'

			root.innerHTML = `
				<style>
					.mc { position: absolute; inset: 0; }
					.mc .tile { position: absolute; top: 26px; width: 288px; height: 162px; border-radius: 9px; overflow: hidden; background: #000; transition: transform .22s cubic-bezier(.3,.7,.2,1), filter .22s; }
					.mc .tile video { width: 100%; height: 100%; object-fit: cover; display: block; }
					.mc .tile::after { content: ''; position: absolute; inset: 0; border-radius: 9px; box-shadow: inset 0 0 0 1px var(--hair-strong); }
					.mc .tile.on { transform: scale(1.045); z-index: 2; }
					.mc .tile.on::after { box-shadow: inset 0 0 0 3px var(--line); }
					.mc .tile.off { filter: brightness(.45) saturate(.7); }
					.mc .tile i { position: absolute; left: 9px; top: 9px; width: 26px; height: 26px; border-radius: 6px; background: rgba(0,0,0,.6); color: #fff; font: normal 700 14px/26px var(--body); text-align: center; }
					.mc .tile.on i { background: var(--primary); }
					.mc .tile span { position: absolute; left: 11px; bottom: 8px; font-size: 13px; color: #fff; text-shadow: 0 1px 3px #000; }
					.mc .mid { position: absolute; left: 36px; right: 36px; top: 208px; height: 56px; }
					.mc .mid > * { position: absolute; top: 0; }
					.mc .offer { left: 0; display: flex; align-items: center; gap: 16px; height: 56px; padding: 0 8px 0 16px; border: 1px solid rgba(78,129,238,.45); border-radius: 10px; background: rgba(78,129,238,.07); font-size: 14px; color: #fafafa; }
					.mc .offer small { display: block; font-size: 12px; color: #a1a1aa; }
					.mc .offer .ff-fill { height: 36px; font-size: 13.5px; }
					.mc .done { left: 0; height: 56px; display: flex; align-items: center; gap: 9px; font-size: 14px; color: #d4d4d8; }
					.mc .done .ic { color: #34d399; width: 18px; height: 18px; }
					.mc .ff-bubble { right: 0; max-width: 430px; font-size: 15px; padding: 11px 15px; }
					.mc .low { position: absolute; left: 36px; top: 284px; width: ${W}px; height: 290px; }
					.mc .low > div { position: absolute; left: 0; right: 0; top: 0; }
					.mc .row { position: relative; height: 70px; margin-bottom: 12px; border-radius: 7px; background: #2b3231; overflow: hidden; }
					.mc .row svg { position: absolute; left: 0; top: 0; width: 100%; height: 100%; }
					.mc .row b { position: absolute; left: 10px; top: 7px; z-index: 1; font: 600 11px var(--body); color: #e4e4e7; text-shadow: 0 0 6px #2b3231; }
					.mc .row small { position: absolute; right: 10px; top: 7px; z-index: 1; font: 11px var(--mono); color: var(--line); }
					.mc .guide { position: absolute; top: 0; height: 234px; width: 0; border-left: 1.5px dashed rgba(78,129,238,.9); }
					.mc .ff-ruler { margin-left: 0; border-left: 0; }
					.mc .v1 { position: relative; height: 124px; }
					.mc .v1 .ff-clip { top: 0; bottom: 0; border-radius: 7px; }
					.mc .shot { position: absolute; top: 0; bottom: 0; overflow: hidden; }
					.mc .a1 { position: relative; height: 70px; margin-top: 8px; }
					.mc .a1 .ff-clip { top: 0; bottom: 0; left: 0; right: 0; border-radius: 7px; }
					.mc .head { position: absolute; top: 0; bottom: -6px; left: 0; width: 1.5px; background: var(--primary); transform: translateX(calc(var(--x, 0) * 1px)); z-index: 5; }
					.mc .head::before { content: ''; position: absolute; left: -6px; top: 0; width: 13px; height: 15px; border-radius: 3px; background: var(--primary); }
					.mc .read { margin-top: 14px; display: flex; gap: 10px; align-items: center; font: 13px var(--mono); color: #a1a1aa; }
					.mc .read b { color: #fafafa; font-weight: 400; }
				</style>
				<div class="mc">
					<div data-k="tiles">${[1, 2, 3].map((n, i) => `<div class="tile" style="left:${36 + i * 300}px">${video(`cam${n}`)}<i>${n}</i><span>Cam0${n}</span></div>`).join('')}</div>
					<div class="mid">
						<div class="offer" data-k="offer"><div>3 files look like one recording<small>They were recording at the same time.</small></div><span class="ff-fill" data-k="press">Sync as multicam</span></div>
						<div class="done" data-k="done">${ic('check')}Synced by sound. Three cameras on one clock.</div>
						<div class="ff-bubble" data-k="ask">${ASK}</div>
					</div>
					<div class="low">
						<div data-k="sync">
							${[1, 2, 3].map((n, i) => `<div class="row" data-k="row${i}"><b>Cam0${n} · sound</b><small data-k="off${i}"></small>${wave(W, 70, END, speech, 11, [1, 0.72, 0.5][i])}</div>`).join('')}
							${[5.2, 13.4, 22.6, 31.8, 43.5].map((t) => `<i class="guide" style="left:${t * PPS}px"></i>`).join('')}
						</div>
						<div data-k="cut">
							${ruler(PPS, 0, END)}
							<div class="v1">
								<div class="ff-clip" style="left:0;right:0;background-image:url(media/cam1-strip.jpg)"><span class="nm">Cam01</span></div>
								${shots.map(([a, cam], i) => `<div class="shot" data-a="${a}" data-b="${shots[i + 1] ? shots[i + 1][0] : END}"><div class="ff-clip ai" style="left:1px;right:1px;background-image:url(media/cam${cam}-strip.jpg)"><span class="nm">Cam0${cam}</span><span class="ff-ai">AI</span></div></div>`).join('')}
							</div>
							<div class="a1"><div class="ff-clip au">${wave(W, 70, END, speech, 11)}<span class="nm">podcast · sound</span></div></div>
							<div class="head" data-k="head"></div>
							<div class="read"><b data-k="time">0:00.0</b><span>/ ${clock(END)}</span><span class="ff-chip" data-k="count"></span></div>
						</div>
					</div>
				</div>`

			const k = keys(root)
			const tiles = [...k.tiles.children]
			const shotEls = [...root.querySelectorAll('.shot')]
			const guides = [...root.querySelectorAll('.guide')]
			return (p) => {
				// The files are noticed, and the offer is taken.
				const pressed = span(p, 0.12, 0.18)
				k.press.style.filter = `brightness(${1 + 0.4 * Math.sin(Math.PI * pressed)})`
				show(k.offer, 1 - span(p, 0.18, 0.22))
				show(k.done, span(p, 0.38, 0.42) * (1 - span(p, 0.46, 0.5)))

				// Each camera's sound slides to where the others are.
				const u = inOut(span(p, 0.2, 0.38))
				late.forEach((off, i) => {
					k[`row${i}`].querySelector('svg').style.transform = `translateX(${(off * PPS * 2.2 * (1 - u)).toFixed(1)}px)`
					text(k[`off${i}`], i === 0 ? 'reference' : `${off > 0 ? '−' : '+'}${Math.abs(off * u).toFixed(2)}s`)
				})
				guides.forEach((g) => { g.style.opacity = span(p, 0.36, 0.4).toFixed(2) })
				show(k.sync, 1 - span(p, 0.44, 0.49))
				show(k.cut, span(p, 0.46, 0.52))

				// The request, then the cut happens as it plays.
				show(k.ask, span(p, 0.48, 0.53), 12)
				const t = span(p, 0.55, 0.97) * END
				const playing = p > 0.52
				let cam = 1
				let made = 0
				shotEls.forEach((el, i) => {
					const a = Number(el.dataset.a)
					const b = Number(el.dataset.b)
					const on = playing && t > a
					el.style.display = on ? '' : 'none'
					el.style.left = `${a * PPS}px`
					el.style.width = `${Math.max(0, (Math.min(b, t) - a) * PPS)}px`
					if (on) { cam = shots[i][1]; made++ }
				})
				tiles.forEach((el, i) => {
					el.classList.toggle('on', playing && i === cam - 1)
					el.classList.toggle('off', playing && i !== cam - 1)
				})
				k.head.style.setProperty('--x', (t * PPS).toFixed(1))
				text(k.time, clock(t))
				text(k.count, `${made} shot${made === 1 ? '' : 's'}`)
			}
		}
	}

	// ================================================================== 3 · motion graphics
	// The part: the picture, and the bar of named moments that times it.
	const motion = {
		w: 960, h: 600,
		build(root) {
			const LEN = 7.85
			const moments = [['in', 0.9], ['ideas', 2.3], ['pick', 2.3], ['hold', 1.75], ['out', 0.6]]
			let edge = 0
			const bars = moments.map(([name, d]) => { const m = { name, d, at: edge }; edge += d; return m })
			const PIC = 764

			root.innerHTML = `
				<style>
					.mo { position: absolute; inset: 0; }
					.mo .ff-pic { position: absolute; left: 36px; top: 26px; width: ${PIC}px; border-radius: 9px; box-shadow: 0 0 0 1px var(--hair-strong); }
					.mo .side { position: absolute; left: ${36 + PIC + 18}px; right: 36px; top: 26px; }
					.mo .side .ff-lbl { display: block; margin: 16px 0 6px; }
					.mo .side .ff-lbl:first-child { margin-top: 0; }
					.mo .kind { display: inline-block; padding: 5px 8px; border-radius: 5px; background: #2a1520; color: #f472b6; font-size: 9px; font-weight: 700; letter-spacing: .1em; text-transform: uppercase; }
					.mo .fld { padding: 6px 0; border-bottom: 1px solid var(--hair-strong); font: 12px var(--mono); color: #e4e4e7; display: flex; align-items: center; gap: 8px; }
					.mo .fld.edit { border-bottom-color: var(--line); }
					.mo .sw { width: 22px; height: 22px; border-radius: 5px; flex: none; }
					.mo .when { position: absolute; left: 36px; right: 36px; top: 478px; }
					.mo .bar { position: relative; height: 46px; margin-top: 10px; border-radius: 9px; background: #5b2a43; display: flex; font: 12px var(--mono); color: #f5d0e0; }
					.mo .bar span { position: relative; display: flex; align-items: flex-end; padding: 0 0 8px 9px; border-right: 2px solid #f472b6; }
					.mo .bar span:last-of-type { border-right: 0; }
					.mo .bar span.hold { background: rgba(0,0,0,.28); }
					.mo .bar span:not(:last-of-type)::after { content: ''; position: absolute; right: -9px; top: -6px; width: 16px; height: 8px; border-radius: 3px; background: #f472b6; }
					.mo .bar span.now { color: #fff; font-weight: 700; background: rgba(244,114,182,.22); }
					.mo .bar i { position: absolute; top: -10px; bottom: -6px; width: 2px; background: #fff; left: calc(var(--at, 0) * 100%); }
					.mo .bar i::before { content: ''; position: absolute; left: -5px; top: 0; width: 12px; height: 10px; border-radius: 3px; background: #fff; }
					.mo .lens { display: flex; margin-top: 8px; font: 11px var(--mono); color: #a1a1aa; }
					.mo .lens div { padding-left: 9px; }
				</style>
				<div class="mo">
					<div class="ff-pic">${video('broll')}<iframe data-k="layer" src="motion/week-board.html" title="" tabindex="-1" loading="lazy" style="transform:scale(${PIC / 1920})"></iframe></div>
					<div class="side">
						<span class="kind">Motion layer</span>
						<span class="ff-lbl">Accent</span>
						<div class="fld" data-k="accent"><span class="sw" data-k="sw"></span><span data-k="hex"></span></div>
						<span class="ff-lbl">Picked</span>
						<div class="fld">1, 3, 10</div>
						<span class="ff-lbl">Minutes</span>
						<div class="fld">60</div>
						<span class="ff-lbl">Frame</span>
						<div class="fld" data-k="frame">0</div>
					</div>
					<div class="when">
						<div class="ff-row" style="justify-content:space-between"><span class="ff-lbl">Moments</span><span class="ff-dim" style="font-size:12px">drag an edge to retime</span></div>
						<div class="bar" data-k="bar">${bars.map((m) => `<span class="${m.name === 'hold' ? 'hold' : ''}" style="width:${(m.d / LEN) * 100}%">${m.name}</span>`).join('')}<i></i></div>
						<div class="lens">${bars.map((m) => `<div style="width:${(m.d / LEN) * 100}%">${m.d.toFixed(2)}s</div>`).join('')}</div>
					</div>
				</div>`

			const k = keys(root)
			const seek = motionLayer(k.layer)
			const barEls = [...k.bar.querySelectorAll('span')]
			return (p) => {
				// Scroll is the layer's clock. It plays through "pick", then rests in "hold".
				const t = span(p, 0.04, 0.78) * 6.7
				const accent = p > 0.88 ? '#38BDF8' : '#F59E0B'
				seek(Math.round(t * 60) / 60, { accent })
				k.sw.style.background = accent
				text(k.hex, accent)
				k.accent.classList.toggle('edit', p > 0.82)
				text(k.frame, String(Math.round(t * 30)))
				k.bar.style.setProperty('--at', (t / LEN).toFixed(4))
				barEls.forEach((el, i) => el.classList.toggle('now', t >= bars[i].at && t < bars[i].at + bars[i].d))
			}
		}
	}

	// ================================================================== 4 · the thumbnail
	// The part: the image board, where frames from the video become a cover.
	// The covers are built in layers (picture, words, the person lifted out and put back on top),
	// which is why the words can sit behind his shoulder.
	const cover = {
		a: `<div class="tn a"><img class="bg" src="media/pick1.webp" alt="" loading="lazy"><i class="shade"></i><b class="n">10</b><b class="w">ALBUMS</b><img class="cut" src="media/cut1.webp" alt="" loading="lazy"><b class="s">YOU MISSED</b></div>`,
		b: `<div class="tn b"><i class="rings"></i><b class="t">THE<br>10 ALBUMS<br><em>YOU MISSED</em></b><img class="cut" src="media/cut2.webp" alt="" loading="lazy"></div>`,
		c: `<div class="tn c"><b class="t">10 ALBUMS</b><b class="s">YOU MISSED</b><img class="cut" src="media/cut3.webp" alt="" loading="lazy"></div>`
	}
	const thumbnail = {
		w: 960, h: 600,
		build(root) {
			const ASK = 'A YouTube thumbnail, 16:9, from the 3 frames of my video. Keep him and the orange wall exactly as they are. Headline, exactly as written: “10 albums you missed”. Strong contrast, simple composition. Never cover the face.'
			root.innerHTML = `
				<style>
					.th { position: absolute; inset: 0; }
					.th .frame { position: absolute; left: 44px; width: 200px; height: 112px; border-radius: 4px; overflow: hidden; box-shadow: 0 0 0 1px var(--hair-strong), 0 10px 24px rgba(0,0,0,.5); transform-origin: 50% 50%; }
					.th .frame img { width: 100%; height: 100%; object-fit: cover; display: block; }
					.th .say { padding: 10px 12px 12px; font-size: 12px; line-height: 1.55; color: #dbe4ff; background: #16213f; min-height: 124px; }
					.th .tag { height: 28px; padding: 0 12px; gap: 12px; font: 10px var(--mono); color: #a1a1aa; }
					.th .tag span:last-child { color: #55b685; }
					.th .small { position: absolute; top: 458px; width: 188px; border-radius: 4px; overflow: hidden; box-shadow: 0 0 0 1px var(--hair-strong); }
					.th .ghost { position: absolute; top: 458px; left: 742px; width: 178px; height: 106px; border-radius: 4px; border: 1px dashed var(--hair-strong); display: flex; align-items: center; justify-content: center; gap: 6px; font-size: 12px; color: #71717a; }
					.th .name { position: absolute; top: 566px; font: 10px var(--mono); color: #71717a; }

					.tn { position: relative; aspect-ratio: 16 / 9; overflow: hidden; container-type: inline-size; background: #111; font-family: 'Anton', 'Outfit', sans-serif; font-weight: 400; line-height: .86; text-transform: uppercase; }
					.tn > * { position: absolute; margin: 0; font-weight: 400; }
					.tn .bg, .tn .cut { inset: 0; width: 100%; height: 100%; object-fit: cover; }
					.tn .cut { filter: drop-shadow(.55cqw 0 0 #fff) drop-shadow(-.55cqw 0 0 #fff) drop-shadow(0 -.55cqw 0 #fff) drop-shadow(0 1.4cqw 2.4cqw rgba(0,0,0,.5)); }
					.tn.a .bg { filter: saturate(1.25) contrast(1.08); }
					.tn.a .shade { inset: 0; background: linear-gradient(90deg, rgba(90,8,0,.72), rgba(90,8,0,0) 62%), linear-gradient(0deg, rgba(40,4,0,.55), rgba(40,4,0,0) 40%); }
					.tn.a .n { left: 3.4cqw; top: 2.6cqw; font-size: 36cqw; color: #ffe14d; text-shadow: 0 .9cqw 0 #7a1500; letter-spacing: -.02em; }
					.tn.a .w { left: 4cqw; top: 33.5cqw; font-size: 13.4cqw; color: #fff; text-shadow: 0 .6cqw 0 rgba(0,0,0,.45); }
					.tn.a .s { left: 3.4cqw; bottom: 3.2cqw; padding: 1.3cqw 2.2cqw 1cqw; font-size: 5.6cqw; background: #111; color: #ffe14d; transform: rotate(-3deg); transform-origin: 0 100%; }
					.tn.b { background: radial-gradient(90% 120% at 70% 45%, #5b3df5, #1a0f5c 60%, #0a0626); }
					.tn.b .rings { inset: 0; background: repeating-radial-gradient(circle at 70% 46%, rgba(255,255,255,.12) 0 .35cqw, rgba(255,255,255,0) .35cqw 4.2cqw); }
					.tn.b .t { left: 4cqw; top: 7cqw; font-size: 10.4cqw; color: #fff; }
					.tn.b .t em { font-style: normal; color: #ff5fa8; }
					.tn.b .cut { transform: translateX(19%) scale(1.12); transform-origin: 50% 100%; filter: drop-shadow(.55cqw 0 0 #ff5fa8) drop-shadow(-.55cqw 0 0 #ff5fa8) drop-shadow(0 -.55cqw 0 #ff5fa8) drop-shadow(0 0 4cqw rgba(255,95,168,.7)); }
					.tn.c { background: #ffd400 radial-gradient(rgba(0,0,0,.14) 22%, transparent 23%) 0 0 / 2.4cqw 2.4cqw; }
					.tn.c .t { left: 4cqw; top: 5cqw; width: 44cqw; font-size: 19cqw; color: #111; }
					.tn.c .s { left: 4cqw; bottom: 5cqw; padding: 1.2cqw 2cqw .9cqw; font-size: 7cqw; background: #e11d2e; color: #fff; }
					.tn.c .cut { transform: translateX(21%) scale(1.16); transform-origin: 50% 100%; filter: drop-shadow(.6cqw 0 0 #111) drop-shadow(-.6cqw 0 0 #111) drop-shadow(0 -.6cqw 0 #111); }
				</style>
				<div class="th ff-board">
					<svg class="ff-edges" viewBox="0 0 960 600" aria-hidden="true">
						<path data-k="e1" pathLength="1" d="M144 300 V370"/>
						<path data-k="e2" pathLength="1" d="M282 470 C 310 470, 300 210, 330 210"/>
						<path data-k="e3" pathLength="1" d="M424 432 V458"/>
						<path data-k="e4" pathLength="1" d="M520 432 C 520 446, 636 444, 636 458"/>
					</svg>
					<span class="ff-lbl" style="position:absolute;left:44px;top:26px" data-k="count">From your video</span>
					<div data-k="frames">
						${[1, 2, 3].map((n, i) => `<div class="frame" style="top:${52 + i * 78}px;--r:${[-5, 3, -2][i]}deg;--x:${[0, 26, 8][i]}px"><img src="media/pick${n}.webp" alt="" loading="lazy" width="200" height="112"></div>`).join('')}
					</div>
					<div class="ff-node" data-k="conv" style="left:44px;top:370px;width:238px">
						<div class="nh ff-row"><i class="dot"></i><span class="ff-lbl">Request</span><span class="ff-grow"></span>${ic('git-fork')}</div>
						<div class="say" data-k="say"></div>
					</div>
					<div class="ff-node" data-k="res" style="left:330px;top:26px;width:590px">
						<div class="nh ff-row"><i class="dot" style="background:#55b685"></i><span class="ff-lbl">Result · thumbnail</span><span class="ff-grow"></span>${ic('arrows-maximize')}${ic('download')}${ic('wand')}${ic('trash')}</div>
						<div data-k="big">${cover.a}</div>
						<div class="tag ff-row"><span>1280 × 720</span><span>THUMBNAIL</span><span>ACTUAL</span></div>
					</div>
					<div class="small" data-k="s2" style="left:330px">${cover.b}</div>
					<div class="small" data-k="s3" style="left:536px">${cover.c}</div>
					<span class="name" data-k="n2" style="left:330px">sample 2</span>
					<span class="name" data-k="n3" style="left:536px">sample 3</span>
					<div class="ghost" data-k="ghost">${ic('git-fork')}branch from any one</div>
				</div>`

			const k = keys(root)
			const frames = [...k.frames.children]
			const big = k.big.firstElementChild
			const part = (sel) => big.querySelector(sel)
			const layers = { bg: part('.bg'), shade: part('.shade'), n: part('.n'), w: part('.w'), cut: part('.cut'), s: part('.s') }
			const draw = (path, u) => { path.style.strokeDasharray = `${u.toFixed(4)} 2` }
			return (p) => {
				// Frames arrive from the video.
				frames.forEach((el, i) => {
					const u = out(span(p, 0.03 + i * 0.05, 0.13 + i * 0.05))
					el.style.opacity = u.toFixed(3)
					el.style.transform = `translate(${el.style.getPropertyValue('--x')}, ${((1 - u) * -26).toFixed(1)}px) rotate(${el.style.getPropertyValue('--r')}) scale(${(0.8 + 0.2 * u).toFixed(3)})`
				})

				// The request is drafted for you.
				draw(k.e1, span(p, 0.2, 0.26))
				show(k.conv, span(p, 0.22, 0.28), 10)
				text(k.say, ASK.slice(0, Math.round(ASK.length * span(p, 0.26, 0.5))))

				// The cover is put together, layer by layer.
				draw(k.e2, span(p, 0.5, 0.58))
				show(k.res, span(p, 0.54, 0.6), 12)
				const bg = span(p, 0.58, 0.66)
				layers.bg.style.opacity = bg.toFixed(3)
				layers.bg.style.transform = `scale(${(1.12 - 0.12 * bg).toFixed(3)})`
				layers.shade.style.opacity = span(p, 0.62, 0.68).toFixed(3)
				const n = out(span(p, 0.64, 0.72))
				layers.n.style.opacity = n.toFixed(3)
				layers.n.style.transform = `translateX(${((1 - n) * -40).toFixed(1)}px) scale(${(1.35 - 0.35 * n).toFixed(3)})`
				const w = out(span(p, 0.68, 0.75))
				layers.w.style.opacity = w.toFixed(3)
				layers.w.style.transform = `translateX(${((1 - w) * -60).toFixed(1)}px)`
				const c = out(span(p, 0.66, 0.74))
				layers.cut.style.opacity = Math.min(1, c * 2).toFixed(3)
				layers.cut.style.transform = `scale(${(1.08 - 0.08 * c).toFixed(3)})`
				const s = out(span(p, 0.74, 0.8))
				layers.s.style.opacity = Math.min(1, s * 3).toFixed(3)
				layers.s.style.transform = `rotate(${(-3 - (1 - s) * 14).toFixed(1)}deg) scale(${(1.6 - 0.6 * s).toFixed(3)})`

				// More samples sit beside it, and any one can be continued.
				draw(k.e3, span(p, 0.82, 0.86))
				show(k.s2, span(p, 0.84, 0.89), 10)
				show(k.n2, span(p, 0.86, 0.9))
				draw(k.e4, span(p, 0.87, 0.91))
				show(k.s3, span(p, 0.89, 0.94), 10)
				show(k.n3, span(p, 0.91, 0.95))
				show(k.ghost, span(p, 0.94, 0.98))
			}
		}
	}

	// ================================================================== 5 · versions
	// The part: the revision graph. Each version carries a small copy of its timeline.
	const versions = {
		w: 960, h: 600,
		build(root) {
			const run = (list) => { let at = 0; return list.map((d) => { const c = [at, at + d]; at += d; return c }) }
			const cut = run([7.7, 2.1, 3.5, 5.1, 3.6, 10.8, 0.5, 2.0])
			const short = run([4.2, 2.1, 3.5, 5.1, 3.6, 10.8, 0.5, 2.0])
			// What the timeline holds in each version: lanes of [start, end] blocks.
			const states = [
				{ v: 1, by: 'you', label: 'Imported the take', time: '10:02', note: 'one clip, 1:03.9', x: 36, y: 34, V1: [[0, 63.9]], A1: [[0, 63.9]] },
				{ v: 2, by: 'ai', label: 'Cut filler and pauses', time: '10:13', note: '+9 added · 1 changed', x: 262, y: 34, V1: cut, A1: cut },
				{ v: 3, by: 'ai', label: 'Added the week board', time: '10:21', note: '+2 added', x: 488, y: 34, V1: cut, A1: cut, M1: [[11.65, 19.5]], V2: [[11.65, 19.5]] },
				{ v: 4, by: 'ai', label: 'Added music under speech', time: '10:30', note: '+1 added', x: 714, y: 34, V1: cut, A1: cut, M1: [[11.65, 19.5]], V2: [[11.65, 19.5]], A2: [[0, 35.3]] },
				{ v: 5, by: 'ai', label: 'Shorter opening', time: '10:41', note: '1 changed · branched from V2', x: 488, y: 184, V1: short, A1: short }
			]
			const lanes = ['M1', 'V2', 'V1', 'A1', 'A2']
			const tone = { M1: '#be3f7c', V2: '#3b5bbd', V1: '#4a60e6', A1: '#2f8f6e', A2: '#1f6f5a' }
			const CARD = 210
			const mini = (s) => lanes.map((name) => `<i>${(s[name] || []).map((b) => `<u style="left:${(b[0] / 64) * 100}%;width:calc(${((b[1] - b[0]) / 64) * 100}% - 1px);background:${tone[name]}"></u>`).join('')}</i>`).join('')

			root.innerHTML = `
				<style>
					.vs { position: absolute; inset: 0; }
					.vs .card { position: absolute; width: ${CARD}px; height: 118px; padding: 10px 12px; border-radius: 10px; background: #0d0d10; box-shadow: inset 0 0 0 1px var(--hair-strong); }
					.vs .card.on { background: rgba(74,96,230,.13); box-shadow: inset 0 0 0 2px var(--primary); }
					.vs .card .top { display: flex; align-items: center; gap: 7px; }
					.vs .card b { font: 700 13px var(--mono); color: var(--line); }
					.vs .card .ic { width: 14px; height: 14px; color: #a1a1aa; }
					.vs .card .ic.ai { color: var(--ai); }
					.vs .card small { margin-left: auto; font: 10px var(--mono); color: #71717a; }
					.vs .card p { margin-top: 5px; font-size: 12.5px; color: #e4e4e7; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
					.vs .mini { margin-top: 9px; display: grid; gap: 3px; }
					.vs .mini i { position: relative; height: 7px; border-radius: 2px; background: rgba(255,255,255,.04); }
					.vs .mini u { position: absolute; top: 0; bottom: 0; border-radius: 2px; }
					.vs .tree { position: absolute; inset: 0; width: 100%; height: 100%; }
					.vs .tree path { fill: none; stroke: #71717a; stroke-width: 1.6; }
					.vs .now { position: absolute; left: 36px; right: 36px; top: 334px; }
					.vs .now .big { font: 600 40px/1 var(--display); letter-spacing: -.03em; color: #fafafa; }
					.vs .lane { position: relative; height: 30px; margin-top: 4px; display: flex; align-items: center; }
					.vs .lane em { width: 34px; font: normal 10px var(--mono); color: #71717a; }
					.vs .lane .run { position: relative; flex: 1; height: 100%; border-radius: 5px; background: rgba(255,255,255,.03); }
					.vs .lane .run i { position: absolute; top: 0; bottom: 0; border-radius: 5px; transition: left .45s cubic-bezier(.3,.7,.2,1), width .45s cubic-bezier(.3,.7,.2,1), opacity .3s; }
					.vs .back { position: absolute; right: 0; top: 4px; display: flex; align-items: center; gap: 8px; font-size: 13px; color: #fbbf24; }
				</style>
				<div class="vs">
					<svg class="tree" viewBox="0 0 960 600" aria-hidden="true">
						${[0, 1, 2].map((i) => `<path data-k="e${i}" pathLength="1" d="M${states[i].x + CARD} 93 H${states[i + 1].x}"/>`).join('')}
						<path data-k="fork" pathLength="1" d="M${states[1].x + CARD / 2} 152 V228 Q${states[1].x + CARD / 2} 243 ${states[1].x + CARD / 2 + 15} 243 H${states[4].x}"/>
					</svg>
					${states.map((s, i) => `<div class="card" data-k="card${i}" style="left:${s.x}px;top:${s.y}px"><div class="top"><b>V${s.v}</b>${ic(s.by === 'ai' ? 'sparkles' : 'pointer', s.by)}<small>${s.time}</small></div><p>${s.label}</p><div class="mini">${mini(s)}</div></div>`).join('')}
					<div class="now">
						<span class="ff-lbl">On the timeline now</span>
						<div class="back" data-k="back">${ic('restore')}You went back. V3 and V4 are still here.</div>
						<div class="ff-row" style="gap:14px;margin:8px 0 12px;align-items:baseline"><span class="big" data-k="big">V1</span><span style="font-size:16px;color:#e4e4e7" data-k="label"></span><span class="ff-chip" data-k="noted" style="align-self:center"></span></div>
						${lanes.map((name) => `<div class="lane"><em>${name}</em><span class="run" data-k="run${name}">${Array.from({ length: 8 }, () => '<i></i>').join('')}</span></div>`).join('')}
					</div>
				</div>`

			const k = keys(root)
			const PPS = (W - 34) / 64
			let drawn = -1
			const put = (i) => {
				if (i === drawn) return
				drawn = i
				const s = states[i]
				text(k.big, `V${s.v}`)
				text(k.label, s.label)
				text(k.noted, s.note)
				lanes.forEach((name) => {
					const blocks = s[name] || []
					;[...k[`run${name}`].children].forEach((el, n) => {
						const b = blocks[n]
						el.style.background = tone[name]
						el.style.opacity = b ? 1 : 0
						if (b) { el.style.left = `${b[0] * PPS}px`; el.style.width = `${Math.max(3, (b[1] - b[0]) * PPS - 3)}px` }
					})
				})
			}
			return (p) => {
				// Versions arrive one turn at a time.
				const born = [0, 0.1, 0.22, 0.34, 0.8]
				states.forEach((s, i) => show(k[`card${i}`], span(p, born[i], born[i] + 0.05), 10))
				for (let i = 0; i < 3; i++) k[`e${i}`].style.strokeDasharray = `${span(p, born[i + 1] - 0.04, born[i + 1]).toFixed(4)} 2`
				k.fork.style.strokeDasharray = `${span(p, 0.7, 0.8).toFixed(4)} 2`

				// Which one is on the timeline: the newest, then back to V2, then the branch.
				let current = 0
				for (let i = 1; i < 4; i++) if (p >= born[i] + 0.02) current = i
				if (p >= 0.56) current = 1
				if (p >= 0.84) current = 4
				states.forEach((s, i) => k[`card${i}`].classList.toggle('on', i === current))
				put(current)
				show(k.back, span(p, 0.57, 0.61) * (1 - span(p, 0.82, 0.85)))
			}
		}
	}

	Object.assign(window.FrameFlowScenes, { talk, multicam, motion, thumbnail, versions })
})()
