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

let settings = Object.assign({
  voice: 'auto', autospeak: true,
  pomoFocus: 25, pomoBreak: 5, pomoLong: 15, pomoTask: ''
}, store.get(SETTINGS_KEY, {}));
settings.pomoFocus = [15, 25, 40, 50].includes(Number(settings.pomoFocus)) ? Number(settings.pomoFocus) : 25;
settings.pomoBreak = [5, 10, 15].includes(Number(settings.pomoBreak)) ? Number(settings.pomoBreak) : 5;
settings.pomoLong = [10, 15, 20, 25].includes(Number(settings.pomoLong)) ? Number(settings.pomoLong) : 15;
if (typeof settings.pomoTask !== 'string') settings.pomoTask = '';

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
  { id: 'swaracute', group: 'Cute Hindi', label: 'Swara Cute · pyaari Hindi (female)' },
  { id: 'madhurcute', group: 'Cute Hindi', label: 'Madhur Cute · pyaari Hindi (male)' },
  { id: 'neerja', group: 'Indian voices', label: 'Neerja · Indian English' },
  { id: 'neerjaex', group: 'Indian voices', label: 'Neerja Expressive · Indian English' },
  { id: 'swara', group: 'Indian voices', label: 'Swara · natural Hindi' },
  { id: 'madhur', group: 'Indian voices', label: 'Madhur · natural Hindi (male)' }
];
if (!VOICES.some((v) => v.id === settings.voice)) settings.voice = 'auto';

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

function clipUrl(name) { return 'clips/' + name + '.webp'; }

function setPetClip(name) {
  if (!CLIP_NAMES.includes(name)) name = 'neutral';
  currentClip = name;
  const img = $('petClip');
  const want = clipUrl(name);
  if (!img.src.endsWith('/' + want)) img.src = want;
}

function setMood(mood, opts = {}) {
  if (!MOOD_CLIPS[mood]) mood = 'neutral';
  baseMood = mood;
  clearTimeout(clipRevertTimer);
  moodToken++;
  const clip = pick(MOOD_CLIPS[mood], currentClip);
  setPetClip(clip);
  if (opts.stickers !== false) spawnStickersForMood(mood, opts.extra ?? 1);
}

function reactClip(name, ms = 4200) {
  clearTimeout(clipRevertTimer);
  const token = ++moodToken;
  setPetClip(name);
  clipRevertTimer = setTimeout(() => {
    if (token !== moodToken) return;
    setPetClip(pick(MOOD_CLIPS[baseMood] || MOOD_CLIPS.neutral, currentClip));
  }, ms);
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

function tiltFromPoint(ev) {
  const rect = stage.getBoundingClientRect();
  const nx = Math.max(-1, Math.min(1, ((ev.clientX - rect.left) / rect.width) * 2 - 1));
  const ny = Math.max(-1, Math.min(1, ((ev.clientY - rect.top) / rect.height) * 2 - 1));
  $('petTilt').style.transform = `translate3d(${(nx * -10).toFixed(1)}px, ${(ny * -6).toFixed(1)}px, 0) rotate(${(nx * 5).toFixed(2)}deg) scale(${(1 - ny * 0.025).toFixed(3)})`;
}
function resetTilt() { $('petTilt').style.transform = 'translate3d(0, 0, 0) rotate(0deg) scale(1)'; }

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

function reactToTap() {
  if (chatOpen) return;
  if (Date.now() - lastGift < 180) return;
  const clip = pick(TAP_CLIPS, currentClip);
  reactClip(clip, 3800);
  petBoing();
  spawnSticker(clip);
  setTimeout(() => spawnSticker(pick(['sparkle', 'love', 'starstruck', 'happy'], clip)), 160);
  const line = pick(TAP_LINES, lastTapLine);
  lastTapLine = line;
  petLineVoice(line, 3200, pick(['happy', 'happy', 'love', 'excited']));
  tapBondReward();
  try { if (navigator.vibrate) navigator.vibrate(8); } catch (_) { /* ignore */ }
}

function doubleTapReact() {
  if (chatOpen) return;
  const clip = pick(['excited', 'starstruck', 'sparkle'], currentClip);
  reactClip(clip, 3600);
  petBoing();
  spawnSticker('starstruck');
  setTimeout(() => spawnSticker('happy'), 140);
  setTimeout(() => spawnSticker('sparkle'), 280);
  const line = pick(DOUBLE_LINES, lastDoubleLine);
  lastDoubleLine = line;
  petLineVoice(line, 3400, 'excited');
  tapBondReward();
  try { if (navigator.vibrate) navigator.vibrate([8, 30, 8]); } catch (_) { /* ignore */ }
}

function cuddlePet() {
  if (chatOpen) return;
  const clip = pick(['love', 'shy', 'content'], currentClip);
  reactClip(clip, 4400);
  petBoing();
  spawnSticker('love');
  setTimeout(() => spawnSticker('sparkle'), 150);
  const line = pick(CUDDLE_LINES, lastCuddleLine);
  lastCuddleLine = line;
  petLineVoice(line, 3600, 'love');
  tapBondReward();
  try { if (navigator.vibrate) navigator.vibrate([12, 40, 12]); } catch (_) { /* ignore */ }
}

function pettingReact() {
  if (chatOpen) return;
  const clip = pick(['happy', 'content', 'love'], currentClip);
  reactClip(clip, 3200);
  spawnSticker('love');
  spawnSticker('sparkle');
  const line = pick(PETTING_LINES, lastPettingLine);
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
    bond: 120, xp: 30, energy: 100, lastEnergyAt: Date.now(),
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
  g.totalFocusMin = Number(g.totalFocusMin) || 0;
  if (!saved) { g.bond = 120; g.xp = 30; g.energy = 100; }
  return g;
}
let game = loadGame();
function saveGame() { store.set(GAME_KEY, game); }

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
  el.textContent = next ? 'Mission: ' + next.title : 'Maddie ko tap karke dekho';
}

