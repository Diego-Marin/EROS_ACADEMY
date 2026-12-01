// Reproductores y fuentes de almacenamiento. Para agregar una fuente: SOURCES. Un formato: PLAYERS.
const Media = (() => {
 const active = new Set();
 const https = s => { const u = new URL(s); if (u.protocol !== 'https:') throw new Error('Solo se admiten enlaces HTTPS.'); return u.href };
 const driveId = s => { const id = String(s).match(/(?:\/d\/|[?&]id=)([\w-]+)/)?.[1] || String(s); if (!/^[\w-]+$/.test(id)) throw new Error('ID de Drive inválido'); return id };

 // ref = {provider, location, assetId | resourceId, track?}
 const SOURCES = {
  async supabase(ref) { const { data, error } = await db.storage.from('eros-private').createSignedUrl(ref.location, 4 * 3600); if (error) throw error; return { url: https(data.signedUrl) } },
  async r2(ref) {
   if (/^https:\/\//i.test(ref.location)) return { url: https(ref.location) };
   const { data, error } = await db.functions.invoke('media-url', { body: { assetId: ref.assetId, resourceId: ref.resourceId, track: ref.track } });
   if (error || !data?.url) throw new Error('No se pudo abrir el archivo de Cloudflare R2.'); return { url: https(data.url) };
  },
  async https(ref) { return { url: https(ref.location) } },
  async drive(ref) { const id = driveId(ref.location); return { url: `https://drive.google.com/file/d/${id}/preview`, page: `https://drive.google.com/file/d/${id}/view`, embed: true } }
 };
 function resolve(ref) { const s = SOURCES[ref.provider]; if (!s) return Promise.reject(new Error('Fuente no soportada: ' + ref.provider)); return s(ref) }

 const make = (tag, props = {}) => Object.assign(document.createElement(tag), props);
 const link = (href, text) => make('a', { href, textContent: text, target: '_blank', rel: 'noopener noreferrer' });
 const frame = (url, title) => { const f = make('iframe', { src: url, title, allow: 'autoplay; fullscreen; encrypted-media', allowFullscreen: true }); f.referrerPolicy = 'no-referrer'; return f };
 const WEAK = new Set('a al ante con de del e el en la las lo los o para por que se si su sus u un una y'.split(' '));
 // Reparte el texto en líneas equilibradas, prefiere cortar tras puntuación y evita terminar la línea en artículos o preposiciones.
 const wrap = (t, max = 42) => {
  const w = t.split(/\s+/).filter(Boolean), N = w.length, tot = w.join(' ').length;
  if (tot <= max) return w.join(' ');
  const n = Math.min(Math.ceil(tot / max), N), goal = tot / n, INF = 1e9;
  const cost = (i, j) => { const L = w.slice(i, j).join(' ').length, last = w[j - 1]; let c = (L - goal) ** 2; if (L > max + 8) c += 1e4; if (j < N) c += /[,.;:?!…»”"]$/.test(last) ? -60 : WEAK.has(last.toLowerCase().replace(/[^a-záéíóúüñ]/g, '')) ? 150 : 0; return c };
  const best = Array.from({ length: n + 1 }, () => Array(N + 1).fill(INF)), from = best.map(r => r.slice()); best[0][0] = 0;
  for (let k = 1; k <= n; k++) for (let j = k; j <= N; j++) for (let i = k - 1; i < j; i++) if (best[k - 1][i] < INF) { const c = best[k - 1][i] + cost(i, j); if (c < best[k][j]) { best[k][j] = c; from[k][j] = i } }
  const out = []; for (let k = n, j = N; k > 0; k--) { const i = from[k][j]; out.unshift(w.slice(i, j).join(' ')); j = i }
  return out.join('\n');
 };
 const fmt = T => T.length > 1 && T.every(x => /^\s*[-–—]/.test(x)) ? T.join('\n') : wrap(T.join(' '));
 // Normaliza a VTT, parte las líneas largas y sube los subtítulos para que no queden pegados al borde.
 const srtToVtt = s => {
  s = s.replace(/^\uFEFF/, '').replace(/\r/g, '').replace(/(\d\d:\d\d:\d\d),(\d{3})/g, '$1.$2').replace(/^WEBVTT[^\n]*\n*/, '');
  return 'WEBVTT\n\n' + s.trim().split(/\n{2,}/).map(b => { const L = b.split('\n'), i = L.findIndex(x => x.includes('-->')); if (i < 0) return b; const time = L[i].replace(/(-->\s*[\d:.]+).*/, '$1') + ' line:78% size:92% align:center'; return [...L.slice(0, i), time, fmt(L.slice(i + 1))].join('\n') }).join('\n\n') + '\n';
 };
 const getTrack = async (asset, t, i) => { for (let n = 0; ; n++) { try { const { url } = await resolve({ provider: t.provider || asset.provider, location: t.location, assetId: asset.id, track: i }); const res = await fetch(url, { cache: 'no-store' }); if (!res.ok) throw new Error(res.status); return await res.text() } catch (e) { if (n >= 2) throw e; await new Promise(r => setTimeout(r, 700 * (n + 1))) } } };

 // Los subtítulos se descargan y se entregan como blob: así el video no necesita crossorigin.
 async function addTracks(el, asset, entry) {
  for (const [i, t] of (asset.tracks || []).entries()) {
   try {
    const text = await getTrack(asset, t, i);
    const blob = URL.createObjectURL(new Blob([srtToVtt(text)], { type: 'text/vtt' }));
    if (entry.dead) { URL.revokeObjectURL(blob); return }
    entry.blobs.push(blob);
    const tr = make('track', { kind: 'subtitles', srclang: t.lang, label: t.label || t.lang, src: blob });
    el.append(tr); if (t.lang === 'es') tr.track.mode = 'showing';
   } catch (e) { console.warn('Subtítulo no disponible', t.location, e); entry.note.textContent = 'Algunos subtítulos no se pudieron cargar.' }
  }
 }

 function timed(tag) {
  return async ({ box, asset, url, opts, entry, ref }) => {
   const el = make(tag, { controls: true, preload: 'metadata' });
   if (tag === 'video') { el.playsInline = true; if (opts.poster) el.poster = opts.poster }
   let resumeAt = opts.start || 0, saved = Math.floor(resumeAt), retries = 0;
   const save = force => { if (!opts.onPosition || el.readyState < 1) return; const t = el.ended ? 0 : Math.floor(el.currentTime); if (t !== saved && (force || Math.abs(t - saved) >= 15)) { saved = t; opts.onPosition(t) } };
   el.addEventListener('loadedmetadata', () => { if (resumeAt > 0 && resumeAt < el.duration - 3) el.currentTime = resumeAt });
   el.addEventListener('timeupdate', () => save(false));
   el.addEventListener('pause', () => save(true));
   // Un enlace firmado puede vencer: se pide otro y se continúa donde iba.
   el.addEventListener('error', async () => {
    if (entry.dead) return;
    if (retries++ >= 1) { entry.note.textContent = 'No se pudo reproducir. Revisa el archivo (MP4 H.264/AAC o MP3) y sus permisos.'; return }
    resumeAt = el.currentTime || resumeAt;
    try { el.src = (await resolve(ref)).url; el.load() } catch (e) { entry.note.textContent = e.message }
   });
   el.src = url;
   const speed = make('select', { ariaLabel: 'Velocidad' });
   [0.75, 1, 1.25, 1.5, 2].forEach(v => speed.add(new Option(v + '×', v, v === 1, v === 1)));
   speed.onchange = () => el.playbackRate = el.defaultPlaybackRate = +speed.value;
   const bar = make('div', { className: 'pbar' }); bar.append('Velocidad ', speed);
   box.append(el, bar); entry.el = el; entry.flush = () => save(true);
   if (tag === 'video') addTracks(el, asset, entry);
  };
 }

 const PLAYERS = {
  video: timed('video'),
  audio: timed('audio'),
  image: ({ box, asset, url, opts }) => box.append(make('img', { src: url, alt: asset.alt || opts.title || '', loading: 'lazy' })),
  // SVG / GIF / WebP animados como imagen (sin ejecutar scripts); MP4 / WebM como bucle sin sonido.
  animation: ({ box, asset, url, opts, entry }) => {
   if (!/\.(mp4|webm)$/i.test(asset.location.split('?')[0])) return PLAYERS.image({ box, asset, url, opts });
   const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
   const v = make('video', { muted: true, loop: true, playsInline: true, controls: true, autoplay: !still, src: url });
   v.setAttribute('aria-label', asset.alt || opts.title || 'Animación'); v.dataset.loop = '1'; box.append(v); entry.el = v;
  },
  document: ({ box, url, opts }) => box.append(frame(url, opts.title || 'Documento'), link(url, 'Abrir en otra pestaña')),
  link: ({ box, url }) => box.append(link(url, 'Abrir recurso'))
 };

 async function mount(host, asset, opts = {}) {
  const entry = { host, blobs: [], note: make('p', { className: 'pnote' }), dead: false }; active.add(entry);
  const ref = { provider: asset.provider, location: asset.location, assetId: asset.resource ? undefined : asset.id, resourceId: asset.resource ? asset.id : undefined };
  try {
   const src = await resolve(ref);
   if (entry.dead) return;
   const box = make('div', { className: `player ${asset.kind}${src.embed ? ' embed' : ''}` });
   if (src.embed) {
    box.append(frame(src.url, opts.title || 'Contenido de Drive'), link(src.page, 'Abrir en Google Drive'));
    if (asset.kind === 'video') entry.note.textContent = 'Subtítulos: botón CC del reproductor de Drive. Requiere sesión de Google con acceso.';
   } else await (PLAYERS[asset.kind] || PLAYERS.link)({ box, asset, url: src.url, opts, entry, ref });
   if (!entry.dead) host.replaceChildren(box, entry.note);
  } catch (e) { if (!entry.dead) host.textContent = e.message }
 }

 // Guarda posición, detiene y libera todo lo que esté dentro de root.
 function release(root) {
  for (const e of [...active]) if (root.contains(e.host)) {
   e.flush?.(); e.dead = true; active.delete(e);
   if (e.el) { e.el.pause(); e.el.removeAttribute('src'); e.el.load() }
   e.blobs.forEach(URL.revokeObjectURL);
  }
 }
 document.addEventListener('play', e => { if (e.target.dataset?.loop) return; document.querySelectorAll('video,audio').forEach(m => { if (m !== e.target && !m.dataset.loop) m.pause() }) }, true);
 const flush = () => active.forEach(e => e.flush?.());
 addEventListener('pagehide', flush); document.addEventListener('visibilitychange', () => { if (document.hidden) flush() });
 return { mount, release, resolve };
})();