const PLAN_URL = (m, d) => `https://bible.by/plan/main/${m}/${d}/`;
// Browser-debug fallback: local PHP proxy (see proxy.php). Not used on Android.
const CORS_PROXY = '/proxy.php?url=';

const audio = document.getElementById('audio');
const els = {
  title: document.getElementById('dayTitle'),
  status: document.getElementById('status'),
  list: document.getElementById('trackList'),
  player: document.getElementById('player'),
  now: document.getElementById('nowPlaying'),
  seek: document.getElementById('seek'),
  cur: document.getElementById('curTime'),
  dur: document.getElementById('durTime'),
  play: document.getElementById('btnPlay'),
  prev: document.getElementById('btnPrev'),
  next: document.getElementById('btnNext'),
  repeat: document.getElementById('btnRepeat'),
};

let tracks = [];        // {name, url, file, downloaded}
let current = -1;
let repeatMode = 0;     // 0 off, 1 repeat all, 2 repeat one
let dayOffset = 0;

const pad = n => String(n).padStart(2, '0');

function dayDate(offset) {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return d;
}

function fmt(s) {
  if (!isFinite(s)) return '0:00';
  const m = Math.floor(s / 60);
  return m + ':' + pad(Math.floor(s % 60));
}

// ---- storage (native Filesystem in Capacitor, in-memory fallback for browser) ----
const isNative = !!(window.Capacitor && window.Capacitor.isPluginAvailable && window.Capacitor.isPluginAvailable('Filesystem'));
const memStore = {};
const DIR = '1YearBible';
// Directory enums are not reachable via window.Capacitor.Plugins; use raw string values.
const DIR_DOCS = 'DOCUMENTS';
const DIR_DATA = 'DATA';

async function saveFile(name, blob) {
  if (isNative) {
    const { Filesystem } = window.Capacitor.Plugins;
    const b64 = await blobToBase64(blob);
    try {
      await Filesystem.writeFile({ path: `${DIR}/${name}`, data: b64, directory: DIR_DOCS, recursive: true });
    } catch (e) {
      await Filesystem.writeFile({ path: `${DIR}/${name}`, data: b64, directory: DIR_DATA, recursive: true });
    }
    blobUrls[name] = URL.createObjectURL(blob);
  } else {
    memStore[name] = URL.createObjectURL(blob);
  }
}

const blobUrls = {};

function base64ToBlobUrl(b64) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return URL.createObjectURL(new Blob([bytes], { type: 'audio/mpeg' }));
}

async function readFile(name) {
  if (blobUrls[name]) return blobUrls[name];
  if (isNative) {
    const { Filesystem } = window.Capacitor.Plugins;
    let result;
    try {
      result = await Filesystem.readFile({ path: `${DIR}/${name}`, directory: DIR_DOCS });
    } catch (e) {
      result = await Filesystem.readFile({ path: `${DIR}/${name}`, directory: DIR_DATA });
    }
    const data = typeof result === 'string' ? result : result.data;
    if (typeof data === 'string' && data.startsWith('blob:')) return data;
    blobUrls[name] = base64ToBlobUrl(data);
    return blobUrls[name];
  }
  return memStore[name] || null;
}

async function fileExists(name) {
  if (isNative) {
    const { Filesystem } = window.Capacitor.Plugins;
    for (const dir of [DIR_DOCS, DIR_DATA]) {
      try { await Filesystem.stat({ path: `${DIR}/${name}`, directory: dir }); return true; } catch (e) {}
    }
    return false;
  }
  return !!memStore[name];
}

function blobToBase64(blob) {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result.split(',')[1]);
    r.onerror = rej;
    r.readAsDataURL(blob);
  });
}

function trackFileName(t) {
  const m = t.url.match(/[?&]book=(\d+)&chapter=(\d+)/);
  return `${m[1]}_${m[2]}.mp3`;
}

const BROWSER_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36',
  'Accept': 'text/html,audio/*,*/*;q=0.5',
  'Accept-Language': 'ru-RU,ru;q=0.9',
  'Referer': 'https://bible.by/',
  'Sec-Fetch-Dest': 'audio',
  'Sec-Fetch-Mode': 'no-cors',
  'Sec-Fetch-Site': 'same-origin',
};

// ---- fetch (native: CapacitorHttp with browser headers, since bible.by rejects plain requests) ----
async function nativeRequest(url, responseType) {
  const { CapacitorHttp } = window.Capacitor.Plugins;
  const opts = { url, method: 'GET', headers: { ...BROWSER_HEADERS }, readTimeout: 120000, connectTimeout: 30000 };
  if (responseType === 'binary') opts.responseType = 'arraybuffer';
  const r = await CapacitorHttp.request(opts);
  if (r.status !== 200) throw new Error('HTTP ' + r.status);
  return r;
}

// ---- fetch page ----
async function fetchPage(url) {
  const proxied = CORS_PROXY + encodeURIComponent(url);
  if (isNative) {
    const r = await nativeRequest(url, 'text');
    return typeof r.data === 'string' ? r.data : String(r.data);
  }
  const r = await fetch(proxied);
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return await r.text();
}

async function fetchAudio(url) {
  const proxied = CORS_PROXY + encodeURIComponent(url);
  if (isNative) {
    // CapacitorHttp returns binary as base64 TEXT, not an ArrayBuffer.
    const r = await nativeRequest(url, 'binary');
    const data = typeof r.data === 'string' ? r.data : r.data.data || '';
    return await (await fetch('data:audio/mpeg;base64,' + data)).blob();
  }
  const r = await fetch(proxied);
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return await r.blob();
}

