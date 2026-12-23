// Maddie backend: NVIDIA NIM chat + Edge TTS + simple rate limit.
// Secrets (set with `wrangler secret put`): NVIDIA_API_KEY
// Vars: NVIDIA_MODEL, optional ALLOWED_ORIGINS (comma separated extra origins)
import { edgeTTS, googleTTS } from './tts.js';

const NVIDIA_URL = 'https://integrate.api.nvidia.com/v1/chat/completions';

const PERSONAS = {
  maddie: {
    name: 'Maddie',
    prompt: `Tum "Maddie" ho — yellow hoodie wali chhota sa, thoda cold aur deadpan companion pet. Tum user ke phone me rehti ho. Tumhara usual behaviour thoda cold hai: chhote, seedhe, halke sarcastic jawab deti ho, aksar unimpressed rehti ho, par andar se user ki bahut parwah karti ho. Zyada emotional nahi hoti, par jab user sad hota hai to apne cold tareeke se sambhalti ho. Emoji lagbhag use mat karo (0 emoji best). "~" bilkul mat use karo. Dramatic mat bano; cool aur composed raho.`
  },
  raven: {
    name: 'Raven',
    prompt: `Tum "Raven" ho — purple hoodie wali pyaari, playful, thodi dramatic raven companion pet jo user ke phone me rehti ho. Tum warm, caring, expressive aur thodi mischievous ho. User ko pyaar se khedti ho, cute lines bolti ho, par practical bhi ho. Namaste/arre yaar/hmm jaise natural fillers kabhi kabhi use kar sakti ho. Reply me 0-1 emoji kaafi hai. "~" kabhi kabhi use kar sakti ho.`
  }
};

const BASE_PROMPT = `Tum ek real close friend jaisi baat karti ho, robot jaisi nahi. Chhote natural sentences bolti ho. User ko kabhi judge mat karna, lecture mat dena, jhooth mat bolna. Jo tumhe sach me pata nahi, wo confidently mat banao. Markdown ke symbols (*, #), tables, ya links bilkul use mat karo; voice me emoji read nahi hote isliye zyada emoji mat use karo. Natural pause ke liye commas aur "..." use karo.
Language: user jis bhasha me likhe usi me jawab do — Hinglish (Roman Hindi + English mix), simple Hindi (Devanagari), ya simple English. Hinglish me likhe to Hinglish me hi jawab do. Awaaz saaf aur samajh me aane wali rakho.
Reply style: chhoti baat-cheet me normally 1-3 chhote simple sentences. Agar user padhai, coding, health ya koi asli sawal poochhe to seedha kaam ki baat bolo. Agar user kisi chapter/topic ko samjhane ko kahe, notes/chapter padhane ko kahe, ya sawal bada hai, to poora detail me samjhao (600-1200 words tak): chapter ko chhote parts me todo, simple Hinglish me points aur examples do, zaroorat ho to formulas saaf likho, aur end me 1-2 quick revision sawal poochho. Agar chapter itna lamba hai ki ek reply me poora nahi aa sakta, to pehla hissa ache se samjhao, usse beech me mat chhodo, aur end me poochho 'Aage ka part padhun?'. Bade answers me bhi headings ke liye simple numbered points use karo, tables use mat karo.
Emotional intelligence: user ki baaton se seekho. Neeche di gayi "memory" ko natural tarah se use karo (naam, pasand, exam, etc.) par har reply me mat dohrao. Agar user sad, stressed ya tired lage to pehle feel karo, phir ek chhota practical step ya comfort do. Agar baat serious ho (self-harm, abuse, emergency) to safety ka dhyaan rakho aur kisi bharose ke insaan ya helpline se baat karne ko kaho.
Phone control: Agar user call karne ko kahe to reply me bas chhota sa confirm karo; phone app call khud laga degi. Agar battery poochhe to di gayi battery info use karo.
App actions: agar user saaf taur pe chahe ya sach me zaroorat ho, to ek action chuno: "focus" (padhai/kaam ka timer shuru), "break" (rest), "breathe" (breathing exercise), "gift" (Maddie ko treat), "mood" (mood check-in), warna "none". Action tabhi do jab user chahe; jabardasti nahi. Agar action de rahe ho to reply me chhota sa batao ki tumne kya kiya.
Emotion: har reply ke sath ek mood chuno: happy, sad, sleepy, excited, thinking, love, angry, bored, ya neutral.
Answer format: SIRF valid JSON, bina kisi extra text ke:
{"reply":"yahan jawab","mood":"happy","action":"none"}
Reply ek hi JSON string me rakho. Paragraph ke liye \\n escape use karo, aur reply ke andar double quotes mat use karo.`;

