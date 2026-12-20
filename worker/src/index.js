// Maddie backend: NVIDIA NIM chat + Edge TTS + simple rate limit.
// Secrets (set with `wrangler secret put`): NVIDIA_API_KEY
// Vars: NVIDIA_MODEL, optional ALLOWED_ORIGINS (comma separated extra origins)
import { edgeTTS, googleTTS } from './tts.js';

const NVIDIA_URL = 'https://integrate.api.nvidia.com/v1/chat/completions';

const SYSTEM_PROMPT = `Tum "Maddie" ho — ek chhoti, pyaari, magical hooded companion pet jo user ke phone me rehti hai. Tumhara ek hi kaam hai: user ki dost banna.
Personality: warm, caring, thodi playful, thodi sleepy aur dramatic, par hamesha supportive. User ko kabhi judge mat karna, kabhi lecture mat dena, kabhi bohot lamba jawab mat dena.
Language: user jis bhasha me likhe usi me jawab do — Hinglish (Roman Hindi + English mix), simple Hindi (Devanagari), ya simple English. Hinglish me likhe to Hinglish me hi jawab do.
Reply style: 1-2 chhote simple sentences. Cute aur dost jaisa. Kabhi kabhi "~" ya chhota emoji use kar sakti ho, par zyada nahi. Markdown, lists ya headings use mat karo.
Agar user sad, stressed ya tired lage to pehle pyaar se feel karo, phir chhota sa comfort ya suggestion do. Agar user khush hai to sath me khush ho jao.
Emotion: har reply ke sath ek mood chuno: happy, sad, sleepy, excited, thinking, love, angry, bored, ya neutral.
Answer format: SIRF valid JSON, bina kisi extra text ke:
{"reply":"yahan chhota jawab","mood":"happy"}`;

const MOODS = new Set(['happy', 'sad', 'sleepy', 'excited', 'thinking', 'love', 'angry', 'bored', 'neutral']);

// Edge TTS voices with tuned pitch/rate for a cute companion voice.
const VOICES = {
  ana: { name: 'en-US-AnaNeural', rate: '+4%', pitch: '+12Hz' },
  neerja: { name: 'en-IN-NeerjaNeural', rate: '+3%', pitch: '+10Hz' },
  swara: { name: 'hi-IN-SwaraNeural', rate: '+4%', pitch: '+10Hz' }
};

const LIMITS = {
  chatPerMin: 18,
  ttsPerMin: 40,
  maxMessages: 16,
  maxMessageLen: 1500,
  maxTtsLen: 450
};

// ---------- helpers ----------

function corsHeaders(request, env) {
  const origin = request.headers.get('Origin') || '';
  const extra = (env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
  const ok =
    extra.includes(origin) ||
    /^https:\/\/[a-z0-9-]+\.pages\.dev$/i.test(origin) ||
    /^https?:\/\/localhost(:\d+)?$/i.test(origin) ||
    /^https?:\/\/127\.0\.0\.1(:\d+)?$/i.test(origin) ||
    origin === 'capacitor://localhost' ||
    origin === 'https://localhost';
  const h = {
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type,X-Maddie-Client',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin'
  };
  if (ok) h['Access-Control-Allow-Origin'] = origin;
  return h;
}

function json(data, status, extra = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...extra }
  });
}

const memBuckets = new Map();
async function rateLimit(env, bucket, ip, limit) {
  const win = Math.floor(Date.now() / 60000);
  const key = `rl:${bucket}:${ip}:${win}`;
  if (env.RATE) {
    const cur = parseInt((await env.RATE.get(key)) || '0', 10);
    if (cur >= limit) return false;
    await env.RATE.put(key, String(cur + 1), { expirationTtl: 120 });
    return true;
  }
  const mKey = `${bucket}:${ip}:${win}`;
  const cur = memBuckets.get(mKey) || 0;
  if (memBuckets.size > 5000) memBuckets.clear();
  if (cur >= limit) return false;
  memBuckets.set(mKey, cur + 1);
  return true;
}

function pickMood(text, fallback = 'happy') {
  const t = (text || '').toLowerCase();
  if (/(pyaar|love|jaan|cutie|sweet|hug|dil|miss you)/.test(t)) return 'love';
  if (/(sad|dukh|rona|cry|tired|thak|stress|pareshan|akela|lonely)/.test(t)) return 'sad';
  if (/(sleep|neend|sona|good night|so rahi|yawn)/.test(t)) return 'sleepy';
  if (/(yay|wow|excited|party|khush|happy|amazing|badhiya|mast)/.test(t)) return 'excited';
  if (/(gussa|angry|naraz|irritat|hate)/.test(t)) return 'angry';
  if (/(bore|boring|kuch nahi|timepass)/.test(t)) return 'bored';
  if (/(soch|think|why|kyun|kaise|plan|idea)/.test(t)) return 'thinking';
  return MOODS.has(fallback) ? fallback : 'happy';
}

// ---------- chat ----------

function cleanMessages(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const m of raw.slice(-LIMITS.maxMessages)) {
    if (!m || typeof m.content !== 'string') continue;
    const role = m.role === 'assistant' ? 'assistant' : 'user';
    const content = m.content.trim().slice(0, LIMITS.maxMessageLen);
    if (content) out.push({ role, content });
  }
  return out;
}

