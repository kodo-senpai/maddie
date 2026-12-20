// Maddie app: pet stage, chat + voice, pomodoro, settings, updates.
import { createPet } from './pet.js';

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

let settings = Object.assign({ voice: 'auto', autospeak: true }, store.get(SETTINGS_KEY, {}));
let history = store.get(CHAT_KEY, []);
if (!Array.isArray(history)) history = [];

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
  toastTimer = setTimeout(() => el.classList.add('hidden'), actionLabel ? 9000 : 3400);
}

// ---------- pet stage ----------
const canvas = $('petCanvas');
let pet = null;
try {
  pet = createPet(canvas);
} catch (e) {
  console.warn('3D pet failed, using image fallback', e);
  canvas.classList.add('hidden');
  $('petFallback').classList.remove('hidden');
}

function setPetEmotion(name) {
  if (pet) pet.setEmotion(name);
  const fb = $('petFallback');
  if (fb) fb.dataset.mood = name || 'neutral';
}

// doodles overlay (inline SVG + CSS animation)
const DOODLE_SVG = {
  heart: '<svg viewBox="0 0 24 24"><path fill="#ff5c8a" d="M12 21s-7.5-4.6-9.6-9.1C.9 8.4 2.8 4.6 6.4 4.1c2-.3 3.9.7 5.6 2.7 1.7-2 3.6-3 5.6-2.7 3.6.5 5.5 4.3 4 7.8C19.5 16.4 12 21 12 21z"/></svg>',
  star: '<svg viewBox="0 0 24 24"><path fill="#ffd166" d="M12 2l2.9 6.3 6.9.8-5.1 4.6 1.4 6.8L12 17.2 5.9 20.5l1.4-6.8L2.2 9.1l6.9-.8L12 2z"/></svg>',
  sparkle: '<svg viewBox="0 0 24 24"><path fill="#b9a6ff" d="M12 1.5c.6 5.4 2.1 8.6 9.5 10.5-7.4 1.9-8.9 5.1-9.5 10.5-.6-5.4-2.1-8.6-9.5-10.5C9.9 10.1 11.4 6.9 12 1.5z"/></svg>',
  drop: '<svg viewBox="0 0 24 24"><path fill="#7fd3ff" d="M12 2.5C9 7 5.5 10.7 5.5 15a6.5 6.5 0 0013 0c0-4.3-3.5-8-6.5-12.5z"/><circle cx="10" cy="15" r="1.4" fill="#d6f1ff"/></svg>',
  note: '<svg viewBox="0 0 24 24"><path fill="#ff9bd2" d="M18 3v11.2a3.6 3.6 0 11-2-3.2V6.6l-7 1.6v8.4a3.6 3.6 0 11-2-3.2V5.9L18 3z"/></svg>',
  anger: '<svg viewBox="0 0 24 24"><g stroke="#ff6b6b" stroke-width="2.6" stroke-linecap="round" fill="none"><path d="M5 8c2 0 3.5 1.5 3.5 3.5"/><path d="M19 8c-2 0-3.5 1.5-3.5 3.5"/><path d="M5 16c2 0 3.5-1.5 3.5-3.5"/><path d="M19 16c-2 0-3.5-1.5-3.5-3.5"/></g></svg>',
  dots: '<svg viewBox="0 0 34 16"><g fill="#d6ccff"><circle cx="6" cy="8" r="2.6"/><circle cx="17" cy="8" r="2.6" opacity=".7"/><circle cx="28" cy="8" r="2.6" opacity=".4"/></g></svg>'
};

const MOOD_DOODLES = {
  happy: ['sparkle', 'star'],
  sad: ['drop'],
  sleepy: ['zzz'],
  excited: ['star', 'star', 'sparkle'],
  thinking: ['dots'],
  love: ['heart', 'heart', 'heart'],
  angry: ['anger'],
  bored: ['dots'],
  neutral: ['sparkle']
};

function spawnDoodle(kind) {
  const host = $('doodles');
  if (!host) return;
  const el = document.createElement('span');
  const dur = 1.4 + Math.random() * 0.9;
  const dx = (Math.random() * 160 - 80).toFixed(0) + 'px';
  const dy = (-60 - Math.random() * 90).toFixed(0) + 'px';
  el.className = 'doodle' + (kind === 'zzz' ? ' zzz' : '');
  el.style.left = (42 + Math.random() * 16) + '%';
  el.style.top = (30 + Math.random() * 12) + '%';
  el.style.setProperty('--dx', dx);
  el.style.setProperty('--dy', dy);
  el.style.setProperty('--dur', dur + 's');
  if (kind === 'zzz') {
    el.textContent = 'Zzz';
    el.style.fontSize = (16 + Math.random() * 10) + 'px';
  } else {
    el.innerHTML = DOODLE_SVG[kind] || DOODLE_SVG.sparkle;
    el.style.width = el.style.height = (20 + Math.random() * 16) + 'px';
  }
  host.appendChild(el);
  setTimeout(() => el.remove(), dur * 1000 + 100);
}

