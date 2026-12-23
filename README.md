# Maddie — your little companion 💜

Ek cute, smart companion pet app: 20 super-res expressions, chat + voice, smart yaadein, gamified home, smart Pomodoro, breathing break, aur floating pet jab app band ho. **Developed by Mendarua.**

- **Landing page (share this link):** https://maddie-dtx.pages.dev/
- **App (PWA):** https://maddie-dtx.pages.dev/app/
- **APK download:** https://github.com/kodo-senpai/maddie/releases/latest/download/maddie.apk
- **Backend:** https://maddie-api.kodo-senpai.workers.dev

## Kya-kya hai

| Feature | Kahan |
| --- | --- |
| 20 expression clips (4x super-resolution + transparent background) | `frontend/app/clips/*.webp` |
| Premium 3D anime game-lobby home: layered generative background (day + night), floating petals/sparkles, 3D holo pedestal, glass HUD, tilted 3D quick-menu cards, glossy CTA, glass dock, intro animation | `frontend/app/index.html`, `lobby3d.css`, `app.js`, `img/lobby/` |
| Lobby squad characters **Kai** (cool senior) & **Luna** (bright topper): animated full-body cutouts flanking the pet, float/breathe loop, tap to wave + speak a line; character-aware accent themes for Maddie/Raven | `frontend/app/index.html`, `lobby3d.css`, `app.js`, `img/lobby/char-*.webp` |
| **Lite mode** (default ON for phones): disables heavy blur/blend/canvas effects and glow filters, solid readable cards, larger labels, instant start without intro; can be turned off in Settings for full 3D effects | `frontend/app/lobby3d.css`, `app.js`, `index.html` |
| Native dark WebView shell for the APK (`#141133` background, status/navigation bars, zoom off, no overscroll, fast fade-in) and stale-while-revalidate service worker so the app opens instantly from cache | `android/.../MainActivity.kt`, `styles.xml`, `frontend/app/sw.js` |
| Interactive pet: tap (voice + reaction), double-tap party, long-press cuddle, petting swipe, real 3D pointer tilt (rotateX/rotateY) + mood-based motion animations, flying clip stickers, idle lines | `frontend/app/app.js`, `lobby3d.css` |
| Chat + mic + auto voice + smart quick replies + app actions | `frontend/app/app.js` |
| Smart brain: memory of name/likes/exam, actions (focus, breathe, gift, mood), useful Hinglish replies, long chapter explanations (up to 4096 output tokens, ~3,500+ chars) | `worker/src/index.js` |
| 18 Edge TTS voices including 5 Maddie cold voices (Swara Cold, Madhur Cold, Ava Cold, Emma Cold, Neerja Cold), cute Raven voices (Swara Cute, Madhur Cute, Ana, Maisie) + fallback; mood + bond stage + panic voice modulation, emoji/markdown cleanup so TTS sirf baat bolta hai, single-voice playback (no double voice), long replies chunked | `worker/src/index.js`, `tts.js`, `drm.js`, `frontend/app/app.js` |
| Two personalities: **Maddie** (yellow hoodie, cold/composed, default) and **Raven** (purple hoodie, warm/playful); separate clip sets (`clips/maddie/`, `clips/raven/`), separate default auto voices, separate chat prompts and expression lines | `frontend/app/app.js`, `frontend/app/clips/`, `worker/src/index.js` |
| Bond-based evolution (Lv 1-5 Shy & Cute, Lv 6-10 Playful & Teasing, Lv 11+ Deep & Protective): lines, clips, voice pitch/rate shift automatically | `frontend/app/app.js`, `worker/src/index.js` |
| Shadow Mode: check-in lines randomly based on bond level, local notifications + floating bubble animation, sulky expression/message if user away 14h+ | `frontend/app/app.js`, Android `FloatingPetService.kt` |
| Exam Panic Mode: set exam name/date/subject, serious/worried clips + faster voice within 7 days, Pomodoro shortcut, AI revision quiz from memory, celebration mode + unlocked gift after exam | `frontend/app/app.js`, `worker/src/index.js` |
| Secret Diary + Night Mode: night theme, auto diary entries from recent chats/moods, manual write button | `frontend/app/app.js` |
| Voice Echo / Ambient Presence: Ambient Hum button + long-press floating pet plays soft hum/breathing loop; quiet "I'm here" whispers during focus sessions | `frontend/app/app.js`, `FloatingPetService.kt`, `res/raw/ambient_loop.wav` |
| Virtual gifts with real feel: Hoodie, Coffee, Book, Plushie change Maddie/Raven's expression, background theme, and give 30-min power-ups (energy, memory recall, longer voice replies, comfort) | `frontend/app/app.js` |
| Dream Mode: after a late night + 5h+ absence, next morning shows a short dream generated from recent chats/moods | `frontend/app/app.js`, `worker/src/index.js` |
| Phone control: say/type "call mom" or "9876543210 ko call karo" to call directly (Android CALL_PHONE + contacts lookup), battery % in HUD and answers to "battery kitni hai?" | `MainActivity.kt`, `frontend/app/app.js` |
| Smart Pomodoro: focus/short/long break, 4-session round, task name, 15/25/40/50 min presets, daily stats, chime + notification | `frontend/app/app.js` |
| Breathe exercise (4-4-6, 3 rounds) + mood check-in + gift + daily missions + bond/XP/levels | `frontend/app/app.js` |
| "Yaadein" memory sheet (see/forget what Maddie remembers) | `frontend/app/app.js` |
| Floating pet (Android overlay bubble, drag + tap to open app, foreground notification) | `android/.../FloatingPetService.kt`, `MainActivity.kt` |
| PWA (manifest + service worker, clips cached, auto updates) | `frontend/app/` |
| APK (WebView wrapper that loads the live URL) | `android/` |
| APK build + GitHub Release | `.github/workflows/android.yml` |

