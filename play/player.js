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

const state = { voice: null, url: null, audio: null, fallback: null, raf: 0, busy: false, error: null };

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
// Plan B for browsers whose <audio> can't play the recording's format (WebM Opus on some
// iPhones): decode it with Web Audio and play the samples. Same small interface as <audio>.
class WebAudioTrack extends EventTarget {
  constructor(ctx, buffer) {
    super();
    this.ctx = ctx;
    this.buffer = buffer;
    this.offset = 0;
    this.startedAt = 0;
    this.node = null;
    this.paused = true;
  }
  get currentTime() {
    return this.paused ? this.offset : Math.min(this.buffer.duration, this.ctx.currentTime - this.startedAt);
  }
  set currentTime(t) {
    const playing = !this.paused;
    if (playing) this.stopNode();
    this.offset = Math.max(0, Math.min(this.buffer.duration, Number(t) || 0));
    if (playing) this.startNode();
  }
  async play() {
    if (!this.paused) return;
    await this.ctx.resume();
    this.startNode();
    this.paused = false;
    this.dispatchEvent(new Event('play'));
  }
  pause() {
    if (this.paused) return;
    this.offset = this.currentTime;
    this.stopNode();
    this.paused = true;
    this.dispatchEvent(new Event('pause'));
  }
  startNode() {
    const n = this.ctx.createBufferSource();
    n.buffer = this.buffer;
    n.connect(this.ctx.destination);
    n.onended = () => {
      if (this.node !== n) return;
      this.node = null;
      this.paused = true;
      this.offset = 0;
      this.dispatchEvent(new Event('ended'));
    };
    this.startedAt = this.ctx.currentTime - this.offset;
    n.start(0, this.offset);
    this.node = n;
  }
  stopNode() {
    const n = this.node;
    this.node = null;
    if (!n) return;
    n.onended = null;
    try {
      n.stop();
    } catch {}
  }
  close() {
    this.stopNode();
    this.ctx.close?.().catch(() => {});
  }
}

function decode(ctx, bytes) {
  const buf = bytes.slice().buffer;
  // Older Safari only has the callback form.
  return new Promise((res, rej) => {
    const p = ctx.decodeAudioData(buf, res, rej);
    if (p && typeof p.then === 'function') p.then(res, rej);
  });
}

function unload() {
  cancelAnimationFrame(state.raf);
  const a = state.audio;
  if (a?.close) a.close();
  else if (a) {
    a.pause();
    a.removeAttribute('src');
  }
  if (state.url) URL.revokeObjectURL(state.url);
  state.voice = state.url = state.audio = null;
  state.fallback = null;
  els.player.hidden = true;
}

function wire(a) {
  a.addEventListener('ended', () => {
    a.currentTime = 0;
    paint();
  });
  a.addEventListener('pause', paint);
  a.addEventListener('play', paint);
}

/** Switch to Web Audio. Resolves true when the recording is ready to play that way. */
function useWebAudio() {
  if (state.fallback) return state.fallback;
  const voice = state.voice;
  const AC = window.AudioContext || window.webkitAudioContext;
  state.fallback = (async () => {
    if (!AC || !voice) return false;
    let ctx;
    try {
      ctx = new AC();
      const buffer = await decode(ctx, voice.audio);
      if (state.voice !== voice) {
        ctx.close?.().catch(() => {});
        return false;
      }
      const old = state.audio;
      if (old && !old.close) {
        old.pause();
        old.removeAttribute('src');
      }
      const t = new WebAudioTrack(ctx, buffer);
      wire(t);
      state.audio = t;
      setStatus('');
      paint();
      return true;
    } catch {
      ctx?.close?.().catch(() => {});
      if (state.voice === voice) setStatus(MSG.cantPlay, 'err');
      return false;
    }
  })();
  return state.fallback;
}

function show(voice) {
  unload();
  state.voice = voice;
  state.url = URL.createObjectURL(new Blob([voice.audio], { type: voice.mime }));
  const a = new Audio();
  a.preload = 'auto';
  a.src = state.url;
  wire(a);
  a.addEventListener('error', () => {
    if (state.audio === a) useWebAudio();
  });
  state.audio = a;
  els.player.hidden = false;
  setStatus('');
  if (a.canPlayType(voice.mime.split(';')[0]) === '') useWebAudio();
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
  if (!a.paused) return a.pause();
  a.play().catch(async () => {
    // <audio> refused the format: try Web Audio, then play (we're still inside the tap).
    if (!a.close && (await useWebAudio()) && state.audio !== a) state.audio.play().catch(() => setStatus(MSG.cantPlay, 'err'));
    else if (a.close) setStatus(MSG.cantPlay, 'err');
  });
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

// Links like play/#v=<upload name> (what StickStack puts in messages) or play/#u=<image url> open
// straight into the player. The fragment never reaches a server.
function fromHash() {
  if (!/^#[uv]=/.test(location.hash)) return;
  const url = V.originalFromPlayHash(location.hash);
  if (!url) {
    unload();
    setStatus(MSG.badLink, 'err');
    return;
  }
  els.link.value = url;
  setStatus('Loading the voice note…');
  run(() => fetchCapped(url, V.MAX_FETCH_BYTES));
}
window.addEventListener('hashchange', fromHash);
fromHash();

// For the browser tests.
window.__player = {
  get state() {
    return { engine: state.audio ? (state.audio.close ? 'webaudio' : 'audio') : null, loaded: !!state.voice, durationMs: state.voice?.durationMs || 0, mime: state.voice?.mime || null, playing: !!state.audio && !state.audio.paused, position: position(), error: state.error, busy: state.busy };
  },
};
