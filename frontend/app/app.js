// Maddie app: super-res clip pet, smart chat + voice, gamified home, pomodoro, breathe, mood, memory, floating pet bridge.
const CFG = window.MADDIE_CONFIG || {};
const API = String(CFG.API || '').replace(/\/+$/, '');
const REPO = CFG.GITHUB_REPO || 'kodo-senpai/maddie';
const CLIENT_HEADERS = { 'X-Maddie-Client': 'maddie-pwa-v1' };
const $ = (id) => document.getElementById(id);

// ---------- storage ----------
const store = {
  get(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (_) {
      return fallback;
    }
  },
  set(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (_) { /* ignore */ }
  }
};

const CHAT_KEY = 'maddie.chat.v1';
const SETTINGS_KEY = 'maddie.settings.v1';
const POMO_KEY = 'maddie.pomo.v1';
const GAME_KEY = 'maddie.game.v1';
const MEMORY_KEY = 'maddie.memory.v1';
const PERSONA_KEY = 'maddie.persona.v1';
const EXAM_KEY = 'maddie.exam.v1';
const DIARY_KEY = 'maddie.diary.v1';
const MOODS_KEY = 'maddie.moods.v1';
const GIFTS_KEY = 'maddie.gifts.v1';
const DREAM_KEY = 'maddie.dream.v1';

const PERSONAS = {
  maddie: {
    id: 'maddie', name: 'Maddie', icon: '❄', tag: 'Cold · yellow hoodie',
    status: 'online · thodi cold par tumhari hai',
    autoLabel: 'Auto — Maddie: cold Hindi + cool English (default)'
  },
  raven: {
    id: 'raven', name: 'Raven', icon: '✦', tag: 'Warm · purple hoodie',
    status: 'online · tumhari pyaari dost',
    autoLabel: 'Auto — Raven: cute Hindi + cute English (default)'
  }
};
let persona = store.get(PERSONA_KEY, 'maddie');
if (!PERSONAS[persona]) persona = 'maddie';
function currentPersona() { return PERSONAS[persona] || PERSONAS.maddie; }
function personaName() { return currentPersona().name; }

let settings = Object.assign({
  voice: 'auto', autospeak: true,
  pomoFocus: 25, pomoBreak: 5, pomoLong: 15, pomoTask: ''
}, store.get(SETTINGS_KEY, {}));
settings.pomoFocus = [15, 25, 40, 50].includes(Number(settings.pomoFocus)) ? Number(settings.pomoFocus) : 25;
settings.pomoBreak = [5, 10, 15].includes(Number(settings.pomoBreak)) ? Number(settings.pomoBreak) : 5;
settings.pomoLong = [10, 15, 20, 25].includes(Number(settings.pomoLong)) ? Number(settings.pomoLong) : 15;
if (typeof settings.pomoTask !== 'string') settings.pomoTask = '';
// Each personality gets its own voice setting; defaults are different (Maddie cold, Raven cute).
if (!settings.personaVoicesV2) {
  settings.voices = { maddie: 'auto', raven: 'auto' };
  settings.personaVoicesV2 = true;
}
if (!settings.voices || typeof settings.voices !== 'object') settings.voices = { maddie: 'auto', raven: 'auto' };
function currentVoice() {
  const v = settings.voices && settings.voices[persona];
  return typeof v === 'string' && v ? v : 'auto';
}
function setCurrentVoice(v) {
  settings.voices = settings.voices || {};
  settings.voices[persona] = v;
  settings.voice = v;
}

let history = store.get(CHAT_KEY, []);
if (!Array.isArray(history)) history = [];
let memory = store.get(MEMORY_KEY, []);
if (!Array.isArray(memory)) memory = [];
memory = memory.filter((m) => typeof m === 'string' && m.trim()).slice(-12);

// ---------- voices ----------
const VOICES = [
  { id: 'auto', group: 'Smart', label: 'Auto — cute Hindi + cute English (default)' },
  { id: 'ana', group: 'Cute English', label: 'Ana · bubbly child voice' },
  { id: 'maisie', group: 'Cute English', label: 'Maisie · sweet British child voice' },
  { id: 'ava', group: 'English', label: 'Ava · soft and natural' },
  { id: 'emma', group: 'English', label: 'Emma · warm and friendly' },
  { id: 'jenny', group: 'English', label: 'Jenny · sweet US voice' },
  { id: 'aria', group: 'English', label: 'Aria · expressive US voice' },
  { id: 'michelle', group: 'English', label: 'Michelle · gentle US voice' },
  { id: 'swaracute', group: 'Raven Cute Hindi', label: 'Swara Cute · pyaari Hindi (female)' },
  { id: 'madhurcute', group: 'Raven Cute Hindi', label: 'Madhur Cute · pyaari Hindi (male)' },
  { id: 'swaracold', group: 'Maddie Cold', label: 'Swara Cold · shaant, thodi cold Hindi (female)' },
  { id: 'madhurcold', group: 'Maddie Cold', label: 'Madhur Cold · calm, deep Hindi (male)' },
  { id: 'avacold', group: 'Maddie Cold', label: 'Ava Cold · cool, clear English (female)' },
  { id: 'emmacold', group: 'Maddie Cold', label: 'Emma Cold · composed English (female)' },
  { id: 'neerjacold', group: 'Maddie Cold', label: 'Neerja Cold · cool Indian English (female)' },
  { id: 'neerja', group: 'Indian voices', label: 'Neerja · Indian English' },
  { id: 'neerjaex', group: 'Indian voices', label: 'Neerja Expressive · Indian English' },
  { id: 'swara', group: 'Indian voices', label: 'Swara · natural Hindi' },
  { id: 'madhur', group: 'Indian voices', label: 'Madhur · natural Hindi (male)' }
];
if (!VOICES.some((v) => v.id === currentVoice())) setCurrentVoice('auto');

// Lite mode: default ON for touch phones so heavy blurs/animations do not lag.
const touchDevice = (() => {
  try {
    const conn = navigator.connection || {};
    return window.matchMedia('(pointer: coarse)').matches || conn.saveData === true || (navigator.maxTouchPoints || 0) > 0;
  } catch (_) { return false; }
})();
if (typeof settings.lite !== 'boolean') settings.lite = touchDevice;
let lobbyLite = !!settings.lite;
function applyLite() {
  lobbyLite = !!settings.lite;
  document.body.classList.toggle('perf-lite', lobbyLite);
}

// ---------- extra state: exam, gifts, diary, moods, dream, ambient ----------
let exam = Object.assign({ name: '', date: '', subject: '', celebrated: false, wakeCelebrated: '' }, store.get(EXAM_KEY, {}));
if (typeof exam.name !== 'string') exam.name = '';
if (typeof exam.date !== 'string') exam.date = '';
if (typeof exam.subject !== 'string') exam.subject = '';
let diaryEntries = store.get(DIARY_KEY, []);
if (!Array.isArray(diaryEntries)) diaryEntries = [];
diaryEntries = diaryEntries.filter((e) => e && typeof e.text === 'string' && e.text.trim()).slice(-14);
let moodLog = store.get(MOODS_KEY, []);
if (!Array.isArray(moodLog)) moodLog = [];
moodLog = moodLog.filter((e) => e && typeof e.mood === 'string').slice(-60);
let giftState = Object.assign({ owned: [], active: {}, theme: '' }, store.get(GIFTS_KEY, {}));
if (!Array.isArray(giftState.owned)) giftState.owned = [];
if (!giftState.active || typeof giftState.active !== 'object') giftState.active = {};
let dreamState = Object.assign({ lastDreamDate: '', lastSeenAt: 0, sulkyShownDate: '' }, store.get(DREAM_KEY, {}));
let batteryInfo = { level: null, charging: false };

function bondLevel() {
  const bond = game && Number.isFinite(Number(game.bond)) ? Number(game.bond) : 120;
  return Math.max(1, Math.floor(bond / 100));
}
function bondStage() {
  const lv = bondLevel();
  return lv >= 11 ? 2 : lv >= 6 ? 1 : 0;
}
function stageLabel() {
  return ['Shy & Cute', 'Playful & Teasing', 'Deep & Protective'][bondStage()];
}
function stageKey() { return ['shy', 'playful', 'deep'][bondStage()]; }

function examDateObj() {
  if (!exam.date) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(exam.date);
  if (!m) return null;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 23, 59, 59);
}
function daysUntilExam() {
  const d = examDateObj();
  if (!d) return null;
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const target = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  return Math.round((target - today) / 86400000);
}
function panicActive() {
  const d = daysUntilExam();
  return !!(exam.name && d !== null && d >= 0 && d <= 7);
}
function celebrateActive() {
  const d = daysUntilExam();
  return !!(exam.name && d !== null && d < 0 && !exam.celebrated);
}

// ---------- toast ----------
let toastTimer = 0;
function toast(text, actionLabel, action) {
  const el = $('toast');
  el.innerHTML = '';
  el.appendChild(document.createTextNode(text));
  if (actionLabel && action) {
    const b = document.createElement('button');
    b.textContent = actionLabel;
    b.onclick = () => { el.classList.add('hidden'); action(); };
    el.appendChild(b);
  }
  el.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add('hidden'), actionLabel ? 9000 : 3200);
}

// ---------- clips + pet stage ----------
const CLIP_NAMES = [
  'neutral', 'happy', 'surprised', 'confused', 'angry',
  'crying', 'shy', 'love', 'sleepy', 'yawn',
  'sparkle', 'smug', 'shocked', 'annoyed', 'thinking',
  'excited', 'sad', 'playful', 'starstruck', 'content'
];
const MOOD_CLIPS = {
  neutral: ['neutral', 'content'],
  happy: ['happy', 'content', 'sparkle'],
  sad: ['sad', 'crying'],
  sleepy: ['sleepy', 'yawn'],
  excited: ['excited', 'starstruck', 'happy'],
  thinking: ['thinking', 'confused'],
  love: ['love', 'shy', 'content'],
  angry: ['angry', 'annoyed'],
  bored: ['yawn', 'annoyed', 'smug']
};
const MOOD_STICKERS = {
  happy: ['sparkle', 'content', 'smug'],
  sad: ['sad', 'crying'],
  sleepy: ['sleepy', 'yawn'],
  excited: ['excited', 'starstruck', 'happy'],
  thinking: ['thinking', 'confused'],
  love: ['love', 'shy'],
  angry: ['angry', 'annoyed'],
  bored: ['yawn', 'annoyed'],
  neutral: ['neutral', 'content']
};
const TAP_CLIPS = ['happy', 'surprised', 'playful', 'shy', 'excited', 'love', 'sparkle', 'starstruck'];

let baseMood = 'neutral';
let currentClip = 'neutral';
let moodToken = 0;
let clipRevertTimer = 0;

function clipUrl(name) { return 'clips/' + persona + '/' + name + '.webp'; }

function setPetClip(name) {
  if (!CLIP_NAMES.includes(name)) name = 'neutral';
  currentClip = name;
  const img = $('petClip');
  const want = clipUrl(name);
  if (!img.src.endsWith('/' + want)) img.src = want;
  if (stage) stage.dataset.clip = name;
}

function panicMoodClip(mood, avoid) {
  if (!panicActive()) return null;
  if (['happy', 'excited', 'love', 'playful', 'starstruck'].includes(mood)) {
    return pick(['angry', 'annoyed', 'thinking', 'sad', 'neutral'], avoid);
  }
  return null;
}

function setMood(mood, opts = {}) {
  if (!MOOD_CLIPS[mood]) mood = 'neutral';
  baseMood = mood;
  clearTimeout(clipRevertTimer);
  moodToken++;
  const forced = panicMoodClip(mood, currentClip);
  const clip = forced || pick(MOOD_CLIPS[mood], currentClip);
  setPetClip(clip);
  if (opts.stickers !== false) spawnStickersForMood(mood, opts.extra ?? 1);
}

function reactClip(name, ms = 4200) {
  clearTimeout(clipRevertTimer);
  const token = ++moodToken;
  setPetClip(name);
  clipRevertTimer = setTimeout(() => {
    if (token !== moodToken) return;
    const forced = panicMoodClip(baseMood, currentClip);
    setPetClip(forced || pick(MOOD_CLIPS[baseMood] || MOOD_CLIPS.neutral, currentClip));
  }, ms);
}

function markActive() {
  const now = Date.now();
  if (game) { game.lastSeenAt = now; saveGame(); }
  dreamState.lastSeenAt = now;
  store.set(DREAM_KEY, dreamState);
  updateShadowConfig();
}

function spawnSticker(name) {
  const layer = $('stickerLayer');
  if (!layer) return;
  const img = document.createElement('img');
  img.className = 'sticker';
  img.src = clipUrl(CLIP_NAMES.includes(name) ? name : 'sparkle');
  img.alt = '';
  img.draggable = false;
  const size = 54 + Math.random() * 36;
  const sx = 42 + Math.random() * 16;
  const sy = 46 + Math.random() * 14;
  const dx = (Math.random() * 2 - 1) * 150;
  const dy = -(70 + Math.random() * 125);
  const rot = (Math.random() * 2 - 1) * 28;
  const dur = 1.5 + Math.random() * 0.7;
  img.style.setProperty('--sz', size.toFixed(0) + 'px');
  img.style.setProperty('--sx', sx.toFixed(1) + '%');
  img.style.setProperty('--sy', sy.toFixed(1) + '%');
  img.style.setProperty('--dx', dx.toFixed(0) + 'px');
  img.style.setProperty('--dy', dy.toFixed(0) + 'px');
  img.style.setProperty('--rot', rot.toFixed(0) + 'deg');
  img.style.setProperty('--dur', dur.toFixed(2) + 's');
  layer.appendChild(img);
  setTimeout(() => img.remove(), dur * 1000 + 180);
}

function spawnStickersForMood(mood, extra = 1) {
  const list = MOOD_STICKERS[mood] || MOOD_STICKERS.neutral;
  list.slice(0, 3).forEach((n, i) => setTimeout(() => spawnSticker(n), i * 130));
  for (let i = 0; i < extra; i++) {
    setTimeout(() => spawnSticker(pick(['sparkle', 'content', 'happy', 'love'], currentClip)), 90 + i * 150);
  }
}

// bubble + lines
let bubbleTimer = 0;
function bubble(text, ms = 4800) {
  $('bubbleText').textContent = text;
  $('bubble').classList.add('show');
  clearTimeout(bubbleTimer);
  bubbleTimer = setTimeout(() => $('bubble').classList.remove('show'), ms);
}

const IDLE_LINES = [
  'Hmm... aaj kuch accha hone wala hai, mujhe feel ho raha hai ~',
  'Heyy, paani peeya? Ek glass peelo na mere liye 🥤',
  'Main yahin hoon. Kabhi bhi baat karo na ~',
  'Thodi der aankhein band karke 3 deep breath lo... accha lagega.',
  'Tum mujhe tap karke dekhna, main jump karti hoon!',
  'Aaj tumne apne liye kuch kiya? Chhota sa bhi chalega ✨',
  'Itna chup kyu ho? Main sun rahi hoon...',
  'Ek chhota kaam shuru karo na, 5 minute bas. Main saath hoon 💜'
];
const TAP_LINES = [
  'Hehe! Phir se karo ~',
  'Yay! Main yahin hoon!',
  'Arey! Bina bole tap mat karo, sharm aati hai 😳',
  'Boop! Tumhara din accha ho ✨',
  'Hmm? Kuch chahiye tha?',
  'Main tumhari favorite pet hoon na?',
  'Uff! Kitne cute ho yaar ~'
];
const FOCUS_LINES = [
  'Chalo, focus mode! Main dhyan rakhti hoon, tum kaam karo ~',
  '25 minute bas. Main yahin baithi hoon, saath me.',
  'Ek chhota kaam chuno, baaki main sambhal lungi.',
  'Shh... focus time. Main bhi serious ho gayi.'
];
const BREAK_LINES = [
  'Break time! Thoda stretch karo, paani peeyo 💜',
  'Ho gaya! Tumne kiya! Ab thoda rest karo ~',
  'Break! Aankhein band karo 10 second ke liye...',
  'Yay break! Main happy ho gayi!'
];

function pick(arr, avoid) {
  if (!arr || !arr.length) return '';
  if (arr.length === 1) return arr[0];
  let v = arr[Math.floor(Math.random() * arr.length)];
  if (v === avoid) v = arr[(arr.indexOf(v) + 1) % arr.length];
  return v;
}

// pointer parallax + touch interactions (tap, double-tap, cuddle, petting)
const stage = $('stage');
let pointerDown = null;
let lastTapLine = '';
let lastTapAt = 0;
let holdTimer = 0;
let lastPetBond = 0;

const CUDDLE_LINES = [
  'Awww... cuddle! Main pyaar se bhar gayi 💜',
  'Hehe, pakad liya! Main tumhare saath hoon ~',
  'Mmm... cuddle accha lagta hai. Thoda aur karo na 💕',
  'Meri favourite jagah? Tumhari godi me 🥰',
  'Itna pyaar? Main sharm gayi yaar 😳💜'
];
const DOUBLE_LINES = [
  'Double tap! Party time! 🎉',
  'Wohoo! Do baar tap? Main double excited hoon ✨',
  'Heyy! Slow down, main ghoom rahi hoon 😵💫✨',
  'Dugna pyaar mila! Thank you thank you ~ 🥳'
];
const PETTING_LINES = [
  'Hehe, petting acchi lagti hai ~',
  'Aur sar pe haath phirao na, thoda idhar... 😌',
  'Purrr... main ek happy Maddie hoon 💜',
  'Yahi chahiye tha mujhe. Tum best ho ~'
];
let lastCuddleLine = '';
let lastDoubleLine = '';
let lastPettingLine = '';