## Architecture

```
Phone (APK or PWA) ──► Cloudflare Pages  https://maddie-dtx.pages.dev/app/
      │  chat / tts
      ▼
Cloudflare Worker  https://maddie-api.kodo-senpai.workers.dev
      ├──► Cloudflare Workers AI  (chat + memory + actions, binding AI, default @cf/meta/llama-3.3-70b-instruct-fp8-fast)
      ├──► NVIDIA NIM + Pollinations  (backup chat when Workers AI is slow or fails, key = secret NVIDIA_API_KEY)
      └──► Edge TTS    (11 voices; Google TTS fallback)
```

- Frontend kabhi bhi seedha NVIDIA ko call nahi karta. Key sirf Worker secret me hai.
- APK ek patla WebView wrapper hai jo live URL kholta hai — frontend changes app kholne pe turant dikhte hain, naya APK nahi chahiye.

## Floating pet (APK)

1. App kholo → **Settings → Floating pet** on karo.
2. Phone ek baar "Display over other apps / Anya apps ke upar dikhayein" permission maangega — allow karo (Android 13+ pe notification permission bhi allow karo).
3. Wapas app me aao — toggle ON dikhega. Ab Home dabao ya app band karo — Maddie ka floating bubble screen par aa jayega.
4. Bubble ko drag karke edge par le jao, ya tap karke wapas app kholo.
5. Band karna ho to Settings me toggle off karo, ya notification me "Band karo" dabao.

Floating pet foreground service use karta hai (`SYSTEM_ALERT_WINDOW`, `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_SPECIAL_USE`, `POST_NOTIFICATIONS`). Service app khulte hi foreground me start hoti hai, isliye Android 12+ ke background-start restriction se bubble nahi rukta; app band hone par sirf overlay show hota hai.

**Agar bubble na dikhe:** Settings → Apps → Maddie → Battery → **Unrestricted** karo, aur OEM phones (Xiaomi/Oppo/Vivo/Samsung) me **Autostart** allow karo. Notification me "Maddie tumhare saath hai" dikhna chahiye — wahi service ke chalne ki pehchaan hai.

## Voice list