function doodleForMood(mood, extra = 1) {
  const kinds = MOOD_DOODLES[mood] || MOOD_DOODLES.neutral;
  setPetEmotion(mood);
  kinds.forEach((k, i) => setTimeout(() => spawnDoodle(k), i * 160));
  for (let i = 0; i < extra; i++) setTimeout(() => spawnDoodle('sparkle'), 120);
}

// bubble + cute lines
let bubbleTimer = 0;
function bubble(text, ms = 5200) {
  $('bubbleText').textContent = text;
  $('bubble').classList.add('show');
  clearTimeout(bubbleTimer);
  bubbleTimer = setTimeout(() => $('bubble').classList.remove('show'), ms);
}

const IDLE_LINES = [
  'Hmm... aaj kuch accha hone wala hai, mujhe feel ho raha hai ~',
  'Heyy, paani peeya? Ek glass peelo na mere liye 🥤',
  'Main yahin hoon. Kabhi bhi baat karo na ~',
  'Thodi si aankhein band karke 3 deep breath lo... accha lagega.',
  'Tum mujhe tap karke dekhna, main jump karti hoon!',
  'Aaj tumne apne liye kuch kiya? Chhota sa bhi chalega ✨',
  'Itna chup kyu ho? Main sun rahi hoon...'
];

const TAP_LINES = [
  'Hehe! Phir se karo ~',
  'Yay! Main yahin hoon!',
  'Arey! Bina bole tap mat karo, sharm aati hai 😳',
  'Boop! Tumhara din accha ho ✨',
  'Hmm? Kuch chahiye tha?',
  'Main tumhara favorite pet hoon na?'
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
  if (arr.length === 1) return arr[0];
  let v = arr[Math.floor(Math.random() * arr.length)];
  if (v === avoid) v = arr[(arr.indexOf(v) + 1) % arr.length];
  return v;
}
let lastIdle = '';

// tap on stage
const stage = $('stage');
let pointerDown = false;
function stagePoint(ev) {
  const rect = stage.getBoundingClientRect();
  const nx = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
  const ny = ((ev.clientY - rect.top) / rect.height) * 2 - 1;
  return { nx, ny };
}
stage.addEventListener('pointermove', (ev) => {
  if (!pet) return;
  const { nx, ny } = stagePoint(ev);
  pet.setPointer(nx, ny, true);
});
stage.addEventListener('pointerleave', () => { if (pet) pet.setPointer(0, 0, false); });
stage.addEventListener('pointerdown', (ev) => {
  pointerDown = true;
  if (!pet) return;
  const { nx, ny } = stagePoint(ev);
  pet.setPointer(nx, ny, true);
});
stage.addEventListener('pointerup', (ev) => {
  if (!pointerDown) return;
  pointerDown = false;
  const rect = stage.getBoundingClientRect();
  const inside = ev.clientX >= rect.left && ev.clientX <= rect.right && ev.clientY >= rect.top && ev.clientY <= rect.bottom;
  if (!inside) return;
  reactToTap();
});
function reactToTap() {
  if (!chatOpen) {
    if (pet) pet.react();
    const cur = pet ? pet.getEmotion() : 'neutral';
    const mood = cur === 'neutral' || cur === 'bored' ? 'happy' : cur;
    setTimeout(() => spawnDoodle(mood === 'happy' ? 'sparkle' : (MOOD_DOODLES[mood] || ['sparkle'])[0]), 60);
    if (Math.random() < 0.75) bubble(pick(TAP_LINES), 3000);
    else setTimeout(() => spawnDoodle('star'), 200);
  }
}

// ---------- speech ----------
let currentAudio = null;
let currentAudioUrl = '';
const audioCache = new Map();

function stopSpeaking() {
  if (currentAudio) {
    try { currentAudio.pause(); } catch (_) { /* ignore */ }
    currentAudio = null;
  }
  if (currentAudioUrl) {
    URL.revokeObjectURL(currentAudioUrl);
    currentAudioUrl = '';
  }
  try { if ('speechSynthesis' in window) speechSynthesis.cancel(); } catch (_) { /* ignore */ }
}