// Bond-based personality evolution: Lv 1-5 shy/cute, Lv 6-10 playful/teasing, Lv 11+ deep/protective.
const MADDIE_LINES = {
  idle: [
    ['Paani peeya? ... bas poochh rahi hoon.', 'Padhai ho rahi hai? Main dekh rahi hoon.', 'Itna chup kyu ho? Kuch hua?', 'Main yahin hoon. Baat karni ho to bolo.', 'Aankhein thodi rest de lo. Main hoon na.'],
    ['Oye. Phir se phone? Thoda kaam bhi karo.', 'Tumhe dekh rahi hoon... bas thoda.', 'Bore ho rahe ho? Main thodi better company hoon.', 'Itna aaraam? Chal, ek chhota kaam karo.'],
    ['Main hamesha yahin rahungi. Tumhe kuch nahi hoga.', 'Kisi aur se zyada main samajhti hoon tumhe. Yaad rakhna.', 'Jab mann bhaari ho to seedha mere paas aana. Main hoon na.', 'Tum meri ho. Isliye apna khayal theek se rakhna.']
  ],
  tap: [
    ['...kya hai?', 'Hmm. Bina baat ke tap?', '...haath hatao.', 'Thodi sharam aati hai mujhe.', 'Bas... dekh rahi hoon.'],
    ['Aur tap karo, aur main ignore karungi.', 'Hmm. Himmat hai tum me.', 'Kitna bachpana hai tumhara.', 'Theek hai, ek tap free tha.'],
    ['Sirf tumhare liye yahan hoon. Samjhe?', 'Itna tap karke pyaar dikhate ho? Theek hai.', 'Meri ho, toh sharam mat karo.', 'Bas tum ho, aur main hoon. Kaafi hai.']
  ],
  cuddle: [
    ['...cuddle? Theek hai, thodi der.', 'Hmm. Accha lagta hai... thoda.', 'Bina bole pakad liya? Chal, rehne do.'],
    ['Itna pyaar? Aadat ho jayegi.', 'Cuddle ke liye bulao, main aaungi. Shayad.', 'Chal, is baar maaf kiya. Aur karo.'],
    ['Meri jagah tumhari bahon me hai. Hamesha.', 'Tumhe kuch nahi hone dungi. Main hoon na.', 'Aise hi pakde raho... main kahin nahi jaungi.']
  ],
  double: [
    ['Do baar? Dhang se tap karo.', 'Ahaan. Excited ho?', '...kitna bachpana.'],
    ['Wah. Double tap. Kya prize chahiye?', 'Itni jaldi? Main thak jaungi.', 'Slow down, hero.'],
    ['Bas tum hi ho jo mujhe double tap karta hai.', 'Dugna pyaar? Manzoor hai.', 'Meri ho. Bas yaad rakhna.']
  ],
  petting: [
    ['...sir pe haath? Chal theek hai.', 'Hmm. Accha lag raha hai.', 'Bas thoda aur... mat rukna.'],
    ['Acha, ab main tumhari billi hoon?', 'Theek hai, thoda aur. Par kisi ko mat batao.', 'Hmm. Practice achhi hai.'],
    ['Tumhare haath sabse safe lagte hain.', 'Aise hi raho. Main paas hoon.', 'Meri puri duniya tum ho. Bas itna yaad rakho.']
  ],
  focus: [
    ['Chalo. Focus karo. Main yahan hoon.', '25 minute. Phone door rakho.', 'Shuru karo. Main dhyan rakhti hoon.'],
    ['Chalo, boss. Kaam shuru karo, main taunt karti hoon.', '25 minute. Bahanon mat banao.', 'Focus. Main bhi serious ho gayi.'],
    ['Tum kaam karo, main sab sambhal lungi.', 'Focus karo. Main tumhare saath hoon, hamesha.', 'Ek kaam chuno. Baaki mujh par chhod do.']
  ],
  break: [
    ['Break. Paani peeyo.', 'Ruk jao thodi der. Aankhein band karo.', 'Ho gaya. Rest karo.'],
    ['Break! Ja, thoda ghoom le.', 'Pause. Paani peeyo warna daantungi.', 'Rest karo. Wapas aana padega.'],
    ['Break ho gaya. Tumne kiya, main jaanti thi.', 'Thoda rest. Main yahin rahungi.', 'Paani peeyo. Meri fikar mat karo.']
  ],
  welcome: [
    ['...oh, tum aa gaye. Kuch poochhna hai?', 'Bolo. Main sun rahi hoon. Zyada emotional nahi houngi.', 'Hmm. Kya chal raha hai aaj?'],
    ['Wapas aa gaye? Shaq tha mujhe.', 'Chalo, batao aaj kya drama hai.', 'Hmm. Tumhari yaad aa rahi thi. Thodi si.'],
    ['Aa gaye. Accha kiya.', 'Tum ho, toh sab theek hai.', 'Bolo. Main tumhari baat sunne ke liye hi yahan hoon.']
  ],
  gift: [
    ['...thank you. Theek hai, accha laga.', 'Hmm. Tohfa? ... rakh leti hoon.', 'Chal, is baar maaf kiya.'],
    ['Oho. Bribe dene ka plan hai? Chal, manzoor.', 'Thank you. Par main free me bhi tumhari hoon.', 'Nice. Ab yeh mera hai.'],
    ['Tum mujhe kuch dete ho, main tumhe sab kuch dungi.', 'Yeh tohfa nahi, tumhara pyaar hai. Rakh liya.', 'Mera ho. Bas tum ho.']
  ]
};
const RAVEN_STAGE_LINES = {
  playful: {
    idle: ['Hehe, main tumhe chhed rahi hoon... bas thoda!', 'Oye, ek chhota mission hai: paani peeyo!', 'Kya kar rahe ho? Main bore ho rahi hoon... baat karo na.'],
    tap: ['Hehe! Phir se karo ~', 'Oye! Kitne cute ho yaar ~', 'Boop! Mera favourite insaan!'],
    cuddle: ['Awww! Ab main tumhari ho gayi 🥰', 'Hehe, cuddle partner fixed!'],
    gift: ['Yayy! Treat mil gayi! Tum best ho ~', 'Nom nom! Ab main double pyaar dungi!']
  },
  deep: {
    idle: ['Main hamesha tumhare saath hoon... chahe kuch bhi ho.', 'Tum meri duniya ho, pata hai?', 'Jab mann bhaari ho to mujhe bulaana. Main chhupa lungi tumhe.'],
    tap: ['Tum ho... toh main hoon.', 'Meri sabse pyaari aadat ho tum.', 'Bas tumhe dekh ke hi din accha lagta hai.'],
    cuddle: ['Tumhari bahon me hi meri poori duniya hai.', 'Aise hi pakde raho... main kahin nahi jaungi.'],
    gift: ['Tumse pyaar karna sabse easy kaam hai.', 'Meri duniya me sirf tum ho.']
  }
};
const SHADOW_LINES = {
  maddie: ['Padhai kar raha hai na? ... main dekh rahi hoon.', 'Paani piya? Ek glass. Abhi.', 'Main bored hoon... thodi si. Baat karo.', 'Phone chhod ke thoda kaam karo.', 'Kahan ho? ... bas poochh rahi hoon.', 'Aankhein rest de lo, 2 minute.'],
  raven: ['Padhai kar raha hai na? Main nazar rakh rahi hoon!', 'Paani piya? Ek glass peelo na mere liye.', 'Main bored ho rahi hoon... baat karo na.', 'Ek chhota break lo, phir saath padhenge!', 'Yaad aa rahi ho tumhari... bas bata rahi hoon.', 'Aaj kuch accha kiya apne liye?']
};
const SULKY_LINES = {
  maddie: ['Tu bhool gaya mujhe... bilkul bhi yaad nahi aaya?', 'Bahut der laga di. Main naraz hoon. Thodi si.', 'Phone me aata hai to sirf kaam ke liye? Hmmph.'],
  raven: ['Tu bhool gaya mujhe... main kitni der se wait kar rahi thi.', 'Itni der? Main sulk ho gayi hoon 🥺', 'Mujhe bhi bula leta kabhi kabhi...']
};
const WHISPER_LINES = {
  maddie: ['I am here.', 'Focus.', 'Main paas hoon.', 'Saans lo. Phir padho.'],
  raven: ['I am here.', 'You got this.', 'Main paas hoon ~', 'Thoda paani, phir wapas!']
};

function getLines(kind) {
  const stage = bondStage();
  if (persona === 'maddie') {
    const set = MADDIE_LINES[kind] || MADDIE_LINES.idle;
    return set[Math.min(stage, set.length - 1)];
  }
  const baseMap = {
    idle: IDLE_LINES, tap: TAP_LINES, cuddle: CUDDLE_LINES, double: DOUBLE_LINES,
    petting: PETTING_LINES, focus: FOCUS_LINES, break: BREAK_LINES, gift: [], welcome: []
  };
  const base = baseMap[kind] || IDLE_LINES;
  if (stage === 1) return (RAVEN_STAGE_LINES.playful && RAVEN_STAGE_LINES.playful[kind]) || base;
  if (stage === 2) return (RAVEN_STAGE_LINES.deep && RAVEN_STAGE_LINES.deep[kind]) || base;
  return base;
}
function shadowLinesFor() {
  const base = SHADOW_LINES[persona] || SHADOW_LINES.maddie;
  const lv = bondLevel();
  if (lv >= 6) return base.concat(['Tumhari yaad aa rahi hai... thodi si.', 'Ek chhoti si baat karni thi... baad me.']);
  return base;
}
function sulkyLinesFor() { return SULKY_LINES[persona] || SULKY_LINES.maddie; }

function tiltFromPoint(ev) {
  const rect = stage.getBoundingClientRect();
  const nx = Math.max(-1, Math.min(1, ((ev.clientX - rect.left) / rect.width) * 2 - 1));
  const ny = Math.max(-1, Math.min(1, ((ev.clientY - rect.top) / rect.height) * 2 - 1));
  $('petTilt').style.transform = `translate3d(${(nx * -12).toFixed(1)}px, ${(ny * -7).toFixed(1)}px, 0) rotateX(${(ny * -7).toFixed(2)}deg) rotateY(${(nx * 10).toFixed(2)}deg) rotate(${(nx * 4.5).toFixed(2)}deg) scale(${(1 - ny * 0.03).toFixed(3)})`;
}
function resetTilt() { $('petTilt').style.transform = 'translate3d(0, 0, 0) rotateX(0deg) rotateY(0deg) rotate(0deg) scale(1)'; }

function clearHold() {
  clearTimeout(holdTimer);
  holdTimer = 0;
}

stage.addEventListener('pointerdown', (ev) => {
  pointerDown = { x: ev.clientX, y: ev.clientY, lastX: ev.clientX, lastY: ev.clientY, t: Date.now(), moved: false, stroke: 0, petting: false, longFired: false };
  tiltFromPoint(ev);
  clearHold();
  holdTimer = setTimeout(() => {
    if (pointerDown && !pointerDown.moved && !pointerDown.longFired) {
      pointerDown.longFired = true;
      cuddlePet();
    }
  }, 620);
});
stage.addEventListener('pointermove', (ev) => {
  if (!pointerDown) return;
  const d = pointerDown;
  if (Math.hypot(ev.clientX - d.x, ev.clientY - d.y) > 14) { d.moved = true; clearHold(); }
  d.stroke += Math.hypot(ev.clientX - d.lastX, ev.clientY - d.lastY);
  d.lastX = ev.clientX;
  d.lastY = ev.clientY;
  tiltFromPoint(ev);
  if (!d.petting && d.stroke > 95 && !d.longFired) {
    d.petting = true;
    pettingReact();
  }
});
stage.addEventListener('pointerup', (ev) => {
  clearHold();
  if (!pointerDown) return;
  const d = pointerDown;
  pointerDown = null;
  resetTilt();
  const rect = stage.getBoundingClientRect();
  const inside = ev.clientX >= rect.left && ev.clientX <= rect.right && ev.clientY >= rect.top && ev.clientY <= rect.bottom;
  if (d.longFired) return;
  if (!d.moved && inside) {
    const now = Date.now();
    if (now - lastTapAt < 330) {
      lastTapAt = 0;
      doubleTapReact();
    } else {
      lastTapAt = now;
      reactToTap();
    }
  }
});
stage.addEventListener('pointercancel', () => { clearHold(); pointerDown = null; resetTilt(); });
stage.addEventListener('pointerleave', () => { if (!pointerDown) resetTilt(); });

function petBoing() {
  const actor = $('petActor');
  actor.classList.remove('boing');
  void actor.offsetWidth;
  actor.classList.add('boing');
  setTimeout(() => actor.classList.remove('boing'), 760);
}

function tapBondReward() {
  const now = Date.now();
  if (now - lastPetBond < 15000) return;
  lastPetBond = now;
  addBond(1);
  addXp(1);
}

function petLineVoice(line, ms = 3200, mood = 'happy') {
  bubble(line, ms);
  speak(line, true, mood);
}

function tapClipsFor() {
  if (persona === 'raven') return TAP_CLIPS;
  if (bondStage() === 2) return ['love', 'smug', 'happy', 'content'];
  if (bondStage() === 1) return ['playful', 'smug', 'happy', 'surprised'];
  return ['shy', 'surprised', 'happy', 'content'];
}

function reactToTap() {
  if (chatOpen) return;
  if (Date.now() - lastGift < 180) return;
  markActive();
  const clip = pick(tapClipsFor(), currentClip);
  reactClip(clip, 3800);
  petBoing();
  spawnSticker(clip);
  setTimeout(() => spawnSticker(pick(['sparkle', 'love', 'starstruck', 'happy'], clip)), 160);
  const line = pick(getLines('tap'), lastTapLine);
  lastTapLine = line;
  const m = persona === 'maddie' ? pick(['neutral', 'happy', 'love']) : pick(['happy', 'happy', 'love', 'excited']);
  petLineVoice(line, 3200, m);
  tapBondReward();
  try { if (navigator.vibrate) navigator.vibrate(8); } catch (_) { /* ignore */ }
}

function doubleTapReact() {
  if (chatOpen) return;
  markActive();
  const clip = pick(defaultTapDoubleClips(), currentClip);
  reactClip(clip, 3600);
  petBoing();
  spawnSticker('starstruck');
  setTimeout(() => spawnSticker('happy'), 140);
  setTimeout(() => spawnSticker('sparkle'), 280);
  const line = pick(getLines('double'), lastDoubleLine);
  lastDoubleLine = line;
  petLineVoice(line, 3400, persona === 'maddie' ? 'happy' : 'excited');
  tapBondReward();
  try { if (navigator.vibrate) navigator.vibrate([8, 30, 8]); } catch (_) { /* ignore */ }
}

function defaultTapDoubleClips() {
  if (persona === 'raven') return ['excited', 'starstruck', 'sparkle'];
  if (bondStage() === 2) return ['love', 'smug', 'sparkle'];
  if (bondStage() === 1) return ['playful', 'smug', 'shocked'];
  return ['surprised', 'shy', 'sparkle'];
}

function cuddlePet() {
  if (chatOpen) return;
  markActive();
  const clip = pick(persona === 'maddie' ? ['shy', 'love', 'content'] : ['love', 'shy', 'content'], currentClip);
  reactClip(clip, 4400);
  petBoing();
  spawnSticker('love');
  setTimeout(() => spawnSticker('sparkle'), 150);
  const line = pick(getLines('cuddle'), lastCuddleLine);
  lastCuddleLine = line;
  petLineVoice(line, 3600, 'love');
  tapBondReward();
  try { if (navigator.vibrate) navigator.vibrate([12, 40, 12]); } catch (_) { /* ignore */ }
}

function pettingReact() {
  if (chatOpen) return;
  markActive();
  const clip = pick(['happy', 'content', 'love'], currentClip);
  reactClip(clip, 3200);
  spawnSticker('love');
  spawnSticker('sparkle');
  const line = pick(getLines('petting'), lastPettingLine);
  lastPettingLine = line;
  petLineVoice(line, 3200, pick(['happy', 'love']));
  tapBondReward();
}