function updateGameUI() {
  const level = Math.floor(game.xp / 100) + 1;
  const pct = game.xp % 100;
  $('levelNum').textContent = String(level);
  $('levelBadge').style.setProperty('--xp', String(pct));
  $('energyText').textContent = Math.round(game.energy) + '/100';
  $('energyBar').style.width = Math.max(0, Math.min(100, game.energy)) + '%';
  $('bondNum').textContent = game.bond.toLocaleString('en-IN');
  const next = MISSIONS.find((m) => !game.questsClaimed[m.id]);
  if (next) {
    $('questText').textContent = next.title;
    $('questProgress').textContent = Math.min(game.day[next.key] || 0, next.goal) + '/' + next.goal;
  } else {
    $('questText').textContent = 'Aaj ke saare missions poore! 🎉';
    $('questProgress').textContent = '5/5';
  }
  updateTaskPill();
  if (!$('missionsSheet').classList.contains('hidden')) renderMissions();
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
    const v = settings.voice;
    const hindiSelected = ['swara', 'madhur', 'swaracute', 'madhurcute'].includes(v);
    const hinglishHits = (text.match(HINGLISH_HINT_RE) || []).length;
    const hindiVoice = hindiSelected || dev || (v === 'auto' && hinglishHits >= 2);
    const indianEnglish = ['neerja', 'neerjaex'].includes(v);
    const cute = ['ana', 'maisie', 'swaracute', 'madhurcute'].includes(v) || v === 'auto';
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
    u.rate = Math.max(0.7, Math.min(1.3, (cute ? 1.04 : 0.98) * tone.rate));
    u.pitch = Math.max(0.8, Math.min(1.5, (cute ? 1.22 : 1.08) * tone.pitch));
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
  const key = settings.voice + '|' + mood + '|' + text;
  let blob = audioCache.get(key);
  if (blob) {
    audioCache.delete(key);
    audioCache.set(key, blob);
    return blob;
  }
  const res = await fetch(`${API}/api/tts?text=${encodeURIComponent(text)}&voice=${encodeURIComponent(settings.voice)}&mood=${encodeURIComponent(mood)}`, { headers: CLIENT_HEADERS });
  if (!res.ok) throw new Error('tts_' + res.status);
  blob = await res.blob();
  if (blob.size < 200) throw new Error('tts_small');
  if (audioCache.size > 80) audioCache.delete(audioCache.keys().next().value);
  audioCache.set(key, blob);
  return blob;
}

function playAudioBlob(blob, token) {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob);
    currentAudioUrl = url;
    const audio = new Audio(url);
    audio.preload = 'auto';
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

