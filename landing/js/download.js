/* Download buttons: one press gets the file.
 *
 * The page's own links already point at real installer files, so they work before
 * this script runs, or if GitHub cannot be reached. Installer names carry their
 * version, so this asks GitHub for the newest release and moves the links to it.
 * An older installer still works: the app updates itself.
 */
(() => {
	const LATEST = 'https://api.github.com/repos/navidshad/frameflow/releases/latest'
	const FILES = 'https://github.com/navidshad/frameflow/releases/download/'
	const KINDS = {
		mac: /-arm64\.dmg$/,
		win: /^FrameFlow-Setup-.*\.exe$/,
		linux: /\.AppImage$/,
		deb: /_amd64\.deb$/
	}
	const SYSTEMS = {
		mac: { name: 'macOS', icon: 'brand-apple', note: 'For Macs with an M1 chip or newer.' },
		win: { name: 'Windows', icon: 'brand-windows', note: 'Windows may show a warning, because the installer is not signed yet.' },
		linux: { name: 'Linux', icon: 'brand-ubuntu', note: 'An AppImage for 64-bit PCs. There is a .deb under Get FrameFlow.' }
	}

	/** 'mac', 'win' or 'linux', or null for a phone, a tablet or anything else FrameFlow does not run on. */
	function detect() {
		const ua = navigator.userAgent
		const data = navigator.userAgentData
		if ((data && data.mobile) || /Android|iPhone|iPad|iPod|Mobile|CrOS/i.test(ua)) return null
		const platform = `${(data && data.platform) || navigator.platform || ''}`.toLowerCase()
		// An iPad calls itself a Mac, but no Mac has a touch screen.
		if (platform.includes('mac')) return navigator.maxTouchPoints > 1 ? null : 'mac'
		if (platform.includes('win')) return 'win'
		if (platform.includes('linux')) return 'linux'
		return null
	}

	const os = detect()
	const links = (kind) => document.querySelectorAll(`a[data-file="${kind}"]`)

	// ---- offer the file for the computer in front of the visitor ----
	const cta = document.getElementById('hero-cta')
	const note = document.getElementById('hero-note')
	if (cta && os) {
		cta.querySelectorAll('a[data-file]').forEach((a) => {
			const { name, icon } = SYSTEMS[a.dataset.file]
			const mine = a.dataset.file === os
			a.className = mine ? 'btn' : 'link'
			a.innerHTML = mine ? `<svg class="ic" aria-hidden="true"><use href="img/icons.svg#${icon}"></use></svg>Download for ${name}` : name
			if (mine) cta.prepend(a)
		})
		if (note) note.textContent = SYSTEMS[os].note
	} else if (cta) {
		// Nothing here can open an installer, so do not start a download of hundreds of megabytes.
		cta.innerHTML = '<a class="btn" href="#download">See the downloads</a>'
		if (note) note.textContent = 'FrameFlow runs on a Mac, Windows or Linux computer. Open this page there to download it.'
	}

	// The Download button in the header gets the same file. Its link in the page
	// (the downloads list) stays for phones and for browsers without JavaScript.
	if (os) {
		document.querySelectorAll('a[data-download]').forEach((a) => {
			a.dataset.file = os
			a.href = a.dataset[os]
		})
	}

	// ---- move every link to the newest release ----
	fetch(LATEST, { headers: { Accept: 'application/vnd.github+json' } })
		.then((res) => (res.ok ? res.json() : Promise.reject(new Error(String(res.status)))))
		.then(({ assets }) => {
			for (const [kind, pattern] of Object.entries(KINDS)) {
				const file = assets.find((asset) => pattern.test(asset.name))
				if (!file || !file.browser_download_url.startsWith(FILES)) continue
				links(kind).forEach((a) => { a.href = file.browser_download_url })
			}
		})
		.catch(() => { /* the links in the page still download a file */ })
})()
