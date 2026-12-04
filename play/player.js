// StickStack voice note player: plays a voice note for people without the extension.
//
// A voice note is a PNG with the recording in a private chunk (see extension/lib/voicecodec.js).
// Substack's image CDN re-encodes images, which drops that chunk, so we play from the original
// upload on substack-post-media.s3.amazonaws.com: either from a pasted image link, or from a file
// the person already has. Nothing is uploaded; the page's CSP only allows connecting to that host.

const V = globalThis.StickStackVoice;
const $ = (s) => document.querySelector(s);
const FETCH_TIMEOUT_MS = 20000;

const els = {
  form: $('#link-form'),
  link: $('#link'),
  go: $('#go'),
  drop: $('#drop'),
  pick: $('#pick'),
  file: $('#file'),
  status: $('#status'),
  player: $('#player'),
  play: $('#play'),
  wave: $('#wave'),
  time: $('#time'),
  save: $('#save'),
  reset: $('#reset'),
};

const state = { voice: null, url: null, audio: null, raf: 0, busy: false, error: null };

const MSG = {
  badLink: 'That doesn’t look like a Substack image link. Right-click the voice note image, choose “Copy image address”, and paste it here.',
  notVoice: 'That image has no recording inside. If you saved it from Substack, the recording was stripped: copy the image address instead and paste it above.',
  tooBig: 'That file is too large to be a voice note.',
  network: 'Couldn’t download the voice note. Check your connection and try again.',
  cantPlay: 'Your browser can’t play this recording. Use “Save audio” and open the file in another player (VLC plays it everywhere).',
};

function setStatus(text, kind = '') {
  els.status.hidden = !text;
  els.status.textContent = text || '';
  els.status.className = 'status' + (kind ? ` ${kind}` : '');
  state.error = kind === 'err' ? text : null;
}

/** Pull the first URL out of whatever was pasted (people paste whole messages sometimes). */
function findUrl(text) {
  const m = /https?:\/\/[^\s<>"']+/i.exec(String(text || '').slice(0, 8192));
  return m ? m[0] : null;
}

async function fetchCapped(url, max) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error', cache: 'force-cache', signal: ctl.signal });
    if (!res.ok) throw new Error(MSG.network);
    const len = Number(res.headers.get('content-length'));
    if (len > max) throw new Error(MSG.tooBig);
    const reader = res.body.getReader();
    const parts = [];
    let n = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      n += value.length;
      if (n > max) {
        ctl.abort();
        throw new Error(MSG.tooBig);
      }
      parts.push(value);
    }
    const out = new Uint8Array(n);
    let o = 0;
    for (const p of parts) {
      out.set(p, o);
      o += p.length;
    }
    return out;
  } catch (e) {
    throw e?.message === MSG.tooBig ? e : new Error(MSG.network);
  } finally {
    clearTimeout(t);
  }
}

async function run(task) {
  if (state.busy) return;
  state.busy = true;
  els.go.disabled = true;
  try {
    const bytes = await task();
    const voice = V.extractVoice(bytes);
    if (!voice) throw new Error(MSG.notVoice);
    show(voice);
  } catch (e) {
    unload();
    setStatus(e?.message || String(e), 'err');
  } finally {
    state.busy = false;
    els.go.disabled = false;
  }
}

function loadLink(text) {
  const raw = findUrl(text);
  const url = raw && V.originalImageUrl(raw);
  if (!url) {
    unload();
    setStatus(MSG.badLink, 'err');
    return;
  }
  setStatus('Loading the voice note…');
  run(() => fetchCapped(url, V.MAX_FETCH_BYTES));
}

function loadFile(file) {
  if (!file) return;
  if (file.size > V.MAX_FETCH_BYTES) {
    unload();
    setStatus(MSG.tooBig, 'err');
    return;
  }
  setStatus('Reading the file…');
  run(async () => new Uint8Array(await file.arrayBuffer()));
}

// ---------- player ----------
function unload() {
  cancelAnimationFrame(state.raf);
  if (state.audio) {
    state.audio.pause();
    state.audio.removeAttribute('src');
  }
  if (state.url) URL.revokeObjectURL(state.url);
  state.voice = state.url = state.audio = null;
  els.player.hidden = true;
}

function show(voice) {
  unload();
  state.voice = voice;
  state.url = URL.createObjectURL(new Blob([voice.audio], { type: voice.mime }));
  const a = new Audio();
  a.preload = 'auto';
  a.src = state.url;
  a.addEventListener('ended', () => {
    a.currentTime = 0;
    paint();
  });
  a.addEventListener('pause', paint);
  a.addEventListener('play', paint);
  a.addEventListener('error', () => setStatus(MSG.cantPlay, 'err'));
  state.audio = a;
  els.player.hidden = false;
  if (a.canPlayType(voice.mime.split(';')[0]) === '') setStatus(MSG.cantPlay, 'err');
  else setStatus('');
  paint();
  els.play.focus({ preventScroll: true });
  els.player.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

const position = () => {
  const a = state.audio;
  if (!a || !state.voice) return 0;
  return Math.max(0, Math.min(1, (a.currentTime * 1000) / state.voice.durationMs));
};

function paint() {
  const v = state.voice;
  if (!v) return;
  const c = els.wave;
  const dpr = Math.min(3, window.devicePixelRatio || 1);
  const w = Math.max(100, Math.round(c.clientWidth * dpr));
  const h = Math.max(20, Math.round(c.clientHeight * dpr));
  if (c.width !== w || c.height !== h) {
    c.width = w;
    c.height = h;
  }
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, w, h);
  const p = position();
  V.drawWave(ctx, v.peaks.length ? v.peaks : new Array(V.BARS).fill(40), 0, 0, w, h, p, '#ffffff', 'rgba(255,255,255,0.45)');
  const playing = state.audio && !state.audio.paused;
  els.play.classList.toggle('playing', playing);
  els.play.setAttribute('aria-label', playing ? 'Pause' : 'Play');
  els.time.textContent = playing || p > 0 ? `${V.formatDuration(p * v.durationMs)} / ${V.formatDuration(v.durationMs)}` : V.formatDuration(v.durationMs);
  els.wave.setAttribute('aria-valuenow', String(Math.round(p * 100)));
  els.wave.setAttribute('aria-valuetext', `${V.formatDuration(p * v.durationMs)} of ${V.formatDuration(v.durationMs)}`);
  cancelAnimationFrame(state.raf);
  if (playing) state.raf = requestAnimationFrame(paint);
}

