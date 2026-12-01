# FrameFlow on the Mac App Store

Everything App Store Connect asks for, ready to paste. App record: **FrameFlow: AI Video Editor**
(macOS, bundle id `com.codebridger.frameflow`, SKU `frameflow-mac`, team CODEBRIDGER LTD `LT2PL7NDY6`).

Copy rules: say "Pro mode", and say what is free *today* ("free to use"); never promise it stays
free, and never show Pro as a paid tier.

## Media

| Asset | File | Notes |
| :--- | :--- | :--- |
| App icon | [`app-icon-1024.png`](app-icon-1024.png) | Also inside the build as `build/icon.icns`. |
| Screenshot 1 | [`screenshots/01-talk.png`](screenshots/01-talk.png) | 2880×1800, no alpha |
| Screenshot 2 | [`screenshots/02-motion.png`](screenshots/02-motion.png) | |
| Screenshot 3 | [`screenshots/03-multicam.png`](screenshots/03-multicam.png) | |
| Screenshot 4 | [`screenshots/04-thumbnail.png`](screenshots/04-thumbnail.png) | |
| Screenshot 5 | [`screenshots/05-ai-apps.png`](screenshots/05-ai-apps.png) | |

The shots come from the real app in App Store mode, on the README demo profile
(`~/.frameflow-readme-demo`, stock footage from Mixkit under its free licence). Reshoot:
`~/.frameflow-readme-demo/tools/` (`shot.mjs` with the `pre-*-store.js` snippets, then
`store-compose.mjs`). Two things are hidden in them on purpose: the engine label on older chat turns
(the store edition has no Claude Code engine) and the last characters of the saved Gemini key.

## Listing

**Name** (30): `FrameFlow: AI Video Editor`

**Subtitle** (30): `Edit video by talking to it`

**Promotional text** (170):
> Say what you want and FrameFlow builds the cut on a real timeline: filler words and pauses gone,
> cameras synced, motion graphics added. Free to use today.

**Description** (4000):
> FrameFlow is a video editor you talk to. Drop in your footage, say what you want, and it makes the
> cut on a real timeline, where you can still change anything by hand.
>
> CUT BY ASKING
> • "Cut the filler words and the long pauses": FrameFlow reads the transcript and the sound, and
>   trims the take, keeping everything in order.
> • Every request is saved as a version, so you can always go back with one click.
>
> TWO OR MORE CAMERAS
> • Import every camera from a shoot. FrameFlow lines them up by sound and cuts to whoever is speaking.
> • Switch angles yourself with the number keys.
>
> MOTION GRAPHICS AND SOUND
> • Animated titles, lower thirds and full scenes that move with your story.
> • Sound effects and music beds, with a built-in synth that needs no account.
>
> THUMBNAILS
> • Pick frames from your video, describe the look, and get a thumbnail that matches it.
>
> WORKS WITH YOUR AI
> • FrameFlow's own assistant runs on your Google Gemini API key, which is free to create.
> • Add FrameFlow to the Claude app in one click, or connect Claude Code, Codex or any app that speaks
>   MCP, and edit the open project from its chat. Each change lands as a version you can undo.
>
> LIGHT MODE AND PRO MODE
> • Light mode keeps the screen calm for quick edits. Pro mode adds keyframes, effects, transitions
>   and the sound library. Both are free to use today.
>
> YOUR FILES STAY ON YOUR MAC
> • Projects, footage and exports stay in folders you choose. A free FrameFlow account is asked for
>   when you export; it keeps only your email.
>
> FrameFlow needs a Google Gemini API key for transcripts and its assistant. Usage is billed by
> Google to your own account. Voices and generated sound can also use your ElevenLabs key.

**Keywords** (100, no spaces after commas):
`video editor,ai video,multicam,podcast,captions,transcript,motion graphics,youtube,thumbnail,cut`

**URLs** (as submitted with 1.1.25; use `https://frameflow.download` for the next version)
- Support: `https://frameflow-prod.web.app/support`
- Marketing: `https://frameflow-prod.web.app`
- Privacy policy: `https://frameflow-prod.web.app/privacy`

**Category**: Video (primary), Productivity (secondary)

**Price**: Free. No in-app purchases.

**Copyright**: `© 2026 CodeBridger Ltd`

**Age rating**: 4+. No objectionable content; no web browsing; no user-to-user sharing. The
assistant works on the person's own footage.

## App privacy ("nutrition label")

Data **linked to the user**, used for **App Functionality** only, **not used for tracking**:

| Type | What | Why |
| :--- | :--- | :--- |
| Contact Info › Email Address | the account's email (an Apple private relay address when the person hides it) | sign-in |
| Contact Info › Name | only when Apple or Google shares it | shown in Settings › Account |
| Identifiers › User ID | Firebase account id | sign-in |

Not collected: footage and audio (stay on the Mac), usage data, diagnostics, location, contacts,
purchases. What a person sends to an AI provider goes from their Mac straight to that provider on
their own key (Google Gemini, ElevenLabs, Anthropic through the Claude app); CodeBridger never
receives or stores it, so it is not "collected" in Apple's sense. The privacy policy says so.

**Export compliance**: uses only HTTPS and the operating system's encryption. Exempt
(`ITSAppUsesNonExemptEncryption = false` is in the build's Info.plist).

## Notes for App Review

> FrameFlow is a desktop video editor driven by chat.
>
> SIGN-IN: Editing works without an account. Exporting a video asks for a free FrameFlow account
> (Sign in with Apple, Google, or email). Demo account: frameflow.review@codebridger.co.uk /
> [REVIEW PASSWORD] (choose "Continue with email", then "Sign in"). Account
> deletion: Settings › Account › Delete account.
>
> AI KEY: FrameFlow's transcripts and assistant run on the user's own Google Gemini API key, entered
> in setup. A key for review: [REVIEW GEMINI KEY]. It is restricted to the Gemini API and has a
> spending cap.
>
> LOCAL SERVER (com.apple.security.network.server): FrameFlow accepts incoming connections in two
> cases, both on 127.0.0.1 only, so no other device can connect.
> 1. AI app connection (off by default). When the user turns on Settings > AI > "Let AI apps edit the
>    open project" (also turned on by "Connect an app" in setup, or "Add to Claude"), FrameFlow runs a
>    local Model Context Protocol server on port 47615, or another free port if that one is taken. AI
>    apps on the same Mac, such as the Claude desktop app, use it to read and edit the open project.
>    Every request needs an access token created by FrameFlow.
> 2. Sign-in result. When the user chooses Apple or Google sign-in, FrameFlow opens our sign-in page
>    in the default browser and listens on a random port to receive the result. It accepts only our
>    sign-in page with a one-time code, and stops listening after sign-in, on cancel, or after five
>    minutes.
>
> AI-generated motion graphics are HTML pages rendered offline in a sandboxed hidden window with no
> network access; they draw frames and add no features to the app.
>
> To try it quickly: complete setup with the key above, create a video project, add any video, then
> type "cut the long pauses" in the chat. Press Export to see the sign-in.