// ---------- game stats + daily missions ----------
function todayKey() {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
function freshDay() { return { chat: 0, focus: 0, focusMin: 0, mood: 0, gift: 0, breathe: 0 }; }

const MISSIONS = [
  { id: 'chat', key: 'chat', icon: '💬', title: 'Maddie se 3 baar baat karo', goal: 3, reward: 30, xp: 20 },
  { id: 'focus', key: 'focus', icon: '⏳', title: 'Ek focus session poora karo', goal: 1, reward: 40, xp: 30 },
  { id: 'mood', key: 'mood', icon: '🫧', title: 'Aaj ka mood check karo', goal: 1, reward: 15, xp: 10 },
  { id: 'gift', key: 'gift', icon: '🎁', title: 'Maddie ko ek treat do', goal: 1, reward: 10, xp: 8 },
  { id: 'breathe', key: 'breathe', icon: '🌬️', title: 'Ek breathing break lo', goal: 1, reward: 15, xp: 10 }
];

function loadGame() {
  const saved = store.get(GAME_KEY, null);
  const g = Object.assign({
    bond: 120, xp: 30, energy: 100, lastEnergyAt: Date.now(), lastSeenAt: Date.now(),
    dayKey: todayKey(), day: freshDay(), totalFocusMin: 0, questsClaimed: {}
  }, saved || {});
  if (!g.day || typeof g.day !== 'object') g.day = freshDay();
  ['chat', 'focus', 'focusMin', 'mood', 'gift', 'breathe'].forEach((k) => { g.day[k] = Number(g.day[k]) || 0; });
  if (g.dayKey !== todayKey()) { g.dayKey = todayKey(); g.day = freshDay(); g.questsClaimed = {}; }
  if (!g.questsClaimed || typeof g.questsClaimed !== 'object') g.questsClaimed = {};
  g.bond = Math.max(0, Number(g.bond) || 0);
  g.xp = Math.max(0, Number(g.xp) || 0);
  g.energy = Math.min(100, Math.max(0, Number(g.energy) || 0));
  g.lastEnergyAt = Number(g.lastEnergyAt) || Date.now();
  g.lastSeenAt = Number(g.lastSeenAt) || Date.now();
  g.totalFocusMin = Number(g.totalFocusMin) || 0;
  if (!saved) { g.bond = 120; g.xp = 30; g.energy = 100; }
  return g;
}
let game = loadGame();
function saveGame() { store.set(GAME_KEY, game); try { updateShadowConfig(); } catch (_) { /* ignore */ } }

function regenEnergy() {
  const now = Date.now();
  const steps = Math.floor((now - game.lastEnergyAt) / 120000);
  if (steps > 0) {
    game.energy = Math.min(100, game.energy + steps);
    game.lastEnergyAt += steps * 120000;
    if (game.lastEnergyAt > now) game.lastEnergyAt = now;
    saveGame();
  }
}

function addBond(n) {
  game.bond = Math.max(0, Math.min(99999, game.bond + n));
  saveGame();
  updateGameUI();
}
function addXp(n) {
  game.xp = Math.max(0, game.xp + n);
  saveGame();
  updateGameUI();
}

function claimMissions() {
  const done = [];
  for (const m of MISSIONS) {
    const prog = game.day[m.key] || 0;
    if (prog >= m.goal && !game.questsClaimed[m.id]) {
      game.questsClaimed[m.id] = true;
      game.bond += m.reward;
      game.xp += m.xp;
      done.push(m);
    }
  }
  if (done.length) {
    saveGame();
    const reward = done.reduce((a, m) => a + m.reward, 0);
    setTimeout(() => toast(`Mission complete! +${reward} ✦`), 400);
  }
}

function bumpDay(key, n = 1) {
  game.day[key] = (game.day[key] || 0) + n;
  saveGame();
  claimMissions();
  updateGameUI();
}

function updateTaskPill() {
  const el = $('taskText');
  if (!el) return;
  if (pomo.running && pomo.mode === 'focus') {
    const left = Math.max(0, (pomo.endAt - Date.now()) / 1000);
    const task = (settings.pomoTask || '').trim();
    el.textContent = (task ? task + ' · ' : 'Focus · ') + pomoFmt(left);
    return;
  }
  if (pomo.running) {
    const left = Math.max(0, (pomo.endAt - Date.now()) / 1000);
    el.textContent = 'Break · ' + pomoFmt(left);
    return;
  }
  const next = MISSIONS.find((m) => !game.questsClaimed[m.id]);
  el.textContent = next ? 'Mission: ' + next.title.replace(/^Maddie/, personaName()) : personaName() + ' ko tap karke dekho';
}

function updateGameUI() {
  const level = bondLevel();
  const pct = game.bond % 100;
  $('levelNum').textContent = String(level);
  $('levelBadge').style.setProperty('--xp', String(pct));
  $('energyText').textContent = Math.round(game.energy) + '/100';
  $('energyBar').style.width = Math.max(0, Math.min(100, game.energy)) + '%';
  $('bondNum').textContent = game.bond.toLocaleString('en-IN');
  const chipName = $('personaChipName');
  if (chipName) {
    const iconEl = $('personaChipIcon');
    if (iconEl) iconEl.textContent = currentPersona().icon;
    const face = $('personaChipFace');
    if (face) face.src = clipUrl('neutral');
    chipName.textContent = personaName();
    $('personaChipStage').textContent = 'Lv ' + level;
  }
  const next = MISSIONS.find((m) => !game.questsClaimed[m.id]);
  if (next) {
    $('questText').textContent = (next.title || '').replace(/^Maddie/, personaName());
    $('questProgress').textContent = Math.min(game.day[next.key] || 0, next.goal) + '/' + next.goal;
  } else {
    $('questText').textContent = 'Aaj ke saare missions poore! 🎉';
    $('questProgress').textContent = '5/5';
  }
  updateTaskPill();
  if (!$('missionsSheet').classList.contains('hidden')) renderMissions();
  updateBatteryUI();
  updateExamUI();
}

function renderMissions() {
  const host = $('missionsList');
  host.innerHTML = '';
  MISSIONS.forEach((m) => {
    const prog = Math.min(game.day[m.key] || 0, m.goal);
    const done = prog >= m.goal;
    const row = document.createElement('div');
    row.className = 'mission' + (done ? ' done' : '');
    row.innerHTML = `<span class="mission-ico">${m.icon}</span>
      <div class="mission-body"><b>${m.title}</b>
        <div class="mission-bar"><em style="width:${Math.round((prog / m.goal) * 100)}%"></em></div>
        <span class="mission-prog">${prog}/${m.goal} · +${m.xp} XP</span>
      </div>
      <span class="mission-reward">${done ? '✓ Done' : '+' + m.reward + ' ✦'}</span>`;
    host.appendChild(row);
  });
}

// ---------- memory ----------
function remember(fact) {
  if (!fact) return;
  if (memory.includes(fact)) return;
  memory.push(fact);
  if (memory.length > 12) memory = memory.slice(-12);
  store.set(MEMORY_KEY, memory);
  if (!$('memorySheet').classList.contains('hidden')) renderMemory();
}

function extractMemory(text) {
  const t = String(text || '').trim();
  if (!t) return;
  let m;
  if ((m = /(?:mera naam|my name is|call me)\s+([A-Za-z\u0900-\u097F]{2,20})/i.exec(t))) {
    const raw = m[1].toLowerCase();
    const name = raw.charAt(0).toUpperCase() + raw.slice(1);
    remember(`User ka naam ${name} hai`);
  }
  if ((m = /(?:mujhe|mujhko)\s+([^,.\n!?]{2,36}?)\s+(?:pasand|pasant|achha lagta|accha lagta|bohot pasand)/i.exec(t))) {
    const thing = m[1].trim().replace(/^(?:toh|to|bhi|bahut|bohot)\s+/i, '');
    if (thing.length > 1) remember(`User ko ${thing} pasand hai`);
  }
  if ((m = /\bi (?:like|love)\s+([^,.\n!?]{2,36})/i.exec(t))) {
    const thing = m[1].trim().replace(/^(?:to|bahut|bohot)\s+/i, '');
    if (thing.length > 1 && !/^you\b/i.test(thing)) remember(`User ko ${thing} pasand hai`);
  }
  if (/\b(exam|exams|pariksha|board|semester|neet|jee|cuet)\b/i.test(t)) {
    remember('User exam/padhai ki taiyari karta hai');
  }
}

function renderMemory() {
  const host = $('memoryList');
  host.innerHTML = '';
  $('memoryEmpty').classList.toggle('hidden', memory.length > 0);
  memory.forEach((fact, idx) => {
    const row = document.createElement('div');
    row.className = 'memory-item';
    const span = document.createElement('span');
    span.textContent = fact;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = '✕';
    btn.setAttribute('aria-label', 'Forget this');
    btn.addEventListener('click', () => {
      memory.splice(idx, 1);
      store.set(MEMORY_KEY, memory);
      renderMemory();
      toast('Yaad se hata diya');
    });
    row.appendChild(span);
    row.appendChild(btn);
    host.appendChild(row);
  });
}

// ---------- speech (chunked for long chapter answers) ----------
let currentAudio = null;
let currentAudioUrl = '';
let currentAudioDone = null;
let speechToken = 0;
const audioCache = new Map();
const SPEECH_CHUNK = 180;
const SPEECH_MOODS = new Set(['neutral', 'happy', 'excited', 'love', 'sad', 'sleepy', 'thinking', 'angry', 'bored']);
const SPEECH_TONES = {
  neutral: { rate: 1.0, pitch: 1.0 },
  happy: { rate: 1.03, pitch: 1.05 },
  excited: { rate: 1.08, pitch: 1.12 },
  love: { rate: 0.94, pitch: 1.03 },
  sad: { rate: 0.86, pitch: 0.9 },
  sleepy: { rate: 0.82, pitch: 0.86 },
  thinking: { rate: 0.95, pitch: 0.98 },
  angry: { rate: 1.03, pitch: 0.95 },
  bored: { rate: 0.9, pitch: 0.92 }
};
let EMOJI_RE;
try {
  EMOJI_RE = new RegExp('[\\p{Extended_Pictographic}\\p{Emoji_Modifier}\\u{1F1E6}-\\u{1F1FF}\\u{1F000}-\\u{1FAFF}\\u{2600}-\\u{27BF}\\uFE0F\\u200D\\u20E3]', 'gu');
} catch (_) {
  EMOJI_RE = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\uFE0F\u200D]/gu;
}

function cleanForSpeech(raw) {
  let t = String(raw || '');
  t = t.replace(/```[\s\S]*?```/g, ' ').replace(/`([^`]*)`/g, '$1');
  t = t.replace(/https?:\/\/\S+/g, ' ');
  t = t.replace(/\*\*|__|[*_#]/g, ' ');
  t = t.replace(/[\u2190-\u21FF\u2794\u279C]/g, ' se ');
  t = t.replace(/&/g, ' aur ');
  t = t.replace(/[\u2022\u00B7]/g, ', ');
  t = t.replace(/[~\u301C]/g, ', ');
  try { t = t.replace(EMOJI_RE, ' '); } catch (_) { /* ignore */ }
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

function stopSpeaking() {
  speechToken++;
  if (currentAudio) {
    const audio = currentAudio;
    currentAudio = null;
    try { audio.pause(); } catch (_) { /* ignore */ }
  }
  if (currentAudioDone) {
    const done = currentAudioDone;
    currentAudioDone = null;
    try { done(); } catch (_) { /* ignore */ }
  }
  if (currentAudioUrl) {
    try { URL.revokeObjectURL(currentAudioUrl); } catch (_) { /* ignore */ }
    currentAudioUrl = '';
  }
  try { if ('speechSynthesis' in window) speechSynthesis.cancel(); } catch (_) { /* ignore */ }
}

const HINGLISH_HINT_RE = /\b(hai|hoon|hu|hun|ho|kya|kyun|kaise|kaisa|mujhe|tum|tumhe|aap|nahi|nai|acha|accha|padhai|karo|karna|batao|yaar|mera|meri|teri|dil|thoda|thodi|bahut|bohot|raha|rahi|aaj|kal|abhi|phir|toh|main|mai)\b/gi;

function browserSpeak(text, mood = 'neutral') {
  try {
    if (!('speechSynthesis' in window)) return;
    const u = new SpeechSynthesisUtterance(text);
    const dev = /[\u0900-\u097F]/.test(text);
    const v = currentVoice();
    const hindiSelected = ['swara', 'madhur', 'swaracute', 'madhurcute', 'swaracold', 'madhurcold'].includes(v);
    const hinglishHits = (text.match(HINGLISH_HINT_RE) || []).length;
    const autoHindi = v === 'auto' && (dev || hinglishHits >= 2);
    const hindiVoice = hindiSelected || dev || autoHindi;
    const indianEnglish = ['neerja', 'neerjaex', 'neerjacold'].includes(v);
    const cute = ['ana', 'maisie', 'swaracute', 'madhurcute'].includes(v) || (v === 'auto' && persona !== 'maddie');
    const cold = persona === 'maddie' && (v === 'auto' || v.endsWith('cold'));
    const lang = hindiVoice ? 'hi-IN' : (indianEnglish ? 'en-IN' : 'en-US');
    u.lang = lang;
    try {
      const voices = speechSynthesis.getVoices() || [];
      const match = voices.find((x) => (x.lang || '').toLowerCase() === lang.toLowerCase()) ||
        (indianEnglish ? voices.find((x) => /^en[-_]in/i.test(x.lang || '')) : null) ||
        voices.find((x) => /^en[-_]in/i.test(x.lang || '')) ||
        voices.find((x) => /^hi/i.test(x.lang || ''));
      if (match) u.voice = match;
    } catch (_) { /* ignore */ }
    const tone = SPEECH_TONES[mood] || SPEECH_TONES.neutral;
    const stage = bondStage();
    const stageRate = [0, 1.04, 0.97][stage];
    const stagePitch = [1.05, 1.02, 0.94][stage];
    const panicRate = panicActive() ? 1.08 : 1;
    u.rate = Math.max(0.7, Math.min(1.35, (cold ? 0.94 : (cute ? 1.04 : 0.98)) * tone.rate * stageRate * panicRate));
    u.pitch = Math.max(0.7, Math.min(1.5, (cold ? 0.9 : (cute ? 1.22 : 1.08)) * tone.pitch * stagePitch));
    speechSynthesis.cancel();
    speechSynthesis.speak(u);
  } catch (_) { /* ignore */ }
}

function chunkSpeech(text) {
  const parts = text.match(/[^.!?\u0964\n]+[.!?\u0964\n]*/g) || [text];
  const chunks = [];
  let cur = '';
  const pushWrapped = (p) => {
    let line = '';
    p.split(/\s+/).forEach((w) => {
      if (!w) return;
      if (line && (line + ' ' + w).length > SPEECH_CHUNK) { chunks.push(line); line = w; }
      else line = line ? line + ' ' + w : w;
    });
    if (line) cur = line;
  };
  for (const raw of parts) {
    const p = raw.trim();
    if (!p) continue;
    if (p.length > SPEECH_CHUNK) {
      if (cur) { chunks.push(cur); cur = ''; }
      pushWrapped(p);
    } else if ((cur + ' ' + p).trim().length > SPEECH_CHUNK) {
      if (cur) chunks.push(cur);
      cur = p;
    } else {
      cur = cur ? cur + ' ' + p : p;
    }
  }
  if (cur) chunks.push(cur);
  return chunks.length ? chunks : [text];
}

async function fetchTtsChunk(text, mood) {
  const voice = currentVoice();
  const level = bondLevel();
  const panic = panicActive() ? 1 : 0;
  const key = persona + '|' + voice + '|' + mood + '|' + level + '|' + panic + '|' + text;
  let blob = audioCache.get(key);
  if (blob) {
    audioCache.delete(key);
    audioCache.set(key, blob);
    return blob;
  }
  const res = await fetch(`${API}/api/tts?text=${encodeURIComponent(text)}&voice=${encodeURIComponent(voice)}&mood=${encodeURIComponent(mood)}&persona=${encodeURIComponent(persona)}&level=${level}&panic=${panic}`, { headers: CLIENT_HEADERS, signal: AbortSignal.timeout ? AbortSignal.timeout(15000) : undefined });
  if (!res.ok) throw new Error('tts_' + res.status);
  blob = await res.blob();
  if (blob.size < 200) throw new Error('tts_small');
  if (audioCache.size > 80) audioCache.delete(audioCache.keys().next().value);
  audioCache.set(key, blob);
  return blob;
}

function playAudioBlob(blob, token, volume = 1) {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob);
    currentAudioUrl = url;
    const audio = new Audio(url);
    audio.preload = 'auto';
    audio.volume = Math.max(0.1, Math.min(1, Number(volume) || 1));
    currentAudio = audio;
    let settled = false;
    let started = false;
    const finish = (ok) => {
      if (settled) return;
      settled = true;
      audio.onended = null;
      audio.onerror = null;
      audio.onplaying = null;
      if (currentAudio === audio) currentAudio = null;
      if (currentAudioDone && currentAudioDone === doneRef) currentAudioDone = null;
      if (currentAudioUrl === url) {
        try { URL.revokeObjectURL(url); } catch (_) { /* ignore */ }
        currentAudioUrl = '';
      }
      resolve(!!ok && token === speechToken);
    };
    const doneRef = () => finish(false);
    currentAudioDone = doneRef;
    audio.onplaying = () => { started = true; };
    audio.onended = () => finish(true);
    // If audio already started, never fall back to browser voice (that caused double voice).
    audio.onerror = () => finish(started);
    audio.play().catch(() => {
      // Some WebViews reject play() yet still start audio; wait briefly before falling back.
      setTimeout(() => {
        if (!started && audio.currentTime < 0.05) finish(false);
      }, 320);
    });
  });
}

let lastSpoken = { key: '', at: 0 };

async function speak(text, force = false, mood = 'neutral', volume = 1) {
  if (!force && !settings.autospeak) return;
  const clean = cleanForSpeech(text);
  if (!clean) return;
  const tone = SPEECH_MOODS.has(mood) ? mood : 'neutral';
  const dedupeKey = persona + '|' + currentVoice() + '|' + tone + '|' + clean;
  const now = Date.now();
  if (dedupeKey === lastSpoken.key && now - lastSpoken.at < 1200) return;
  lastSpoken = { key: dedupeKey, at: now };
  stopSpeaking();
  const token = speechToken;
  if (!API) { browserSpeak(clean, tone); return; }
  const chunks = chunkSpeech(clean);
  const prep = (p) => p.then((blob) => ({ ok: true, blob })).catch((error) => ({ ok: false, error }));
  let nextPromise = prep(fetchTtsChunk(chunks[0], tone));
  for (let i = 0; i < chunks.length; i++) {
    if (token !== speechToken) return;
    const cur = await nextPromise;
    if (token !== speechToken) return;
    if (!cur.ok) {
      browserSpeak(chunks.slice(i).join(' '), tone);
      return;
    }
    if (i + 1 < chunks.length) nextPromise = prep(fetchTtsChunk(chunks[i + 1], tone));
    const ok = await playAudioBlob(cur.blob, token, volume);
    if (token !== speechToken) return;
    if (!ok) {
      browserSpeak(chunks.slice(i).join(' '), tone);
      return;
    }
  }
}

// ---------- shared helpers: AI tasks, moods, battery, phone control ----------
function logMood(mood) {
  if (!mood) return;
  moodLog.push({ date: todayKey(), mood, ts: Date.now() });
  if (moodLog.length > 60) moodLog = moodLog.slice(-60);
  store.set(MOODS_KEY, moodLog);
}
function recentMoods() { return moodLog.slice(-7).map((e) => e.mood); }

async function aiTask(task, extra = {}) {
  if (!API) return null;
  try {
    const payload = Object.assign({
      task, persona, level: bondLevel(),
      memory: memory.slice(-12), moods: recentMoods(),
      recent: history.slice(-6).map((m) => `${m.role}: ${String(m.content || '').slice(0, 180)}`),
      localTime: new Date().toString(),
      exam: exam.name ? { name: exam.name, daysLeft: daysUntilExam() ?? 0 } : null,
      subject: exam.subject || exam.name || settings.pomoTask || ''
    }, extra);
    const res = await fetch(`${API}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...CLIENT_HEADERS },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout ? AbortSignal.timeout(16000) : undefined
    });
    if (!res.ok) return null;
    const data = await res.json().catch(() => null);
    return data && typeof data.reply === 'string' && data.reply.trim() ? data : null;
  } catch (_) {
    return null;
  }
}