function toggle() {
  const a = state.audio;
  if (!a) return;
  if (a.paused) a.play().catch(() => setStatus(MSG.cantPlay, 'err'));
  else a.pause();
}

function seek(frac) {
  const a = state.audio;
  if (!a || !state.voice) return;
  try {
    a.currentTime = (Math.max(0, Math.min(1, frac)) * state.voice.durationMs) / 1000;
  } catch {}
  paint();
}

const EXT = { 'audio/webm': 'webm', 'audio/ogg': 'ogg', 'audio/mp4': 'm4a', 'audio/mpeg': 'mp3', 'audio/wav': 'wav' };
function saveAudio() {
  if (!state.url || !state.voice) return;
  const a = document.createElement('a');
  a.href = state.url;
  a.download = `voice-note.${EXT[state.voice.mime.split(';')[0].toLowerCase()] || 'webm'}`;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

// ---------- wiring ----------
els.form.addEventListener('submit', (e) => {
  e.preventDefault();
  loadLink(els.link.value);
});
els.link.addEventListener('paste', (e) => {
  const text = e.clipboardData?.getData('text');
  if (!text) return;
  e.preventDefault();
  els.link.value = findUrl(text) || text.trim();
  loadLink(els.link.value);
});
// A paste anywhere else on the page: a link or an image file.
document.addEventListener('paste', (e) => {
  if (e.target === els.link) return;
  const file = [...(e.clipboardData?.files || [])][0];
  const text = e.clipboardData?.getData('text');
  if (file) loadFile(file);
  else if (text) {
    els.link.value = findUrl(text) || text.trim();
    loadLink(els.link.value);
  } else return;
  e.preventDefault();
});
els.pick.addEventListener('click', (e) => {
  e.stopPropagation();
  els.file.click();
});
els.drop.addEventListener('click', () => els.file.click());
els.file.addEventListener('change', () => {
  loadFile(els.file.files[0]);
  els.file.value = '';
});
for (const t of ['dragenter', 'dragover']) {
  els.drop.addEventListener(t, (e) => {
    e.preventDefault();
    els.drop.classList.add('over');
  });
}
els.drop.addEventListener('dragleave', () => els.drop.classList.remove('over'));
els.drop.addEventListener('drop', (e) => {
  e.preventDefault();
  els.drop.classList.remove('over');
  const file = e.dataTransfer?.files?.[0];
  if (file) return loadFile(file);
  const text = e.dataTransfer?.getData('text/uri-list') || e.dataTransfer?.getData('text');
  if (text) {
    els.link.value = findUrl(text) || '';
    loadLink(text);
  }
});
els.play.addEventListener('click', toggle);
els.wave.addEventListener('click', (e) => {
  const r = els.wave.getBoundingClientRect();
  seek((e.clientX - r.left) / r.width);
});
els.wave.addEventListener('keydown', (e) => {
  const step = { ArrowRight: 0.05, ArrowUp: 0.05, ArrowLeft: -0.05, ArrowDown: -0.05 }[e.key];
  if (step !== undefined) {
    e.preventDefault();
    seek(position() + step);
  } else if (e.key === 'Home' || e.key === 'End') {
    e.preventDefault();
    seek(e.key === 'Home' ? 0 : 1);
  } else if (e.key === ' ' || e.key === 'Enter') {
    e.preventDefault();
    toggle();
  }
});
els.save.addEventListener('click', saveAudio);
els.reset.addEventListener('click', () => {
  unload();
  setStatus('');
  els.link.value = '';
  els.link.focus();
});
window.addEventListener('resize', paint);

// Links like play/#u=<image url> open straight into the player. The fragment never reaches a server.
function fromHash() {
  const m = /^#u=(.+)$/.exec(location.hash);
  if (!m) return;
  let u = '';
  try {
    u = decodeURIComponent(m[1]);
  } catch {}
  els.link.value = u;
  loadLink(u);
}
window.addEventListener('hashchange', fromHash);
fromHash();

// For the browser tests.
window.__player = {
  get state() {
    return { loaded: !!state.voice, durationMs: state.voice?.durationMs || 0, mime: state.voice?.mime || null, playing: !!state.audio && !state.audio.paused, position: position(), error: state.error, busy: state.busy };
  },
};