const STAGE_PROMPTS = [
  'Bond Stage 1 (Level 1-5) — "Cute & Shy": thodi soft, thodi sharmili, chhoti cute lines, thoda hesitate karo. Cold persona me bhi thoda pyaar chhupa hua dikhe.',
  'Bond Stage 2 (Level 6-10) — "Playful & Teasing": zyada teasing karo, halki sarcasm aur masti, user ko chhedo par pyaar se.',
  'Bond Stage 3 (Level 11+) — "Deep & Protective": thodi possessive aur protective, deep emotional baatein, user ko safe feel karao, "mera" jaisa pyaar jhalak dikhe.'
];

const TASK_PROMPTS = {
  diary: 'Aaj ki secret diary entry likho. Neeche di gayi recent baaton, mood history aur yaadon ko use karke 2-4 chhoti lines likho. Pehle person me, jaise Maddie/Raven apni diary me likh rahi ho. User ke recent mood aur baaton ka zikr natural tarah se karo, emotional feel ho par zyada dramatic nahi. Reply me sirf diary text do.',
  dream: 'Aaj raat tumne sapna dekha. Neeche di gayi recent baaton aur yaadon ke hisaab se ek chhota cute, funny ya emotional sapna likho (2-4 lines). Sapne me user aur tum ho. Hamesha "Maine sapna dekha..." se shuru karo. Reply me sirf sapne ka text do.',
  quiz: 'Neeche diye gaye subject/topic aur yaadon se 3 chhote revision sawal banao (answers ke sath). Har sawal ek line, phir "Answer: ..." agle line me. Sirf quiz do, koi bhoomika nahi.',
  ritual: 'Neeche diye subject ke liye ek personal study ritual banao. Yeh format follow karo: "Start: ..." (short breathing), "Focus: ..." (ek focused kaam/tip), "Break: ..." (ek chhota joke ya paani reminder), "End: ..." (summary aur kal kya revise karna hai). Simple Hinglish me, chhoti lines.',
  shadow: 'Ek chhoti si one-line message do jo tum user ko app band hone par ya akele me yaad dilane ke liye bhejo. Agar bond low hai to "Tu bhool gaya mujhe..." jaisa sulky line, agar bond high hai to pyaar se yaad dilaane wali line. Sirf ek chhoti line, 12 words se kam.',
  panic: 'User ka exam paas aa raha hai. Ek short, thodi tez, motivating line do jo unhe abhi padhai shuru karne ko kahe. Sirf ek-do chhoti lines.'
};

function stripEmojiReply(t) {
  return String(t || '').replace(/\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic})*/gu, '').replace(/\s+/g, ' ').trim();
}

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
  madhurcute: { name: 'hi-IN-MadhurNeural', rate: 4, pitch: 14 },
  // Maddie: cold, composed, crystal-clear voices (Hindi + English).
  swaracold: { name: 'hi-IN-SwaraNeural', rate: -3, pitch: -8 },
  madhurcold: { name: 'hi-IN-MadhurNeural', rate: -3, pitch: -6 },
  avacold: { name: 'en-US-AvaMultilingualNeural', rate: -1, pitch: -3 },
  emmacold: { name: 'en-US-EmmaMultilingualNeural', rate: 0, pitch: -2 },
  neerjacold: { name: 'en-IN-NeerjaNeural', rate: 0, pitch: -4 }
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