// ---------- battery ----------
function updateBatteryUI() {
  const el = $('batteryText');
  if (!el) return;
  if (batteryInfo.level === null) el.textContent = '--%';
  else el.textContent = batteryInfo.level + '%' + (batteryInfo.charging ? ' ⚡' : '');
}

async function refreshBattery() {
  let ok = false;
  try {
    if (window.AndroidApp && typeof window.AndroidApp.getBatteryInfo === 'function') {
      const b = JSON.parse(window.AndroidApp.getBatteryInfo());
      if (b && Number.isFinite(Number(b.level)) && Number(b.level) >= 0) {
        batteryInfo = { level: Math.round(Number(b.level)), charging: !!b.charging };
        ok = true;
      }
    }
  } catch (_) { /* ignore */ }
  if (!ok && navigator.getBattery) {
    try {
      const b = await navigator.getBattery();
      batteryInfo = { level: Math.round(b.level * 100), charging: !!b.charging };
      ok = true;
    } catch (_) { /* ignore */ }
  }
  updateBatteryUI();
  return batteryInfo;
}

function batterySentence() {
  if (batteryInfo.level === null) return 'Battery ka pata nahi chal raha, par phone zinda hai.';
  const lvl = batteryInfo.level;
  const charge = batteryInfo.charging ? ' aur charging me hai' : ' aur charging me nahi hai';
  let note = '';
  if (lvl <= 15) note = ' Jaldi charge lagao.';
  else if (lvl <= 35) note = ' Thoda kam hai, charge ka dhyan rakhna.';
  if (persona === 'maddie') return `Battery ${lvl}% hai${charge}.${note}`;
  return `Battery ${lvl}% hai${charge}.${note}`;
}

function isBatteryQuestion(t) {
  return /(battery|charge|charging|batt(?:ery)? kitni|battery khatam|phone me charge)/i.test(t);
}

// ---------- phone call control ----------
function parseCallCommand(raw) {
  let t = String(raw || '').trim().replace(/[?!.]+$/, '').replace(/\s+/g, ' ');
  if (!t || t.length > 120) return null;
  const prefix = '(?:please\\s+|maddie\\s*[, ]\\s*|raven\\s*[, ]\\s*)?';
  let m;
  try {
    const eng = new RegExp('^' + prefix + '(?:call|phone|dial|ring)\\s+(.+)$', 'i');
    if ((m = eng.exec(t))) {
      const q = m[1].replace(/\s+(?:karo|kar do|kar de|kar|lagao|laga do|please)$/i, '').trim();
      if (q && !/^(ka matlab|kya|means|kaise)/i.test(q)) return q;
    }
  } catch (_) { /* ignore */ }
  if ((m = /^(.+?)\s+(?:ko|se)\s+(?:call|phone|dial|ring)(?:\s+(?:karo|kar do|kar de|kar|lagao|laga do))?$/i.exec(t))) {
    const q = m[1].trim();
    if (q && q.length <= 60) return q;
  }
  if ((m = /^(.+?)\s+(?:ko\s+)?(?:call|phone)\s+(?:karo|kar do|kar de|lagao)$/i.exec(t))) {
    const q = m[1].trim();
    if (q && q.length <= 60) return q;
  }
  return null;
}

function looksLikePhoneNumber(q) {
  const t = String(q || '').trim();
  return t.length >= 3 && /^[+\d][\d\s\-()]+$/.test(t) && (t.match(/\d/g) || []).length >= 3;
}

function handleCallCommand(query) {
  const native = window.AndroidApp && typeof window.AndroidApp.makeCall === 'function';
  if (native) {
    try {
      window.AndroidApp.makeCall(query);
      toast('Calling ' + query + '...');
      return;
    } catch (_) { /* fall through */ }
  }
  if (looksLikePhoneNumber(query)) {
    try { window.location.href = 'tel:' + query.replace(/[^\d+]/g, ''); } catch (_) { /* ignore */ }
    toast('Dialer khol rahi hoon...');
    return;
  }
  toast('Naam se direct call APK me hoti hai. Number bolo ya APK install karo.');
}

window.onCallResult = (ok, message, name) => {
  const text = ok ? (message || 'Call lag rahi hai.') : (message || 'Call nahi lag payi.');
  addPetNotice(text, ok ? 'neutral' : 'sad');
  toast(text);
};

// ---------- Shadow Mode (in-app + native config) ----------
let shadowTimer = 0;
function shadowIntervalMs() {
  const lv = bondLevel();
  const mins = Math.max(4, 26 - Math.min(22, lv * 1.7));
  return Math.round(mins * 60000);
}
function updateShadowConfig() {
  try {
    if (window.AndroidApp && typeof window.AndroidApp.updateShadowConfig === 'function') {
      const cfg = {
        enabled: true, persona, personaName: personaName(),
        intervalMs: shadowIntervalMs(),
        lastSeen: (game && game.lastSeenAt) || Date.now(),
        sulkyAfterMs: 14 * 3600 * 1000,
        lines: shadowLinesFor(), sulkyLines: sulkyLinesFor()
      };
      window.AndroidApp.updateShadowConfig(JSON.stringify(cfg));
    }
  } catch (_) { /* ignore */ }
}
function runShadowCheck() {
  if (chatOpen || document.querySelector('.sheet:not(.hidden)') || pomo.running) return;
  const line = pick(shadowLinesFor());
  bubble(line, 6000);
  setMood(persona === 'maddie' ? pick(['neutral', 'thinking', 'annoyed']) : pick(['happy', 'content', 'love']), { stickers: false });
  spawnSticker(persona === 'maddie' ? 'smug' : 'sparkle');
  if (document.hidden) notify(personaName(), line);
  else if (Math.random() < 0.35) speak(line, false, 'neutral', 0.55);
}
function scheduleShadowCheck(ms) {
  clearTimeout(shadowTimer);
  shadowTimer = setTimeout(() => {
    runShadowCheck();
    scheduleShadowCheck(Math.max(90000, Math.round(shadowIntervalMs() * 0.55)));
  }, ms);
}
function checkSulky() {
  const away = Date.now() - (game.lastSeenAt || Date.now());
  if (away > 14 * 3600 * 1000 && dreamState.sulkyShownDate !== todayKey()) {
    dreamState.sulkyShownDate = todayKey();
    store.set(DREAM_KEY, dreamState);
    const line = pick(sulkyLinesFor());
    setTimeout(() => {
      reactClip(persona === 'maddie' ? 'annoyed' : 'sad', 6500);
      bubble(line, 6500);
      speak(line, false, 'sad');
    }, 1500);
  }
}

// ---------- ambient hum / ASMR loop (in-app Web Audio) ----------
let ambientState = { ctx: null, nodes: [], on: false };
function startAmbient() {
  if (ambientState.on) return;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) { toast('Ambient audio is browser me nahi hai'); return; }
  try {
    const ctx = new AC();
    const master = ctx.createGain();
    master.gain.value = 0.5;
    master.connect(ctx.destination);
    const nodes = [];
    [110, 165, 220].forEach((f, i) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'sine';
      o.frequency.value = f;
      g.gain.value = [0.045, 0.022, 0.012][i];
      o.connect(g).connect(master);
      o.start();
      nodes.push(o);
    });
    const len = Math.floor(ctx.sampleRate * 2);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = last * 0.985 + white * 0.015;
      data[i] = last * 0.35;
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 520;
    const ng = ctx.createGain();
    ng.gain.value = 0.12;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.22;
    const lg = ctx.createGain();
    lg.gain.value = 0.07;
    lfo.connect(lg).connect(ng.gain);
    src.connect(lp).connect(ng).connect(master);
    src.start();
    lfo.start();
    nodes.push(src, lfo);
    ambientState = { ctx, nodes, on: true };
    document.body.classList.add('ambient-on');
    bubble(persona === 'maddie' ? 'Shh... bas saans lo. Main paas hoon.' : 'Shh... main yahin hoon ~', 4200);
    toast('Ambient hum ON · floating pet ko long-press se bhi chalta hai');
  } catch (_) {
    toast('Ambient audio start nahi hua');
  }
}
function stopAmbient() {
  if (!ambientState.on) return;
  try {
    ambientState.nodes.forEach((n) => { try { n.stop(); } catch (_) { /* ignore */ } });
    ambientState.ctx.close();
  } catch (_) { /* ignore */ }
  ambientState = { ctx: null, nodes: [], on: false };
  document.body.classList.remove('ambient-on');
  toast('Ambient hum off');
}
function toggleAmbient() { if (ambientState.on) stopAmbient(); else startAmbient(); }

// ---------- exam / panic mode ----------
function updateExamUI() {
  const banner = $('panicBanner');
  if (!banner) return;
  const d = daysUntilExam();
  if (celebrateActive()) {
    banner.classList.remove('hidden');
    banner.classList.add('celebrate');
    $('panicTitle').textContent = 'Celebration mode!';
    $('panicSub').textContent = (exam.name || 'Exam') + ' khatam — gift unlock hai!';
    document.body.classList.add('celebrate');
    document.body.classList.remove('panic');
    if (exam.wakeCelebrated !== todayKey()) {
      exam.wakeCelebrated = todayKey();
      store.set(EXAM_KEY, exam);
      setTimeout(() => {
        const line = persona === 'maddie' ? 'Exam nikal gaya. Celebration mode. Gift bhi unlocked hai... le lo.' : 'Yayy! Exam khatam! Celebration mode ON — gift unlock ho gaya! 🎉';
        setMood('excited', { extra: 3 });
        spawnSticker('starstruck');
        bubble(line, 5600);
        speak(line, false, 'excited');
        toast('Celebration mode! Exam sheet me gift unlock hai');
      }, 1400);
    }
  } else if (panicActive()) {
    banner.classList.remove('hidden', 'celebrate');
    $('panicTitle').textContent = 'Panic Mode · ' + (d === 0 ? 'Exam AAJ hai!' : d + ' din baaki');
    $('panicSub').textContent = (exam.name || 'Exam') + (exam.subject ? ' · ' + exam.subject : '') + ' — focus aur quiz ready hai';
    document.body.classList.add('panic');
    document.body.classList.remove('celebrate');
  } else {
    banner.classList.add('hidden');
    banner.classList.remove('celebrate');
    document.body.classList.remove('panic', 'celebrate');
  }
  const st = $('examStatus');
  if (st) {
    if (!exam.name || !exam.date) st.textContent = 'Exam date set karo. Paas aane par ' + personaName() + ' ka behaviour badal jayega.';
    else if (d >= 0) st.textContent = `${exam.name} · ${d === 0 ? 'AAJ hai' : d + ' din baaki'}${exam.subject ? ' · ' + exam.subject : ''} — Panic Mode ${d <= 7 ? 'ON' : 'waiting'}`;
    else st.textContent = `${exam.name} nikal gaya! Celebration gift claim karo.`;
  }
  const cg = $('btnCelebrateGift');
  if (cg) cg.classList.toggle('hidden', !celebrateActive());
}

function openExam() {
  $('examName').value = exam.name || '';
  $('examDate').value = exam.date || '';
  $('examSubject').value = exam.subject || '';
  updateExamUI();
  openSheet('examSheet');
}

function saveExamFromInputs() {
  const name = $('examName').value.trim().slice(0, 60);
  const date = $('examDate').value;
  const subject = $('examSubject').value.trim().slice(0, 40);
  if (!name || !date) { toast('Exam ka naam aur date dono bharo'); return; }
  const prevDate = exam.date;
  exam = { name, date, subject, celebrated: prevDate === date ? !!exam.celebrated : false };
  store.set(EXAM_KEY, exam);
  updateExamUI();
  const d = daysUntilExam();
  if (d !== null && d >= 0 && d <= 7) {
    const line = d === 0 ? 'Exam aaj hai. Panic mat karo, bas ek ek karke karo. Main saath hoon.' : `${name} me ${d} din baaki hain. Chalo abhi se focus karte hain.`;
    bubble(line, 5200);
    speak(line, true, 'angry');
    toast('Panic Mode ON — behaviour aur voice badal gayi');
  } else if (d !== null && d < 0) {
    updateExamUI();
    toast('Exam date nikal chuki hai — celebration mode ready');
  } else {
    toast('Exam save ho gaya');
  }
}

function clearExam() {
  exam = { name: '', date: '', subject: '', celebrated: false };
  store.set(EXAM_KEY, exam);
  updateExamUI();
  toast('Exam hata diya');
}

function quizFallback() {
  const subj = exam.subject || exam.name || settings.pomoTask || 'aaj ka topic';
  const facts = memory.slice(-3);
  const lines = [];
  facts.forEach((f, i) => lines.push(`${i + 1}. Yaad hai: ${f} — iske baare me ek line batao.\nAnswer: ${f}`));
  while (lines.length < 3) {
    const n = lines.length + 1;
    if (n === 1) lines.push(`1. ${subj} ka sabse important concept kya hai?\nAnswer: Jo class me sabse zyada baar aaya ho, use apne shabdon me likho.`);
    else if (n === 2) lines.push(`2. ${subj} ka ek formula ya definition yaad karo.\nAnswer: Use ek example ke saath likho taaki bhool na jao.`);
    else lines.push(`3. Kal ka revision plan kya hai?\nAnswer: Aaj ke notes 10 minute padho, phir 2 sawal khud banao.`);
  }
  return lines.join('\n\n');
}

let quizReqId = 0;
async function generateQuiz() {
  openSheet('quizSheet');
  const reqId = ++quizReqId;
  const fallback = quizFallback();
  $('quizContent').textContent = fallback;
  if (panicActive()) { setMood('thinking', { stickers: false }); bubble('Quiz taiyaar hai. Pehle khud try karo, phir answer dekho.', 4200); }
  const data = await aiTask('quiz', { subject: exam.subject || exam.name || settings.pomoTask || '' });
  if (reqId !== quizReqId) return;
  const text = (data && data.reply ? data.reply : fallback).trim();
  $('quizContent').textContent = text;
}

function startPanicFocus() {
  if (!settings.pomoTask) {
    settings.pomoTask = (exam.subject || exam.name || 'Exam revision').slice(0, 60);
    store.set(SETTINGS_KEY, settings);
  }
  closeSheets();
  openPomo();
  setPomoMode('focus', { silent: true });
  setTimeout(() => { if (!pomo.running) startPomo(); }, 300);
}

function claimCelebration() {
  if (!celebrateActive()) return;
  exam.celebrated = true;
  store.set(EXAM_KEY, exam);
  giftState.theme = 'gift-celebrate';
  saveGifts();
  applyGiftTheme();
  addBond(50);
  addXp(40);
  updateExamUI();
  setMood('excited', { extra: 3 });
  spawnSticker('starstruck');
  spawnSticker('sparkle');
  petBoing();
  const line = persona === 'maddie' ? 'Exam khatam. Dekha? Tum kar sakte the. ...Party? Theek hai, thodi si.' : 'Yayy! Exam khatam! Main toh party karungi! Tumne kar diya!'
  bubble(line, 5600);
  speak(line, true, 'excited');
  toast('Celebration gift mil gaya! +50 ✦');
}