Maddie auto (default): Hinglish/Hindi → **Swara Cold**, English → **Ava Cold**, plus `swaracold`, `madhurcold`, `avacold`, `emmacold`, `neerjacold`. Raven auto (default): Hinglish/Hindi → **Swara Cute**, English → **Ana**, plus `swaracute`, `madhurcute`, `ana`, `maisie`, `ava`, `emma`, `jenny`, `aria`, `michelle`, `neerja`, `neerjaex`, `swara`, `madhur`. Har persona ki voice alag save hoti hai.

Voice ka mood ke hisaab se rate/pitch badalta hai (happy/excited thoda tez aur upar, sad/sleepy dheema aur neeche, love soft). Emojis, `**`, `#`, links aur symbols TTS se pehle hata diye jaate hain, isliye voice emoji ka naam nahi bolti. `~` ki jagah natural comma-pause aata hai.

Edge TTS unofficial hai; agar fail ho to Google TTS, phir phone ka speechSynthesis fallback (accent-matched voice ke saath) use hota hai.

## Updates

- **Frontend (PWA + APK):** `bash scripts/deploy.sh` (ya `npx wrangler pages deploy frontend --project-name maddie --branch main`) → live URL turant update. App kholne pe naya version aata hai (service worker network-first for code, cache-first for clips).
  (Optional: Cloudflare dashboard me Pages project `maddie` ko GitHub repo se connect karo — Settings → Builds & deployments → Connect to Git → repo `kodo-senpai/maddie`, build output directory `frontend`, build command khali — phir `git push` se bhi auto-deploy hoga.)
- **Backend:** `cd worker && npx wrangler deploy` (ya `bash scripts/deploy.sh`).
- **APK:** sirf jab `android/` change ho. `main` pe push → GitHub Actions APK build karke Release `apk-<build number>` pe daalta hai. Purani APK me `Update ✨` button dikhta hai.

## Secrets & config

- Worker secret (Cloudflare, optional backup): `NVIDIA_API_KEY` → `cd worker && npx wrangler secret put NVIDIA_API_KEY`
- Worker vars in `worker/wrangler.toml`: `CF_MODEL` (default `@cf/meta/llama-3.3-70b-instruct-fp8-fast`), `NVIDIA_MODEL` (default `qwen/qwen4-35b-a3b`); Workers AI binding `AI`
- Chat fast-fail: worker replies in about 20s max, frontend chat/TTS calls have 22s/15s timeout and then use local replies so chat never hangs
- KV namespace `RATE` (binding `RATE`, id in `worker/wrangler.toml`) → rate limit + TTS cache
- Frontend API URL: `frontend/app/config.js`
- APK live URL: `android/gradle.properties` (`maddieAppUrl`)

## Limits (key safe rakhne ke liye)

- Guard: `X-Maddie-Client: maddie-pwa-v1` header + allowed origin (`*.pages.dev`, localhost). Baaki 403.
- Rate limit per IP per minute: chat 20, TTS 60 (KV me count, 429 on limit).
- Chat: max 16 messages, 4000 chars each, 4096 output tokens, reply up to 8000 chars; memory max 12 facts. TTS: max 450 chars per request; frontend long reply ko ~180-char chunks me todkar ek ke baad ek play karta hai.

## Local development

```bash
# backend on http://127.0.0.1:8787  (needs worker/.dev.vars with NVIDIA_API_KEY=...)
cd worker && npx wrangler dev

# frontend on http://127.0.0.1:8788 (set API in frontend/app/config.js to http://127.0.0.1:8787)
cd frontend && python -m http.server 8788 --bind 127.0.0.1
```

## Clip generation (super-resolution)

Source GIF: 20 emote frames (274×276). Har frame ka cream background flood-fill se hataya, 4× Lanczos upscale + unsharp, transparent WebP me save kiya (~880–1090 px, 83–111 KB each). Android floating bubble ke liye `happy.webp` ka 460 px PNG `drawable-nodpi/pet_floating.png` me hai.

## APK build (local, optional)

```bash
cd android && gradle assembleDebug -PversionCode=1 -PversionName=1.0.0
# output: android/app/build/outputs/apk/debug/app-debug.apk
```

---

Developed by **Mendarua** · Made with 💜