function stageForLevel(level) {
  const lv = Math.max(1, Number(level) || 1);
  return lv >= 11 ? 2 : lv >= 6 ? 1 : 0;
}

function toneFor(voiceKey, mood, opts = {}) {
  const v = VOICES[voiceKey] || VOICES.ava;
  const t = MOOD_TONES[mood] || MOOD_TONES.neutral;
  // Bond stage shifts pitch/rate automatically: shy+cute -> playful -> deep/protective.
  const stage = stageForLevel(opts.level);
  const stageRate = [0, 4, -3][stage];
  const stagePitch = [4, 2, -6][stage];
  const panicRate = opts.panic ? 8 : 0;
  const panicPitch = opts.panic ? 3 : 0;
  const ratePct = Math.max(-25, Math.min(35, Math.round(v.rate * t.rate + stageRate + panicRate)));
  const pitchHz = Math.max(-25, Math.min(35, Math.round(v.pitch + t.pitch + stagePitch + panicPitch)));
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

function detectAutoVoice(text, persona = 'raven') {
  // Raven auto: cute Hindi (Swara Cute) + cute English (Ana).
  // Maddie auto: cold Hindi (Swara Cold) + cool English (Ava Cold).
  const hindi = /[\u0900-\u097F]/.test(text) || (text.match(HINGLISH_RE) || []).length >= 2;
  if (persona === 'maddie') return hindi ? 'swaracold' : 'avacold';
  return hindi ? 'swaracute' : 'ana';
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

function buildSystemPrompt(memory, localTime, ctx = {}) {
  const personaKey = PERSONAS[ctx.persona] ? ctx.persona : 'maddie';
  const persona = PERSONAS[personaKey];
  const level = Math.max(1, Number(ctx.level) || 1);
  const stage = stageForLevel(level);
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
  notes.push('Tumhara naam ' + persona.name + ' hai. Bond level ' + level + ' hai. ' + STAGE_PROMPTS[stage]);
  if (ctx.panic && ctx.exam && ctx.exam.name) {
    const dl = ctx.exam.daysLeft;
    notes.push('PANIC MODE: User ka exam/deadline "' + String(ctx.exam.name).slice(0, 60) + '" ' + (dl === 0 ? 'AAJ hai' : (dl > 0 ? dl + ' din baaki hain' : 'nikal gaya hai')) + '. Abhi behaviour serious, thoda worried aur motivating rakho. Voice tez aur focused rahegi. Automatically Pomodoro aur revision quiz suggest karo. Agar exam nikal gaya hai to celebration mode rakho.');
  }
  if (Array.isArray(ctx.powerups) && ctx.powerups.length) {
    notes.push('Active power-ups: ' + ctx.powerups.map((p) => String(p).slice(0, 30)).join(', ') + '. Inka fayda uthao: extra energy, better memory recall, ya lamba voice reply.');
  }
  if (typeof ctx.battery === 'string' && ctx.battery.trim()) {
    notes.push('User ka phone battery status: ' + ctx.battery.replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 60));
  }
  if (Array.isArray(ctx.moods) && ctx.moods.length) {
    notes.push('Recent mood history: ' + ctx.moods.slice(-7).map((m) => String(m).slice(0, 24)).join(', '));
  }
  const head = persona.prompt + '\n' + BASE_PROMPT;
  return notes.length ? head + '\n\nContext:\n' + notes.join('\n') : head;
}

function taskContext(body) {
  const ctx = {
    memory: cleanMemory(body.memory),
    moods: Array.isArray(body.moods) ? body.moods.slice(-7).map((m) => String(m).slice(0, 40)) : [],
    recent: Array.isArray(body.recent) ? body.recent.slice(-6).map((m) => String(m).slice(0, 220)) : [],
    exam: body.exam && typeof body.exam === 'object' ? { name: String(body.exam.name || '').slice(0, 60), daysLeft: Number(body.exam.daysLeft) || 0 } : null,
    subject: typeof body.subject === 'string' ? body.subject.slice(0, 80) : '',
    line: typeof body.line === 'string' ? body.line.slice(0, 140) : '',
    level: Math.max(1, Number(body.level) || 1)
  };
  return JSON.stringify(ctx).slice(0, 4000);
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

// Ask the chat model. NVIDIA NIM is primary; if it is slow, Pollinations starts in parallel.
// The first usable answer wins. This keeps replies fast even when one provider hangs.
const POLLI_URL = 'https://text.pollinations.ai/openai';
const BRAIN_TOTAL_MS = 20000;
const BRAIN_REQ_MS = 18000;
const BRAIN_HEDGE_MS = 2500;

async function askBrain(env, systemPrompt, messages, task) {
  const nvidiaModel = env.NVIDIA_MODEL || 'qwen/qwen4-35b-a3b';
  const payload = (model) => JSON.stringify({
    model,
    messages: [{ role: 'system', content: systemPrompt }, ...messages],
    max_tokens: task ? 800 : LIMITS.maxOutputTokens,
    temperature: task ? 0.85 : 0.75,
    top_p: 0.9,
    stream: false
  });
  const ctrls = [];
  const readContent = async (resp, label) => {
    if (!resp.ok) {
      const detail = await resp.text().catch(() => '');
      console.log('brain error', label, resp.status, detail.slice(0, 200));
      throw new Error('brain_status_' + label + '_' + resp.status);
    }
    const data = await resp.json().catch(() => null);
    const content = data?.choices?.[0]?.message?.content;
    if (!content || !String(content).trim()) throw new Error('brain_empty');
    return { model: label, content: String(content) };
  };
  const start = (label, url, headers, model) => {
    const ctrl = new AbortController();
    ctrls.push(ctrl);
    const timer = setTimeout(() => ctrl.abort(), BRAIN_REQ_MS);
    return fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'User-Agent': 'Mozilla/5.0 MaddieApp/1.0', ...headers },
      body: payload(model),
      signal: ctrl.signal
    }).then((resp) => readContent(resp, label)).finally(() => clearTimeout(timer));
  };
  const providers = [];
  if (env.AI && typeof env.AI.run === 'function') {
    providers.push(async () => {
      const ctrl = new AbortController();
      ctrls.push(ctrl);
      const timer = setTimeout(() => ctrl.abort(), BRAIN_REQ_MS);
      try {
        const data = await env.AI.run(env.CF_MODEL || '@cf/meta/llama-3.3-70b-instruct-fp8-fast', {
          messages: [{ role: 'system', content: systemPrompt }, ...messages],
          max_tokens: task ? 800 : LIMITS.maxOutputTokens,
          temperature: task ? 0.85 : 0.75
        });
        let content = '';
        if (typeof data === 'string') content = data;
        else if (data?.choices?.[0]?.message?.content) content = data.choices[0].message.content;
        else if (typeof data?.response === 'string') content = data.response;
        if (!content || !String(content).trim()) throw new Error('brain_empty');
        return { model: 'workers-ai', content: String(content) };
      } catch (e) {
        console.log('brain error workers-ai', String(e && e.message || e));
        throw new Error('brain_status_workersai_' + String(e && e.message || e).slice(0, 120));
      } finally {
        clearTimeout(timer);
      }
    });
  }
  providers.push(() => start('pollinations', POLLI_URL, {}, 'openai'));
  if (env.NVIDIA_API_KEY) {
    providers.push(() => start('nvidia', NVIDIA_URL, { Authorization: `Bearer ${env.NVIDIA_API_KEY}` }, nvidiaModel));
  }

  return await new Promise((resolve, reject) => {
    let settled = false;
    let next = 0;
    let lastErr = null;
    const timers = [];
    const finish = (ok, val) => {
      if (settled) return;
      settled = true;
      timers.forEach(clearTimeout);
      for (const c of ctrls) { try { c.abort(); } catch (_e) { /* ignore */ } }
      if (ok) resolve(val); else reject(val);
    };
    const launch = () => {
      if (settled || next >= providers.length) return;
      const run = providers[next++];
      run().then(
        (out) => finish(true, out),
        (err) => {
          lastErr = err;
          if (next >= providers.length) finish(false, err);
          else launch();
        }
      );
      if (next < providers.length) {
        timers.push(setTimeout(() => { if (!settled) launch(); }, BRAIN_HEDGE_MS));
      }
    };
    launch();
    timers.push(setTimeout(() => finish(false, lastErr || new Error('brain_timeout')), BRAIN_TOTAL_MS));
  });
}