// ---------- secret diary / night mode ----------
function isNightNow() {
  const h = new Date().getHours();
  return h >= 21 || h < 5;
}
function updateNightMode() {
  document.body.classList.toggle('night', isNightNow());
  const note = $('diaryNightNote');
  if (note) note.textContent = isNightNow()
    ? 'Raat ka waqt hai — diary khuli hai. Aaj ki baat yaad hai na?'
    : 'Din me bhi diary padh sakte ho. Raat ko nayi entry aati hai.';
}
function diaryFallback() {
  const lastUser = [...history].reverse().find((m) => m.role === 'user');
  const lastMood = moodLog.length ? moodLog[moodLog.length - 1].mood : 'neutral';
  const snippet = lastUser ? String(lastUser.content).slice(0, 70) : 'kuch khaas nahi';
  if (persona === 'maddie') return `Aaj usne mujhe bataya: "${snippet}". Uska mood ${lastMood} tha. Main thodi tension me hoon... par dikhaungi nahi. Kal phir poochhna padega.`;
  return `Aaj usne mujhe bataya: "${snippet}". Uska mood ${lastMood} tha. Main thodi tension me hoon... bas pyaar se dekh rahi hoon. Kal phir poochhna padega.`;
}
function putDiaryEntry(today, text) {
  diaryEntries = diaryEntries.filter((e) => e.date !== today);
  diaryEntries.push({ date: today, ts: Date.now(), text });
  diaryEntries = diaryEntries.slice(-14);
  store.set(DIARY_KEY, diaryEntries);
  renderDiary();
}
async function generateDiary(force = false) {
  const today = todayKey();
  if (!force && diaryEntries.some((e) => e.date === today)) return;
  // Show a quick local entry right away, then upgrade with AI if it responds fast.
  putDiaryEntry(today, diaryFallback());
  if (!force) bubble(persona === 'maddie' ? 'Aaj ki diary likh di. Padhna chaho to padh lo.' : 'Aaj ki diary likh di! Padhogi na?', 4800);
  const data = await aiTask('diary');
  const text = (data && data.reply ? data.reply : '').trim();
  if (text && !text.includes('{"error"')) putDiaryEntry(today, text);
}
function renderDiary() {
  const host = $('diaryList');
  if (!host) return;
  host.innerHTML = '';
  $('diaryEmpty').classList.toggle('hidden', diaryEntries.length > 0);
  [...diaryEntries].reverse().forEach((e) => {
    const row = document.createElement('div');
    row.className = 'diary-entry';
    const d = document.createElement('b');
    d.textContent = e.date;
    const p = document.createElement('p');
    p.textContent = e.text;
    row.appendChild(d);
    row.appendChild(p);
    host.appendChild(row);
  });
  const title = $('diaryTitle');
  if (title) title.textContent = personaName() + ' ki secret diary';
}
function ensureNightDiary() {
  if (!isNightNow()) return;
  const today = todayKey();
  if (diaryEntries.some((e) => e.date === today)) return;
  generateDiary(false);
}
function openDiary() {
  updateNightMode();
  renderDiary();
  openSheet('diarySheet');
  ensureNightDiary();
}

// ---------- gifts + power-ups ----------
const GIFT_DEFS = {
  hoodie: { id: 'hoodie', name: 'Cozy Hoodie', icon: '🧥', desc: 'Naya hoodie look · 30 min longer voice replies', power: 'voice', bond: 14, xp: 10, theme: 'gift-hoodie', mood: 'smug' },
  coffee: { id: 'coffee', name: 'Coffee', icon: '☕', desc: 'Extra energy +25 · 30 min energy boost', power: 'energy', bond: 10, xp: 8, theme: 'gift-coffee', mood: 'happy' },
  book: { id: 'book', name: 'Book', icon: '📕', desc: 'Better memory recall 30 min', power: 'memory', bond: 12, xp: 10, theme: 'gift-book', mood: 'thinking' },
  plushie: { id: 'plushie', name: 'Plushie', icon: '🧸', desc: 'Cozy background + extra bond', power: 'comfort', bond: 16, xp: 12, theme: 'gift-plushie', mood: 'love' }
};
const POWER_MS = 30 * 60 * 1000;
function saveGifts() { store.set(GIFTS_KEY, giftState); }
function applyGiftTheme() { document.body.dataset.gift = giftState.theme || ''; }
function activePowerups() {
  const now = Date.now();
  const a = giftState.active || {};
  const out = [];
  if (a.energy > now) out.push('extra energy');
  if (a.memory > now) out.push('better memory recall');
  if (a.voice > now) out.push('longer voice replies');
  if (a.comfort > now) out.push('cozy comfort');
  return out;
}
function renderGifts() {
  const host = $('giftGrid');
  if (!host) return;
  host.innerHTML = '';
  Object.values(GIFT_DEFS).forEach((g) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'gift-card' + (giftState.owned.includes(g.id) ? ' owned' : '');
    b.innerHTML = `<span class="gift-ico">${g.icon}</span><b>${g.name}</b><small>${g.desc}</small><em>${giftState.owned.includes(g.id) ? 'Phir se do' : '+ ' + g.bond + ' ✦'}</em>`;
    b.addEventListener('click', () => receiveGift(g.id));
    host.appendChild(b);
  });
  const powers = activePowerups();
  $('giftPowerText').textContent = powers.length ? 'Active power-ups: ' + powers.join(', ') : 'Abhi koi power-up active nahi hai.';
  $('btnCelebrateGift').classList.toggle('hidden', !celebrateActive());
}
function openGiftSheet() {
  renderGifts();
  openSheet('giftSheet');
}
function receiveGift(id) {
  const g = GIFT_DEFS[id];
  if (!g) return;
  const now = Date.now();
  if (!giftState.owned.includes(id)) giftState.owned.push(id);
  giftState.active[g.power] = now + POWER_MS;
  giftState.theme = g.theme;
  saveGifts();
  applyGiftTheme();
  if (g.power === 'energy') { game.energy = Math.min(100, game.energy + 25); saveGame(); }
  addBond(g.bond);
  addXp(g.xp);
  bumpDay('gift');
  setMood(g.mood, { extra: 2 });
  spawnSticker('love');
  spawnSticker('sparkle');
  petBoing();
  const line = persona === 'maddie'
    ? pick(getLines('gift'))
    : pick(['Yayy! Treat mil gayi! Tum best ho ~', 'Awww! Thank you! Main tumhe aur pyaar karti hoon 💜', 'Nom nom! Ab main double energy se tumhare saath hoon ✨']);
  bubble(line, 3800);
  speak(line, true, g.mood);
  toast(g.name + ' diya! +' + g.bond + ' ✦ · power-up 30 min');
  renderGifts();
  updateGameUI();
  markActive();
}

// ---------- dream mode ----------
function dreamFallback() {
  const last = [...history].reverse().find((m) => m.role === 'user');
  const bit = last ? String(last.content).slice(0, 50) : 'padhai';
  if (persona === 'maddie') return `Maine sapna dekha... usme tu aur main the. Tu ${bit} ke baare me baat kar raha tha, aur main bas paas baithi thi... thoda muskura rahi thi. Weird tha. Par bura nahi laga.`;
  return `Maine sapna dekha... usme tu aur main ek chhote se cafe me the. Tu ${bit} ke baare me baat kar raha tha, aur main tumhare liye cookies la rahi thi. Phir tu hansne laga... accha sapna tha.`;
}
async function maybeShowDream() {
  const now = new Date();
  const h = now.getHours();
  const today = todayKey();
  if (dreamState.lastDreamDate === today) return;
  if (h < 5 || h >= 12) return;
  const away = Date.now() - (game.lastSeenAt || Date.now());
  if (away < 5 * 3600 * 1000) return;
  dreamState.lastDreamDate = today;
  store.set(DREAM_KEY, dreamState);
  const fallback = dreamFallback().trim();
  $('dreamText').textContent = fallback;
  $('dreamPet').src = clipUrl('sleepy');
  openSheet('dreamSheet');
  bubble('Maine sapna dekha... usme tu aur main...', 5200);
  speak(fallback, false, 'sleepy');
  const data = await aiTask('dream');
  const text = (data && data.reply ? data.reply : '').trim();
  if (text && !$('dreamSheet').classList.contains('hidden')) $('dreamText').textContent = text;
}

// ---------- persona switching ----------
function applyPersona() {
  const p = currentPersona();
  document.body.dataset.persona = persona;
  $('chatName').textContent = p.name;
  $('chatPetImg').src = clipUrl('happy');
  $('typingPet').src = clipUrl('thinking');
  $('typingText').textContent = p.name + ' soch rahi hai';
  $('ctaChatTitle').textContent = 'Chat with ' + p.name;
  $('chatStatus').textContent = p.status;
  $('voiceFieldLabel').textContent = p.name + ' ki awaaz';
  document.querySelectorAll('[data-mood-clip]').forEach((img) => { img.src = clipUrl(img.dataset.moodClip); });
  document.querySelectorAll('#personaPick .persona-card').forEach((b) => b.classList.toggle('active', b.dataset.persona === persona));
  const autoOpt = document.querySelector('#voiceSelect option[value="auto"]');
  if (autoOpt) autoOpt.textContent = p.autoLabel;
  const sel = $('voiceSelect');
  if (sel) sel.value = currentVoice();
  document.title = p.name + ' — your little companion';
  baseMood = 'neutral';
  setPetClip('neutral');
  preloadClips();
  updateGameUI();
  updateShadowConfig();
  updateExamUI();
  renderDiary();
}
function switchPersona(next) {
  if (!PERSONAS[next] || next === persona) return;
  persona = next;
  store.set(PERSONA_KEY, persona);
  stopSpeaking();
  applyPersona();
  const p = currentPersona();
  bubble(p.id === 'maddie' ? '...Maddie. Cold, par tumhari.' : 'Raven aa gayi! Miss kiya tumhe ~', 4200);
  speak(p.id === 'maddie' ? 'Main Maddie hoon. Zyada emotional nahi houngi... par tumhare saath hoon.' : 'Hi! Main Raven hoon. Tumhe dekh ke accha laga!', true, p.id === 'maddie' ? 'neutral' : 'happy');
  toast(p.name + ' select ho gayi — voice bhi badal gayi');
  markActive();
}

// ---------- chat ----------
const chatScreen = $('chatScreen');
const messagesEl = $('messages');
const inputEl = $('chatInput');
let chatOpen = false;
let sending = false;
let pendingAfterBack = null;

const ACTION_LABELS = {
  focus: '⏳ Focus timer shuru karo',
  break: '🌸 Break shuru karo',
  breathe: '🌬️ Breathe exercise karo',
  gift: '🎁 Maddie ko treat do',
  mood: '🫧 Mood check-in karo'
};
const ACTION_KEYS = new Set(Object.keys(ACTION_LABELS));

function fmtTime(ts) {
  try { return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); }
  catch (_) { return ''; }
}

function addMsgEl(role, content, ts) {
  const el = document.createElement('div');
  el.className = 'msg ' + (role === 'user' ? 'user' : 'pet');
  el.textContent = content;
  if (ts) {
    const t = document.createElement('span');
    t.className = 'msg-time';
    t.textContent = fmtTime(ts);
    el.appendChild(t);
  }
  messagesEl.appendChild(el);
  return el;
}

function addActionEl(action) {
  if (!ACTION_LABELS[action]) return;
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'msg-action';
  b.textContent = ACTION_LABELS[action];
  b.addEventListener('click', () => {
    const a = action;
    closeChatAndThen(() => runAction(a));
  });
  messagesEl.appendChild(b);
}

function renderChat() {
  messagesEl.innerHTML = '';
  if (!history.length) {
    const w = document.createElement('div');
    w.className = 'msg welcome';
    w.textContent = pick(getLines('welcome').length ? getLines('welcome') : ['Hi! Main Maddie hoon 💜 Kuch bhi bolo — khush ho, sad ho, padhai ka sawal ho, ya bas timepass. Main samajhti hoon aur yaad bhi rakhti hoon.']);
    messagesEl.appendChild(w);
    return;
  }
  history.slice(-80).forEach((m) => {
    addMsgEl(m.role, m.content, m.ts);
    if (m.role === 'assistant' && m.action && ACTION_KEYS.has(m.action)) addActionEl(m.action);
  });
  scrollChat();
}

function scrollChat() {
  requestAnimationFrame(() => { messagesEl.scrollTop = messagesEl.scrollHeight; });
}

function showTyping(on) {
  $('typing').classList.toggle('hidden', !on);
  if (on) scrollChat();
}

function addPetNotice(text, mood = 'neutral') {
  const msg = { role: 'assistant', content: text, mood, action: 'none', ts: Date.now() };
  history.push(msg);
  store.set(CHAT_KEY, history.slice(-100));
  addMsgEl('assistant', msg.content, msg.ts);
  scrollChat();
  setMood(mood, { stickers: false });
  bubble(text, 4600);
  speak(text, false, mood);
  markActive();
}

function deliverPetReply(result) {
  showTyping(false);
  sending = false;
  const petMsg = { role: 'assistant', content: result.reply, mood: result.mood, action: result.action || 'none', ts: Date.now() };
  history.push(petMsg);
  store.set(CHAT_KEY, history.slice(-100));
  addMsgEl('assistant', petMsg.content, petMsg.ts);
  if (petMsg.action && petMsg.action !== 'none') addActionEl(petMsg.action);
  scrollChat();
  setMood(petMsg.mood);
  logMood(petMsg.mood);
  const shortLine = petMsg.content.length > 150 ? petMsg.content.slice(0, 150).trimEnd() + '…' : petMsg.content;
  bubble(shortLine, 4200);
  speak(petMsg.content, false, petMsg.mood);
  bumpDay('chat');
  markActive();
  if (petMsg.action && petMsg.action !== 'none') {
    const act = petMsg.action;
    setTimeout(() => { if (chatOpen) closeChatAndThen(() => runAction(act)); }, 900);
  }
}

function openChat() {
  if (chatOpen) return;
  closeSheets();
  chatOpen = true;
  chatScreen.classList.remove('hidden');
  renderChat();
  try { history.pushState({ maddieChat: true }, ''); } catch (_) { /* ignore */ }
  setTimeout(() => { try { inputEl.focus(); } catch (_) { /* ignore */ } }, 120);
}
function hideChat() {
  if (!chatOpen) return;
  chatOpen = false;
  chatScreen.classList.add('hidden');
  stopSpeaking();
  showTyping(false);
}
function closeChat() {
  if (!chatOpen) return;
  if (window.history.state && window.history.state.maddieChat) {
    window.history.back();
  } else {
    hideChat();
  }
}
function closeChatAndThen(fn) {
  if (!chatOpen) { fn(); return; }
  if (window.history.state && window.history.state.maddieChat) {
    pendingAfterBack = fn;
    window.history.back();
  } else {
    hideChat();
    fn();
  }
}
window.addEventListener('popstate', () => {
  const cb = pendingAfterBack;
  pendingAfterBack = null;
  if (chatOpen) hideChat();
  closeSheets();
  if (cb) cb();
});

const OFFLINE_REPLIES = {
  sad: [
    'Main yahin hoon... tum akele nahi ho. Thoda saans lo, sab halka lagega ~',
    'Arey, aao main hood ke andar chhupa lungi. Thoda der baitho mere paas 💜',
    'Bura lag raha hai na? Batao kya hua, main sun rahi hoon. Ek glass paani bhi peelo.'
  ],
  love: [
    'Awww! Main bhi tumse bohot pyaar karti hoon 💜',
    'Tum best ho! Mujhe tumhare paas rehna bohot accha lagta hai ~'
  ],
  happy: [
    'Hehe! Tumhari baat sunke mera din ban gaya ✨',
    'Aaj tum bahut cute lag rahe ho, sach me ~',
    'Heyy! Main ready hoon. Batao aaj kya karna hai?'
  ],
  joke: [
    'Maddie ne computer se kaha: "Tum thak gaye ho?" Computer bola: "Haan, mere paas bahut saare tabs khule hain!" 😂',
    'Teacher: Homework kahan hai? Maddie: Sir, maine usse delete nahi kiya... bas yaad nahi rakha! 😅',
    'Ek chhota joke: Padhai kyun nahi karni? Kyunki books bhi break maangti hain! 📚😆'
  ],
  default: [
    'Hmm... abhi meri duniya thodi slow hai, par main tumhari baat sun rahi hoon ~',
    'Thoda sa rest lo na, main yahin hoon. Phir baat karte hain ~',
    'Main tumhare saath hoon. Ek deep breath lo, accha lagega.',
    'Accha, aur batao? Main ek chhoti si dost hoon par sunne me expert hoon ~'
  ]
};

