// Maddie — low-poly 3D pet built with Three.js (flat shaded, no shadows, tiny scene).
import * as THREE from './vendor/three.module.min.js';

export const EMOTIONS = {
  neutral: { eye: 0.5, smile: 0, brow: 0.04, blush: 0.18, body: 0.018, tilt: -0.02, gem: 0xff4d6d, pupil: 0x17132b, mouthOpen: 0 },
  happy: { eye: 0.62, smile: 1, brow: -0.05, blush: 0.65, body: 0.028, tilt: 0.07, gem: 0xff6b8a, pupil: 0x17132b, mouthOpen: 0 },
  sad: { eye: 0.42, smile: -1, brow: -0.45, blush: 0.1, body: 0.008, tilt: -0.16, gem: 0x6fa8ff, pupil: 0x17132b, mouthOpen: 0, droop: 0.09 },
  sleepy: { eye: 0.2, smile: 0.1, brow: 0.06, blush: 0.25, body: 0.045, tilt: 0.16, gem: 0xb29dff, pupil: 0x17132b, mouthOpen: 0, slowBlink: true },
  excited: { eye: 0.95, smile: 1.2, brow: -0.22, blush: 0.7, body: 0.05, tilt: 0.03, gem: 0xffd166, pupil: 0x17132b, mouthOpen: 1, energy: 1.6 },
  thinking: { eye: 0.55, smile: 0, brow: 0.18, blush: 0.1, body: 0.016, tilt: 0.08, gem: 0x7fe3ff, pupil: 0x17132b, mouthOpen: 0, lookUp: true },
  love: { eye: 0.66, smile: 1.1, brow: -0.12, blush: 1, body: 0.034, tilt: 0.1, gem: 0xff4f8b, pupil: 0xff4f8b, mouthOpen: 0.25 },
  angry: { eye: 0.36, smile: -0.9, brow: 0.6, blush: 0.35, body: 0.025, tilt: 0, gem: 0xff4d4d, pupil: 0xff3b3b, mouthOpen: 0 },
  bored: { eye: 0.28, smile: -0.35, brow: 0.06, blush: 0.08, body: 0.014, tilt: -0.06, gem: 0x9a8cff, pupil: 0x17132b, mouthOpen: 0 }
};

const C = {
  purple: 0x6a57d6,
  purpleDark: 0x5343b4,
  mask: 0x131120,
  muzzle: 0xd9d6e3,
  eye: 0xf8f6ff,
  brow: 0x3d3280,
  gold: 0xf5b942,
  blush: 0xff8fb3
};

function flatMat(color) {
  return new THREE.MeshLambertMaterial({ color, flatShading: true });
}