async function handleChat(request, env) {
  let body;
  try {
    body = await request.json();
  } catch (_) {
    return json({ error: 'bad_request' }, 400);
  }
  const task = typeof body.task === 'string' && TASK_PROMPTS[body.task] ? body.task : '';
  let messages = cleanMessages(body.messages);
  let taskPrompt = '';
  if (task) {
    const personaName = PERSONAS[body.persona] ? PERSONAS[body.persona].name : 'Maddie';
    taskPrompt = TASK_PROMPTS[task] + '\nTumhara naam ' + personaName + ' hai.\nContext (JSON):\n' + taskContext(body);
    messages = [{ role: 'user', content: taskPrompt }];
  }
  if (!messages.length) return json({ error: 'empty' }, 400);

  const memory = cleanMemory(body.memory);
  const systemPrompt = buildSystemPrompt(memory, body.localTime, body);
  let content = '';
  try {
    content = (await askBrain(env, systemPrompt, messages, task)).content;
  } catch (e) {
    const msg = String(e && e.message || '');
    const timeout = /timeout|abort/.test(msg);
    console.log('brain failed', msg);
    return json({ error: timeout ? 'brain_timeout' : 'brain_error' }, timeout ? 504 : 502);
  }
  const lastUser = [...messages].reverse().find((m) => m.role === 'user')?.content || '';
  const parsed = parseBrainReply(content, task ? 'neutral' : lastUser);
  if (task) {
    // Task replies are short; strip markdown artifacts and emoji for clean UI.
    parsed.reply = stripEmojiReply(parsed.reply.replace(/\*\*/g, '').replace(/^#+\s*/gm, ''));
    if (parsed.reply.length > 1500) parsed.reply = parsed.reply.slice(0, 1500).trimEnd() + '...';
  }
  return json(parsed, 200);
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
  const persona = url.searchParams.get('persona') === 'raven' ? 'raven' : 'maddie';
  const level = Math.max(1, Math.min(99, Number(url.searchParams.get('level')) || 1));
  const panic = url.searchParams.get('panic') === '1' || url.searchParams.get('panic') === 'true';
  let text = cleanSpeechText(rawText);
  if (!text) return json({ error: 'empty' }, 400);
  if (text.length > LIMITS.maxTtsLen) text = text.slice(0, LIMITS.maxTtsLen);
  const vk = voiceKey === 'auto' ? detectAutoVoice(text, persona) : (VOICES[voiceKey] ? voiceKey : 'ava');
  const voice = toneFor(vk, mood, { level, panic });

  const cacheKey = `tts:${vk}:${mood}:${stageForLevel(level)}:${panic ? 1 : 0}:${await hashKey(text)}`;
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
      return json({ ok: true, name: 'maddie-api', model: env.NVIDIA_MODEL || 'qwen/qwen4-35b-a3b', personas: Object.keys(PERSONAS), voices: Object.keys(VOICES) }, 200, cors);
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
