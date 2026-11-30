// A small stand-in for the FrameFlow motion runtime, so a motion layer written for the app
// runs unchanged on the landing page. The app's own runtime lives in src/shared/motion.ts;
// this keeps only what a page needs to draw: define, progress and the easing helpers.
(function () {
	'use strict'
	var windows = {}
	var seekFn = null
	var settings = {}
	var clamp = function (n, lo, hi) {
		if (lo === undefined) lo = 0
		if (hi === undefined) hi = 1
		return Math.max(lo, Math.min(hi, n))
	}
	var smooth = function (u) { u = clamp(u); return u * u * (3 - 2 * u) }
	window.ease = smooth
	window.clamp = clamp
	window.frameflow = {
		define: function (d) {
			seekFn = d.seek
			var at = 0
			;(d.moments || []).forEach(function (m) { windows[m.name] = { start: at, duration: m.duration }; at += m.duration })
			;(d.settings || []).forEach(function (s) { settings[s.key] = s.default })
			var fonts = document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve()
			fonts.then(function () {
				seekFn(0, settings)
				window.parent.postMessage({ type: 'frameflow:defined', duration: d.duration, moments: d.moments }, '*')
			})
		},
		progress: function (name, t) {
			var m = windows[name]
			if (!m) return 0
			if (m.duration <= 0) return t >= m.start ? 1 : 0
			return clamp((t - m.start) / m.duration, 0, 1)
		},
		clamp: clamp,
		smooth: smooth,
		lerp: function (a, b, u) { return a + (b - a) * u },
		ease: {
			linear: function (u) { return u },
			in: function (u) { return u * u * u },
			out: function (u) { return 1 - Math.pow(1 - u, 3) },
			inOut: function (u) { return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2 },
			back: function (u) { var c = 1.70158; return 1 + (c + 1) * Math.pow(u - 1, 3) + c * Math.pow(u - 1, 2) }
		}
	}
	// The page that embeds this layer sends the time; the layer draws that frame.
	window.addEventListener('message', function (e) {
		var d = e.data
		if (!d || d.type !== 'frameflow:seek' || !seekFn) return
		// A setting sent with the frame replaces the layer's default, as the inspector does in the app.
		var now = {}
		for (var key in settings) now[key] = settings[key]
		for (var sent in (d.settings || {})) now[sent] = d.settings[sent]
		seekFn(Number(d.t) || 0, now)
	})
})()