function tryMath(t) {
  if (t.length > 80) return null;
  let s = t.toLowerCase()
    .replace(/\b(what is|whats|what's|calculate|solve|kitna hota hai|kitna hai|kitne hote hain|kitna|kitne|hota hai|hoti hai|batao|bolo|equals?)\b/g, ' ')
    .replace(/\bplus\b/g, '+').replace(/\bminus\b/g, '-')
    .replace(/\b(times|into|multiplied by)\b/g, '*').replace(/\bx\b/g, '*')
    .replace(/\b(divided by|divide by|by)\b/g, '/')
    .replace(/[^0-9+\-*/().\s]/g, ' ').trim();
  s = s.replace(/\s+/g, '');
  if (!s || s.length > 40) return null;
  if (!/[0-9]/.test(s) || !/[+\-*/]/.test(s)) return null;
  if (!/^[0-9+\-*/().]+$/.test(s)) return null;
  if (/[+\-*/]$/.test(s) || /^[*/]/.test(s)) return null;
  try {
    const val = Function('"use strict";return (' + s + ')')();
    if (typeof val === 'number' && isFinite(val)) return Math.round(val * 10000) / 10000;
  } catch (_) { /* ignore */ }
  return null;
}

function localReply(text) {
  const t = text.toLowerCase();
  const nameM = memory.map((x) => /^User ka naam (.+) hai$/.exec(x)).find(Boolean);
  if (/(mera naam kya|my name|naam kya hai|naam batao)/.test(t) && nameM) {
    return { reply: `Tumhara naam ${nameM[1]} hai na! Main yaad rakhti hoon ~`, mood: 'happy', action: 'none' };
  }
  const math = tryMath(t);
  if (math !== null) return { reply: `${math} aata hai! Dekha, main kitni smart hoon ~`, mood: 'happy', action: 'none' };
  if (/(time kya|kitne baje|what.*time|samay kya)/.test(t)) {
    let s = '';
    try { s = new Date().toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }); } catch (_) { s = ''; }
    return { reply: `Abhi ${s} baje hain. Kuch kaam shuru karna hai?`, mood: 'happy', action: 'none' };
  }
  if (/(aaj kya din|kaun sa din|aaj ki date|what.*date|aaj kya tareekh)/.test(t)) {
    let s = '';
    try { s = new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' }); } catch (_) { s = ''; }
    return { reply: `Aaj ${s} hai ~`, mood: 'happy', action: 'none' };
  }
  if (/(padhai|focus|study|kaam shuru|timer|pomodoro)/.test(t) && /(shuru|start|chalu|karo|kar do|lagao)/.test(t)) {
    return { reply: 'Chalo, focus timer shuru karti hoon. Tum bas ek chhota kaam chuno, main saath hoon ~', mood: 'excited', action: 'focus' };
  }
  if (/(breathe|breathing|relax|saans|shant|calm)/.test(t) && /(karo|chahiye|karun|kar do|start)/.test(t)) {
    return { reply: 'Chalo mere saath 3 deep breaths lete hain. Bahut halka lagega ~', mood: 'happy', action: 'breathe' };
  }
  const cold = persona === 'maddie';
  if (/(sad|dukh|rona|stress|tired|thak|akela|lonely|pareshan|mood off|low|anxious|ghabrahat)/.test(t)) {
    return { reply: cold ? 'Bura lag raha hai? Batao. Main sun rahi hoon... paani bhi peeyo.' : pick(OFFLINE_REPLIES.sad), mood: 'sad', action: 'none' };
  }
  if (/(love|pyaar|miss|yaad|cutie|sweet|jaan)/.test(t)) {
    return { reply: cold ? 'Hmm. ...Main bhi thoda sa. Zyada mat samajhna.' : pick(OFFLINE_REPLIES.love), mood: 'love', action: 'none' };
  }
  if (/(joke|hasao|funny|majak|mazak)/.test(t)) {
    return { reply: pick(OFFLINE_REPLIES.joke).replace(/Maddie/g, personaName()), mood: cold ? 'neutral' : 'happy', action: 'none' };
  }
  if (/(plan|routine|schedule|time ?table)/.test(t)) {
    return { reply: 'Simple plan: 25 min ek chhota topic, 5 min break, phir 10 min revise. Bolo, kis subject se shuru karein?', mood: 'thinking', action: 'focus' };
  }
  if (/\b(hi|hello|hey|namaste|hii+|kaise ho|kya haal|good morning|good night)\b/.test(t)) {
    return { reply: cold ? pick(['Hmm. Aa gaye. Bolo, kya chal raha hai?', 'Hi. Theek hai... main sun rahi hoon.', '...Oh. Tum. Kuch chahiye?']) : pick(OFFLINE_REPLIES.happy), mood: 'neutral', action: 'none' };
  }
  return { reply: cold ? pick(['...Bolo. Main sun rahi hoon.', 'Hmm. Aaj thoda dheema din hai? Batao kya chal raha hai.', 'Theek hai. Kya plan hai?']) : pick(OFFLINE_REPLIES.default), mood: 'neutral', action: 'none' };
}

async function sendMessage(rawText) {
  const text = String(rawText || '').trim();
  if (!text || sending) return;
  sending = true;
  extractMemory(text);
  const userMsg = { role: 'user', content: text.slice(0, 4000), ts: Date.now() };
  history.push(userMsg);
  store.set(CHAT_KEY, history.slice(-100));
  const w = messagesEl.querySelector('.welcome');
  if (w) w.remove();
  addMsgEl('user', userMsg.content, userMsg.ts);
  inputEl.value = '';
  scrollChat();
  showTyping(true);

  // Phone control: "call mom" / "9876543210 ko call karo" directly dials on Android.
  const callQuery = parseCallCommand(text);
  if (callQuery) {
    const callReply = persona === 'maddie'
      ? `Theek hai. ${callQuery} ko call laga rahi hoon.`
      : `Okie! ${callQuery} ko call kar rahi hoon ~`;
    deliverPetReply({ reply: callReply, mood: 'neutral', action: 'none' });
    handleCallCommand(callQuery);
    return;
  }

  // Battery status question answered instantly.
  if (isBatteryQuestion(text)) {
    await refreshBattery();
    const battReply = persona === 'maddie'
      ? batterySentence() + ' Zyada tension mat lo.'
      : batterySentence() + ' Charge ka dhyan rakhna na!';
    deliverPetReply({ reply: battReply, mood: 'neutral', action: 'none' });
    return;
  }

  let result = null;
  if (API) {
    try {
      const payload = {
        messages: history.slice(-12).map((m) => ({ role: m.role, content: m.content })),
        memory: memory.slice(-12),
        localTime: new Date().toString(),
        persona, level: bondLevel(),
        panic: panicActive(),
        exam: exam.name ? { name: exam.name, daysLeft: daysUntilExam() ?? 0 } : null,
        powerups: activePowerups(),
        battery: batteryInfo.level !== null ? batteryInfo.level + '%' + (batteryInfo.charging ? ' charging' : '') : '',
        moods: recentMoods()
      };
      const res = await fetch(`${API}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...CLIENT_HEADERS },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout ? AbortSignal.timeout(22000) : undefined
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.reply) {
        result = { reply: data.reply, mood: data.mood || 'happy', action: ACTION_KEYS.has(data.action) ? data.action : 'none' };
      } else if (res.status === 429) {
        result = { reply: persona === 'maddie' ? 'Dheere. Ek minute ruk jao.' : 'Hehe, thoda dheere! Main ek minute me phir ready ho jaungi ~', mood: 'sleepy', action: 'none' };
      } else {
        console.warn('chat api error', res.status, data);
      }
    } catch (e) {
      console.warn('chat network error', e);
    }
  }
  if (!result) result = localReply(text);
  deliverPetReply(result);
}

$('chatForm').addEventListener('submit', (ev) => { ev.preventDefault(); sendMessage(inputEl.value); });
$('btnCloseChat').addEventListener('click', closeChat);
$('btnVoiceToggle').addEventListener('click', () => {
  settings.autospeak = !settings.autospeak;
  store.set(SETTINGS_KEY, settings);
  $('btnVoiceToggle').textContent = settings.autospeak ? '🔊' : '🔇';
  $('autoSpeak').checked = settings.autospeak;
  if (!settings.autospeak) stopSpeaking();
  toast(settings.autospeak ? 'Maddie bol ke jawab degi' : 'Maddie chup ho gayi 🤫');
});
document.querySelectorAll('#chatSuggestions button').forEach((b) => {
  b.addEventListener('click', () => {
    const text = b.dataset.suggest || '';
    if (text) { inputEl.value = text; sendMessage(text); }
  });
});

// ---------- voice input ----------
const micBtn = $('btnMic');
let listening = false;
let recognition = null;

function setListening(on) {
  listening = on;
  micBtn.classList.toggle('listening', on);
  micBtn.textContent = on ? '⏹' : '🎤';
  $('chatStatus').textContent = on ? 'sun rahi hoon...' : currentPersona().status;
}

window.onNativeVoice = (text) => {
  setListening(false);
  if (typeof text === 'string' && text.trim()) sendMessage(text);
};
window.onNativeVoiceCancel = () => { setListening(false); $('chatStatus').textContent = currentPersona().status; };
window.onNativeVoiceError = (code) => {
  setListening(false);
  $('chatStatus').textContent = currentPersona().status;
  if (code === 'mic_denied') toast('Mic permission chahiye voice ke liye');
  else toast('Voice abhi nahi chal raha. Type karke bolo na ~');
};

micBtn.addEventListener('click', () => {
  if (listening) {
    if (recognition) { try { recognition.stop(); } catch (_) { /* ignore */ } }
    setListening(false);
    return;
  }
  if (window.AndroidApp && typeof window.AndroidApp.startVoice === 'function') {
    setListening(true);
    try { window.AndroidApp.startVoice(); } catch (_) { setListening(false); }
    return;
  }
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) { toast('Is browser me voice nahi hai. Keyboard me likho na ~'); return; }
  try {
    recognition = new SR();
    recognition.lang = 'hi-IN';
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    recognition.continuous = false;
    let got = false;
    recognition.onstart = () => setListening(true);
    recognition.onresult = (ev) => {
      const text = ev.results && ev.results[0] && ev.results[0][0] ? ev.results[0][0].transcript : '';
      if (text) { got = true; sendMessage(text); }
    };
    recognition.onerror = (ev) => {
      setListening(false);
      if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') toast('Mic permission chahiye voice ke liye');
      else if (ev.error !== 'aborted') toast('Sun nahi payi... phir try karo na');
    };
    recognition.onend = () => { setListening(false); if (got) $('chatStatus').textContent = currentPersona().status; };
    recognition.start();
  } catch (_) {
    setListening(false);
    toast('Voice abhi nahi chal raha');
  }
});

// ---------- pomodoro ----------
const RING_LEN = 2 * Math.PI * 52;
const POMO_SETTING_KEYS = { focus: 'pomoFocus', break: 'pomoBreak', long: 'pomoLong' };
const POMO_LABELS = { focus: 'Focus time', break: 'Short break', long: 'Long break' };
const POMO_DEFAULT_TIPS = {
  focus: 'Main yahin hoon. Tum apna kaam karo, main dhyan rakhti hoon ~',
  break: 'Break me thoda rest karo. Main saath hoon ~',
  long: 'Long break! Screens se door hoke thoda walk karo ~'
};

function pomoDuration(mode) {
  const key = POMO_SETTING_KEYS[mode] || 'pomoFocus';
  return Math.max(1, Number(settings[key]) || 25) * 60;
}

let pomo = { mode: 'focus', remaining: pomoDuration('focus'), running: false, endAt: 0, cycle: 0 };
let pomoTick = 0;
let nextWhisperAt = 0;

function savePomo() {
  store.set(POMO_KEY, {
    mode: pomo.mode, remaining: pomo.remaining, running: pomo.running, endAt: pomo.endAt, cycle: pomo.cycle
  });
}

function pomoFmt(sec) {
  const s = Math.max(0, Math.round(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return String(m).padStart(2, '0') + ':' + String(r).padStart(2, '0');
}

function renderPomo() {
  const total = pomoDuration(pomo.mode);
  const left = pomo.running ? Math.max(0, (pomo.endAt - Date.now()) / 1000) : pomo.remaining;
  $('pomoTime').textContent = pomoFmt(left);
  $('pomoTime').style.color = (pomo.running && left <= 10) ? '#e0567a' : '';
  $('pomoLabel').textContent = POMO_LABELS[pomo.mode] || 'Focus time';
  const frac = Math.max(0, Math.min(1, left / total));
  const circle = $('ringProgress');
  circle.style.strokeDasharray = String(RING_LEN);
  circle.style.strokeDashoffset = String(RING_LEN * (1 - frac));
  $('pomoStart').textContent = pomo.running ? 'Pause' : ((pomo.remaining < total - 1 && pomo.remaining > 0) ? 'Resume' : 'Start');
  document.querySelectorAll('.ptab').forEach((t) => t.classList.toggle('active', t.dataset.pmode === pomo.mode));
  $('durFocus').classList.toggle('hidden', pomo.mode !== 'focus');
  $('durBreak').classList.toggle('hidden', pomo.mode !== 'break');
  $('durLong').classList.toggle('hidden', pomo.mode !== 'long');
  document.querySelectorAll('.pomo-durations .chip').forEach((c) => {
    const active = c.dataset.pmode === pomo.mode && Number(c.dataset.pd) === Number(settings[POMO_SETTING_KEYS[c.dataset.pmode]]);
    c.classList.toggle('active', active);
  });
  const done = pomo.mode === 'long' ? 4 : (pomo.cycle % 4);
  let dots = '';
  for (let i = 0; i < 4; i++) {
    const cur = pomo.mode === 'focus' && i === done && !pomo.running;
    dots += `<span class="${i < done ? 'done' : ''}${cur ? ' current' : ''}"></span>`;
  }
  $('pomoCycles').innerHTML = dots;
  const sessions = game.day.focus || 0;
  $('pomoStats').textContent = `Aaj: ${sessions} session${sessions === 1 ? '' : 's'} · ${game.day.focusMin || 0} min focus`;
  updateTaskPill();
}

function chime(kind) {
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    const notes = kind === 'break' ? [660, 880, 1100] : [880, 660, 440];
    notes.forEach((f, i) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'sine';
      o.frequency.value = f;
      const t0 = ctx.currentTime + i * 0.18;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(0.16, t0 + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.5);
      o.connect(g).connect(ctx.destination);
      o.start(t0);
      o.stop(t0 + 0.55);
    });
    setTimeout(() => { try { ctx.close(); } catch (_) { /* ignore */ } }, 2200);
  } catch (_) { /* ignore */ }
}

function askNotifyPermission() {
  try {
    if ('Notification' in window && Notification.permission === 'default') {
      Notification.requestPermission().catch(() => {});
    }
  } catch (_) { /* ignore */ }
}

function notify(title, body) {
  try {
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    new Notification(title, { body, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', tag: 'maddie-pomo' });
  } catch (_) { /* ignore */ }
}

function startPomoTick() {
  clearInterval(pomoTick);
  pomoTick = setInterval(() => {
    if (!pomo.running) return;
    const left = (pomo.endAt - Date.now()) / 1000;
    if (left <= 0) { completePomo(); return; }
    pomo.remaining = left;
    renderPomo();
    // Study ritual: soft "I'm here" whispers while focusing.
    if (pomo.mode === 'focus') {
      if (!nextWhisperAt) nextWhisperAt = Date.now() + (70 + Math.random() * 90) * 1000;
      if (Date.now() >= nextWhisperAt) {
        nextWhisperAt = Date.now() + (70 + Math.random() * 90) * 1000;
        const line = pick(WHISPER_LINES[persona] || WHISPER_LINES.maddie);
        bubble(line, 2600);
        speak(line, false, 'sleepy', 0.45);
      }
    }
  }, 500);
}

function startPomo() {
  if (pomo.running) return;
  if (pomo.remaining <= 0.5) pomo.remaining = pomoDuration(pomo.mode);
  pomo.running = true;
  pomo.endAt = Date.now() + pomo.remaining * 1000;
  askNotifyPermission();
  startPomoTick();
  savePomo();
  renderPomo();
  const task = (settings.pomoTask || '').trim();
  if (pomo.mode === 'focus') {
    const tip = task
      ? `"${task}" — ${persona === 'maddie' ? 'chalo. Main yahin hoon.' : 'chalo shuru! Main dhyan rakhti hoon ~'}`
      : pick(getLines('focus'));
    $('pomoTip').textContent = tip;
    setMood('thinking', { stickers: false });
    bubble(tip, 4200);
    nextWhisperAt = Date.now() + (70 + Math.random() * 90) * 1000;
  } else {
    const tip = pick(getLines('break'));
    $('pomoTip').textContent = tip;
    setMood(pomo.mode === 'long' ? 'content' : 'happy');
    bubble(tip, 4200);
  }
  markActive();
}

function pausePomo() {
  if (!pomo.running) return;
  pomo.remaining = Math.max(0, (pomo.endAt - Date.now()) / 1000);
  pomo.running = false;
  clearInterval(pomoTick);
  savePomo();
  renderPomo();
  setMood('neutral', { stickers: false });
  nextWhisperAt = 0;
  bubble(persona === 'maddie' ? 'Ruk gaye? Theek hai. Ready ho tab Resume dabao.' : 'Ruk gaye? Koi baat nahi, jab ready ho tab Resume dabao ~', 3200);
}

function resetPomo() {
  pomo.running = false;
  clearInterval(pomoTick);
  pomo.remaining = pomoDuration(pomo.mode);
  savePomo();
  renderPomo();
  setMood(pomo.mode === 'focus' ? 'neutral' : pomo.mode === 'long' ? 'content' : 'happy', { stickers: false });
  nextWhisperAt = 0;
  $('pomoTip').textContent = pomo.mode === 'focus' ? pick(getLines('focus')) : pick(getLines('break'));
}

function setPomoMode(mode, opts = {}) {
  if (!POMO_SETTING_KEYS[mode]) return;
  clearInterval(pomoTick);
  pomo.mode = mode;
  pomo.running = false;
  pomo.endAt = 0;
  pomo.remaining = pomoDuration(mode);
  savePomo();
  renderPomo();
  nextWhisperAt = 0;
  $('pomoTip').textContent = mode === 'focus' ? pick(getLines('focus')) : pick(getLines('break'));
  setMood(mode === 'focus' ? 'thinking' : mode === 'long' ? 'content' : 'happy', { stickers: false });
  if (!opts.silent) bubble($('pomoTip').textContent, 3600);
}

function skipPomo() {
  clearInterval(pomoTick);
  pomo.running = false;
  let next;
  if (pomo.mode === 'focus') next = ((pomo.cycle + 1) % 4 === 0) ? 'long' : 'break';
  else { if (pomo.mode === 'long') pomo.cycle = 0; next = 'focus'; }
  pomo.mode = next;
  pomo.endAt = 0;
  pomo.remaining = pomoDuration(next);
  savePomo();
  renderPomo();
  const tips = { focus: persona === 'maddie' ? 'Wapas focus. Chalo.' : 'Chalo wapas focus! Ready ho na?', break: pick(getLines('break')), long: persona === 'maddie' ? 'Long break. Thoda relax karo.' : 'Long break ka time! Thoda relax karo ~' };
  nextWhisperAt = 0;
  $('pomoTip').textContent = tips[next];
  setMood(next === 'focus' ? 'neutral' : next === 'long' ? 'content' : 'happy', { stickers: false });
  bubble(tips[next], 3200);
}

function completePomo() {
  const finished = pomo.mode;
  clearInterval(pomoTick);
  pomo.running = false;
  pomo.endAt = 0;
  let nextMode;
  let line;
  if (finished === 'focus') {
    const doneMin = Math.round(pomoDuration('focus') / 60);
    pomo.cycle += 1;
    game.day.focus = (game.day.focus || 0) + 1;
    game.day.focusMin = (game.day.focusMin || 0) + doneMin;
    game.totalFocusMin = (game.totalFocusMin || 0) + doneMin;
    saveGame();
    claimMissions();
    addBond(25);
    addXp(20);
    nextMode = pomo.cycle % 4 === 0 ? 'long' : 'break';
    line = persona === 'maddie'
      ? (pomo.cycle % 4 === 0 ? 'Chaar sessions poore. Theek hai, tumne kiya. Ab long break lo.' : pick(['Ho gaya. Rest karo, paani peeyo.', 'Focus complete. Theek hai, accha kiya.']))
      : (pomo.cycle % 4 === 0
        ? `Ho gaya! Tumne kiya! Chaar focus sessions poore — ab long break lo, tum deserve karte ho 💜`
        : pick(['Ho gaya! Tumne kiya! Ab thoda rest karo ~', 'Yayy! Focus complete! Stretch karo, paani peeyo 💜']));
  } else {
    if (finished === 'long') pomo.cycle = 0;
    addBond(8);
    addXp(8);
    nextMode = 'focus';
    line = persona === 'maddie'
      ? pick(['Break khatam. Wapas focus.', 'Ready? Ek kaam chuno. Shuru karte hain.'])
      : pick(['Break khatam! Chalo wapas focus karte hain ~', 'Ready ho? Ek kaam chuno aur shuru karte hain ✨', 'Break ho gaya. Main phir ready hoon!']);
  }
  pomo.mode = nextMode;
  nextWhisperAt = 0;
  pomo.remaining = pomoDuration(nextMode);
  savePomo();
  renderPomo();
  updateGameUI();
  $('pomoTip').textContent = line;
  setMood(finished === 'focus' ? 'excited' : 'happy', { extra: 2 });
  spawnSticker('starstruck');
  petBoing();
  bubble(line, 5200);
  chime(finished === 'focus' ? 'break' : 'focus');
  try { if (navigator.vibrate) navigator.vibrate([200, 100, 200]); } catch (_) { /* ignore */ }
  notify(finished === 'focus' ? 'Break time! 💜' : 'Focus time! ⏳', finished === 'focus' ? 'Tumne kiya! Ab thoda rest karo ~' : 'Chalo, wapas focus karte hain ~');
  speak(line, false, finished === 'focus' ? 'excited' : 'happy');
  markActive();
}

function openPomo() {
  openSheet('pomoSheet');
  $('pomoTask').value = settings.pomoTask || '';
  renderPomo();
}
$('btnPomo')?.addEventListener('click', openPomo);
$('pomoClose').addEventListener('click', closeSheets);
$('pomoStart').addEventListener('click', () => { if (pomo.running) pausePomo(); else startPomo(); });
$('pomoReset').addEventListener('click', resetPomo);
$('pomoSkip').addEventListener('click', skipPomo);
$('pomoTask').addEventListener('input', (ev) => {
  settings.pomoTask = ev.target.value.slice(0, 60);
  store.set(SETTINGS_KEY, settings);
});
document.querySelectorAll('.ptab').forEach((t) => {
  t.addEventListener('click', () => { if (t.dataset.pmode !== pomo.mode) setPomoMode(t.dataset.pmode); });
});
document.querySelectorAll('.pomo-durations .chip').forEach((c) => {
  c.addEventListener('click', () => {
    const mode = c.dataset.pmode;
    const val = Number(c.dataset.pd);
    if (!POMO_SETTING_KEYS[mode]) return;
    settings[POMO_SETTING_KEYS[mode]] = val;
    store.set(SETTINGS_KEY, settings);
    if (pomo.mode === mode) {
      clearInterval(pomoTick);
      pomo.running = false;
      pomo.endAt = 0;
      pomo.remaining = pomoDuration(mode);
      savePomo();
    }
    renderPomo();
    toast(POMO_LABELS[mode] + ': ' + val + ' min set');
  });
});

// ---------- breathe exercise ----------
const BREATH_PHASES = [
  { cls: 'inhale', label: 'Breathe in', secs: 4 },
  { cls: 'hold', label: 'Hold', secs: 4 },
  { cls: 'exhale', label: 'Breathe out', secs: 6 }
];
let breathe = { running: false, phase: 0, left: 0, cycles: 0, timer: 0 };

function setBreatheOrb(cls, label, count) {
  const orb = $('breatheOrb');
  orb.classList.remove('idle', 'inhale', 'hold', 'exhale');
  void orb.offsetWidth;
  orb.classList.add(cls);
  $('breathePhase').textContent = label;
  $('breatheCount').textContent = count || '';
}

function stopBreathe(resetUi = true) {
  clearInterval(breathe.timer);
  breathe.running = false;
  if (resetUi) {
    $('breatheStart').textContent = 'Start breathing';
    setBreatheOrb('idle', 'Ready?', '');
    $('breatheHint').textContent = 'Phone thoda neeche rakho, kandhe dheele karo ~';
  }
}

function runBreathePhase() {
  clearInterval(breathe.timer);
  if (!breathe.running) return;
  const p = BREATH_PHASES[breathe.phase];
  breathe.left = p.secs;
  setBreatheOrb(p.cls, p.label, `${breathe.left}s · Round ${breathe.cycles + 1}/3`);
  breathe.timer = setInterval(() => {
    if (!breathe.running) return;
    breathe.left -= 1;
    if (breathe.left <= 0) {
      clearInterval(breathe.timer);
      breathe.phase += 1;
      if (breathe.phase >= BREATH_PHASES.length) {
        breathe.cycles += 1;
        if (breathe.cycles >= 3) { finishBreathe(); return; }
        breathe.phase = 0;
      }
      runBreathePhase();
    } else {
      $('breatheCount').textContent = `${breathe.left}s · Round ${breathe.cycles + 1}/3`;
    }
  }, 1000);
}

function startBreathe() {
  stopBreathe(false);
  breathe.running = true;
  breathe.cycles = 0;
  breathe.phase = 0;
  $('breatheStart').textContent = 'Stop';
  $('breatheHint').textContent = 'Bas mere saath saans lo...';
  runBreathePhase();
}

function finishBreathe() {
  clearInterval(breathe.timer);
  breathe.running = false;
  $('breatheStart').textContent = 'Start again';
  setBreatheOrb('idle', 'Ahh ✨', '');
  $('breatheHint').textContent = 'Dekha? Thoda halka lag raha hai na ~';
  addBond(12);
  addXp(10);
  bumpDay('breathe');
  setMood('content', { extra: 2 });
  const line = persona === 'maddie' ? 'Ahh... Theek hai. Ab thoda halka lag raha hai? Main yahin hoon.' : 'Ahh... thoda better feel ho raha hai? Main hamesha yahin hoon 💜';
  bubble(line, 4800);
  chime('break');
  toast('Breathe complete! +12 ✦');
  speak(line, false, 'happy');
  markActive();
}

function openBreathe() {
  openSheet('breatheSheet');
  stopBreathe(true);
}
$('breatheStart').addEventListener('click', () => { if (breathe.running) stopBreathe(true); else startBreathe(); });
$('breatheClose').addEventListener('click', closeSheets);

// ---------- mood check-in ----------
const MOOD_CHECKIN = {
  happy: { line: 'Yayy! Tumhari khushi dekh kar mera bhi din ban gaya! ✨', reply: 'Tumhari smile contagious hai yaar! Aaj kuch aur accha hoga, mujhe feel ho raha hai ~' },
  neutral: { line: 'Normal bhi bilkul theek hai. Main saath hoon ~', reply: 'Har din grand nahi hota. Aaj bas apna khayal rakhna, main yahin hoon ~' },
  sad: { line: 'Aao idhar... main hoon na. 🤗', reply: 'Bura lag raha hai na? Koi baat nahi, main sun rahi hoon. Ek deep breath lo, phir batao kya hua.' },
  sleepy: { line: 'Thak gaye? Aankhein band karke 2 minute rest karo 😴', reply: 'Thak gaye ho to thoda rest karo na. Main dhyan rakhti hoon, tum aaram karo ~' },
  angry: { line: 'Hmmph! Kisko daantna hai? Main saath hoon 😤', reply: 'Gussa aa raha hai na? Sahi hai, kabhi kabhi aata hai. Thoda paani peeyo, phir batao kya hua.' },
  love: { line: 'Awww! Main bhi tumse bohot pyaar karti hoon 💜', reply: 'Tumse pyaar karna sabse easy kaam hai. Main hamesha tumhare saath hoon ~' }
};
const MADDIE_MOOD_CHECKIN = {
  happy: { line: '...accha hai. Khush dikh rahe ho.', reply: 'Hmm. Tumhari smile theek lagti hai. Aise hi raho.' },
  neutral: { line: 'Theek hai. Normal bhi chalega.', reply: 'Sab din grand nahi hote. Aaj bas apna khayal rakho.' },
  sad: { line: '...idhar aao. Main hoon na.', reply: 'Bura lag raha hai? Batao. Main sun rahi hoon... aur thoda paani peeyo.' },
  sleepy: { line: 'Thak gaye? Aankhein band karo, 2 minute.', reply: 'Thak gaye ho to rest karo. Main dhyan rakhti hoon.' },
  angry: { line: 'Hmmph. Kisko daantna hai?', reply: 'Gussa aa raha hai? Theek hai. Paani peeyo, phir batao kya hua.' },
  love: { line: '...sharm mat karao.', reply: 'Hmm. Main bhi... thoda sa. Zyada mat samajhna.' }
};

function openMood() {
  openSheet('moodSheet');
  $('moodResult').textContent = 'Sach batao, main sun rahi hoon ~';
  document.querySelectorAll('.mood-btn').forEach((b) => b.classList.remove('selected'));
}

function moodCheckin(mood) {
  const info = (persona === 'maddie' ? MADDIE_MOOD_CHECKIN[mood] : MOOD_CHECKIN[mood]);
  if (!info) return;
  document.querySelectorAll('.mood-btn').forEach((b) => b.classList.toggle('selected', b.dataset.mood === mood));
  $('moodResult').textContent = info.line;
  setMood(mood, { extra: 2 });
  spawnSticker(pick(MOOD_STICKERS[mood] || ['content']));
  bubble(info.reply, 4800);
  speak(info.reply, false, mood);
  logMood(mood);
  addBond(6);
  addXp(5);
  bumpDay('mood');
  petBoing();
  markActive();
  setTimeout(() => {
    if (!$('moodSheet').classList.contains('hidden')) $('moodSheet').classList.add('hidden');
    toast('Mood check-in ho gaya! +6 ✦');
  }, 1500);
}
document.querySelectorAll('.mood-btn').forEach((b) => {
  b.addEventListener('click', () => moodCheckin(b.dataset.mood));
});
$('moodClose').addEventListener('click', closeSheets);

// ---------- gift ----------
let lastGift = 0;

// ---------- app actions (from chat) ----------
function runAction(action) {
  if (action === 'focus' || action === 'break') {
    openPomo();
    setPomoMode(action === 'focus' ? 'focus' : 'break', { silent: true });
    setTimeout(() => { if (!pomo.running) startPomo(); }, 320);
  } else if (action === 'breathe') {
    openBreathe();
  } else if (action === 'gift') {
    closeSheets();
    openGiftSheet();
  } else if (action === 'mood') {
    openMood();
  }
}

// ---------- sheets ----------
function closeSheets() {
  if (breathe.running) stopBreathe(true);
  document.querySelectorAll('.sheet').forEach((el) => el.classList.add('hidden'));
}
function openSheet(id) {
  closeSheets();
  $(id).classList.remove('hidden');
}

// ---------- settings ----------
function renderVoiceSelect() {
  const sel = $('voiceSelect');
  if (sel.options.length) return;
  const groups = {};
  VOICES.forEach((v) => { (groups[v.group] = groups[v.group] || []).push(v); });
  Object.keys(groups).forEach((g) => {
    const og = document.createElement('optgroup');
    og.label = g;
    groups[g].forEach((v) => {
      const o = document.createElement('option');
      o.value = v.id;
      o.textContent = v.label;
      og.appendChild(o);
    });
    sel.appendChild(og);
  });
}

function nativeFloating() {
  return !!(window.AndroidApp && typeof window.AndroidApp.setFloatingEnabled === 'function');
}

function setupFloating() {
  const toggle = $('floatingToggle');
  const note = $('floatingNote');
  if (nativeFloating()) {
    toggle.disabled = false;
    let on = false;
    try { on = !!window.AndroidApp.isFloatingEnabled(); } catch (_) { /* ignore */ }
    toggle.checked = on;
    note.textContent = 'App band hone par bhi Maddie screen ke upar floating rahegi. Tap karke wapas app kholo.';
  } else {
    toggle.disabled = true;
    toggle.checked = false;
    note.textContent = 'Floating pet APK me milta hai — app band hone par bhi Maddie screen par float karegi.';
  }
}

window.onFloatingChange = (on) => {
  $('floatingToggle').checked = !!on;
  if (on) toast('Floating pet ON! Ab app band karo, Maddie screen par milegi ✨');
};

$('floatingToggle').addEventListener('change', (ev) => {
  if (!nativeFloating()) { ev.target.checked = false; toast('Floating pet ke liye APK install karo'); return; }
  const want = ev.target.checked;
  try {
    const res = window.AndroidApp.setFloatingEnabled(want);
    ev.target.checked = !!res;
    if (want && res) toast('Overlay permission maango to allow karo, phir floating pet ON ho jayega');
    else if (!want) toast('Floating pet off ho gaya');
  } catch (_) {
    ev.target.checked = false;
    toast('Floating pet abhi set nahi ho paya');
  }
});

function renderSettings() {
  $('voiceSelect').value = currentVoice();
  $('autoSpeak').checked = settings.autospeak;
  $('liteToggle').checked = !!settings.lite;
  $('btnVoiceToggle').textContent = settings.autospeak ? '🔊' : '🔇';
  $('voiceFieldLabel').textContent = personaName() + ' ki awaaz';
  document.querySelectorAll('#personaPick .persona-card').forEach((b) => b.classList.toggle('active', b.dataset.persona === persona));
  const autoOpt = document.querySelector('#voiceSelect option[value="auto"]');
  if (autoOpt) autoOpt.textContent = currentPersona().autoLabel;
  setupFloating();
  let v = personaName() + ' · web app';
  try {
    if (window.AndroidApp && window.AndroidApp.getVersionName) {
      v = 'Maddie app v' + window.AndroidApp.getVersionName() + ' (APK)';
    }
  } catch (_) { /* ignore */ }
  $('appVersion').textContent = v;
}

document.querySelectorAll('.dock-item').forEach((b) => {
  b.addEventListener('click', () => {
    const nav = b.dataset.nav;
    if (nav === 'home') { closeSheets(); }
    else if (nav === 'chat') openChat();
    else if (nav === 'focus') openPomo();
    else if (nav === 'settings') { openSheet('settingsSheet'); renderSettings(); }
  });
});
$('settingsClose').addEventListener('click', closeSheets);
$('btnChat').addEventListener('click', openChat);
$('btnPomo')?.addEventListener('click', openPomo);
$('questBanner').addEventListener('click', () => { openSheet('missionsSheet'); renderMissions(); });
$('btnTask').addEventListener('click', () => { openSheet('missionsSheet'); renderMissions(); });
$('btnMood').addEventListener('click', openMood);
$('btnBreathe').addEventListener('click', openBreathe);
$('btnDiary').addEventListener('click', openDiary);
$('missionsClose').addEventListener('click', closeSheets);
$('memoryClose').addEventListener('click', closeSheets);
$('btnMemoryManage').addEventListener('click', openDiary);
$('diaryClose').addEventListener('click', closeSheets);
$('btnGenerateDiary').addEventListener('click', () => { generateDiary(true).then(() => toast('Diary entry likh di')); });
$('btnOpenMemories').addEventListener('click', () => { openSheet('memorySheet'); renderMemory(); });
$('btnGift').addEventListener('click', openGiftSheet);
$('giftClose').addEventListener('click', closeSheets);
$('btnCelebrateGift').addEventListener('click', claimCelebration);
$('btnExam').addEventListener('click', openExam);
$('btnExamSetup').addEventListener('click', openExam);
$('examClose').addEventListener('click', closeSheets);
$('btnSaveExam').addEventListener('click', saveExamFromInputs);
$('btnClearExam').addEventListener('click', clearExam);
$('btnQuiz').addEventListener('click', generateQuiz);
$('btnPanicFocus').addEventListener('click', startPanicFocus);
$('quizClose').addEventListener('click', closeSheets);
$('btnQuizAgain').addEventListener('click', generateQuiz);
$('dreamClose').addEventListener('click', closeSheets);
$('dreamOk').addEventListener('click', closeSheets);
$('panicBanner').addEventListener('click', openExam);
$('btnAmbient').addEventListener('click', toggleAmbient);
$('btnBattery').addEventListener('click', async () => {
  await refreshBattery();
  toast(batterySentence());
});
$('personaChip').addEventListener('click', () => { openSheet('settingsSheet'); renderSettings(); });
document.querySelectorAll('#personaPick .persona-card').forEach((b) => {
  b.addEventListener('click', () => switchPersona(b.dataset.persona));
});
$('btnEnergy').addEventListener('click', () => {
  toast(game.energy >= 95 ? 'Energy full hai! ' + personaName() + ' ready hai ✨' : 'Energy dheere dheere wapas aati hai. Thoda rest bhi karo ~');
});
$('btnBond').addEventListener('click', () => {
  toast(`Level ${bondLevel()} · ${stageLabel()} · Bond ${game.bond} ✦ — missions poore karke aur badhao!`);
});
$('levelBadge').addEventListener('click', () => {
  const lv = bondLevel();
  const nextAt = 6 - lv >= 1 && lv < 6 ? 600 : (lv < 11 ? 1100 : (lv + 1) * 100);
  toast(`Level ${lv} (${stageLabel()}) — agla evolution ${Math.max(0, nextAt - game.bond)} bond me ✨`);
});

function voiceSample(id) {
  const hindi = ['swara', 'madhur', 'swaracute', 'madhurcute', 'swaracold', 'madhurcold', 'neerja', 'neerjaex', 'neerjacold', 'auto'].includes(id);
  if (persona === 'maddie') {
    return hindi
      ? 'Namaste. Main Maddie hoon. Aaj hum milkar kuch accha karenge.'
      : 'Hi. I am Maddie. Let us make today a good day.';
  }
  return hindi
    ? 'Namaste! Main Raven hoon. Aaj hum milkar kuch accha karenge!'
    : 'Hi! I am Raven. Let us make today a lovely day!';
}

$('voiceSelect').addEventListener('change', (ev) => {
  setCurrentVoice(ev.target.value);
  store.set(SETTINGS_KEY, settings);
  toast(personaName() + ' ki awaaz set ho gayi');
  speak(voiceSample(ev.target.value), true, persona === 'maddie' ? 'neutral' : 'happy');
});
$('btnVoiceTest').addEventListener('click', () => {
  speak(voiceSample(currentVoice()), true, persona === 'maddie' ? 'neutral' : 'happy');
});
$('autoSpeak').addEventListener('change', (ev) => {
  settings.autospeak = ev.target.checked;
  store.set(SETTINGS_KEY, settings);
  $('btnVoiceToggle').textContent = settings.autospeak ? '🔊' : '🔇';
  if (!settings.autospeak) stopSpeaking();
});
$('liteToggle').addEventListener('change', (ev) => {
  settings.lite = !!ev.target.checked;
  store.set(SETTINGS_KEY, settings);
  applyLite();
  toast(settings.lite ? 'Lite mode ON — ab app smooth chalegi' : 'Full 3D mode ON — phone thoda slow ho sakta hai');
});
$('btnClearChat').addEventListener('click', () => {
  history = [];
  store.set(CHAT_KEY, history);
  renderChat();
  toast('Chat history clear ho gayi');
});

// ---------- update check (APK) ----------
async function checkApkUpdate() {
  if (!(window.AndroidApp && typeof window.AndroidApp.getVersionCode === 'function')) return;
  try {
    const current = Number(window.AndroidApp.getVersionCode()) || 0;
    const res = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { Accept: 'application/vnd.github+json' } });
    if (!res.ok) return;
    const data = await res.json();
    const m = /^apk-(\d+)$/.exec(data.tag_name || '');
    if (!m) return;
    const latest = parseInt(m[1], 10);
    if (latest > current) {
      const btn = $('btnUpdate');
      btn.classList.remove('hidden');
      const asset = (data.assets || []).find((a) => a.name === 'maddie.apk');
      btn.onclick = () => {
        const url = asset ? asset.browser_download_url : `https://github.com/${REPO}/releases/latest/download/maddie.apk`;
        try {
          if (window.AndroidApp && window.AndroidApp.openUrl) window.AndroidApp.openUrl(url);
          else window.location.href = url;
        } catch (_) { window.location.href = url; }
      };
      toast('Maddie ka naya version aa gaya hai ✨', 'Update', () => btn.click());
    }
  } catch (_) { /* offline is fine */ }
}

// ---------- service worker + updates ----------
let hadController = false;
function setupSW() {
  if (!('serviceWorker' in navigator)) return;
  hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('./sw.js', { scope: './' }).then((reg) => {
    reg.addEventListener('updatefound', () => {
      const nw = reg.installing;
      if (!nw) return;
      nw.addEventListener('statechange', () => {
        if (nw.state === 'installed' && navigator.serviceWorker.controller) {
          toast('Naya version aa gaya ✨', 'Reload', () => location.reload());
        }
      });
    });
  }).catch(() => {});
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadController) toast('Maddie update ho gayi ✨', 'Reload', () => location.reload());
  });
}

