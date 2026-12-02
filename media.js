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
 // Drive necesita un viewport interno suficientemente grande para sus controles.
 function driveVideo(box,src,opts,entry){
  const wrap=make('div',{className:'eros-drive-frame'});
  const f=frame(src.url,opts.title||'Video de Drive');
  const shield=make('div',{className:'eros-drive-shield'});shield.setAttribute('aria-hidden','true');
  wrap.append(f,shield);box.append(wrap);
  const measure=()=>{
   if(entry.dead)return;
   const w=wrap.clientWidth,h=wrap.clientHeight;if(!w||!h)return;
   const scale=Math.min(1,w/888,h/483);
   Object.assign(f.style,{width:`${w/scale}px`,height:`${h/scale}px`,transform:`scale(${scale})`});
   shield.style.width=`${56*scale}px`;shield.style.height=`${56*scale}px`;
  };
  if('ResizeObserver' in window){entry.driveObserver=new ResizeObserver(measure);entry.driveObserver.observe(wrap)}
  else {window.addEventListener('resize',measure);entry.driveCleanup=()=>window.removeEventListener('resize',measure)}
  requestAnimationFrame(measure);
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
 const getTrack = async (asset, t, i) => { for (let n = 0; ; n++) { try { const { url } = await resolve({ provider: t.provider || asset.provider, location: t.location, assetId: asset.id, track: i }); const res = await fetch(url, { cache: 'no-store' }); if (!res.ok) throw new Error(res.status); return await res.text() } catch (e) { if (n >= 2) throw e; await new Promise(r => setTimeout(r, 700 * (n + 1))) } } };

 // Los subtítulos se descargan y se entregan como blob: así el video no necesita crossorigin.
 async function addTracks(el, asset, entry) {
  await Promise.all((asset.tracks || []).map(async (t, i) => {
   try {
    const text = await getTrack(asset, t, i);
    const blob = URL.createObjectURL(new Blob([srtToVtt(text)], { type: 'text/vtt' }));
    if (entry.dead) { URL.revokeObjectURL(blob); return }
    entry.blobs.push(blob);
    const tr = make('track', { kind: 'subtitles', srclang: t.lang, label: t.label || t.lang, src: blob });
    el.append(tr); if (t.lang === 'es') tr.track.mode = 'showing';
   } catch (e) { console.warn('Subtítulo no disponible', t.location, e); entry.note.textContent = 'Algunos subtítulos no se pudieron cargar.' }
  }));
 }

 // Visor modal sin Fullscreen API: conserva el mismo elemento de video y sus pistas.
 function overlay(node, title, restore) {
  const dlg=make('dialog',{className:'eros-overlay'});
  dlg.setAttribute('aria-label',title);
  const close=make('button',{type:'button',className:'eros-overlay-close',textContent:'✕',ariaLabel:'Cerrar vista ampliada'});
  const body=make('div',{className:'eros-overlay-body'}); body.append(node); dlg.append(body,close); document.body.append(dlg);
  const previous=document.activeElement; const overflow=document.body.style.overflow;
  const viewport=window.visualViewport;
  const fit=()=>{dlg.style.setProperty('--overlay-w',`${viewport?.width||window.innerWidth}px`);dlg.style.setProperty('--overlay-h',`${viewport?.height||window.innerHeight}px`)};
  fit();window.addEventListener('resize',fit);viewport?.addEventListener('resize',fit);
  let closed=false;
  const finish=()=>{if(closed)return;closed=true;window.removeEventListener('resize',fit);viewport?.removeEventListener('resize',fit);restore?.();document.body.style.overflow=overflow;dlg.remove();if(previous?.isConnected)previous.focus({preventScroll:true})};
  dlg.addEventListener('close',finish);close.onclick=()=>dlg.close();dlg.addEventListener('click',e=>{if(e.target===dlg||e.target===body)dlg.close()});
  try{dlg.showModal();document.body.style.overflow='hidden';close.focus({preventScroll:true})}catch(e){finish();throw e}
  return ()=>{if(dlg.open)dlg.close();finish()};
 }
 function expandVideo(el,entry){
  if(entry.close)return;
  const anchor=document.createComment('video-position');el.before(anchor);
  const wasPlaying=!el.paused;
  entry.close=overlay(el,'Video ampliado',()=>{const playing=!el.paused;anchor.replaceWith(el);entry.close=null;if(!entry.dead&&playing&&el.paused)el.play().catch(()=>{})});
  if(!entry.dead&&wasPlaying&&el.paused)el.play().catch(()=>{});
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
    try { const fresh=await resolve(ref); if(entry.dead)return; el.src = fresh.url; el.load() } catch (e) { entry.note.textContent = e.message }
   });
   el.src = url;
   const speed = make('select', { ariaLabel: 'Velocidad' });
   [0.75, 1, 1.25, 1.5, 2].forEach(v => speed.add(new Option(v + '×', v, v === 1, v === 1)));
   speed.onchange = () => el.playbackRate = el.defaultPlaybackRate = +speed.value;
   const bar = make('div', { className: 'pbar' }); bar.append('Velocidad ', speed);
   if(tag==='video'){el.classList.add('eros-video');el.setAttribute('controlsList','nofullscreen');const expand=make('button',{type:'button',className:'eros-expand',textContent:'⛶ Pantalla grande'});expand.onclick=()=>expandVideo(el,entry);bar.append(expand)}
   box.append(el, bar); entry.el = el; entry.flush = () => save(true);
   if(tag==='video') {
    el.addEventListener('waiting',()=>{if(!entry.dead)entry.note.textContent='Cargando video…'});
    el.addEventListener('playing',()=>{if(entry.note.textContent==='Cargando video…')entry.note.textContent=''});
    el.addEventListener('canplay',()=>{if(entry.note.textContent==='Cargando video…')entry.note.textContent=''});
   }
   if (tag === 'video') addTracks(el, asset, entry);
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
  const open = async () => {
  if(entry.dead||entry.started)return;entry.started=true;entry.observer?.disconnect();
  host.textContent='Cargando…';
  try {
   const src = await resolve(ref);
   if (entry.dead) return;
   const box = make('div', { className: `player ${asset.kind}${src.embed ? ' embed' : ''}` });
   if (src.embed) {
    if(asset.kind==='video') driveVideo(box,src,opts,entry);
    else box.append(frame(src.url, opts.title || 'Contenido de Drive'));
    if (['image','animation'].includes(asset.kind)) { const expand=make('button',{type:'button',className:'eros-expand',textContent:'⛶ Ampliar imagen'}); expand.onclick=()=>{if(!entry.close)entry.close=overlay(frame(src.url,opts.title||'Imagen de Drive'),'Imagen ampliada',()=>{entry.close=null})};box.append(expand); }
   } else await (PLAYERS[asset.kind] || PLAYERS.link)({ box, asset, url: src.url, opts, entry, ref });
   if (!entry.dead) host.replaceChildren(box, entry.note);
  } catch (e) { if (!entry.dead) {entry.started=false; const retry=make('button',{type:'button',className:'secondary',textContent:'Reintentar'});retry.onclick=open;host.replaceChildren(document.createTextNode(e.message+' '),retry)} }
  };
  // Solo se solicitan firmas y metadatos de los videos cercanos al viewport.
  if(asset.kind==='video'&&!asset.resource&&'IntersectionObserver' in window){
   const load=make('button',{type:'button',className:'eros-load',textContent:'▶ Preparar video'}); load.onclick=open;host.replaceChildren(load);
   entry.observer=new IntersectionObserver(entries=>{if(entries.some(x=>x.isIntersecting))open()},{rootMargin:'100px 0px'});entry.observer.observe(host);
  }else await open();
 }

 // Guarda posición, detiene y libera todo lo que esté dentro de root.
 function release(root) {
  for (const e of [...active]) if (root.contains(e.host)) {
   e.flush?.(); e.dead = true; e.observer?.disconnect(); e.driveObserver?.disconnect(); e.driveCleanup?.(); e.close?.(); active.delete(e);
   if (e.el) { e.el.pause(); e.el.removeAttribute('src'); e.el.load() }
   e.blobs.forEach(URL.revokeObjectURL);
  }
 }
 document.addEventListener('play', e => { if (e.target.dataset?.loop) return; document.querySelectorAll('video,audio').forEach(m => { if (m !== e.target && !m.dataset.loop) m.pause() }) }, true);
 const flush = () => active.forEach(e => e.flush?.());
 addEventListener('pagehide', flush); document.addEventListener('visibilitychange', () => { if (document.hidden) flush() });
 return { mount, release, resolve };
})();