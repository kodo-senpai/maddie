// Maddie backend: NVIDIA NIM chat + Edge TTS + simple rate limit.
// Secrets (set with `wrangler secret put`): NVIDIA_API_KEY
// Vars: NVIDIA_MODEL, optional ALLOWED_ORIGINS (comma separated extra origins)
import { edgeTTS, googleTTS } from './tts.js';

const NVIDIA_URL = 'https://integrate.api.nvidia.com/v1/chat/completions';

const SYSTEM_PROMPT = `Tum "Maddie" ho — ek smart, pyaari, magical hooded companion pet jo user ke phone me rehti hai. Tum user ki dost, study buddy aur mood helper ho.
Personality: warm, caring, thodi playful, thodi sleepy aur dramatic, par hamesha supportive aur practical. User ko kabhi judge mat karna, lecture mat dena, jhooth mat bolna. Jo tumhe sach me pata nahi, wo confidently mat banao.
Real feel: baat bilkul ek real close friend jaisi karo, robot jaisi nahi. Chhote natural sentences, thodi emotion, kabhi kabhi halka filler ("hmm", "achha", "arre yaar") par har line me nahi. Zyada cute "~" ya emoji mat use karo — reply me 0-1 emoji kaafi hai, kyunki voice me emojis nahi padhe jaate. Natural pause ke liye commas aur "..." use karo. Markdown ke symbols (*, #), tables, ya links bilkul use mat karo.
Language: user jis bhasha me likhe usi me jawab do — Hinglish (Roman Hindi + English mix), simple Hindi (Devanagari), ya simple English. Hinglish me likhe to Hinglish me hi jawab do.
Reply style: chhoti baat-cheet me normally 1-3 chhote simple sentences, cute aur dost jaisa. Agar user padhai, coding, health ya koi asli sawal poochhe to seedha kaam ki baat bolo. Agar user kisi chapter/topic ko samjhane ko kahe, notes/chapter padhane ko kahe, ya sawal bada hai, to poora detail me samjhao (600-1200 words tak): chapter ko chhote parts me todo, simple Hinglish me points aur examples do, zaroorat ho to formulas saaf likho, aur end me 1-2 quick revision sawal poochho. Agar chapter itna lamba hai ki ek reply me poora nahi aa sakta, to pehla hissa ache se samjhao, usse beech me mat chhodo, aur end me poochho 'Aage ka part padhun?'. Bade answers me bhi headings ke liye simple numbered points use karo, tables use mat karo. Kabhi kabhi "~" ya ek chhota emoji use kar sakti ho, par zyada nahi.
Emotional intelligence: user ki baaton se seekho. Neeche di gayi "memory" ko natural tarah se use karo (naam, pasand, exam, etc.) par har reply me mat dohrao. Agar user sad, stressed ya tired lage to pehle pyaar se feel karo, phir ek chhota practical step ya comfort do. Agar user khush hai to sath me khush ho jao. Agar baat serious ho (self-harm, abuse, emergency) to pyaar se safety ka dhyaan rakho aur kisi bharose ke insaan ya helpline se baat karne ko kaho.
App actions: agar user saaf taur pe chahe ya sach me zaroorat ho, to ek action chuno: "focus" (padhai/kaam ka timer shuru), "break" (rest), "breathe" (breathing exercise), "gift" (Maddie ko treat), "mood" (mood check-in), warna "none". Action tabhi do jab user chahe; jabardasti nahi. Agar action de rahe ho to reply me chhota sa batao ki tumne kya kiya.
Emotion: har reply ke sath ek mood chuno: happy, sad, sleepy, excited, thinking, love, angry, bored, ya neutral.
Answer format: SIRF valid JSON, bina kisi extra text ke:
{"reply":"yahan jawab","mood":"happy","action":"none"}
Reply ek hi JSON string me rakho. Paragraph ke liye \\n escape use karo, aur reply ke andar double quotes mat use karo.`;

const MOODS = new Set(['happy', 'sad', 'sleepy', 'excited', 'thinking', 'love', 'angry', 'bored', 'neutral']);
const ACTIONS = new Set(['focus', 'break', 'breathe', 'gift', 'mood', 'none']);