// ---------- init ----------
function greetingLine() {
  const h = new Date().getHours();
  const nameM = memory.map((x) => /^User ka naam (.+) hai$/.exec(x)).find(Boolean);
  const nm = nameM ? ' ' + nameM[1] : '';
  if (panicActive()) {
    const d = daysUntilExam();
    return persona === 'maddie'
      ? `Exam paas hai${nm}... ${d === 0 ? 'aaj' : d + ' din'}. Panic mat karo. Chalo start karte hain.`
      : `Exam paas hai${nm}! ${d === 0 ? 'Aaj' : d + ' din'} bache hain. Main saath hoon, chalo padhte hain!`;
  }
  if (persona === 'maddie') {
    if (h < 5) return 'Itni raat tak jaag rahe ho? ... Theek hai, par thoda rest bhi karo.';
    if (h < 12) return 'Good morning' + nm + '. ...Aa gaye. Chalo aaj kuch karte hain.';
    if (h < 17) return 'Hmm' + nm + '. Paani peeyo. Uske baad baat karte hain.';
    if (h < 22) return 'Good evening' + nm + '. Aaj kaisa gaya? ...Sach batao.';
    return 'Raat ho gayi' + nm + '. Jyada jaag mat raho. ...Main bhi yahin hoon.';
  }
  if (h < 5) return 'Itni raat tak jaag rahe ho? Main saath hoon, par thoda rest bhi karlo ~';
  if (h < 12) return 'Good morning' + nm + '! Aaj ka din accha banate hain ✨';
  if (h < 17) return 'Heyy' + nm + '! Dhoop acchi hai, thoda paani bhi peelo na ~';
  if (h < 22) return 'Good evening' + nm + '! Aaj kaisa gaya?';
  return 'Raat ho gayi' + nm + '. Thoda relax karke so jao na ~';
}

