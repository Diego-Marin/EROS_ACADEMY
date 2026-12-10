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
   const { data, error } = await db.functions.invoke('media-url', { body: { assetId: ref.assetId, resourceId: ref.resourceId, track: ref.track, preview: ref.preview } });
   if (error || !data?.url) throw new Error('No se pudo abrir el archivo de Cloudflare R2.');
   if (ref.preview && data.preview !== true) throw new Error('La función media-url aún no entrega miniaturas.');
   return { url: https(data.url) };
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
 // Drive mantiene el mismo iframe y un tamaño interno estable en ambas vistas.
 function driveVideo(box,src,opts,entry){
  const wrap=make('div',{className:'eros-drive-frame eros-drive-caption-band'});
  const surface=make('div',{className:'eros-drive-surface'});
  const f=frame(src.url,opts.title||'Video de Drive');
  const width=960,height=612; // 1280×816, proporción de los videos con franja.
  surface.style.width=`${width}px`;
  surface.style.height=`${height}px`;
  surface.append(f);wrap.append(surface);box.append(wrap);
  const measure=()=>{
   if(entry.dead)return;
   const w=wrap.clientWidth,h=wrap.clientHeight;
   if(!w||!h)return;
   const cinema=wrap.classList.contains('eros-drive-cinema');
   const rotated=cinema&&w<h&&matchMedia('(pointer:coarse), (any-pointer:coarse), (max-width:700px)').matches;
   const scale=rotated?Math.min(h/width,w/height):Math.min(w/width,h/height);
   if(cinema){
    const rotate=rotated?' rotate(90deg)':'';
    surface.style.transform=`translate(-50%,-50%)${rotate} scale(${scale})`;
   }else surface.style.transform=`scale(${scale})`;
  };
  if('ResizeObserver' in window){entry.driveObserver=new ResizeObserver(measure);entry.driveObserver.observe(wrap)}
  window.addEventListener('resize',measure);
  window.visualViewport?.addEventListener('resize',measure);
  entry.driveCleanup=()=>{
   window.removeEventListener('resize',measure);
   window.visualViewport?.removeEventListener('resize',measure);
  };
  requestAnimationFrame(measure);

  const cinema=make('button',{type:'button',className:'eros-expand eros-cinema-button',textContent:'⛶ Modo cine'});
  const bar=make('div',{className:'pbar'});bar.append(cinema);box.append(bar);
  cinema.onclick=()=>{
   if(entry.close||entry.dead)return;
   const close=make('button',{type:'button',className:'eros-overlay-close',textContent:'✕',ariaLabel:'Cerrar modo cine'});
   const space=make('div',{className:'eros-cinema-placeholder'});
   space.style.height=`${wrap.getBoundingClientRect().height}px`;
   const overflow=document.body.style.overflow;
   const orientation=screen.orientation;
   let closed=false,locked=false,fullscreen=false;
   const keydown=e=>{if(e.key==='Escape'){e.preventDefault();restore()}};
   const fullscreenChange=()=>{
    if(document.fullscreenElement===wrap)fullscreen=true;
    else if(fullscreen)restore();
   };
   const restore=()=>{
    if(closed)return;
    closed=true;
    entry.close=null;
    document.removeEventListener('keydown',keydown);
    document.removeEventListener('fullscreenchange',fullscreenChange);
    if(locked)orientation?.unlock?.();
    if(document.fullscreenElement===wrap)document.exitFullscreen().catch(()=>{});
    if(wrap.hasAttribute('popover')){wrap.hidePopover();wrap.removeAttribute('popover')}
    wrap.classList.remove('eros-drive-cinema');
    close.remove();
    space.remove();
    document.body.style.overflow=overflow;
    if(!entry.dead)cinema.focus({preventScroll:true});
    requestAnimationFrame(measure);
   };
   const fallback=()=>{
    if(closed||!wrap.showPopover)return;
    wrap.setAttribute('popover','manual');
    try{wrap.showPopover();close.focus({preventScroll:true})}catch(_){wrap.removeAttribute('popover')}
   };

   close.onclick=restore;
   entry.close=restore;
   wrap.before(space);
   wrap.classList.add('eros-drive-cinema');
   wrap.append(close);
   document.body.style.overflow='hidden';
   document.addEventListener('keydown',keydown);
   document.addEventListener('fullscreenchange',fullscreenChange);
   close.focus({preventScroll:true});
   requestAnimationFrame(measure);

   if(!wrap.requestFullscreen){fallback();return}
   wrap.requestFullscreen().then(async ()=>{
    if(closed){
     if(!entry.close&&document.fullscreenElement===wrap)await document.exitFullscreen();
     return;
    }
    fullscreen=true;
    if(matchMedia('(pointer:coarse), (any-pointer:coarse)').matches&&orientation?.lock){
     try{
      await orientation.lock('landscape');
      if(closed)orientation.unlock?.();
      else locked=true;
     }catch(_){}
    }
    measure();
   }).catch(fallback);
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
 async function getTrack(asset, track, index, signal) {
  const { url } = await resolve({
   provider: track.provider || asset.provider,
   location: track.location,
   assetId: asset.id,
   track: index
  });
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.text();
 }

 // Los subtítulos se entregan como blob para mantener independiente la descarga del video.
 async function addTracks(el, asset, entry) {
  const tracks = asset.tracks || [];
  if (entry.dead || !tracks.length) return;
  const spanish = t => /^es(?:[-_]|$)/i.test(t.lang || '');
  const preferred = tracks.findIndex(spanish);
  entry.trackRequest = new AbortController();

  const warn = () => {
   if (entry.dead || entry.subtitleWarning) return;
   entry.subtitleWarning = make('p', { className: 'pnote', textContent: 'No se pudieron cargar todos los subtítulos.' });
   entry.subtitleWarning.setAttribute('role', 'status');
   el.parentElement?.append(entry.subtitleWarning);
  };

  await Promise.all(tracks.map(async (t, i) => {
   try {
    const text = await getTrack(asset, t, i, entry.trackRequest.signal);
    if (entry.dead) return;
    const source = /\.ass(?:[?#]|$)/i.test(t.location) ? assToSrt(text) : text;
    const vtt = /^(?:\uFEFF)?WEBVTT(?:[ \t\r\n]|$)/.test(text)
     ? text.replace(/^\uFEFF/, '')
     : srtToVtt(source);
    if (!vtt.includes(' --> ')) throw new Error('El archivo no contiene subtítulos válidos.');
    const blob = URL.createObjectURL(new Blob([vtt], { type: 'text/vtt' }));
    entry.blobs.push(blob);
    const tr = make('track', {
     kind: 'subtitles', srclang: (t.lang || 'und').replaceAll('_', '-'),
     label: t.label || (spanish(t) ? 'Español' : t.lang),
     src: blob, default: i === preferred
    });
    tr.addEventListener('error', warn, { once: true });
    el.append(tr);
    if (i === preferred && !Array.from(el.textTracks).some(track => track !== tr.track && track.mode === 'showing')) {
     tr.track.mode = 'showing';
    }
   } catch (e) {
    if (entry.dead) return;
    console.warn('Subtítulo no disponible', e);
    warn();
   }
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
  return ({ box, asset, url, opts, entry, ref }) => {
   const el = make(tag, { controls: true, preload: 'metadata' });
   if (opts.title) el.setAttribute('aria-label', opts.title);
   if (tag === 'video') { el.playsInline = true; if (entry.posterUrl && asset.provider !== 'r2') el.poster = entry.posterUrl }
   let retryAt = 0, retries = 0;
   el.addEventListener('loadedmetadata', () => {
    if (retryAt > 0 && retryAt < el.duration) el.currentTime = retryAt;
    retryAt = 0;
   });
   // Un enlace firmado puede vencer: se pide otro y se continúa donde iba.
   el.addEventListener('error', async () => {
    if (entry.dead) return;
    if (retries++ >= 1) { entry.note.textContent = 'No se pudo reproducir. Revisa el archivo (MP4 H.264/AAC o MP3) y sus permisos.'; return }
    const shouldPlay = !el.paused || entry.autoplay;
    retryAt = el.currentTime;
    try { const fresh=await resolve(ref); if(entry.dead)return; el.src = fresh.url; el.load(); if (shouldPlay) el.play().catch(() => {}) } catch (e) { entry.note.textContent = e.message }
   });
   const speed = make('select', { ariaLabel: 'Velocidad' });
   [0.75, 1, 1.25, 1.5, 2].forEach(v => speed.add(new Option(v + '×', v, v === 1, v === 1)));
   speed.onchange = () => el.playbackRate = el.defaultPlaybackRate = +speed.value;
   const bar = make('div', { className: 'pbar' }); bar.append('Velocidad ', speed);
   // Controles nativos: el navegador gestiona la pantalla completa y la orientación.
   if (tag === 'video' && asset.provider === 'r2') {
    const surface = make('div', { className: 'eros-video-surface' });
    const preview = videoPreview(entry, opts);
    preview.onclick = () => playVideo(entry);
    surface.append(el, preview);
    box.append(surface, bar);
    const ready = () => {
     if (el.readyState < 2) return;
     clearTimeout(entry.delay);
     preview.hidden = true;
     if (entry.note.textContent.startsWith('Esperando el primer fotograma')) entry.note.textContent = '';
    };
    el.addEventListener('loadeddata', ready);
    el.addEventListener('canplay', ready);
   } else box.append(el, bar);
   entry.el = el;
   if(tag==='video') {
    const cinema=make('button',{type:'button',className:'eros-expand eros-cinema-button',textContent:'⛶ Modo cine'});
    bar.append(cinema);
    cinema.onclick=()=>{
     if(entry.close||entry.dead)return;
     const placeholder=make('div',{className:'eros-cinema-placeholder'});
     placeholder.style.height=`${el.getBoundingClientRect().height}px`;
     const touch=matchMedia('(pointer:coarse)').matches;
    const hadControls=el.controls;
    const time=el.currentTime;
    const toggle=()=>{if(el.paused)el.play().catch(()=>{});else el.pause()};
    if(touch){el.controls=false;el.addEventListener('click',toggle)}
     el.before(placeholder);
     const restore=()=>{
      const playing=!el.paused;const position=el.currentTime;
      el.controls=hadControls;
      el.removeEventListener('click',toggle);
      placeholder.replaceWith(el);entry.close=null;
      if(!entry.dead){if(Number.isFinite(position)&&Math.abs(el.currentTime-position)>0.5)try{el.currentTime=position}catch(_){};if(playing&&el.paused)el.play().catch(()=>{})}
     };
     try{entry.close=overlay(el,opts.title||'Modo cine',restore,true);if(Number.isFinite(time)&&Math.abs(el.currentTime-time)>0.5)try{el.currentTime=time}catch(_){};if(el.paused)el.play().catch(()=>{})}catch(e){if(placeholder.isConnected)restore();console.warn('Modo cine:',e)}
    };
    el.addEventListener('waiting',()=>{if(!entry.dead)entry.note.textContent='Cargando video…'});
    el.addEventListener('playing',()=>{entry.autoplay=false;entry.note.textContent=''});
    el.addEventListener('canplay',()=>{if(entry.note.textContent==='Cargando video…')entry.note.textContent=''});
   }
   if (tag === 'video') {
    if (asset.provider === 'r2') el.addEventListener('play', () => addTracks(el, asset, entry), { once: true });
    else addTracks(el, asset, entry);
   }
   el.src = url;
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

 function setPreviewImage(preview, url, onError) {
  if (!url) return;
  const img = make('img', { alt: '', src: url });
  img.onerror = () => { img.remove(); onError?.(); };
  preview.querySelector('img')?.remove();
  preview.prepend(img);
 }

 function videoPreview(entry, opts) {
  const preview = make('button', { type: 'button', className: 'eros-load eros-r2-preview' });
  preview.setAttribute('aria-label', `Reproducir: ${opts.title || 'video'}`);
  preview.append(make('span', { textContent: '▶ Reproducir video' }));
  setPreviewImage(preview, entry.posterUrl, entry.onPreviewError);
  entry.preview = preview;
  return preview;
 }

 function playVideo(entry) {
  entry.autoplay = true;
  if (!entry.el) return;
  entry.note.textContent = 'Cargando video…';
  entry.el.preload = 'auto';
  entry.el.play().catch(e => {
   if (!entry.dead && e.name === 'NotAllowedError') entry.note.textContent = 'Pulsa Reproducir para iniciar el video.';
  });
 }

 async function mount(host, asset, opts = {}) {
  const entry = { host, blobs: [], note: make('p', { className: 'pnote' }), dead: false };
  entry.note.setAttribute('role', 'status');
  active.add(entry);
  const ref = { provider: asset.provider, location: asset.location, assetId: asset.resource ? undefined : asset.id, resourceId: asset.resource ? asset.id : undefined };
  const r2Video = asset.kind === 'video' && asset.provider === 'r2';
  // Preparar la firma por adelantado evita perder el gesto del usuario en móvil.
  // El MP4 se asigna recién al abrir el reproductor.
  const warmVideo = () => {
   if (entry.signing || entry.dead) return;
   const started = performance.now();
   entry.signing = resolve(ref).then(src => {
    const signed = { ...src, signedAt: Date.now(), linkSeconds: ((performance.now() - started) / 1000).toFixed(1) };
    if (!entry.dead) entry.signed = signed;
    return signed;
   }).catch(() => null).finally(() => { entry.signing = null });
  };
  const diagnostics = r2Video && make('details', { className: 'r2-diagnostics' });
  const metrics = r2Video && make('p');
  const thumbnailStatus = r2Video && make('p', { textContent: 'Miniatura: pendiente.' });
  if (r2Video) {
   diagnostics.append(make('summary', { textContent: 'Diagnóstico de R2' }), metrics, thumbnailStatus);
   entry.onPreviewError = () => {
    if (entry.dead) return;
    entry.posterUrl = '';
    thumbnailStatus.textContent = 'Miniatura: el navegador no pudo abrir el JPG. Verifica que exista junto al MP4 y que el nombre termine en .mp4.preview.jpg para un archivo MP4.';
   };
  }
  const open = async (autoplay = false, button) => {
   if(entry.dead||entry.started)return;entry.started=true;entry.observer?.disconnect();
   entry.autoplay = autoplay;
   const startedAt = performance.now();
   if (button) {
    button.disabled = true;
    if (autoplay) button.lastElementChild.textContent = 'Solicitando enlace…';
    entry.delay = setTimeout(() => {
     button.lastElementChild.textContent = 'Esperando el enlace del video…';
    }, 8000);
   } else host.textContent='Cargando…';
   try {
    let src = entry.signed;
    if (!src || Date.now() - src.signedAt > 30 * 60 * 1000) {
     src = (entry.signing ? await entry.signing : null) || await resolve(ref);
    }
    clearTimeout(entry.delay);
    const linkSeconds = src.linkSeconds ?? ((performance.now() - startedAt) / 1000).toFixed(1);
    if (entry.dead) return;
    const box = make('div', { className: `player ${asset.kind}${src.embed ? ' embed' : ''}` });
    if (src.embed) {
     if(asset.kind==='video') driveVideo(box,src,opts,entry);
     else box.append(frame(src.url, opts.title || 'Contenido de Drive'));
     if (['image','animation'].includes(asset.kind)) { const expand=make('button',{type:'button',className:'eros-expand',textContent:'⛶ Ampliar imagen'}); expand.onclick=()=>{if(!entry.close)entry.close=overlay(frame(src.url,opts.title||'Imagen de Drive'),'Imagen ampliada',()=>{entry.close=null})};box.append(expand); }
    } else {
     (PLAYERS[asset.kind] || PLAYERS.link)({ box, asset, url: src.url, opts, entry, ref });
    }
    if (!entry.dead) {
     host.replaceChildren(box, entry.note);
     if (r2Video) {
      const compare = link(src.url, 'Abrir el mismo MP4 directamente desde R2');
      compare.onclick = () => {
       if (!entry.el.hasAttribute('src')) return;
       clearTimeout(entry.delay);
       // Libera la conexión del reproductor para comparar con una sola descarga.
       entry.el.pause();
       entry.el.removeAttribute('src');
       entry.el.load();
       entry.note.textContent = '';
       const reopen = make('button', { type: 'button', className: 'secondary', textContent: 'Volver a probar en EROS' });
       reopen.onclick = () => {
        entry.el.src = src.url;
        playVideo(entry);
        reopen.remove();
       };
       entry.note.after(reopen);
      };
      diagnostics.append(compare);
      host.append(diagnostics);
      const mp4Start = performance.now();
      let frameReady = false;
      metrics.textContent = `Firma del enlace: ${linkSeconds} s · primer fotograma: pendiente`;
      const updateMetrics = () => {
       if (frameReady || entry.el.readyState < 2) return;
       frameReady = true;
       const frame = `${((performance.now() - mp4Start) / 1000).toFixed(1)} s`;
       metrics.textContent = `Firma del enlace: ${linkSeconds} s · primer fotograma: ${frame}`;
      };
      updateMetrics();
      entry.el.addEventListener('loadeddata', updateMetrics, { once: true });
      entry.el.addEventListener('canplay', updateMetrics, { once: true });
     }
     if (r2Video && entry.el.readyState < 2) {
      entry.delay = setTimeout(() => {
       if (entry.dead || entry.el.readyState >= 2 || entry.el.error) return;
       entry.note.textContent = `Esperando el primer fotograma de R2. El enlace tardó ${linkSeconds} s.`;
      }, 8000);
     }
     if (entry.autoplay && entry.el) playVideo(entry);
    }
   } catch (e) { clearTimeout(entry.delay); if (!entry.dead) {entry.started=false; const retry=make('button',{type:'button',className:'secondary',textContent:'Reintentar'});retry.onclick=()=>open(entry.autoplay);host.replaceChildren(document.createTextNode(e.message+' '),retry)} }
  };
  // Una portada registrada y el video se resuelven por separado.
  const loadPoster = async () => {
   if (!opts.poster || opts.poster.provider === 'drive') return;
   try {
    const { url } = await resolve({ ...opts.poster, assetId: opts.poster.id });
    if (entry.dead) return;
    entry.posterUrl = url;
    if (entry.preview) {
     if (r2Video) thumbnailStatus.textContent = 'Miniatura: imagen registrada en el catálogo.';
     setPreviewImage(entry.preview, url, entry.onPreviewError);
    }
    else if (entry.el?.tagName === 'VIDEO' && !r2Video) entry.el.poster = url;
   } catch (e) {
    if (r2Video && !entry.dead) thumbnailStatus.textContent = 'Miniatura: no se pudo obtener la imagen registrada.';
    console.warn('Portada no disponible', e);
   }
  };
  if (r2Video && !asset.resource) {
   const preview = videoPreview(entry, opts);
   const loadThumbnail = async () => {
    if (opts.poster && opts.poster.provider !== 'drive') return loadPoster();
    if (/^https:\/\//i.test(ref.location)) {
     thumbnailStatus.textContent = 'Miniatura: este video usa un enlace directo y requiere una imagen registrada.';
     return;
    }
    try {
     const { url } = await resolve({ ...ref, preview: true });
     if (entry.dead) return;
     entry.posterUrl = url;
     thumbnailStatus.textContent = 'Miniatura: se obtuvo el enlace del JPG.';
     if (entry.preview && !entry.preview.hidden) setPreviewImage(entry.preview, url, entry.onPreviewError);
    } catch (e) {
     if (!entry.dead) thumbnailStatus.textContent = `Miniatura: ${e.message}`;
    }
   };
   preview.onclick = () => open(true, preview);
   host.replaceChildren(preview);
   if ('IntersectionObserver' in window) {
    entry.observer = new IntersectionObserver(entries => {
     if (!entries.some(x => x.isIntersecting)) return;
     entry.observer.disconnect();
     warmVideo();
     loadThumbnail();
    }, { threshold: 0.15 });
    entry.observer.observe(host);
   } else { warmVideo(); loadThumbnail(); }
   return;
  }
  if (asset.kind === 'video') loadPoster();
  if(asset.kind==='video'&&!asset.resource&&'IntersectionObserver' in window){
   const load=make('button',{type:'button',className:'eros-load',textContent:'▶ Preparar video'}); load.onclick=()=>open();host.replaceChildren(load);
   entry.observer=new IntersectionObserver(entries=>{if(entries.some(x=>x.isIntersecting))open()},{rootMargin:'100px 0px'});entry.observer.observe(host);
  }else await open();
 }

 // Detiene y libera todo lo que esté dentro de root.
 function release(root) {
  for (const e of [...active]) if (root.contains(e.host)) {
   e.dead = true; clearTimeout(e.delay); e.observer?.disconnect(); e.trackRequest?.abort(); e.driveObserver?.disconnect(); e.driveCleanup?.(); e.close?.(); active.delete(e);
   if (e.el) { e.el.pause(); e.el.removeAttribute('src'); e.el.load() }
   e.blobs.forEach(URL.revokeObjectURL);
  }
 }
 document.addEventListener('play', e => { if (e.target.dataset?.loop) return; document.querySelectorAll('video,audio').forEach(m => { if (m !== e.target && !m.dataset.loop) m.pause() }) }, true);
 return { mount, release, resolve };
})();
