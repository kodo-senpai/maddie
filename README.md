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
| Warm game-style home: level, energy, bond, daily missions, side buttons, dock | `frontend/app/index.html`, `style.css`, `app.js` |
| Interactive pet: tap (voice + reaction), double-tap party, long-press cuddle, petting swipe, pointer tilt, flying clip stickers, idle lines | `frontend/app/app.js` |
| Chat + mic + auto voice + smart quick replies + app actions | `frontend/app/app.js` |
| Smart brain: memory of name/likes/exam, actions (focus, breathe, gift, mood), useful Hinglish replies, long chapter explanations (up to 4096 output tokens, ~3,500+ chars) | `worker/src/index.js` |
| 13 Edge TTS voices including cute Hindi (Swara Cute, Madhur Cute) and cute English (Ana, Maisie) + fallback; mood-based rate/pitch modulation, emoji/markdown cleanup so TTS sirf baat bolta hai, single-voice playback (no double voice), long replies chunked | `worker/src/index.js`, `tts.js`, `drm.js`, `frontend/app/app.js` |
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
      ├──► NVIDIA NIM  (chat + memory + actions, key = Cloudflare secret NVIDIA_API_KEY)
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

`auto` (default: Hinglish/Hindi → **Swara Cute**, English → **Ana**), `ana`, `maisie`, `ava`, `emma`, `jenny`, `aria`, `michelle`, `swaracute`, `madhurcute`, `neerja`, `neerjaex`, `swara`, `madhur`.

Voice ka mood ke hisaab se rate/pitch badalta hai (happy/excited thoda tez aur upar, sad/sleepy dheema aur neeche, love soft). Emojis, `**`, `#`, links aur symbols TTS se pehle hata diye jaate hain, isliye voice emoji ka naam nahi bolti. `~` ki jagah natural comma-pause aata hai.

Edge TTS unofficial hai; agar fail ho to Google TTS, phir phone ka speechSynthesis fallback (accent-matched voice ke saath) use hota hai.

## Updates

- **Frontend (PWA + APK):** `bash scripts/deploy.sh` (ya `npx wrangler pages deploy frontend --project-name maddie --branch main`) → live URL turant update. App kholne pe naya version aata hai (service worker network-first for code, cache-first for clips).
  (Optional: Cloudflare dashboard me Pages project `maddie` ko GitHub repo se connect karo — Settings → Builds & deployments → Connect to Git → repo `kodo-senpai/maddie`, build output directory `frontend`, build command khali — phir `git push` se bhi auto-deploy hoga.)
- **Backend:** `cd worker && npx wrangler deploy` (ya `bash scripts/deploy.sh`).
- **APK:** sirf jab `android/` change ho. `main` pe push → GitHub Actions APK build karke Release `apk-<build number>` pe daalta hai. Purani APK me `Update ✨` button dikhta hai.

## Secrets & config

- Worker secret (Cloudflare): `NVIDIA_API_KEY` → `cd worker && npx wrangler secret put NVIDIA_API_KEY`
- Worker var: `NVIDIA_MODEL` in `worker/wrangler.toml` (default `qwen/qwen4-35b-a3b`)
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