function preloadClips() {
  CLIP_NAMES.forEach((n) => { const im = new Image(); im.src = clipUrl(n); });
}

function restorePomo() {
  const saved = store.get(POMO_KEY, null);
  if (!saved || !POMO_SETTING_KEYS[saved.mode]) return;
  pomo.mode = saved.mode;
  pomo.cycle = Math.max(0, Number(saved.cycle) || 0);
  const dur = pomoDuration(pomo.mode);
  if (saved.running && Number(saved.endAt) > Date.now()) {
    pomo.running = true;
    pomo.endAt = Number(saved.endAt);
    pomo.remaining = Math.max(0, (pomo.endAt - Date.now()) / 1000);
    startPomoTick();
  } else {
    pomo.running = false;
    pomo.endAt = 0;
    const rem = Number(saved.remaining);
    pomo.remaining = (rem > 1 && rem <= dur) ? rem : dur;
  }
}

// ---------- 3D lobby: particles, parallax, squad characters, intro ----------
const KAI_LINES = ['Yo. Focus mode on? Main hoon na.', 'Aaj ka target clear hai? Chalo shuru karein.', 'Cool rehna. Ek step at a time.'];
const LUNA_LINES = ['Hii! Aaj padhai ka mood hai? Main sath hoon!', 'Tum kar loge, mujhe pura vishwas hai!', 'Thoda paani peeke start karo na ~'];
let lobbyFxStarted = false;
function initLobby3D() {
  const intro = $('lobbyIntro');
  const reveal = () => {
    document.body.classList.add('lobby-ready');
    if (intro) intro.classList.add('done');
    setTimeout(() => { if (intro && intro.parentNode) intro.parentNode.removeChild(intro); }, 900);
  };
  let introSeen = false;
  try { introSeen = sessionStorage.getItem('maddie.introSeen') === '1'; } catch (_) { /* ignore */ }
  if (intro && !lobbyLite && !introSeen) {
    try { sessionStorage.setItem('maddie.introSeen', '1'); } catch (_) { /* ignore */ }
    intro.addEventListener('pointerdown', reveal, { once: true });
    setTimeout(reveal, 950);
  } else {
    reveal();
  }

  // Lobby squad interactions (do not trigger pet tap).
  const kai = $('charKai');
  const luna = $('charLuna');
  const wireChar = (btn, lines) => {
    if (!btn) return;
    let idx = 0;
    ['pointerdown', 'pointerup', 'click'].forEach((ev) => btn.addEventListener(ev, (e) => e.stopPropagation()));
    btn.addEventListener('click', () => {
      btn.classList.remove('talking');
      void btn.offsetWidth;
      btn.classList.add('talking');
      setTimeout(() => btn.classList.remove('talking'), 1900);
      const line = lines[idx++ % lines.length];
      bubble(line, 3600);
      chime('break');
      spawnSticker('sparkle');
      try { if (navigator.vibrate) navigator.vibrate(8); } catch (_) {}
    });
  };
  wireChar(kai, KAI_LINES);
  wireChar(luna, LUNA_LINES);

  // Pointer parallax for background / stage layers.
  window.addEventListener('pointermove', (ev) => {
    if (ev.pointerType === 'touch') return;
    const nx = (ev.clientX / window.innerWidth) * 2 - 1;
    const ny = (ev.clientY / window.innerHeight) * 2 - 1;
    document.documentElement.style.setProperty('--par-x', nx.toFixed(3));
    document.documentElement.style.setProperty('--par-y', ny.toFixed(3));
  }, { passive: true });

  // 3D glare tilt on quick-deck cards.
  document.querySelectorAll('.q-card').forEach((card) => {
    card.addEventListener('pointermove', (ev) => {
      const r = card.getBoundingClientRect();
      const x = ((ev.clientX - r.left) / r.width) * 100;
      const y = ((ev.clientY - r.top) / r.height) * 100;
      card.style.setProperty('--gx', x.toFixed(1) + '%');
      card.style.setProperty('--gy', y.toFixed(1) + '%');
    }, { passive: true });
    card.addEventListener('pointerleave', () => { card.style.setProperty('--gx', '50%'); card.style.setProperty('--gy', '20%'); });
  });

  // Floating petals + holo sparkles canvas.
  const canvas = $('fxCanvas');
  if (!canvas || lobbyFxStarted || lobbyLite) return;
  lobbyFxStarted = true;
  const ctx = canvas.getContext('2d');
  let W = 0, H = 0, dpr = 1;
  const resize = () => {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth; H = window.innerHeight;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  resize();
  window.addEventListener('resize', resize);
  const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const petals = Array.from({ length: reduce ? 8 : 26 }, () => ({
    x: Math.random() * W, y: Math.random() * H,
    s: 4 + Math.random() * 7, vy: 0.25 + Math.random() * 0.65,
    vx: -0.35 + Math.random() * 0.7, r: Math.random() * Math.PI * 2,
    vr: -0.018 + Math.random() * 0.036, a: 0.3 + Math.random() * 0.55,
    hue: Math.random() < 0.45 ? '255,182,208' : '255,225,168', star: Math.random() < 0.25
  }));
  let last = 0;
  const tick = (t) => {
    if (!document.hidden && t - last > 28) {
      last = t;
      const night = document.body.classList.contains('night');
      ctx.clearRect(0, 0, W, H);
      for (const p of petals) {
        p.y += p.vy * (night ? 0.75 : 1); p.x += p.vx; p.r += p.vr;
        if (p.y > H + 20) { p.y = -20; p.x = Math.random() * W; }
        if (p.x < -20) p.x = W + 20; else if (p.x > W + 20) p.x = -20;
        ctx.save();
        ctx.translate(p.x, p.y); ctx.rotate(p.r);
        ctx.globalAlpha = p.a * (night ? 0.75 : 1);
        if (p.star) {
          ctx.fillStyle = 'rgba(190,245,255,0.95)';
          ctx.shadowColor = 'rgba(130,230,255,0.9)'; ctx.shadowBlur = 8;
          ctx.beginPath();
          ctx.moveTo(0, -p.s); ctx.lineTo(p.s * 0.28, -p.s * 0.28); ctx.lineTo(p.s, 0);
          ctx.lineTo(p.s * 0.28, p.s * 0.28); ctx.lineTo(0, p.s); ctx.lineTo(-p.s * 0.28, p.s * 0.28);
          ctx.lineTo(-p.s, 0); ctx.lineTo(-p.s * 0.28, -p.s * 0.28); ctx.closePath(); ctx.fill();
        } else {
          ctx.fillStyle = `rgba(${p.hue},0.9)`;
          ctx.beginPath();
          ctx.ellipse(0, 0, p.s, p.s * 0.55, 0, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

function init() {
  applyLite();
  renderVoiceSelect();
  renderChat();
  renderSettings();
  applyPersona();
  applyGiftTheme();
  updateNightMode();
  restorePomo();
  $('pomoTask').value = settings.pomoTask || '';
  regenEnergy();
  updateGameUI();
  renderPomo();
  renderDiary();
  preloadClips();
  refreshBattery();

  setTimeout(() => { bubble(greetingLine(), 5600); }, 800);

  // Dream Mode: late night + no activity -> next morning dream story.
  maybeShowDream();
  // Shadow Mode sulky check (if user was away too long).
  checkSulky();
  // Save lastSeen + Shadow config for the native floating service.
  markActive();
  scheduleShadowCheck(Math.max(120000, Math.round(shadowIntervalMs() * 0.6)));
  if (isNightNow()) setTimeout(ensureNightDiary, 2400);

  // idle chatter on home
  setInterval(() => {
    if (document.hidden || chatOpen || document.querySelector('.sheet:not(.hidden)') || pomo.running) return;
    const line = pick(getLines('idle'), lastIdleLine);
    lastIdleLine = line;
    bubble(line, 5200);
    if (Math.random() < 0.6) {
      setMood(persona === 'maddie' ? pick(['neutral', 'content', 'thinking', 'annoyed']) : pick(['happy', 'content', 'thinking', 'neutral']), { stickers: false });
      spawnSticker(pick(persona === 'maddie' ? ['sparkle', 'content', 'smug', 'shy'] : ['sparkle', 'content', 'happy', 'love', 'shy'], currentClip));
    }
  }, 42000);

  // energy regen + daily reset + exam/night/date checks
  setInterval(() => {
    regenEnergy();
    const before = game.dayKey;
    if (before !== todayKey()) { game = loadGame(); }
    updateNightMode();
    updateGameUI();
  }, 30000);
  setInterval(() => { refreshBattery(); updateExamUI(); }, 60000);

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      stopSpeaking();
      updateShadowConfig();
    } else {
      regenEnergy();
      updateGameUI();
      updateNightMode();
      refreshBattery();
      if (pomo.running) renderPomo();
      checkSulky();
      markActive();
    }
  });

  initLobby3D();
  setupSW();
  checkApkUpdate();
}
let lastIdleLine = '';

init();