async function speak(text, force = false, mood = 'neutral') {
  if (!force && !settings.autospeak) return;
  const clean = cleanForSpeech(text);
  if (!clean) return;
  const tone = SPEECH_MOODS.has(mood) ? mood : 'neutral';
  const dedupeKey = settings.voice + '|' + tone + '|' + clean;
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
    const ok = await playAudioBlob(cur.blob, token);
    if (token !== speechToken) return;
    if (!ok) {
      browserSpeak(chunks.slice(i).join(' '), tone);
      return;
    }
  }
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
    w.textContent = 'Hi! Main Maddie hoon 💜 Kuch bhi bolo — khush ho, sad ho, padhai ka sawal ho, ya bas timepass. Main samajhti hoon aur yaad bhi rakhti hoon.';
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
  if (/(sad|dukh|rona|stress|tired|thak|akela|lonely|pareshan|mood off|low|anxious|ghabrahat)/.test(t)) {
    return { reply: pick(OFFLINE_REPLIES.sad), mood: 'sad', action: 'none' };
  }
  if (/(love|pyaar|miss|yaad|cutie|sweet|jaan)/.test(t)) {
    return { reply: pick(OFFLINE_REPLIES.love), mood: 'love', action: 'none' };
  }
  if (/(joke|hasao|funny|majak|mazak)/.test(t)) {
    return { reply: pick(OFFLINE_REPLIES.joke), mood: 'happy', action: 'none' };
  }
  if (/(plan|routine|schedule|time ?table)/.test(t)) {
    return { reply: 'Simple plan: 25 min ek chhota topic, 5 min break, phir 10 min revise. Bolo, kis subject se shuru karein?', mood: 'thinking', action: 'focus' };
  }
  if (/\b(hi|hello|hey|namaste|hii+|kaise ho|kya haal|good morning|good night)\b/.test(t)) {
    return { reply: pick(OFFLINE_REPLIES.happy), mood: 'happy', action: 'none' };
  }
  return { reply: pick(OFFLINE_REPLIES.default), mood: 'happy', action: 'none' };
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

  let result = null;
  if (API) {
    try {
      const payload = {
        messages: history.slice(-12).map((m) => ({ role: m.role, content: m.content })),
        memory: memory.slice(-12),
        localTime: new Date().toString()
      };
      const res = await fetch(`${API}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...CLIENT_HEADERS },
        body: JSON.stringify(payload)
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.reply) {
        result = { reply: data.reply, mood: data.mood || 'happy', action: ACTION_KEYS.has(data.action) ? data.action : 'none' };
      } else if (res.status === 429) {
        result = { reply: 'Hehe, thoda dheere! Main ek minute me phir ready ho jaungi ~', mood: 'sleepy', action: 'none' };
      } else {
        console.warn('chat api error', res.status, data);
      }
    } catch (e) {
      console.warn('chat network error', e);
    }
  }
  if (!result) result = localReply(text);

  showTyping(false);
  sending = false;
  const petMsg = { role: 'assistant', content: result.reply, mood: result.mood, action: result.action || 'none', ts: Date.now() };
  history.push(petMsg);
  store.set(CHAT_KEY, history.slice(-100));
  addMsgEl('assistant', petMsg.content, petMsg.ts);
  if (petMsg.action && petMsg.action !== 'none') addActionEl(petMsg.action);
  scrollChat();
  setMood(petMsg.mood);
  const shortLine = petMsg.content.length > 150 ? petMsg.content.slice(0, 150).trimEnd() + '…' : petMsg.content;
  bubble(shortLine, 4200);
  speak(petMsg.content, false, petMsg.mood);
  bumpDay('chat');
  if (petMsg.action && petMsg.action !== 'none') {
    const act = petMsg.action;
    setTimeout(() => { if (chatOpen) closeChatAndThen(() => runAction(act)); }, 900);
  }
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
  $('chatStatus').textContent = on ? 'sun rahi hoon...' : 'online · tumhari smart dost';
}

window.onNativeVoice = (text) => {
  setListening(false);
  if (typeof text === 'string' && text.trim()) sendMessage(text);
};
window.onNativeVoiceCancel = () => { setListening(false); $('chatStatus').textContent = 'online · tumhari smart dost'; };
window.onNativeVoiceError = (code) => {
  setListening(false);
  $('chatStatus').textContent = 'online · tumhari smart dost';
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
    recognition.onend = () => { setListening(false); if (got) $('chatStatus').textContent = 'online · tumhari smart dost'; };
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
    if (left <= 0) completePomo();
    else { pomo.remaining = left; renderPomo(); }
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
    const tip = task ? `"${task}" — chalo shuru! Main dhyan rakhti hoon ~` : pick(FOCUS_LINES);
    $('pomoTip').textContent = tip;
    setMood('thinking', { stickers: false });
    bubble(tip, 4200);
  } else {
    const tip = pick(BREAK_LINES);
    $('pomoTip').textContent = tip;
    setMood(pomo.mode === 'long' ? 'content' : 'happy');
    bubble(tip, 4200);
  }
}

function pausePomo() {
  if (!pomo.running) return;
  pomo.remaining = Math.max(0, (pomo.endAt - Date.now()) / 1000);
  pomo.running = false;
  clearInterval(pomoTick);
  savePomo();
  renderPomo();
  setMood('neutral', { stickers: false });
  bubble('Ruk gaye? Koi baat nahi, jab ready ho tab Resume dabao ~', 3200);
}

function resetPomo() {
  pomo.running = false;
  clearInterval(pomoTick);
  pomo.remaining = pomoDuration(pomo.mode);
  savePomo();
  renderPomo();
  setMood(pomo.mode === 'focus' ? 'neutral' : pomo.mode === 'long' ? 'content' : 'happy', { stickers: false });
  $('pomoTip').textContent = POMO_DEFAULT_TIPS[pomo.mode];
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
  $('pomoTip').textContent = POMO_DEFAULT_TIPS[mode];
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
  const tips = { focus: 'Chalo wapas focus! Ready ho na?', break: 'Chhota break le lo, phir milte hain ~', long: 'Long break ka time! Thoda relax karo ~' };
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
    line = pomo.cycle % 4 === 0
      ? `Ho gaya! Tumne kiya! Chaar focus sessions poore — ab long break lo, tum deserve karte ho 💜`
      : pick(['Ho gaya! Tumne kiya! Ab thoda rest karo ~', 'Yayy! Focus complete! Stretch karo, paani peeyo 💜']);
  } else {
    if (finished === 'long') pomo.cycle = 0;
    addBond(8);
    addXp(8);
    nextMode = 'focus';
    line = pick(['Break khatam! Chalo wapas focus karte hain ~', 'Ready ho? Ek kaam chuno aur shuru karte hain ✨', 'Break ho gaya. Main phir ready hoon!']);
  }
  pomo.mode = nextMode;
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
  bubble('Ahh... thoda better feel ho raha hai? Main hamesha yahin hoon 💜', 4800);
  chime('break');
  toast('Breathe complete! +12 ✦');
  speak('Ahh... thoda better feel ho raha hai? Main hamesha yahin hoon.', false, 'happy');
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

function openMood() {
  openSheet('moodSheet');
  $('moodResult').textContent = 'Sach batao, main sun rahi hoon ~';
  document.querySelectorAll('.mood-btn').forEach((b) => b.classList.remove('selected'));
}

function moodCheckin(mood) {
  const info = MOOD_CHECKIN[mood];
  if (!info) return;
  document.querySelectorAll('.mood-btn').forEach((b) => b.classList.toggle('selected', b.dataset.mood === mood));
  $('moodResult').textContent = info.line;
  setMood(mood, { extra: 2 });
  spawnSticker(pick(MOOD_STICKERS[mood] || ['content']));
  bubble(info.reply, 4800);
  speak(info.reply, false, mood);
  addBond(6);
  addXp(5);
  bumpDay('mood');
  petBoing();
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
function giftPet() {
  const now = Date.now();
  if (now - lastGift < 900) return;
  lastGift = now;
  game.energy = Math.max(0, game.energy - 3);
  addBond(10);
  addXp(6);
  bumpDay('gift');
  setMood('love', { extra: 2 });
  spawnSticker('love');
  spawnSticker('happy');
  petBoing();
  const line = pick(['Yayy! Treat mil gayi! Tum best ho ~', 'Awww! Thank you! Main tumhe aur pyaar karti hoon 💜', 'Nom nom! Ab main double energy se tumhare saath hoon ✨']);
  bubble(line, 3600);
  speak(line, true, 'love');
  toast('Treat diya! +10 ✦');
  try { if (navigator.vibrate) navigator.vibrate(12); } catch (_) { /* ignore */ }
}
$('btnGift').addEventListener('click', giftPet);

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
    giftPet();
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
  $('voiceSelect').value = settings.voice;
  $('autoSpeak').checked = settings.autospeak;
  $('btnVoiceToggle').textContent = settings.autospeak ? '🔊' : '🔇';
  setupFloating();
  let v = 'Maddie · web app';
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
$('btnDiary').addEventListener('click', () => { openSheet('memorySheet'); renderMemory(); });
$('missionsClose').addEventListener('click', closeSheets);
$('memoryClose').addEventListener('click', closeSheets);
$('btnMemoryManage').addEventListener('click', () => { openSheet('memorySheet'); renderMemory(); });
$('btnEnergy').addEventListener('click', () => {
  toast(game.energy >= 95 ? 'Energy full hai! Maddie ready hai ✨' : 'Energy dheere dheere wapas aati hai. Thoda rest bhi karo ~');
});
$('btnBond').addEventListener('click', () => {
  const level = Math.floor(game.xp / 100) + 1;
  toast(`Level ${level} · Bond ${game.bond} ✦ — missions poore karke aur badhao!`);
});
$('levelBadge').addEventListener('click', () => {
  const level = Math.floor(game.xp / 100) + 1;
  toast(`Level ${level} — agle level tak ${100 - (game.xp % 100)} XP baaki ✨`);
});

$('voiceSelect').addEventListener('change', (ev) => {
  settings.voice = ev.target.value;
  store.set(SETTINGS_KEY, settings);
  toast('Awaaz set ho gayi');
  const sample = ['swara', 'madhur', 'swaracute', 'madhurcute', 'neerja', 'neerjaex', 'auto'].includes(settings.voice)
    ? 'Namaste! Main Maddie hoon. Aaj hum milkar kuch accha karenge!'
    : 'Hi! I am Maddie. Let us make today a lovely day!';
  speak(sample, true, 'happy');
});
$('btnVoiceTest').addEventListener('click', () => {
  const selected = VOICES.find((v) => v.id === settings.voice) || VOICES[0];
  const sample = ['swara', 'madhur', 'swaracute', 'madhurcute', 'neerja', 'neerjaex', 'auto'].includes(selected.id)
    ? 'Namaste! Main Maddie hoon. Aaj hum milkar kuch accha karenge!'
    : 'Hi! I am Maddie. Let us make today a lovely day!';
  speak(sample, true, 'happy');
});
$('autoSpeak').addEventListener('change', (ev) => {
  settings.autospeak = ev.target.checked;
  store.set(SETTINGS_KEY, settings);
  $('btnVoiceToggle').textContent = settings.autospeak ? '🔊' : '🔇';
  if (!settings.autospeak) stopSpeaking();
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

function init() {
  renderVoiceSelect();
  renderChat();
  renderSettings();
  restorePomo();
  $('pomoTask').value = settings.pomoTask || '';
  regenEnergy();
  updateGameUI();
  renderPomo();
  preloadClips();

  setTimeout(() => { bubble(greetingLine(), 5600); }, 800);

  // idle chatter on home
  setInterval(() => {
    if (document.hidden || chatOpen || document.querySelector('.sheet:not(.hidden)') || pomo.running) return;
    const line = pick(IDLE_LINES, lastIdleLine);
    lastIdleLine = line;
    bubble(line, 5200);
    if (Math.random() < 0.6) {
      setMood(pick(['happy', 'content', 'thinking', 'neutral']), { stickers: false });
      spawnSticker(pick(['sparkle', 'content', 'happy', 'love', 'shy'], currentClip));
    }
  }, 42000);

  // energy regen + daily reset check
  setInterval(() => {
    regenEnergy();
    const before = game.dayKey;
    if (before !== todayKey()) { game = loadGame(); }
    updateGameUI();
  }, 30000);

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stopSpeaking();
    else { regenEnergy(); updateGameUI(); if (pomo.running) renderPomo(); }
  });

  setupSW();
  checkApkUpdate();
}
let lastIdleLine = '';

init();