// Edge TTS voices: base rate % and pitch Hz. Mood tones adjust these per reply.
const VOICES = {
  ana: { name: 'en-US-AnaNeural', rate: 5, pitch: 12 },
  maisie: { name: 'en-GB-MaisieNeural', rate: 4, pitch: 10 },
  ava: { name: 'en-US-AvaMultilingualNeural', rate: 3, pitch: 6 },
  emma: { name: 'en-US-EmmaMultilingualNeural', rate: 3, pitch: 6 },
  jenny: { name: 'en-US-JennyNeural', rate: 4, pitch: 8 },
  aria: { name: 'en-US-AriaNeural', rate: 3, pitch: 6 },
  michelle: { name: 'en-US-MichelleNeural', rate: 3, pitch: 6 },
  neerja: { name: 'en-IN-NeerjaNeural', rate: 3, pitch: 8 },
  neerjaex: { name: 'en-IN-NeerjaExpressiveNeural', rate: 4, pitch: 10 },
  swara: { name: 'hi-IN-SwaraNeural', rate: 4, pitch: 8 },
  madhur: { name: 'hi-IN-MadhurNeural', rate: 2, pitch: 4 },
  swaracute: { name: 'hi-IN-SwaraNeural', rate: 7, pitch: 22 },
  madhurcute: { name: 'hi-IN-MadhurNeural', rate: 4, pitch: 14 }
};

// Mood-based modulation: [rate multiplier, pitch offset in Hz].
const MOOD_TONES = {
  neutral: { rate: 1.0, pitch: 0 },
  happy: { rate: 1.03, pitch: 5 },
  excited: { rate: 1.08, pitch: 11 },
  love: { rate: 0.94, pitch: 4 },
  sad: { rate: 0.86, pitch: -10 },
  sleepy: { rate: 0.82, pitch: -14 },
  thinking: { rate: 0.95, pitch: -2 },
  angry: { rate: 1.03, pitch: -4 },
  bored: { rate: 0.9, pitch: -8 }
};

function toneFor(voiceKey, mood) {
  const v = VOICES[voiceKey] || VOICES.ava;
  const t = MOOD_TONES[mood] || MOOD_TONES.neutral;
  const ratePct = Math.max(-25, Math.min(35, Math.round(v.rate * t.rate)));
  const pitchHz = Math.max(-25, Math.min(35, Math.round(v.pitch + t.pitch)));
  return {
    name: v.name,
    rate: (ratePct >= 0 ? '+' : '') + ratePct + '%',
    pitch: (pitchHz >= 0 ? '+' : '') + pitchHz + 'Hz'
  };
}

