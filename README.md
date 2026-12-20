# Maddie — your little companion 💜

Ek cute companion pet app: 3D interactive pet, chat + voice, pomodoro dost, aur ek tap me install.

- **Landing page (share this link):** https://maddie-dtx.pages.dev/
- **App (PWA):** https://maddie-dtx.pages.dev/app/
- **APK download:** https://github.com/kodo-senpai/maddie/releases/latest/download/maddie.apk
- **Backend:** https://maddie-api.kodo-senpai.workers.dev

## Kya-kya hai

| Feature | Kahan |
| --- | --- |
| Low-poly 3D pet (Three.js), tap reactions, emotions, idle animations | `frontend/app/pet.js` |
| Doodles overlay (hearts, stars, Zzz, sweat drop, notes) | `frontend/app/app.js` + `style.css` |
| Full-screen chat, mic (speech-to-text), auto voice, history in localStorage | `frontend/app/app.js` |
| Pomodoro 25/5 + pet reactions + notification + chime | `frontend/app/app.js` |
| Brain: NVIDIA NIM (OpenAI-compatible), personality prompt, mood | `worker/src/index.js` |
| Voice: Edge TTS (Ana / Neerja / Swara), fallback Google TTS + phone speech | `worker/src/tts.js`, `drm.js` |
| Rate limit + simple guard (origin + client header) | `worker/src/index.js` |
| PWA (manifest + service worker, auto updates) | `frontend/app/` |
| APK (WebView wrapper that loads the live URL) | `android/` |
| APK build + GitHub Release | `.github/workflows/android.yml` |

## Architecture

```
Phone (APK or PWA) ──► Cloudflare Pages  https://maddie-dtx.pages.dev/app/
      │  chat / tts
      ▼
Cloudflare Worker  https://maddie-api.kodo-senpai.workers.dev
      ├──► NVIDIA NIM  (chat, key = Cloudflare secret NVIDIA_API_KEY)
      └──► Edge TTS    (voice audio; Google TTS fallback)
```

- Frontend kabhi bhi seedha NVIDIA ko call nahi karta. Key sirf Worker secret me hai.
- APK ek patla WebView wrapper hai jo live URL kholta hai — frontend changes app kholne pe turant dikhte hain, naya APK nahi chahiye.

## Updates

- **Frontend (PWA + APK):** `git push` → Cloudflare Pages deploy → app kholne pe naya version (service worker network-first cache).
  (Ek baar Cloudflare dashboard me Pages project `maddie` ko GitHub repo se connect karna hoga — Settings → Builds & deployments → Connect to Git → repo `kodo-senpai/maddie`, build output directory `frontend`, build command khali.)
  Ya manually: `bash scripts/deploy.sh`
- **Backend:** `cd worker && npx wrangler deploy` (ya `bash scripts/deploy.sh`).
- **APK:** sirf jab `android/` change ho. `main` pe push → GitHub Actions APK build karke Release `apk-<build number>` pe daalta hai. Purani APK me `Update ✨` button dikhta hai aur nayi APK download hoti hai.

## Secrets & config

- Worker secret (Cloudflare): `NVIDIA_API_KEY` → `cd worker && npx wrangler secret put NVIDIA_API_KEY`
- Worker var: `NVIDIA_MODEL` in `worker/wrangler.toml` (default `qwen/qwen4-35b-a3b`)
- KV namespace `RATE` (binding `RATE`, id in `worker/wrangler.toml`) → rate limit + TTS cache
- Frontend API URL: `frontend/app/config.js`
- APK live URL: `android/gradle.properties` (`maddieAppUrl`)

## Limits (key safe rakhne ke liye)

- Guard: `X-Maddie-Client: maddie-pwa-v1` header + allowed origin (`*.pages.dev`, localhost). Baaki 403.
- Rate limit per IP per minute: chat 18, TTS 40 (KV me count, 429 on limit).
- Chat: max 16 messages, 1500 chars each, 180 output tokens. TTS: max 450 chars.

## Local development

```bash
# backend on http://127.0.0.1:8787  (needs worker/.dev.vars with NVIDIA_API_KEY=...)
cd worker && npx wrangler dev

# frontend on http://127.0.0.1:8788 (set API in frontend/app/config.js to http://127.0.0.1:8787)
cd frontend && python -m http.server 8788 --bind 127.0.0.1
```

## APK build (local, optional)

```bash
cd android && gradle assembleDebug -PversionCode=1 -PversionName=1.0.0
# output: android/app/build/outputs/apk/debug/app-debug.apk
```
