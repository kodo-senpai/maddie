// Sec-MS-GEC v2 token generator for the Edge read-aloud endpoint.
// Algorithm matches the open-source edge-tts / msedge-tts clients.
const te = new TextEncoder();
export const EDGE_TOKEN = '6A5AA1D4EAFF4E9FB37E23D68491D6F4';
const EDGE_VER = '143.0.3650.96';
export const EDGE_VERSION_PARAM = `2-${EDGE_VER}`;

const HEADER_TEXT = 'Copyright (C) Microsoft Corporation. All rights reserved.';
const SWAP_FIRST = [0xEF0569FB, 0x76F50F34, 0xC3EFEA97];
const SWAP_SECOND = [0xC31713DB, 0x1881CE3C, 0x35BD1EC9];
const MIX_FIRST = [0xCF98B111, 0x87085B9F, 0x12CEB96D, 0x257E1D83];
const MIX_SECOND = [0xA27416F5, 0xD38396FF, 0x7C932B89, 0xBFA49F69];

function rot(value) {
  return ((value << 16) | (value >>> 16)) >>> 0;
}

function swapTerm(word, key, m) {
  const sum = Math.imul(word, key) + Math.imul(rot(word), m[0]);
  const product = Math.imul(rot(sum), m[1]) >>> 0;
  return (Math.imul(rot(product), m[2]) + product) >>> 0;
}

function mixTerm(value, key, mults) {
  let v = Math.imul(value, key);
  for (const mult of mults) v = Math.imul(rot(v), mult) >>> 0;
  return v;
}

function cs64(message, digest) {
  const dv = new DataView(digest.buffer, digest.byteOffset, digest.byteLength);
  const keyA = (dv.getUint32(0, true) | 1) >>> 0;
  const keyB = (dv.getUint32(4, true) | 1) >>> 0;
  const padded = new Uint8Array(Math.ceil(message.length / 8) * 8);
  padded.set(message);
  const words = new DataView(padded.buffer);
  let swapSum = 0;
  let lastSwap = 0;
  let mix = 0;
  let mixSum = 0;
  for (let off = 0; off < padded.length; off += 8) {
    const w1 = words.getUint32(off, true);
    const w2 = words.getUint32(off + 4, true);
    const s1 = swapTerm(w1, keyA, SWAP_FIRST);
    lastSwap = swapTerm(w2, keyB, SWAP_SECOND);
    swapSum = (swapSum + s1 + lastSwap) >>> 0;
    mix = mixTerm(mix + w1, keyA, MIX_FIRST);
    mixSum = (mixSum + mix) >>> 0;
    mix = mixTerm(mix + w2, keyB, MIX_SECOND);
    mixSum = (mixSum + mix) >>> 0;
  }
  const out = new Uint8Array(8);
  const ov = new DataView(out.buffer);
  ov.setUint32(0, (lastSwap ^ mix) >>> 0, true);
  ov.setUint32(4, (swapSum ^ mixSum) >>> 0, true);
  return out;
}

function hex(bytes) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('').toUpperCase();
}

export function gecV2(ticksAndToken) {
  const message = te.encode(HEADER_TEXT + ticksAndToken);
  return crypto.subtle.digest('SHA-256', message).then((buf) => {
    const digest = new Uint8Array(buf);
    return `${hex(cs64(message, digest))}-${hex(digest)}`;
  });
}

export function secMsGec(nowMs = Date.now()) {
  const ticks = Math.floor(nowMs / 1000) + 11644473600;
  const rounded = ticks - (ticks % 300);
  const windowsTicks = rounded * 10000000;
  return gecV2(`${windowsTicks}${EDGE_TOKEN}`);
}
