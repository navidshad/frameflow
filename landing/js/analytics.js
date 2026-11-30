/* Google Analytics, only for visitors who say yes.
 *
 * Nothing is requested from Google Analytics and no cookie is set until someone presses
 * Accept. The answer is kept in this browser for 180 days, and "Cookie settings" in the
 * footer changes it. Advertising features stay off whatever the answer is.
 *
 * It runs on frameflow.download only: not on local servers, and not on
 * frameflow-prod.web.app, which the app uses for sign-in. auth.html must never load it.
 */
(() => {
	if (location.hostname !== 'frameflow.download') return

	const ID = 'G-XM2J6JD2FQ'
	const KEY = 'frameflow-analytics'
	const DAYS = 180
	const DAY = 24 * 60 * 60 * 1000

	let answer = read() // 'yes', 'no', or null when there is no answer yet
	let loaded = false
	let notice = null

	function read() {
		try {
			const saved = JSON.parse(localStorage.getItem(KEY))
			const age = Date.now() - saved.at
			return (saved.answer === 'yes' || saved.answer === 'no') && age >= 0 && age < DAYS * DAY ? saved.answer : null
		} catch {
			return null // nothing saved, or storage is blocked
		}
	}

	function save() {
		try {
			localStorage.setItem(KEY, JSON.stringify({ answer, at: Date.now() }))
		} catch { /* storage is blocked: the answer lasts until the page closes */ }
	}

	function gtag() { window.dataLayer.push(arguments) } // Google's tag needs the arguments object itself

	function start() {
		window[`ga-disable-${ID}`] = false
		if (loaded) {
			gtag('consent', 'update', { analytics_storage: 'granted' })
			return
		}
		loaded = true
		window.dataLayer = window.dataLayer || []
		gtag('consent', 'default', {
			analytics_storage: 'granted',
			ad_storage: 'denied',
			ad_user_data: 'denied',
			ad_personalization: 'denied'
		})
		gtag('js', new Date())
		gtag('config', ID, {
			allow_google_signals: false,
			allow_ad_personalization_signals: false
		})
		const tag = document.createElement('script')
		tag.async = true
		tag.src = `https://www.googletagmanager.com/gtag/js?id=${ID}`
		document.head.append(tag)
	}

	function stop() {
		window[`ga-disable-${ID}`] = true
		if (loaded) gtag('consent', 'update', { analytics_storage: 'denied' })
		for (const cookie of document.cookie.split('; ')) {
			const name = cookie.split('=')[0]
			if (!/^_ga(_|$)/.test(name)) continue
			for (const domain of ['', `; domain=${location.hostname}`]) {
				document.cookie = `${name}=; path=/; max-age=0${domain}`
			}
		}
	}

	function choose(value) {
		answer = value
		save()
		notice.remove()
		notice = null
		if (value === 'yes') start()
		else stop()
	}

	function ask(focus) {
		if (!notice) {
			notice = document.createElement('section')
			notice.className = 'cookie-note'
			notice.setAttribute('aria-label', 'Analytics cookies')
			notice.tabIndex = -1
			notice.innerHTML = `
				<p>Can we use Google Analytics cookies to see how people use this website? They are optional, and we don't use them for ads. <a href="/privacy#website-analytics">Learn more</a></p>
				<div><button type="button" data-answer="no">Decline</button><button type="button" data-answer="yes">Accept</button></div>`
			notice.addEventListener('click', (event) => {
				const button = event.target.closest('button[data-answer]')
				if (!button) return
				choose(button.dataset.answer)
				if (focus) settings.focus()
			})
			document.body.append(notice)
		}
		if (focus) notice.focus()
	}

	// ---- change the answer later ----
	const settings = document.createElement('button')
	settings.type = 'button'
	settings.className = 'cookie-settings'
	settings.textContent = 'Cookie settings'
	settings.addEventListener('click', () => ask(true))
	document.querySelector('.site-foot nav')?.append(settings)

	// ---- count installer downloads, the same way for every system ----
	// Analytics' own file_download event knows .exe but not .dmg, .AppImage or .deb.
	function countDownload(event) {
		if (answer !== 'yes' || (event.type === 'auxclick' && event.button !== 1)) return
		const link = event.target.closest('a[data-file]')
		if (!link) return
		const placement = link.closest('.site-head') ? 'header' : link.closest('#hero-cta') ? 'hero' : 'downloads'
		gtag('event', 'app_download', { installer: link.dataset.file, placement })
	}
	document.addEventListener('click', countDownload)
	document.addEventListener('auxclick', countDownload) // a middle click opens the link too

	if (answer === 'yes') start()
	else {
		// Google's cookies outlive our 180 days (its tag ignores cookie_expires for _ga),
		// so an answer that has run out takes them with it.
		stop()
		if (answer === null) ask(false)
	}
})()