export function createPet(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: true, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 40);
  camera.position.set(0, 0.22, 5.6);
  camera.lookAt(0, 0.05, 0);

  scene.add(new THREE.HemisphereLight(0xffffff, 0x5a4a9a, 1.45));
  const dir = new THREE.DirectionalLight(0xffffff, 1.15);
  dir.position.set(1.6, 3.2, 2.6);
  scene.add(dir);

  const stage = new THREE.Group();
  stage.position.y = -1.22;
  scene.add(stage);

  // Soft fake shadow (cheaper than a shadow map).
  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.62, 16),
    new THREE.MeshBasicMaterial({ color: 0x0b0718, transparent: true, opacity: 0.22, depthWrite: false })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.005;
  stage.add(shadow);

  const float = new THREE.Group();
  float.position.y = 0.16;
  stage.add(float);

  // ----- cloak (low poly cone-ish robe) -----
  const cloakGeo = new THREE.CylinderGeometry(0.27, 0.74, 1.5, 7, 1);
  const cloak = new THREE.Mesh(cloakGeo, flatMat(C.purple));
  cloak.position.y = 0.78;
  cloak.rotation.y = Math.PI / 7;
  float.add(cloak);

  // little sleeves
  function makeSleeve(side) {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.36, 1.12, 0.06);
    const sleeve = new THREE.Mesh(new THREE.ConeGeometry(0.135, 0.46, 5), flatMat(C.purple));
    sleeve.rotation.z = side * 0.5;
    sleeve.rotation.x = Math.PI;
    sleeve.position.set(side * 0.1, -0.2, 0);
    pivot.add(sleeve);
    float.add(pivot);
    return pivot;
  }
  const sleeveL = makeSleeve(-1);
  const sleeveR = makeSleeve(1);

  // gem clasp
  const gem = new THREE.Group();
  gem.position.set(0, 1.13, 0.36);
  const gemFrame = new THREE.Mesh(new THREE.OctahedronGeometry(0.105, 0), flatMat(C.gold));
  gemFrame.scale.set(0.85, 1.1, 0.5);
  gem.add(gemFrame);
  const gemCoreMat = new THREE.MeshBasicMaterial({ color: 0xff4d6d });
  const gemCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.058, 0), gemCoreMat);
  gemCore.position.z = 0.045;
  gemCore.scale.set(0.85, 1.1, 0.5);
  gem.add(gemCore);
  float.add(gem);

  // ----- head -----
  const head = new THREE.Group();
  head.position.set(0, 1.86, 0);
  float.add(head);

  const hood = new THREE.Mesh(new THREE.IcosahedronGeometry(0.66, 1), flatMat(C.purple));
  hood.scale.set(1.02, 0.96, 0.78);
  head.add(hood);

  const hoodBack = new THREE.Mesh(new THREE.ConeGeometry(0.5, 0.45, 6, 1, true), flatMat(C.purpleDark));
  hoodBack.position.set(0, -0.32, -0.18);
  hoodBack.rotation.x = 0.5;
  hoodBack.scale.set(0.9, 1, 0.7);
  head.add(hoodBack);

  // hood tuft (left side, like the reference art)
  const tuftPivot = new THREE.Group();
  tuftPivot.position.set(-0.6, 0.3, 0);
  const tuft = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.3, 5), flatMat(C.purple));
  tuft.rotation.z = 1.15;
  tuft.position.set(-0.13, 0.04, 0);
  tuftPivot.add(tuft);
  head.add(tuftPivot);

  // hood rim around the face
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.43, 0.085, 5, 14), flatMat(C.purpleDark));
  rim.position.set(0, -0.01, 0.44);
  rim.scale.set(1.04, 0.96, 1);
  head.add(rim);

  // face plane
  const face = new THREE.Group();
  head.add(face);

  const mask = new THREE.Mesh(new THREE.CircleGeometry(0.4, 18), new THREE.MeshBasicMaterial({ color: C.mask }));
  mask.scale.set(1, 0.93, 1);
  mask.position.set(0, -0.01, 0.5);
  face.add(mask);

  const muzzle = new THREE.Mesh(new THREE.CircleGeometry(0.2, 12), new THREE.MeshBasicMaterial({ color: C.muzzle }));
  muzzle.scale.set(1.2, 0.72, 1);
  muzzle.position.set(0, -0.165, 0.512);
  face.add(muzzle);

  // mouth: arc (frown/smile) + open mouth
  const mouthMat = new THREE.MeshBasicMaterial({ color: C.mask });
  const mouthArc = new THREE.Mesh(new THREE.TorusGeometry(0.062, 0.017, 4, 8, Math.PI), mouthMat);
  mouthArc.position.set(0, -0.165, 0.536);
  face.add(mouthArc);

  const mouthOpen = new THREE.Mesh(new THREE.SphereGeometry(0.072, 8, 6), new THREE.MeshBasicMaterial({ color: 0x261a33 }));
  mouthOpen.scale.set(1.05, 0.85, 0.2);
  mouthOpen.position.set(0, -0.175, 0.53);
  mouthOpen.visible = false;
  face.add(mouthOpen);

  // eyes
  function makeEye(side) {
    const g = new THREE.Group();
    g.position.set(side * 0.155, -0.005, 0.585);
    const white = new THREE.Mesh(new THREE.SphereGeometry(0.115, 10, 8), new THREE.MeshBasicMaterial({ color: C.eye }));
    white.scale.set(1.12, 0.5, 0.2);
    g.add(white);
    const pupilMat = new THREE.MeshBasicMaterial({ color: 0x17132b });
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.048, 8, 6), pupilMat);
    pupil.scale.set(1, 1.05, 0.2);
    pupil.position.set(-side * 0.015, -0.008, 0.03);
    g.add(pupil);
    face.add(g);
    return { g, pupil, pupilMat };
  }
  const eyeL = makeEye(-1);
  const eyeR = makeEye(1);

  // brows
  const browMat = new THREE.MeshBasicMaterial({ color: C.brow });
  const browL = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.036, 0.03), browMat);
  browL.position.set(-0.16, 0.13, 0.59);
  face.add(browL);
  const browR = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.036, 0.03), browMat);
  browR.position.set(0.16, 0.13, 0.59);
  face.add(browR);

  // blush
  function makeBlush(side) {
    const m = new THREE.Mesh(
      new THREE.CircleGeometry(0.062, 10),
      new THREE.MeshBasicMaterial({ color: C.blush, transparent: true, opacity: 0, depthWrite: false })
    );
    m.scale.set(1.15, 0.72, 1);
    m.position.set(side * 0.285, -0.115, 0.53);
    face.add(m);
    return m;
  }
  const blushL = makeBlush(-1);
  const blushR = makeBlush(1);

  // ----- state -----
  let emo = { ...EMOTIONS.neutral };
  let emoName = 'neutral';
  let emoTarget = { ...EMOTIONS.neutral };
  let running = true;
  let rafId = 0;
  let lastT = 0;
  let time = 0;
  let width = 1;
  let height = 1;

  // animation values (smoothly eased)
  const cur = { eye: 0.5, smile: 0, brow: 0.04, blush: 0.18, body: 0.018, tilt: -0.02, mouthOpen: 0, droop: 0 };

  // pointer
  const pointer = { x: 0, y: 0, active: false, lastMove: -10 };
  // hop
  let hopT = 1;
  let hopPower = 0;
  let reaction = null;
  // blink
  let blinkTimer = 2.2;
  let blinkPhase = 0; // 1 = closing, 2 = opening
  let blinkAmount = 0;
  // tuft twitch
  let twitchTimer = 3;
  let twitchT = 1;
  // gem pulse
  let gemFlash = 0;
  const gemColor = new THREE.Color(0xff4d6d);
  const pupilColor = new THREE.Color(0x17132b);
  const tmpColor = new THREE.Color();

  function applyEmotion(name, flash = true) {
    const e = EMOTIONS[name] || EMOTIONS.neutral;
    emoName = EMOTIONS[name] ? name : 'neutral';
    emoTarget = e;
    if (flash) {
      gemFlash = 1;
      hopT = 0;
      hopPower = 0.3;
    }
  }

  function hop(power = 0.42) {
    hopT = 0;
    hopPower = power;
  }

  function react() {
    // small random reaction on tap: hop + tuft twitch + look at user
    hop(0.46);
    twitchT = 0;
    reaction = 'tap';
    setTimeout(() => { if (reaction === 'tap') reaction = null; }, 700);
  }

  function setPointer(nx, ny, active) {
    pointer.x = Math.max(-1, Math.min(1, nx));
    pointer.y = Math.max(-1, Math.min(1, ny));
    pointer.active = active;
    pointer.lastMove = time;
  }

  function resize() {
    const rect = canvas.getBoundingClientRect();
    width = Math.max(1, rect.width);
    height = Math.max(1, rect.height);
    renderer.setSize(width, height, false);
    const aspect = width / height;
    camera.aspect = aspect;
    camera.position.z = 5.6 * Math.max(1, 0.88 / aspect);
    camera.updateProjectionMatrix();
  }

  function lerp(a, b, k) {
    return a + (b - a) * k;
  }
  function clamp(v, a, b) {
    return Math.max(a, Math.min(b, v));
  }

  function frame(now) {
    if (!running) return;
    rafId = requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - lastT) / 1000 || 0.016);
    lastT = now;
    time += dt;

    const k = 1 - Math.exp(-dt * 7);
    cur.eye = lerp(cur.eye, emoTarget.eye, k);
    cur.smile = lerp(cur.smile, emoTarget.smile, k);
    cur.brow = lerp(cur.brow, emoTarget.brow ?? 0, k);
    cur.blush = lerp(cur.blush, emoTarget.blush ?? 0, k);
    cur.body = lerp(cur.body, emoTarget.body ?? 0.02, k);
    cur.tilt = lerp(cur.tilt, emoTarget.tilt ?? 0, k);
    cur.mouthOpen = lerp(cur.mouthOpen, emoTarget.mouthOpen ?? 0, k);
    cur.droop = lerp(cur.droop, emoTarget.droop ?? 0, k);

    // gem colour + pulse
    gemColor.lerp(tmpColor.set(emoTarget.gem || 0xff4d6d), 1 - Math.exp(-dt * 4));
    gemCoreMat.color.copy(gemColor);
    gemFlash = Math.max(0, gemFlash - dt * 2.2);
    const energy = emoTarget.energy || 1;
    const gemPulse = 1 + Math.sin(time * 3.2 * energy) * 0.08 + gemFlash * 0.45;
    gem.scale.setScalar(gemPulse);

    // hop
    let hopY = 0;
    let squash = 1;
    if (hopT < 1) {
      hopT = Math.min(1, hopT + dt * 2.6);
      const h = Math.sin(hopT * Math.PI);
      hopY = h * hopPower;
      squash = 1 + h * 0.09;
    }

    // breathing + hover
    const breathe = Math.sin(time * 1.7 * energy) * cur.body;
    float.position.y = 0.16 + hopY + breathe;
    float.scale.set(2 - squash, squash, 2 - squash);

    // shadow shrinks when the pet hops
    const sh = 1 - hopY * 0.45;
    shadow.scale.set(sh, sh, 1);

    // head look / idle look around
    let yaw;
    let pitch = 0;
    const idleFor = time - pointer.lastMove;
    if (pointer.active && idleFor < 3.5) {
      yaw = pointer.x * 0.55;
      pitch = -pointer.y * 0.28;
    } else if (reaction === 'tap') {
      yaw = pointer.x * 0.3;
      pitch = -0.12;
    } else {
      const cycle = Math.sin(time * 0.45) * 0.5 + Math.sin(time * 1.1 + 1.3) * 0.18;
      yaw = cycle * 0.55;
      pitch = Math.sin(time * 0.33 + 0.5) * 0.06;
    }
    if (emoTarget.lookUp) {
      pitch += 0.28;
      yaw += Math.sin(time * 0.9) * 0.25;
    }
    head.rotation.y = lerp(head.rotation.y, clamp(yaw, -0.62, 0.62), 1 - Math.exp(-dt * 6));
    head.rotation.x = lerp(head.rotation.x, clamp(pitch, -0.34, 0.34), 1 - Math.exp(-dt * 6));
    head.rotation.z = cur.tilt + Math.sin(time * 0.8) * 0.025;
    head.position.y = 1.86 + cur.droop * 0.55; // droop on sad

    // eyes: openness + blink
    const hasBrowsDark = emoName === 'angry' || emoName === 'bored';
    blinkTimer -= dt;
    if (blinkTimer <= 0) {
      blinkPhase = 1;
      blinkTimer = emoTarget.slowBlink ? 1.6 + Math.random() * 1.6 : 2.4 + Math.random() * 3.6;
    }
    if (blinkPhase === 1) {
      blinkAmount += dt * 14;
      if (blinkAmount >= 1) { blinkAmount = 1; blinkPhase = 2; }
    } else if (blinkPhase === 2) {
      blinkAmount -= dt * 9;
      if (blinkAmount <= 0) { blinkAmount = 0; blinkPhase = 0; }
    }
    const open = Math.max(0.07, cur.eye * (1 - blinkAmount));
    eyeL.g.scale.y = open;
    eyeR.g.scale.y = open;
    eyeL.g.scale.x = 1;
    eyeR.g.scale.x = 1;
    // bored / angry: slightly narrow eyes
    if (hasBrowsDark) {
      eyeL.g.scale.y = open * 0.8;
      eyeR.g.scale.y = open * 0.8;
    }
    // pupil colour + size
    pupilColor.lerp(tmpColor.set(emoTarget.pupil || 0x17132b), 1 - Math.exp(-dt * 5));
    eyeL.pupilMat.color.copy(pupilColor);
    eyeR.pupilMat.color.copy(pupilColor);
    const pupilSize = emoName === 'love' ? 1.5 : emoName === 'excited' ? 1.15 : emoName === 'bored' ? 0.8 : 1;
    eyeL.pupil.scale.set(pupilSize, 1.05 * pupilSize, 0.2);
    eyeR.pupil.scale.set(pupilSize, 1.05 * pupilSize, 0.2);

    // brows
    browL.rotation.z = -cur.brow * 0.95;
    browR.rotation.z = cur.brow * 0.95;
    browL.position.y = 0.13 - cur.droop * 0.6 + Math.abs(cur.brow) * 0.02;
    browR.position.y = browL.position.y;

    // blush
    const blushOpacity = clamp(cur.blush, 0, 1) * 0.8;
    blushL.material.opacity = blushOpacity;
    blushR.material.opacity = blushOpacity;
    blushL.visible = blushOpacity > 0.03;
    blushR.visible = blushOpacity > 0.03;

    // mouth
    const showOpen = cur.mouthOpen > 0.12;
    mouthOpen.visible = showOpen;
    mouthArc.visible = !showOpen;
    if (showOpen) {
      const s = 0.8 + cur.mouthOpen * 0.5;
      mouthOpen.scale.set(s * 1.05, s * 0.85, 0.2);
    } else {
      const s = cur.smile;
      mouthArc.rotation.z = s >= 0 ? Math.PI : 0;
      const mag = Math.abs(s);
      mouthArc.scale.x = 0.45 + Math.min(1, mag) * 0.6;
      mouthArc.scale.y = 0.55 + Math.min(1, mag) * 0.55;
      mouthArc.position.y = -0.165;
    }

    // hood tuft twitch
    twitchTimer -= dt;
    if (twitchTimer <= 0) {
      twitchT = 0;
      twitchTimer = 2.5 + Math.random() * 4;
    }
    if (twitchT < 1) twitchT = Math.min(1, twitchT + dt * 4.5);
    const tw = Math.sin(twitchT * Math.PI * 2) * Math.exp(-twitchT * 3);
    tuftPivot.rotation.z = tw * 0.35;
    tuftPivot.rotation.y = tw * 0.2;

    // sleeves sway
    const sway = Math.sin(time * 1.4) * 0.06 + Math.sin(time * 2.1) * 0.03;
    sleeveL.rotation.z = 0.08 + sway;
    sleeveR.rotation.z = -0.08 - sway;
    if (emoName === 'excited' || reaction === 'tap') {
      const wave = Math.sin(time * 12) * 0.35;
      sleeveR.rotation.z = -0.75 + wave;
      sleeveL.rotation.z = 0.4 - wave * 0.6;
    }

    renderer.render(scene, camera);
  }

  function start() {
    if (running) return;
    running = true;
    lastT = performance.now();
    rafId = requestAnimationFrame(frame);
  }
  function stop() {
    running = false;
    cancelAnimationFrame(rafId);
  }
  function pause() { if (running) { running = false; cancelAnimationFrame(rafId); } }
  function resume() { if (!running) start(); }
  function dispose() {
    stop();
    renderer.dispose();
  }

  resize();
  applyEmotion('neutral', false);
  lastT = performance.now();
  rafId = requestAnimationFrame(frame);

  return {
    canvas,
    setEmotion: applyEmotion,
    getEmotion: () => emoName,
    hop,
    react,
    setPointer,
    resize,
    pause,
    resume,
    start,
    stop,
    dispose
  };
}