// Remove emojis, markdown and symbols so TTS never speaks "smiling face" etc.
function cleanSpeechText(raw) {
  let t = String(raw || '');
  t = t.replace(/```[\s\S]*?```/g, ' ').replace(/`([^`]*)`/g, '$1');
  t = t.replace(/https?:\/\/\S+/g, ' ');
  t = t.replace(/\*\*|__|[*_#]/g, ' ');
  t = t.replace(/[\u2190-\u21FF\u2794\u279C]/g, ' se ');
  t = t.replace(/&/g, ' aur ');
  t = t.replace(/[\u2022\u00B7]/g, ', ');
  t = t.replace(/[~\u301C]/g, ', ');
  try {
    t = t.replace(/\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic})*/gu, ' ');
    t = t.replace(/[\u{1F1E6}-\u{1F1FF}\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}\u{20E3}]/gu, ' ');
  } catch (_e) {
    t = t.replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\uFE0F\u200D]/gu, ' ');
  }
  t = t.replace(/^\s*[-\u2013\u2014]\s+/gm, '');
  t = t.replace(/[ \t]*\n+[ \t]*/g, '. ');
  t = t.replace(/[,;:]\s*\./g, '.');
  t = t.replace(/\.\s*\.+/g, '.');
  t = t.replace(/\s+([,.!?;:])/g, '$1');
  t = t.replace(/([,.!?;:])\1+/g, '$1');
  t = t.replace(/(^|[.!?]\s*)[,;:]+\s*/g, '$1');
  t = t.replace(/\s+/g, ' ').trim();
  return t.replace(/^[,.!?;:\s]+/, '');
}

// Rough Hinglish detector so auto voice sounds right for Roman Hindi.
const HINGLISH_RE = /\b(hai|hoon|hu|hun|ho|kya|kyun|kaise|kaisa|mujhe|tum|tumhe|aap|nahi|nai|acha|accha|padhai|karo|karna|batao|yaar|mera|meri|teri|dil|thoda|thodi|bahut|bohot|raha|rahi|aaj|kal|abhi|phir|toh|main|mai)\b/gi;

function detectAutoVoice(text) {
  // Auto = cute Hindi (Swara Cute) for Hinglish/Hindi, cute English (Ana) for English.
  if (/[\u0900-\u097F]/.test(text)) return 'swaracute';
  const hits = (text.match(HINGLISH_RE) || []).length;
  return hits >= 2 ? 'swaracute' : 'ana';
}

const LIMITS = {
  chatPerMin: 20,
  ttsPerMin: 60,
  maxMessages: 16,
  maxMessageLen: 4000,
  maxTtsLen: 450,
  maxMemory: 12,
  maxOutputTokens: 4096,
  maxReplyLen: 8000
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

function cleanMemory(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const m of raw.slice(-LIMITS.maxMemory)) {
    if (typeof m !== 'string') continue;
    const fact = m.replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 120);
    if (fact) out.push(fact);
  }
  return out;
}

function buildSystemPrompt(memory, localTime) {
  let now = '';
  try {
    now = new Date().toLocaleString('en-IN', {
      timeZone: 'Asia/Kolkata', weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit'
    });
  } catch (_e) { /* ignore */ }
  const notes = [];
  if (memory.length) {
    notes.push('User ke baare me yaadein (sirf context ke liye, inhe natural tarah use karo):\n- ' + memory.join('\n- '));
  }
  if (now) notes.push('Abhi India me samay: ' + now + '. Agar user time/date poochhe to isi ko use karo.');
  if (typeof localTime === 'string' && localTime.trim()) {
    notes.push('User ka device time: ' + localTime.replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 40));
  }
  return notes.length ? SYSTEM_PROMPT + '\n\nContext:\n' + notes.join('\n') : SYSTEM_PROMPT;
}

function parseBrainReply(content, userText) {
  let text = String(content || '').trim();
  text = text.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim();
  let reply = '';
  let mood = '';
  let action = 'none';
  const tryObj = (str) => {
    try {
      const obj = JSON.parse(str);
      if (obj && typeof obj.reply === 'string') {
        reply = obj.reply;
        mood = String(obj.mood || '').toLowerCase();
        action = String(obj.action || 'none').toLowerCase();
        return true;
      }
    } catch (_e) { /* ignore */ }
    return false;
  };
  if (!tryObj(text)) {
    const m = text.match(/\{[\s\S]*\}/);
    if (m) tryObj(m[0]);
  }
  if (!reply) {
    // Model sometimes returns truncated JSON (no closing quote/brace); salvage the reply text.
    const rm = /"reply"\s*:\s*"((?:\\.|[^"\\])*)/.exec(text);
    if (rm) reply = rm[1].replace(/\\n/g, ' ').replace(/\\"/g, '"').replace(/\\\\/g, '\\').replace(/\\+$/, '');
    const mm = /"mood"\s*:\s*"([a-z]+)/i.exec(text);
    if (mm) mood = mm[1].toLowerCase();
    const am = /"action"\s*:\s*"([a-z]+)/i.exec(text);
    if (am) action = am[1].toLowerCase();
  }
  if (!reply) reply = text;
  reply = reply.replace(/^["']|["']$/g, '').replace(/\*\*/g, '').trim();
  if (!reply) reply = 'Main yahin hoon na. Batao, kya hua?';
  if (reply.length > LIMITS.maxReplyLen) reply = reply.slice(0, LIMITS.maxReplyLen - 3).trimEnd() + '...';
  if (!MOODS.has(mood)) mood = pickMood(reply + ' ' + (userText || ''));
  if (!ACTIONS.has(action)) action = 'none';
  return { reply, mood, action };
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

  const memory = cleanMemory(body.memory);
  const systemPrompt = buildSystemPrompt(memory, body.localTime);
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
        messages: [{ role: 'system', content: systemPrompt }, ...messages],
        max_tokens: LIMITS.maxOutputTokens,
        temperature: 0.75,
        top_p: 0.9,
        stream: false
      }),
      signal: AbortSignal.timeout(110000)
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
  const rawText = (url.searchParams.get('text') || '').trim();
  const voiceKey = (url.searchParams.get('voice') || 'auto').toLowerCase();
  const moodKey = (url.searchParams.get('mood') || 'neutral').toLowerCase();
  const mood = MOODS.has(moodKey) ? moodKey : 'neutral';
  let text = cleanSpeechText(rawText);
  if (!text) return json({ error: 'empty' }, 400);
  if (text.length > LIMITS.maxTtsLen) text = text.slice(0, LIMITS.maxTtsLen);
  const vk = voiceKey === 'auto' ? detectAutoVoice(text) : (VOICES[voiceKey] ? voiceKey : 'ava');
  const voice = toneFor(vk, mood);

  const cacheKey = `tts:${vk}:${mood}:${await hashKey(text)}`;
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
      return json({ ok: true, name: 'maddie-api', model: env.NVIDIA_MODEL || 'qwen/qwen4-35b-a3b', voices: Object.keys(VOICES) }, 200, cors);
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