function browserSpeak(text) {
  try {
    if (!('speechSynthesis' in window)) return;
    const u = new SpeechSynthesisUtterance(text);
    const dev = /[\u0900-\u097F]/.test(text);
    u.lang = dev ? 'hi-IN' : 'en-IN';
    u.rate = 1.03;
    u.pitch = 1.25;
    speechSynthesis.cancel();
    speechSynthesis.speak(u);
  } catch (_) { /* ignore */ }
}

async function speak(text) {
  if (!settings.autospeak) return;
  const clean = String(text || '').replace(/[*_`#~]/g, '').replace(/\s+/g, ' ').trim();
  if (!clean) return;
  stopSpeaking();
  if (!API) {
    browserSpeak(clean);
    return;
  }
  const key = settings.voice + '|' + clean;
  try {
    let blob = audioCache.get(key);
    if (!blob) {
      const res = await fetch(`${API}/api/tts?text=${encodeURIComponent(clean)}&voice=${encodeURIComponent(settings.voice)}`, { headers: CLIENT_HEADERS });
      if (!res.ok) throw new Error('tts_' + res.status);
      blob = await res.blob();
      if (blob.size < 200) throw new Error('tts_small');
      if (audioCache.size > 40) audioCache.delete(audioCache.keys().next().value);
      audioCache.set(key, blob);
    }
    const url = URL.createObjectURL(blob);
    currentAudioUrl = url;
    const audio = new Audio(url);
    currentAudio = audio;
    audio.onended = () => {
      if (currentAudio === audio) currentAudio = null;
      if (currentAudioUrl === url) { URL.revokeObjectURL(url); currentAudioUrl = ''; }
    };
    await audio.play();
  } catch (e) {
    // Fallback voice: phone's own speech synthesis
    browserSpeak(clean);
  }
}

// ---------- chat ----------
const chatScreen = $('chatScreen');
const messagesEl = $('messages');
const inputEl = $('chatInput');
let chatOpen = false;
let sending = false;

function fmtTime(ts) {
  try {
    return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch (_) {
    return '';
  }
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

function renderChat() {
  messagesEl.innerHTML = '';
  if (!history.length) {
    const w = document.createElement('div');
    w.className = 'msg welcome';
    w.textContent = 'Hi! Main Maddie hoon 💜 Kuch bhi bolo — khush ho, sad ho, ya bas timepass karna ho. Main sunungi.';
    messagesEl.appendChild(w);
    return;
  }
  history.slice(-80).forEach((m) => addMsgEl(m.role, m.content, m.ts));
  scrollChat();
}

function scrollChat() {
  requestAnimationFrame(() => {
    messagesEl.scrollTop = messagesEl.scrollHeight;
  });
}

function showTyping(on) {
  $('typing').classList.toggle('hidden', !on);
  if (on) scrollChat();
}

function openChat() {
  if (chatOpen) return;
  chatOpen = true;
  chatScreen.classList.remove('hidden');
  if (pet) pet.pause();
  renderChat();
  try { history.pushState({ maddieChat: true }, ''); } catch (_) { /* ignore */ }
}
function hideChat() {
  if (!chatOpen) return;
  chatOpen = false;
  chatScreen.classList.add('hidden');
  stopSpeaking();
  showTyping(false);
  if (pet) { pet.resume(); pet.setPointer(0, 0, false); }
}
function closeChat() {
  if (!chatOpen) return;
  if (window.history.state && window.history.state.maddieChat) {
    window.history.back(); // popstate will hide the chat
  } else {
    hideChat();
  }
}
window.addEventListener('popstate', () => {
  if (chatOpen) hideChat();
  closeSheets();
});

const OFFLINE_REPLIES = {
  sad: ['Main yahin hoon... tum akele nahi ho. Thoda saans lo, sab halka lagega ~',
        'Arey, aao main hood ke andar chhupa lungi. Thoda der baitho mere paas.'],
  love: ['Awww! Main bhi tumse bohot pyaar karti hoon 💜',
         'Tum best ho! Mujhe tumhare paas rehna bohot accha lagta hai ~'],
  happy: ['Hehe! Tumhari baat sunke mera din ban gaya ✨',
          'Aaj tum bahut cute lag rahe ho, sach me ~'],
  default: ['Hmm... abhi meri duniya thodi slow hai, par main tumhari baat sun rahi hoon ~',
            'Thoda sa rest lo na, main yahin hoon. Phir baat karte hain ~',
            'Main tumhare saath hoon. Ek deep breath lo, accha lagega.']
};

function localReply(text) {
  const t = text.toLowerCase();
  if (/(sad|dukh|rona|stress|tired|thak|akela|lonely|pareshan|mood off|low)/.test(t)) return { reply: pick(OFFLINE_REPLIES.sad), mood: 'sad' };
  if (/(love|pyaar|miss|yaad|cutie|sweet|jaan)/.test(t)) return { reply: pick(OFFLINE_REPLIES.love), mood: 'love' };
  if (/(hi|hello|hey|namaste|kaise ho|kya haal|good morning|good night)/.test(t)) return { reply: pick(OFFLINE_REPLIES.happy), mood: 'happy' };
  return { reply: pick(OFFLINE_REPLIES.default), mood: 'happy' };
}

async function sendMessage(rawText) {
  const text = String(rawText || '').trim();
  if (!text || sending) return;
  sending = true;
  const userMsg = { role: 'user', content: text.slice(0, 1000), ts: Date.now() };
  history.push(userMsg);
  store.set(CHAT_KEY, history.slice(-100));
  // drop welcome placeholder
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
        messages: history.slice(-12).map((m) => ({ role: m.role, content: m.content }))
      };
      const res = await fetch(`${API}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...CLIENT_HEADERS },
        body: JSON.stringify(payload)
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.reply) {
        result = { reply: data.reply, mood: data.mood || 'happy' };
      } else if (res.status === 429) {
        result = { reply: 'Hehe, thoda dheere! Main ek minute me phir ready ho jaungi ~', mood: 'sleepy' };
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
  const petMsg = { role: 'assistant', content: result.reply, mood: result.mood, ts: Date.now() };
  history.push(petMsg);
  store.set(CHAT_KEY, history.slice(-100));
  addMsgEl('assistant', petMsg.content, petMsg.ts);
  scrollChat();
  doodleForMood(petMsg.mood);
  bubble(petMsg.content, 4200);
  speak(petMsg.content);
}

$('chatForm').addEventListener('submit', (ev) => {
  ev.preventDefault();
  sendMessage(inputEl.value);
});
$('btnChat').addEventListener('click', openChat);
$('btnCloseChat').addEventListener('click', closeChat);
$('btnVoiceToggle').addEventListener('click', () => {
  settings.autospeak = !settings.autospeak;
  store.set(SETTINGS_KEY, settings);
  $('btnVoiceToggle').textContent = settings.autospeak ? '🔊' : '🔇';
  $('autoSpeak').checked = settings.autospeak;
  if (!settings.autospeak) stopSpeaking();
  toast(settings.autospeak ? 'Maddie bol ke jawab degi' : 'Maddie chup ho gayi 🤫');
});

// ---------- voice input ----------
const micBtn = $('btnMic');
let listening = false;
let recognition = null;

function setListening(on) {
  listening = on;
  micBtn.classList.toggle('listening', on);
  micBtn.textContent = on ? '⏹' : '🎤';
  $('chatStatus').textContent = on ? 'sun rahi hoon...' : 'online · tumhari dost';
}

window.onNativeVoice = (text) => {
  setListening(false);
  if (typeof text === 'string' && text.trim()) sendMessage(text);
};
window.onNativeVoiceCancel = () => {
  setListening(false);
};
window.onNativeVoiceError = (code) => {
  setListening(false);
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
  if (!SR) {
    toast('Is browser me voice nahi hai. Keyboard me likho na ~');
    return;
  }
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
    recognition.onend = () => {
      setListening(false);
      if (!got) $('chatStatus').textContent = 'online · tumhari dost';
    };
    recognition.start();
  } catch (e) {
    setListening(false);
    toast('Voice abhi nahi chal raha');
  }
});