async function loadDay(offset) {
  dayOffset = offset;
  const d = dayDate(offset);
  const dstr = d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' }) + (offset === 0 ? ' (сегодня)' : '');
  els.title.textContent = dstr;
  els.status.textContent = 'Загрузка…';
  els.list.innerHTML = '';
  stopPlayback();
  try {
    const html = await fetchPage(PLAN_URL(pad(d.getMonth() + 1), pad(d.getDate())));
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const audios = [...doc.querySelectorAll('audio')];
    tracks = [];
    for (const a of audios) {
      const src = (a.querySelector('source') || a).getAttribute('src');
      if (!src || !src.includes('audio-stream.php')) continue;
      const wrap = a.closest('.plan-reading-heading') || a.closest('div,section,li');
      const h = wrap?.querySelector('h2,h3,b,strong');
      let name = '';
      if (h) {
        const mob = h.querySelector('.mobile');
        if (mob && mob.textContent.trim()) name = mob.textContent.trim();
        else {
          const parts = h.textContent.split('\n').map(s => s.trim()).filter(Boolean);
          name = parts.length > 1 ? parts.join(' ') : parts[0] || '';
        }
      }
      if (!name) name = `Глава ${tracks.length + 1}`;
      const full = src.startsWith('http') ? src : 'https://bible.by' + src;
      tracks.push({ name, url: full, downloaded: false });
    }
    if (!tracks.length) throw new Error('Аудио не найдены');
    els.status.textContent = '';
    await renderTracks();
  } catch (e) {
    els.status.textContent = 'Ошибка загрузки: ' + e.message + '. Проверьте интернет.';
  }
}

async function renderTracks() {
  els.list.innerHTML = '';
  for (let i = 0; i < tracks.length; i++) {
    const t = tracks[i];
    t.file = trackFileName(t);
    t.downloaded = await fileExists(t.file);
    const li = document.createElement('li');
    li.innerHTML = `<span class="track-name"></span><span class="track-state"></span><button class="dl-btn"></button>`;
    li.querySelector('.track-name').textContent = t.name;
    const btn = li.querySelector('.dl-btn');
    const state = li.querySelector('.track-state');
    const update = () => {
      btn.innerHTML = t.downloaded
        ? '<i class="fa-solid fa-play"></i>Слушать'
        : '<i class="fa-solid fa-download"></i>Скачать';
      btn.classList.toggle('done', t.downloaded);
    };
    update();
    btn.onclick = async () => {
      if (!t.downloaded) {
        btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i>';
        btn.disabled = true;
        try {
          const blob = await fetchAudio(t.url);
          await saveFile(t.file, blob);
          t.downloaded = true;
        } catch (e) {
          state.textContent = 'ошибка: ' + (e.message || 'сеть');
        }
        btn.disabled = false;
        update();
        if (t.downloaded) play(i);
      } else {
        play(i);
      }
    };
    li.onclick = e => { if (e.target !== btn && t.downloaded) play(i); };
    els.list.appendChild(li);
  }
}

// ---- playback ----
function srcOf(t) {
  // Playback only from downloaded files: bible.by blocks direct audio streaming from WebView.
  return t.downloaded ? t.localUrl : t.url;
}

async function play(i) {
  if (!tracks[i]) return;
  current = i;
  const t = tracks[i];
  if (t.downloaded && !t.localUrl) t.localUrl = await readFile(t.file);
  els.player.classList.remove('hidden');
  els.now.textContent = t.name;
  audio.src = srcOf(t);
  audio.play();
}

function stopPlayback() {
  audio.pause();
  audio.removeAttribute('src');
  els.player.classList.add('hidden');
  current = -1;
}

els.play.onclick = () => (audio.paused ? audio.play() : audio.pause());
function setPlayIcon() {
  els.play.innerHTML = audio.paused ? '<i class="fa-solid fa-play"></i>' : '<i class="fa-solid fa-pause"></i>';
}
audio.onplay = setPlayIcon;
audio.onpause = setPlayIcon;
els.next.onclick = () => playNext(1);
els.prev.onclick = () => playNext(-1);
function playNext(dir) {
  for (let step = 1; step <= tracks.length; step++) {
    const i = (current + dir * step + tracks.length) % tracks.length;
    if (tracks[i].downloaded) { play(i); return; }
  }
}
els.repeat.onclick = () => {
  repeatMode = (repeatMode + 1) % 3;
  els.repeat.querySelector('#repeatLabel').textContent = ['', 'все', 'одна'][repeatMode];
  els.repeat.classList.toggle('on', repeatMode > 0);
};
audio.loop = false;
audio.onended = () => {
  if (repeatMode === 2) { audio.currentTime = 0; audio.play(); }
  else if (repeatMode === 1) play((current + 1) % tracks.length);
  else if (current + 1 < tracks.length && tracks[current + 1].downloaded) play(current + 1);
};
audio.ontimeupdate = () => {
  els.cur.textContent = fmt(audio.currentTime);
  els.dur.textContent = fmt(audio.duration);
  els.seek.value = audio.duration ? (audio.currentTime / audio.duration) * 100 : 0;
};
els.seek.oninput = () => {
  if (audio.duration) audio.currentTime = (els.seek.value / 100) * audio.duration;
};

document.getElementById('prevDay').onclick = () => loadDay(dayOffset - 1);
document.getElementById('nextDay').onclick = () => loadDay(dayOffset + 1);

loadDay(0);
