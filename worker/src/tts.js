// Edge TTS (Microsoft read-aloud) WebSocket client for Cloudflare Workers.
import { EDGE_TOKEN, EDGE_VERSION_PARAM, secMsGec } from './drm.js';

const te = new TextEncoder();

function xmlEscape(s) {
  return s
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export async function edgeTTS(text, voice) {
  const gec = await secMsGec();
  const id = crypto.randomUUID().replace(/-/g, '');
  const url = `https://speech.platform.bing.com/consumer/speech/synthesize/readaloud/edge/v1?TrustedClientToken=${EDGE_TOKEN}&Sec-MS-GEC=${gec}&Sec-MS-GEC-Version=${EDGE_VERSION_PARAM}&ConnectionId=${id}`;

  let ws;
  try {
    const resp = await fetch(url, {
      headers: {
        Upgrade: 'websocket',
        Pragma: 'no-cache',
        'Cache-Control': 'no-cache',
        Origin: 'chrome-extension://jdiccldimpdaibmpdkjnbmckianbfold',
        'Accept-Language': 'en-US,en;q=0.9',
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0'
      }
    });
    ws = resp.webSocket;
    if (!ws) throw new Error('upgrade_failed_' + resp.status);
    ws.accept();
  } catch (e) {
    throw new Error('edge_connect_failed: ' + e.message);
  }

  return await new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    let done = false;
    const finish = (err) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      try { ws.close(); } catch (_) { /* ignore */ }
      if (err) return reject(err);
      if (!chunks.length) return reject(new Error('edge_no_audio'));
      const out = new Uint8Array(total);
      let off = 0;
      for (const c of chunks) { out.set(c, off); off += c.length; }
      resolve(out.buffer);
    };
    const timer = setTimeout(() => finish(new Error('edge_timeout')), 20000);

    ws.addEventListener('message', (ev) => {
      const d = ev.data;
      if (typeof d === 'string') {
        if (d.includes('Path:turn.end')) finish();
        return;
      }
      const ab = d instanceof ArrayBuffer ? d : d?.buffer ? d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength) : null;
      if (!ab || ab.byteLength < 2) return;
      const view = new DataView(ab);
      const headerLen = view.getUint16(0);
      const header = new TextDecoder().decode(new Uint8Array(ab, 2, Math.min(headerLen, ab.byteLength - 2)));
      if (header.includes('Path:audio')) {
        const audio = new Uint8Array(ab, 2 + headerLen);
        if (audio.byteLength > 0) {
          chunks.push(audio);
          total += audio.byteLength;
        }
      }
    });
    ws.addEventListener('error', () => finish(new Error('edge_ws_error')));
    ws.addEventListener('close', () => {
      if (!done) finish(chunks.length ? undefined : new Error('edge_closed'));
    });

    const ts = new Date().toString();
    const config =
      `X-Timestamp:${ts}\r\n` +
      'Content-Type:application/json; charset=utf-8\r\n' +
      'Path:speech.config\r\n\r\n' +
      '{"context":{"synthesis":{"audio":{"metadataoptions":{"sentenceBoundaryEnabled":"false","wordBoundaryEnabled":"false"},"outputFormat":"audio-24khz-48kbitrate-mono-mp3"}}}}\r\n';
    const ssml =
      `X-RequestId:${crypto.randomUUID().replace(/-/g, '')}\r\n` +
      'Content-Type:application/ssml+xml\r\n' +
      `X-Timestamp:${ts}Z\r\n` +
      'Path:ssml\r\n\r\n' +
      `<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='en-US'>` +
      `<voice name='${voice.name}'><prosody pitch='${voice.pitch}' rate='${voice.rate}' volume='+0%'>${xmlEscape(text)}</prosody></voice></speak>`;
    try {
      ws.send(config);
      ws.send(ssml);
    } catch (_) {
      finish(new Error('edge_send_failed'));
    }
  });
}

// Fallback voice (Google Translate TTS) if Edge TTS is down or blocked.
export async function googleTTS(text) {
  const tl = /[\u0900-\u097F]/.test(text) ? 'hi' : 'en';
  const url = `https://translate.google.com/translate_tts?ie=UTF-8&q=${encodeURIComponent(text)}&tl=${tl}&client=tw-ob&ttsspeed=1`;
  const resp = await fetch(url, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
      Referer: 'https://translate.google.com/'
    },
    signal: AbortSignal.timeout(12000)
  });
  if (!resp.ok) throw new Error('gtts_' + resp.status);
  const buf = await resp.arrayBuffer();
  if (!buf || buf.byteLength < 500) throw new Error('gtts_small');
  return buf;
}