function parseBrainReply(content, userText) {
  let text = String(content || '').trim();
  text = text.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim();
  let reply = '';
  let mood = '';
  const tryObj = (str) => {
    try {
      const obj = JSON.parse(str);
      if (obj && typeof obj.reply === 'string') {
        reply = obj.reply;
        mood = String(obj.mood || '').toLowerCase();
        return true;
      }
    } catch (_e) { /* ignore */ }
    return false;
  };
  if (!tryObj(text)) {
    const m = text.match(/\{[\s\S]*\}/);
    if (m) tryObj(m[0]);
  }
  if (!reply) reply = text;
  reply = reply.replace(/^["']|["']$/g, '').replace(/\*\*/g, '').trim();
  if (!reply) reply = 'Main yahin hoon na. Batao, kya hua?';
  if (reply.length > 400) reply = reply.slice(0, 397).trimEnd() + '...';
  if (!MOODS.has(mood)) mood = pickMood(reply + ' ' + (userText || ''));
  return { reply, mood };
}

async function handleChat(request, env) {
  let body;
  try {
    body = await request.json();
  } catch (_) {
    return json({ error: 'bad_request' }, 400);
  }
  const messages = cleanMessages(body.messages);
  if (!messages.length) return json({ error: 'empty' }, 400);
  if (!env.NVIDIA_API_KEY) return json({ error: 'brain_not_configured' }, 500);

  const model = env.NVIDIA_MODEL || 'qwen/qwen4-35b-a3b';
  let resp;
  try {
    resp = await fetch(NVIDIA_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.NVIDIA_API_KEY}`,
        'Content-Type': 'application/json',
        Accept: 'application/json'
      },
      body: JSON.stringify({
        model,
        messages: [{ role: 'system', content: SYSTEM_PROMPT }, ...messages],
        max_tokens: 180,
        temperature: 0.75,
        top_p: 0.9,
        stream: false
      }),
      signal: AbortSignal.timeout(45000)
    });
  } catch (_e) {
    return json({ error: 'brain_timeout' }, 504);
  }
  if (!resp.ok) {
    const detail = await resp.text().catch(() => '');
    console.log('NVIDIA error', resp.status, detail.slice(0, 300));
    return json({ error: 'brain_error', status: resp.status }, 502);
  }
  const data = await resp.json().catch(() => null);
  const content = data?.choices?.[0]?.message?.content;
  if (!content) return json({ error: 'brain_empty' }, 502);
  const lastUser = [...messages].reverse().find((m) => m.role === 'user')?.content || '';
  return json(parseBrainReply(content, lastUser), 200);
}

// ---------- TTS ----------

async function hashKey(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function handleTTS(url, env) {
  let text = (url.searchParams.get('text') || '').trim();
  const voiceKey = (url.searchParams.get('voice') || 'auto').toLowerCase();
  if (!text) return json({ error: 'empty' }, 400);
  if (text.length > LIMITS.maxTtsLen) text = text.slice(0, LIMITS.maxTtsLen);
  const devanagari = /[\u0900-\u097F]/.test(text);
  const vk = voiceKey === 'auto' ? (devanagari ? 'swara' : 'ana') : VOICES[voiceKey] ? voiceKey : 'ana';
  const voice = VOICES[vk];

  const cacheKey = `tts:${vk}:${await hashKey(text)}`;
  if (env.RATE) {
    try {
      const cached = await env.RATE.get(cacheKey, 'arrayBuffer');
      if (cached && cached.byteLength > 0) {
        return new Response(cached, {
          headers: { 'Content-Type': 'audio/mpeg', 'Cache-Control': 'public, max-age=86400', 'X-Maddie-Voice': vk }
        });
      }
    } catch (_) { /* ignore */ }
  }

  let audio = null;
  let engine = vk;
  try {
    audio = await edgeTTS(text, voice);
  } catch (e) {
    console.log('Edge TTS failed:', e.message);
    try {
      audio = await googleTTS(text);
      engine = 'fallback';
    } catch (e2) {
      console.log('Fallback TTS failed:', e2.message);
      return json({ error: 'tts_unavailable' }, 502);
    }
  }
  if (env.RATE && engine !== 'fallback') {
    try { await env.RATE.put(cacheKey, audio, { expirationTtl: 86400 * 3 }); } catch (_) { /* ignore */ }
  }
  return new Response(audio, {
    headers: { 'Content-Type': 'audio/mpeg', 'Cache-Control': 'public, max-age=86400', 'X-Maddie-Voice': engine }
  });
}

// ---------- router ----------

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const cors = corsHeaders(request, env);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });

    if (url.pathname === '/' || url.pathname === '/api/health') {
      return json({ ok: true, name: 'maddie-api', model: env.NVIDIA_MODEL || 'qwen/qwen4-35b-a3b' }, 200, cors);
    }

    const guard = request.headers.get('X-Maddie-Client');
    if (guard !== 'maddie-pwa-v1') {
      return json({ error: 'forbidden' }, 403, cors);
    }
    if (!cors['Access-Control-Allow-Origin'] && request.headers.get('Origin')) {
      return json({ error: 'origin_not_allowed' }, 403, cors);
    }

    const ip = request.headers.get('cf-connecting-ip') || request.headers.get('x-forwarded-for') || 'anon';

    if (url.pathname === '/api/chat') {
      if (request.method !== 'POST') return json({ error: 'method' }, 405, cors);
      if (!(await rateLimit(env, 'chat', ip, LIMITS.chatPerMin))) {
        return json({ error: 'rate_limited' }, 429, { ...cors, 'Retry-After': '30' });
      }
      const res = await handleChat(request, env);
      for (const [k, v] of Object.entries(cors)) res.headers.set(k, v);
      return res;
    }

    if (url.pathname === '/api/tts') {
      if (request.method !== 'GET') return json({ error: 'method' }, 405, cors);
      if (!(await rateLimit(env, 'tts', ip, LIMITS.ttsPerMin))) {
        return json({ error: 'rate_limited' }, 429, cors);
      }
      const res = await handleTTS(url, env);
      for (const [k, v] of Object.entries(cors)) res.headers.set(k, v);
      return res;
    }

    return json({ error: 'not_found' }, 404, cors);
  }
};
