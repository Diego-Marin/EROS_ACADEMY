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
  async local(ref) {
   const path=String(ref.location).replace(/^\/(?=assets\/)/,'');
   const decoded=decodeURIComponent(path);
   if(!/^assets\/[^/]/.test(decoded)||/[\\?#\x00-\x1f]/.test(decoded)||decoded.split('/').some(x=>x==='..'||x==='.'||!x)) throw Error('Ruta local inválida: usa assets/');
   return {url:new URL(path, new URL('.', window.location.href)).href};
  },
  async https(ref) { return { url: https(ref.location) } },
  async drive(ref) { const id = driveId(ref.location); return { url: `https://drive.google.com/file/d/${id}/preview`, page: `https://drive.google.com/file/d/${id}/view`, embed: true } }
 };
 function resolve(ref) { const s = SOURCES[ref.provider]; if (!s) return Promise.reject(new Error('Fuente no soportada: ' + ref.provider)); return s(ref) }

 const make = (tag, props = {}) => Object.assign(document.createElement(tag), props);
 const link = (href, text) => make('a', { href, textContent: text, target: '_blank', rel: 'noopener noreferrer' });
 const frame = (url, title) => { const f = make('iframe', { src: url, title, allow: 'autoplay; fullscreen; encrypted-media', allowFullscreen: true }); f.referrerPolicy = 'no-referrer'; return f };
 // Drive: viewport interno estable, dentro de una superficie recortada.
 function driveVideo(box,src,opts,entry){
  const wrap=make('div',{className:'eros-drive-frame'});
  const surface=make('div',{className:'eros-drive-surface'});
  const f=frame(src.url,opts.title||'Video de Drive');
  surface.append(f);wrap.append(surface);box.append(wrap);
  const measure=()=>{
   if(entry.dead)return;
   const w=wrap.clientWidth,h=wrap.clientHeight;if(!w||!h)return;
   const scale=Math.min(1,w/888,h/483);
   Object.assign(surface.style,{width:`${w/scale}px`,height:`${h/scale}px`,transform:`scale(${scale})`});
  };
  if('ResizeObserver' in window){entry.driveObserver=new ResizeObserver(measure);entry.driveObserver.observe(wrap)}
  window.addEventListener('resize',measure);window.visualViewport?.addEventListener('resize',measure);
  entry.driveCleanup=()=>{window.removeEventListener('resize',measure);window.visualViewport?.removeEventListener('resize',measure)};
  requestAnimationFrame(measure);
  const cinema=make('button',{type:'button',className:'eros-expand eros-cinema-button',textContent:'⛶ Modo cine'});
  const bar=make('div',{className:'pbar'});bar.append(cinema);box.append(bar);
  cinema.onclick=()=>{
   if(entry.close||entry.dead)return;
   const placeholder=make('div',{className:'eros-cinema-placeholder'});
   placeholder.style.height=`${wrap.getBoundingClientRect().height}px`;
   wrap.before(placeholder);
   const restore=()=>{placeholder.replaceWith(wrap);entry.close=null;requestAnimationFrame(measure)};
   try{entry.close=overlay(wrap,opts.title||'Modo cine de Drive',restore,true);requestAnimationFrame(measure)}catch(e){if(placeholder.isConnected)restore();console.warn('Modo cine Drive:',e)}
  };
 }
 // Normaliza SRT/VTT; los bloques extensos se dividen en ventanas consecutivas.
 // Los tiempos internos se estiman proporcionalmente, sin modificar el archivo original.
 const parseTime = t => { const a=t.replace(',','.').split(':').map(Number); return a.reduce((v,x)=>v*60+x,0)*1000 };
 const stamp = n => { n=Math.max(0,Math.round(n)); return `${String(Math.floor(n/3600000)).padStart(2,'0')}:${String(Math.floor(n/60000)%60).padStart(2,'0')}:${String(Math.floor(n/1000)%60).padStart(2,'0')}.${String(n%1000).padStart(3,'0')}` };
 const srtToVtt = s => {
  const cues=[];
  for(const block of s.replace(/^\uFEFF/,'').replace(/\r/g,'').trim().split(/\n{2,}/)) {
   const lines=block.split('\n'), i=lines.findIndex(x=>/^\s*[\d:.,]+\s*-->/.test(x)); if(i<0) continue;
   const match=lines[i].match(/^\s*([\d:.,]+)\s*-->\s*([\d:.,]+)/); if(!match) continue;
   const start=parseTime(match[1]), end=parseTime(match[2]); if(!Number.isFinite(start)||!Number.isFinite(end)||end<=start) continue;
   const plain=lines.slice(i+1).join(' ').replace(/<[^>]*>/g,'').replace(/\s+/g,' ').trim(); if(!plain) continue;
   const words=plain.split(' ').flatMap(w=>w.match(/.{1,34}/gu)||[]), rows=[]; let row='';
   for(const w of words){ if(row && (row+' '+w).length>34){rows.push(row);row=''} row+=(row?' ':'')+w } if(row) rows.push(row);
   const chunks=[]; for(let j=0;j<rows.length;j+=2) chunks.push(rows.slice(j,j+2).join('\n'));
   const weights=chunks.map(x=>x.length), total=weights.reduce((a,b)=>a+b,0); let elapsed=0;
   for(let j=0;j<chunks.length;j++){ const from=start+(end-start)*elapsed/total; elapsed+=weights[j]; const to=start+(end-start)*elapsed/total; if(Math.round(to)>Math.round(from)) cues.push(`${stamp(from)} --> ${stamp(to)} line:-3 size:90% align:center\n${chunks[j]}`) }
  }
  return 'WEBVTT\n\n'+cues.join('\n\n')+'\n';
 };
 // Convierte los diálogos ASS a SRT para reutilizar la presentación WebVTT.
 function assToSrt(text) {
  let inEvents = false, fields = [];
  const events = [];
  const time = value => {
   const match = value.trim().match(/^(\d+):([0-5]\d):([0-5]\d)\.(\d{2})$/);
   if (!match) return NaN;
   const [, h, m, s, cs] = match;
   return ((+h * 3600 + +m * 60 + +s) * 1000) + +cs * 10;
  };
  for (const line of text.replace(/^\uFEFF/, '').split(/\r?\n/)) {
   const header = line.trim().match(/^\[([^\]]+)\]$/);
   if (header) { inEvents = /^events$/i.test(header[1]); fields = []; continue }
   if (!inEvents) continue;
   const event = line.match(/^\s*(Format|Dialogue):\s*(.*)$/i);
   if (!event) continue;
   if (event[1].toLowerCase() === 'format') {
    fields = event[2].toLowerCase().split(',').map(field => field.trim());
    continue;
   }
   const startIndex = fields.indexOf('start'), endIndex = fields.indexOf('end');
   if (startIndex < 0 || endIndex < 0 || fields.at(-1) !== 'text') continue;
   const values = event[2].split(',');
   if (values.length < fields.length) continue;
   const start = time(values[startIndex]), end = time(values[endIndex]);
   if (!(end > start)) continue;
   const caption = values.slice(fields.length - 1).join(',')
    .replace(/\{[^}]*\}/g, '').replace(/\\[Nnh]/g, ' ').trim();
   if (caption) events.push({ start, end, caption });
  }
  if (!events.length) throw new Error('El subtítulo ASS no contiene diálogos válidos.');
  return events.sort((a, b) => a.start - b.start).map(({ start, end, caption }) =>
   stamp(start) + ' --> ' + stamp(end) + '\n' + caption
  ).join('\n\n');
 }
 const getTrack = async (asset, t, i) => { for (let n = 0; ; n++) { try { const { url } = await resolve({ provider: t.provider || asset.provider, location: t.location, assetId: asset.id, track: i }); const res = await fetch(url, { cache: 'no-store' }); if (!res.ok) throw new Error(res.status); return await res.text() } catch (e) { if (n >= 2) throw e; await new Promise(r => setTimeout(r, 700 * (n + 1))) } } };

 // Los subtítulos se descargan y se entregan como blob: así el video no necesita crossorigin.
 async function addTracks(el, asset, entry) {
  await Promise.all((asset.tracks || []).map(async (t, i) => {
   try {
    const text = await getTrack(asset, t, i);
    const source = /\.ass(?:[?#]|$)/i.test(t.location) ? assToSrt(text) : text;
    const blob = URL.createObjectURL(new Blob([srtToVtt(source)], { type: 'text/vtt' }));
    if (entry.dead) { URL.revokeObjectURL(blob); return }
    entry.blobs.push(blob);
    const tr = make('track', { kind: 'subtitles', srclang: t.lang, label: t.label || t.lang, src: blob });
    el.append(tr); if (t.lang === 'es') tr.track.mode = 'showing';
   } catch (e) { console.warn('Subtítulo no disponible', t.location, e); if (!entry.dead && !entry.subtitleWarning) {
     entry.subtitleWarning = make('p', { className: 'pnote', textContent: 'Algunos subtítulos no se pudieron cargar.' });
     el.parentElement?.append(entry.subtitleWarning);
    } }
  }));
 }

 // Visor de imágenes: cuadro fijo, sin mover el reproductor de video.
 function overlay(node, title, restore, cinema = false) {
  const dlg=make('dialog',{className:'eros-overlay'});
  dlg.setAttribute('aria-label',title);
  if(cinema)dlg.classList.add('eros-cinema');
  const close=make('button',{type:'button',className:'eros-overlay-close',textContent:'✕',ariaLabel:'Cerrar vista ampliada'});
  const body=make('div',{className:'eros-overlay-body'}); body.append(node); if(cinema)body.append(close); dlg.append(body); if(!cinema)dlg.append(close); document.body.append(dlg);
  const previous=document.activeElement; const overflow=document.body.style.overflow;
  const viewport=window.visualViewport;
  const mobile=cinema&&matchMedia('(pointer:coarse)').matches;
  const orientation=screen.orientation;
  let locked=false,closed=false;
  const rotate=()=>{if(mobile&&orientation?.lock)try{Promise.resolve(orientation.lock('landscape')).then(()=>{if(closed){orientation.unlock?.();return}locked=true;fit()}).catch(()=>{})}catch(_){}};
  const fit=()=>{
   const w=Math.min(document.documentElement.clientWidth,viewport?.width||window.innerWidth);
   const h=Math.min(window.innerHeight,viewport?.height||window.innerHeight);
   if(w>0&&h>0){dlg.style.setProperty('--overlay-w',`${Math.floor(w)}px`);dlg.style.setProperty('--overlay-h',`${Math.floor(h)}px`);dlg.classList.toggle('eros-cinema-rotated',mobile&&h>w)}
  };
  fit();window.addEventListener('resize',fit);viewport?.addEventListener('resize',fit);orientation?.addEventListener?.('change',fit);
  const finish=()=>{if(closed)return;closed=true;window.removeEventListener('resize',fit);viewport?.removeEventListener('resize',fit);orientation?.removeEventListener?.('change',fit);if(locked)try{orientation.unlock()}catch(_){};restore?.();document.body.style.overflow=overflow;dlg.remove();if(previous?.isConnected)previous.focus({preventScroll:true})};
  dlg.addEventListener('close',finish);close.onclick=()=>dlg.close();dlg.addEventListener('click',e=>{if(e.target===dlg||e.target===body)dlg.close()});
  try{dlg.showModal();document.body.style.overflow='hidden';close.focus({preventScroll:true});requestAnimationFrame(fit);rotate()}catch(e){finish();throw e}
  return ()=>{if(dlg.open)dlg.close();finish()};
 }
 function zoomImage({box,asset,url,opts,entry}){
  const img=make('img',{src:url,alt:asset.alt||opts.title||'',loading:'lazy'});
  const btn=make('button',{type:'button',className:'eros-image-zoom',ariaLabel:'Ampliar imagen'});btn.append(img);
  btn.onclick=()=>{if(entry.close)return;const large=make('img',{src:img.currentSrc||url,alt:img.alt});entry.close=overlay(large,'Imagen ampliada',()=>{entry.close=null})};box.append(btn);
 }
 function timed(tag) {
  return async ({ box, asset, url, opts, entry, ref }) => {
   const el = make(tag, { controls: true, preload: 'metadata' });
   if (opts.title) el.setAttribute('aria-label', opts.title);
   if (tag === 'video') { el.playsInline = true; if (entry.posterUrl) el.poster = entry.posterUrl }
   let resumeAt = opts.start || 0, saved = Math.floor(resumeAt), retries = 0;
   const save = force => { if (!opts.onPosition || el.readyState < 1) return; const t = el.ended ? 0 : Math.floor(el.currentTime); if (t !== saved && (force || Math.abs(t - saved) >= 15)) { saved = t; opts.onPosition(t) } };
   el.addEventListener('loadedmetadata', () => { if (resumeAt > 0 && resumeAt < el.duration - 3) el.currentTime = resumeAt });
   el.addEventListener('timeupdate', () => save(false));
   el.addEventListener('pause', () => save(true));
   // Un enlace firmado puede vencer: se pide otro y se continúa donde iba.
   el.addEventListener('error', async () => {
    if (entry.dead) return;
    if (retries++ >= 1) { entry.note.textContent = 'No se pudo reproducir. Revisa el archivo (MP4 H.264/AAC o MP3) y sus permisos.'; return }
    const shouldPlay = !el.paused || entry.autoplay;
    resumeAt = el.currentTime || resumeAt;
    try { const fresh=await resolve(ref); if(entry.dead)return; el.src = fresh.url; el.load(); if (shouldPlay) el.play().catch(() => {}) } catch (e) { entry.note.textContent = e.message }
   });
   el.src = url;
   const speed = make('select', { ariaLabel: 'Velocidad' });
   [0.75, 1, 1.25, 1.5, 2].forEach(v => speed.add(new Option(v + '×', v, v === 1, v === 1)));
   speed.onchange = () => el.playbackRate = el.defaultPlaybackRate = +speed.value;
   const bar = make('div', { className: 'pbar' }); bar.append('Velocidad ', speed);
   // Controles nativos: el navegador gestiona la pantalla completa y la orientación.
   box.append(el, bar); entry.el = el; entry.flush = () => save(true);
   if(tag==='video') {
    const cinema=make('button',{type:'button',className:'eros-expand eros-cinema-button',textContent:'⛶ Modo cine'});
    bar.append(cinema);
    cinema.onclick=()=>{
     if(entry.close||entry.dead)return;
     const placeholder=make('div',{className:'eros-cinema-placeholder'});
     placeholder.style.height=`${el.getBoundingClientRect().height}px`;
     const wasPlaying=!el.paused;const time=el.currentTime;
     el.before(placeholder);
     const restore=()=>{
      const playing=!el.paused;const position=el.currentTime;
      placeholder.replaceWith(el);entry.close=null;
      if(!entry.dead){if(Number.isFinite(position)&&Math.abs(el.currentTime-position)>0.5)try{el.currentTime=position}catch(_){};if(playing&&el.paused)el.play().catch(()=>{})}
     };
     try{entry.close=overlay(el,opts.title||'Modo cine',restore,true);if(Number.isFinite(time)&&Math.abs(el.currentTime-time)>0.5)try{el.currentTime=time}catch(_){};if(wasPlaying&&el.paused)el.play().catch(()=>{})}catch(e){if(placeholder.isConnected)restore();console.warn('Modo cine:',e)}
    };
    el.addEventListener('waiting',()=>{if(!entry.dead)entry.note.textContent='Cargando video…'});
    el.addEventListener('playing',()=>{entry.autoplay=false;entry.note.textContent=''});
    el.addEventListener('canplay',()=>{if(entry.note.textContent==='Cargando video…')entry.note.textContent=''});
   }
   if (tag === 'video') {
    if (asset.provider === 'r2') el.addEventListener('loadeddata', () => addTracks(el, asset, entry), { once: true });
    else addTracks(el, asset, entry);
   }
  };
 }

 const PLAYERS = {
  video: timed('video'),
  audio: timed('audio'),
  image: zoomImage,
  // SVG / GIF / WebP animados como imagen (sin ejecutar scripts); MP4 / WebM como bucle sin sonido.
  animation: ({ box, asset, url, opts, entry }) => {
   if (!/\.(mp4|webm)$/i.test(asset.location.split('?')[0])) return PLAYERS.image({ box, asset, url, opts, entry });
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
  const r2Video = asset.kind === 'video' && asset.provider === 'r2';
  const open = async (autoplay = false, button) => {
   if(entry.dead||entry.started)return;entry.started=true;entry.observer?.disconnect();
   entry.autoplay = autoplay;
   if (button) {
    button.disabled = true;
    button.lastElementChild.textContent = 'Conectando con R2…';
   } else host.textContent='Cargando…';
   try {
    const src = await resolve(ref);
    if (entry.dead) return;
    const box = make('div', { className: `player ${asset.kind}${src.embed ? ' embed' : ''}` });
    if (src.embed) {
     if(asset.kind==='video') driveVideo(box,src,opts,entry);
     else box.append(frame(src.url, opts.title || 'Contenido de Drive'));
     if (['image','animation'].includes(asset.kind)) { const expand=make('button',{type:'button',className:'eros-expand',textContent:'⛶ Ampliar imagen'}); expand.onclick=()=>{if(!entry.close)entry.close=overlay(frame(src.url,opts.title||'Imagen de Drive'),'Imagen ampliada',()=>{entry.close=null})};box.append(expand); }
    } else await (PLAYERS[asset.kind] || PLAYERS.link)({ box, asset, url: src.url, opts, entry, ref });
    if (!entry.dead) {
     host.replaceChildren(box, entry.note);
     if (autoplay && entry.el) {
      entry.note.textContent = 'Cargando video…';
      entry.el.play().catch(e => {
       if (!entry.dead && e.name === 'NotAllowedError') entry.note.textContent = 'Pulsa Reproducir para iniciar el video.';
      });
     }
    }
   } catch (e) { if (!entry.dead) {entry.started=false; const retry=make('button',{type:'button',className:'secondary',textContent:'Reintentar'});retry.onclick=()=>open(autoplay);host.replaceChildren(document.createTextNode(e.message+' '),retry)} }
  };
  // Las portadas se cargan por separado. R2 sirve el video cuando se solicita.
  const loadPoster = async (preview) => {
   if (!opts.poster || opts.poster.provider === 'drive') return;
   try {
    const { url } = await resolve({ ...opts.poster, assetId: opts.poster.id });
    if (entry.dead) return;
    entry.posterUrl = url;
    if (entry.el?.tagName === 'VIDEO') entry.el.poster = url;
    if (preview?.isConnected) {
     const img = make('img', { alt: '', src: url });
     img.onerror = () => img.remove();
     preview.prepend(img);
    }
   } catch (e) { console.warn('Portada no disponible', e) }
  };
  if (r2Video && !asset.resource) {
   const preview = make('button', { type: 'button', className: 'eros-load eros-r2-preview' });
   preview.setAttribute('aria-label', `Reproducir: ${opts.title || 'video'}`);
   preview.append(make('span', { textContent: '▶ Reproducir video' }));
   preview.onclick = () => open(true, preview);
   host.replaceChildren(preview);
   if ('IntersectionObserver' in window) {
    entry.posterObserver = new IntersectionObserver(entries => {
     if (!entries.some(x => x.isIntersecting)) return;
     entry.posterObserver.disconnect();
     loadPoster(preview);
    }, { rootMargin: '100px 0px' });
    if (opts.poster) entry.posterObserver.observe(host);
   } else loadPoster(preview);
   return;
  }
  if (asset.kind === 'video') loadPoster();
  if(asset.kind==='video'&&!asset.resource&&'IntersectionObserver' in window){
   const load=make('button',{type:'button',className:'eros-load',textContent:'▶ Preparar video'}); load.onclick=()=>open();host.replaceChildren(load);
   entry.observer=new IntersectionObserver(entries=>{if(entries.some(x=>x.isIntersecting))open()},{rootMargin:'100px 0px'});entry.observer.observe(host);
  }else await open();
 }

 // Guarda posición, detiene y libera todo lo que esté dentro de root.
 function release(root) {
  for (const e of [...active]) if (root.contains(e.host)) {
   e.flush?.(); e.dead = true; e.observer?.disconnect(); e.posterObserver?.disconnect(); e.driveObserver?.disconnect(); e.driveCleanup?.(); e.close?.(); active.delete(e);
   if (e.el) { e.el.pause(); e.el.removeAttribute('src'); e.el.load() }
   e.blobs.forEach(URL.revokeObjectURL);
  }
 }
 document.addEventListener('play', e => { if (e.target.dataset?.loop) return; document.querySelectorAll('video,audio').forEach(m => { if (m !== e.target && !m.dataset.loop) m.pause() }) }, true);
 const flush = () => active.forEach(e => e.flush?.());
 addEventListener('pagehide', flush); document.addEventListener('visibilitychange', () => { if (document.hidden) flush() });
 return { mount, release, resolve };
})();