// ---------- pomodoro ----------
const POMO_MODES = { focus: 25 * 60, break: 5 * 60 };
const RING_LEN = 2 * Math.PI * 52;
let pomo = {
  mode: 'focus',
  remaining: POMO_MODES.focus,
  running: false,
  endAt: 0
};
const savedPomo = store.get(POMO_KEY, null);
let pomoTick = 0;

function savePomo() {
  store.set(POMO_KEY, { mode: pomo.mode, remaining: pomo.remaining, running: pomo.running, endAt: pomo.endAt });
}

function pomoFmt(sec) {
  const s = Math.max(0, Math.round(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return String(m).padStart(2, '0') + ':' + String(r).padStart(2, '0');
}

function renderPomo() {
  const total = POMO_MODES[pomo.mode];
  const left = pomo.running ? Math.max(0, (pomo.endAt - Date.now()) / 1000) : pomo.remaining;
  $('pomoTime').textContent = pomoFmt(left);
  $('pomoLabel').textContent = pomo.mode === 'focus' ? 'Focus time' : 'Break time';
  const frac = Math.max(0, Math.min(1, left / total));
  const circle = $('ringProgress');
  circle.style.strokeDasharray = String(RING_LEN);
  circle.style.strokeDashoffset = String(RING_LEN * (1 - frac));
  document.querySelector('.ring-wrap').classList.toggle('break', pomo.mode === 'break');
  $('pomoStart').textContent = pomo.running ? 'Pause' : (pomo.remaining < POMO_MODES[pomo.mode] ? 'Resume' : 'Start');
  document.querySelectorAll('.pomo-modes .chip').forEach((c) => {
    c.classList.toggle('active', c.dataset.mode === pomo.mode);
  });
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
    if (!('Notification' in window)) return;
    if (Notification.permission !== 'granted') return;
    if (!document.hidden) return;
    new Notification(title, { body, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', tag: 'maddie-pomo' });
  } catch (_) { /* ignore */ }
}

function startPomoTick() {
  clearInterval(pomoTick);
  pomoTick = setInterval(() => {
    if (!pomo.running) return;
    const left = (pomo.endAt - Date.now()) / 1000;
    if (left <= 0) {
      completePomo();
    } else {
      pomo.remaining = left;
      renderPomo();
    }
  }, 300);
}

function startPomo() {
  if (pomo.running) return;
  pomo.running = true;
  pomo.endAt = Date.now() + pomo.remaining * 1000;
  askNotifyPermission();
  startPomoTick();
  savePomo();
  renderPomo();
  if (pomo.mode === 'focus') {
    setPetEmotion('thinking');
    $('pomoTip').textContent = pick(FOCUS_LINES);
  } else {
    const line = pick(BREAK_LINES);
    $('pomoTip').textContent = line;
    doodleForMood('happy');
  }
  bubble($('pomoTip').textContent, 4500);
}

function pausePomo() {
  if (!pomo.running) return;
  pomo.remaining = Math.max(0, (pomo.endAt - Date.now()) / 1000);
  pomo.running = false;
  clearInterval(pomoTick);
  savePomo();
  renderPomo();
  setPetEmotion('neutral');
}

function resetPomo() {
  pomo.running = false;
  clearInterval(pomoTick);
  pomo.remaining = POMO_MODES[pomo.mode];
  savePomo();
  renderPomo();
  setPetEmotion('neutral');
  $('pomoTip').textContent = pomo.mode === 'focus'
    ? 'Main yahin hoon. Tum apna kaam karo, main dhyan rakhti hoon ~'
    : 'Break me thoda rest karo. Main saath hoon ~';
}

function setPomoMode(mode) {
  if (!POMO_MODES[mode]) return;
  pomo.mode = mode;
  pomo.running = false;
  clearInterval(pomoTick);
  pomo.remaining = POMO_MODES[mode];
  savePomo();
  renderPomo();
  setPetEmotion(mode === 'break' ? 'happy' : 'neutral');
  $('pomoTip').textContent = mode === 'focus'
    ? 'Main yahin hoon. Tum apna kaam karo, main dhyan rakhti hoon ~'
    : 'Break me thoda rest karo. Main saath hoon ~';
}

function completePomo() {
  const wasFocus = pomo.mode === 'focus';
  pomo.running = false;
  clearInterval(pomoTick);
  pomo.mode = wasFocus ? 'break' : 'focus';
  pomo.remaining = POMO_MODES[pomo.mode];
  savePomo();
  renderPomo();
  const line = pick(wasFocus ? BREAK_LINES : FOCUS_LINES);
  $('pomoTip').textContent = line;
  if (pet) { pet.hop(0.55); }
  doodleForMood(wasFocus ? 'excited' : 'happy', 2);
  bubble(line, 5000);
  chime(wasFocus ? 'break' : 'focus');
  try { if (navigator.vibrate) navigator.vibrate([200, 100, 200]); } catch (_) { /* ignore */ }
  notify(wasFocus ? 'Break time! 💜' : 'Focus time! ⏳', wasFocus ? 'Tumne kiya! Ab thoda rest karo ~' : 'Chalo, wapas focus karte hain ~');
  if (chatOpen) speak(line);
}

$('btnPomo').addEventListener('click', () => {
  $('pomoSheet').classList.remove('hidden');
  renderPomo();
  if (pomo.mode === 'focus' && !pomo.running) setPetEmotion('neutral');
});
$('pomoClose').addEventListener('click', () => $('pomoSheet').classList.add('hidden'));
$('pomoSheet').addEventListener('click', (ev) => { if (ev.target === $('pomoSheet')) $('pomoSheet').classList.add('hidden'); });
$('pomoStart').addEventListener('click', () => { if (pomo.running) pausePomo(); else startPomo(); });
$('pomoReset').addEventListener('click', resetPomo);
document.querySelectorAll('.pomo-modes .chip').forEach((c) => {
  c.addEventListener('click', () => setPomoMode(c.dataset.mode));
});

// ---------- settings ----------
function renderSettings() {
  $('voiceSelect').value = settings.voice;
  $('autoSpeak').checked = settings.autospeak;
  $('btnVoiceToggle').textContent = settings.autospeak ? '🔊' : '🔇';
  let v = 'Maddie · web app';
  try {
    if (window.AndroidApp && window.AndroidApp.getVersionName) {
      v = 'Maddie app v' + window.AndroidApp.getVersionName() + ' (APK)';
    }
  } catch (_) { /* ignore */ }
  $('appVersion').textContent = v;
}
$('btnSettings').addEventListener('click', () => {
  renderSettings();
  $('settingsSheet').classList.remove('hidden');
});
$('settingsClose').addEventListener('click', () => $('settingsSheet').classList.add('hidden'));
$('settingsSheet').addEventListener('click', (ev) => { if (ev.target === $('settingsSheet')) $('settingsSheet').classList.add('hidden'); });
$('voiceSelect').addEventListener('change', (ev) => {
  settings.voice = ev.target.value;
  store.set(SETTINGS_KEY, settings);
  toast('Awaaz set ho gayi');
  speak('Hi! Main Maddie hoon.');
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

function closeSheets() {
  $('pomoSheet').classList.add('hidden');
  $('settingsSheet').classList.add('hidden');
}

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
    if (hadController) {
      toast('Maddie update ho gayi ✨', 'Reload', () => location.reload());
    }
  });
}

// ---------- init ----------
function init() {
  renderChat();
  renderSettings();
  $('btnVoiceToggle').textContent = settings.autospeak ? '🔊' : '🔇';
  renderPomo();

  // restore running pomodoro
  if (savedPomo && POMO_MODES[savedPomo.mode]) {
    pomo.mode = savedPomo.mode;
    pomo.running = !!savedPomo.running && savedPomo.endAt > Date.now();
    if (pomo.running) {
      pomo.endAt = savedPomo.endAt;
      pomo.remaining = Math.max(0, (pomo.endAt - Date.now()) / 1000);
      startPomoTick();
      setPetEmotion(pomo.mode === 'focus' ? 'thinking' : 'happy');
    } else {
      pomo.running = false;
      pomo.remaining = savedPomo.remaining > 0 && savedPomo.remaining <= POMO_MODES[pomo.mode] ? savedPomo.remaining : POMO_MODES[pomo.mode];
    }
    renderPomo();
  }

  // intro bubble
  setTimeout(() => bubble(pick(IDLE_LINES), 5200), 900);

  // idle chatter (only while home is visible)
  setInterval(() => {
    if (document.hidden || chatOpen || !$('pomoSheet').classList.contains('hidden')) return;
    if (pomo.running) return;
    const line = pick(IDLE_LINES, lastIdle);
    lastIdle = line;
    bubble(line, 5200);
    if (pet) pet.hop(0.22);
  }, 38000);

  // occasional sleepy idle emotion when nothing happens
  setInterval(() => {
    if (document.hidden || chatOpen || !pet) return;
    if (pomo.running) return;
    const cur = pet.getEmotion();
    if (cur === 'neutral' || cur === 'happy' || cur === 'sleepy') {
      const next = Math.random() < 0.25 ? 'sleepy' : (Math.random() < 0.55 ? 'happy' : 'neutral');
      pet.setEmotion(next);
    }
  }, 22000);

  // resize
  window.addEventListener('resize', () => { if (pet) pet.resize(); });
  document.addEventListener('visibilitychange', () => {
    if (!pet) return;
    if (document.hidden) pet.pause();
    else if (!chatOpen) pet.resume();
  });

  setupSW();
  checkApkUpdate();
}

init();
