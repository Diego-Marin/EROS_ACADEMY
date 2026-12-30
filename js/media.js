// Reproductores y fuentes de almacenamiento (Drive, local, https, supabase). Fuente nueva: SOURCES. Formato nuevo: PLAYERS.
const Media = (() => {
 const active = new Set();
 const https = s => { const u = new URL(s); if (u.protocol !== 'https:') throw new Error('Solo se admiten enlaces HTTPS.'); return u.href };
 const driveId = s => { const id = String(s).match(/(?:\/d\/|[?&]id=)([\w-]+)/)?.[1] || String(s); if (!/^[\w-]+$/.test(id)) throw new Error('ID de Drive inválido'); return id };

 // ref = {provider, location}
 const SOURCES = {
  async supabase(ref) { const { data, error } = await db.storage.from('eros-private').createSignedUrl(ref.location, 4 * 3600); if (error) throw error; return { url: https(data.signedUrl) } },
  async local(ref) {
   const path=String(ref.location).replace(/^\/(?=assets\/)/,'');
   const decoded=decodeURIComponent(path);
   if(!/^assets\/[^/]/.test(decoded)||/[\\?#\x00-\x1f]/.test(decoded)||decoded.split('/').some(x=>x==='..'||x==='.'||!x)) throw Error('Ruta local inválida: usa assets/');
   return {url:new URL(path, new URL('.', window.location.href)).href};
  },
  async https(ref) { return { url: https(ref.location) } },
  async drive(ref) { const id = driveId(ref.location); return { url: `https://drive.google.com/file/d/${id}/preview`, page: `https://drive.google.com/file/d/${id}/view`, embed: true } }
 };
 function resolve(ref) { const s = SOURCES[ref.provider]; if (!s) return Promise.reject(new Error(ref.provider === 'r2' ? 'Este archivo sigue en Cloudflare R2, que ya no se usa: súbelo a Drive y actualiza el curso.' : 'Fuente no soportada: ' + ref.provider)); return s(ref) }

 const make = (tag, props = {}) => Object.assign(document.createElement(tag), props);
 const link = (href, text) => make('a', { href, textContent: text, target: '_blank', rel: 'noopener noreferrer' });
 const frame = (url, title) => { const f = make('iframe', { src: url, title, allow: 'autoplay; fullscreen; encrypted-media', allowFullscreen: true }); f.referrerPolicy = 'no-referrer'; return f };
 function cinemaButton() {
  const button = make('button',{
   type:'button',className:'eros-expand eros-cinema-button',
   ariaLabel:'Pantalla completa',title:'Pantalla completa'
  });
  button.innerHTML = '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 4H4v5m11-5h5v5m0 6v5h-5m-6 0H4v-5"/></svg>';
  return button;
 }
 // Preferencia de subtítulos: se recuerda en este navegador.
 const subsOn = () => { try { return localStorage.getItem('eros-subs') !== 'off' } catch (_) { return true } };
 const saveSubs = on => { try { localStorage.setItem('eros-subs', on ? 'on' : 'off') } catch (_) {} };
 function subtitleButton() {
  return make('button',{type:'button',className:'eros-cinema-button eros-subs',textContent:'CC',ariaLabel:'Subtítulos'});
 }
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

  const cinema=cinemaButton();
  const subs=subtitleButton();subs.title='Subtítulos del visor de Drive';
  subs.onclick=()=>{entry.note.textContent='En el visor de Drive, usa el botón CC dentro del video (aparece si tiene subtítulos).'};
  const bar=make('div',{className:'pbar'});bar.append(subs,cinema);box.append(bar);
  cinema.onclick=()=>{
   if(entry.close||entry.dead)return;
   const close=make('button',{type:'button',className:'eros-overlay-close',textContent:'✕',ariaLabel:'Cerrar pantalla completa'});
   const space=make('div',{className:'eros-cinema-placeholder'});
   space.style.height=`${wrap.getBoundingClientRect().height}px`;
   const overflow=document.body.style.overflow;
   let closed=false;
   const keydown=e=>{if(e.key==='Escape'){e.preventDefault();restore()}};
   const restore=()=>{
    if(closed)return;
    closed=true;
    entry.close=null;
    document.removeEventListener('keydown',keydown);
    if(wrap.hasAttribute('popover')){wrap.hidePopover();wrap.removeAttribute('popover')}
    wrap.classList.remove('eros-drive-cinema');
    close.remove();
    space.remove();
    document.body.style.overflow=overflow;
    if(!entry.dead)cinema.focus({preventScroll:true});
    requestAnimationFrame(measure);
   };
   close.onclick=restore;
   entry.close=restore;
   wrap.before(space);
   wrap.classList.add('eros-drive-cinema');
   wrap.append(close);
   document.body.style.overflow='hidden';
   document.addEventListener('keydown',keydown);
   // La vista ocupa la pantalla de la app sin disparar el aviso del navegador.
   if(typeof wrap.showPopover==='function'){
    wrap.setAttribute('popover','manual');
    try{wrap.showPopover()}catch(_){wrap.removeAttribute('popover')}
   }
   close.focus({preventScroll:true});
   measure();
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
   for(let j=0;j<chunks.length;j++){ const from=start+(end-start)*elapsed/total; elapsed+=weights[j]; const to=start+(end-start)*elapsed/total; if(Math.round(to)>Math.round(from)) cues.push(`${stamp(from)} --> ${stamp(to)} line:-4 size:90% align:center\n${chunks[j]}`) }
  }
  return 'WEBVTT\n\n'+cues.join('\n\n')+'\n';
 };
 const captions = new Map();
 window.addEventListener('pagehide',()=>captions.clear());
 async function getTrack(asset, track, signal) {
  const { url } = await resolve({ provider: track.provider || asset.provider, location: track.location });
  if (asset.directDrive && captions.has(url)) return captions.get(url);
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const text=await response.text();
  if(asset.directDrive && !signal.aborted && text.includes(' --> ') && text.length<500000){
   if(captions.size>=16) captions.delete(captions.keys().next().value);
   captions.set(url,text);
  }
  return text;
 }

 async function driveDiagnostic(url, mediaCode, controller) {
  const start=performance.now(); const elapsed=()=>Math.round(performance.now()-start)+" ms";
  const timer = setTimeout(() => controller.abort(), 8500);
  try {
   if (new URL(url).origin !== 'https://www.googleapis.com') return 'Origen inesperado';
   const r = await fetch(url, { credentials: 'omit', headers: { Range: 'bytes=0-127' }, cache: 'no-store', signal: controller.signal });
   const mime = (r.headers.get('Content-Type') || '').split(';')[0].replace(/[^a-z0-9+./-]/gi,'').slice(0,48);
   let reasons = [];
   if (!r.ok && mime.includes('json')) {
    const err = (await r.json()).error;
    reasons = [...(err?.details || []), ...(err?.errors || [])].map(o=>o.reason).filter(v=>typeof v==='string' && /^[a-z0-9_]{1,70}$/i.test(v));
   } else await r.body?.cancel();
   return ['Prueba HTTP '+r.status,elapsed(),r.status===206?'Rango parcial recibido':r.status===200?'Respuesta completa':'', ...new Set(reasons), mime, 'Media '+mediaCode, window.location.origin].filter(Boolean).join(' · ');
  } catch (e) {
   return (e.name==='AbortError'?'Tiempo agotado':'Sin respuesta legible (red o CORS)')+' · '+elapsed()+' · Media '+mediaCode+' · '+window.location.origin;
  } finally {clearTimeout(timer); controller.abort()}
 }
 // Los subtítulos se entregan como blob para mantener independiente la descarga del video.
 async function addTracks(el, asset, entry) {
  const spanish = t => /^es(?:[-_]|$)/i.test(t.lang || '');
  const tracks = (asset.tracks || []).filter(spanish);
  if (entry.dead || !tracks.length) return;
  const preferred = 0;
  entry.trackRequest = new AbortController();

  const warn = () => {
   if (entry.dead || entry.subtitleWarning) return;
   entry.subtitleWarning = make('p', { className: 'pnote', textContent: 'No se pudieron cargar todos los subtítulos.' });
   entry.subtitleWarning.setAttribute('role', 'status');
   el.parentElement?.append(entry.subtitleWarning);
  };

  await Promise.all(tracks.map(async (t, i) => {
   try {
    const text = await getTrack(asset, t, entry.trackRequest.signal);
    if (entry.dead) return;
    const vtt = /^(?:\uFEFF)?WEBVTT(?:[ \t\r\n]|$)/.test(text)
     ? text.replace(/^\uFEFF/, '').replace(/^(\d{2}:\d{2}(?::\d{2})?\.\d{3}[ \t]+-->[ \t]+\d{2}:\d{2}(?::\d{2})?\.\d{3})([^\r\n]*)/gm,
       (line, time, settings) => /(?:^|\s)line:/.test(settings) ? line : `${time}${settings.trimEnd()} line:96%,end`)
     : srtToVtt(text);
    if (!vtt.includes(' --> ')) throw new Error('El archivo no contiene subtítulos válidos.');
    const blob = URL.createObjectURL(new Blob([vtt], { type: 'text/vtt' }));
    entry.blobs.push(blob);
    const tr = make('track', {
     kind: 'subtitles', srclang: (t.lang || 'und').replaceAll('_', '-'),
     label: t.label || (spanish(t) ? 'Español' : t.lang),
     src: blob, default: i === preferred && subsOn()
    });
    tr.addEventListener('error', warn, { once: true });
    el.append(tr);
    if (i === preferred && subsOn() && !Array.from(el.textTracks).some(track => track !== tr.track && track.mode === 'showing')) {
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
 // El documento de Drive solo se abre por petición expresa si falla la imagen.
 function drivePicture(box,asset,src,opts,entry){
  box.classList.remove('embed');
  const id=driveId(asset.location), key=window.EROS_CONFIG?.driveApiKey?.trim();
  const sources=[];
  if(key)sources.push('https://www.googleapis.com/drive/v3/files/'+id+'?alt=media&supportsAllDrives=true&key='+encodeURIComponent(key));
  sources.push('https://drive.google.com/thumbnail?id='+id+'&sz=w1600');
  const img=make('img',{alt:asset.alt||opts.title||'Imagen',loading:'lazy',decoding:'async',draggable:false});
  const button=make('button',{type:'button',className:'eros-image-zoom',ariaLabel:'Ampliar imagen'});
  button.style.cssText='touch-action:pan-y pinch-zoom;min-height:0;margin:0;padding:0;border:0;background:transparent;line-height:0';
  img.style.cssText='pointer-events:none;margin:auto;height:auto;width:auto;max-width:100%;max-height:65vh;object-fit:contain;border-radius:10px';
  button.append(img);box.append(button);
  button.onclick=()=>{
   if(entry.dead||entry.close||!img.naturalWidth)return;
   const large=make('img',{src:img.currentSrc||img.src,alt:img.alt});
   entry.close=overlay(large,'Imagen ampliada',()=>{entry.close=null});
  };
  img.onerror=()=>{
   if(entry.dead)return;
   if(sources.length){img.src=sources.shift();return}
   const open=make('button',{type:'button',className:'eros-expand',textContent:'Ver imagen en Drive'});
   open.onclick=()=>{if(!entry.dead&&!entry.close)entry.close=overlay(frame(src.url,img.alt),'Imagen',()=>{entry.close=null})};
   box.replaceChildren(open);
  };
  img.src=sources.shift();
 }
 // Recuperación exclusiva del reproductor directo. El visor sigue disponible a elección.
 function supervise(el,entry,url,asset){
  let timer, attempts=0, position=0, started=false, generation=0, pending=false;
  function clear(){
   generation++;clearTimeout(timer);entry.probe?.abort();pending=false;
  }
  entry.stop=clear;
  function reload(){
   if(entry.dead)return;
   clear();
   entry.note.textContent='Cargando video…';
   el.removeAttribute('crossorigin');
   el.src=url;el.load();
   el.play().catch(()=>{if(!entry.dead&&!el.error&&el.paused)entry.note.textContent='Pulsa reproducir para continuar.'});
  }
  async function failure(){
   if(entry.dead||pending)return;
   clear();pending=true;
   const id=generation;
   if(el.currentTime>0)position=el.currentTime;
   const code=el.error?.code||0;
   if(attempts<2 && code!==3){
    const wait=[1500,4500][attempts++];
    entry.note.textContent='Reintentando en EROS ('+attempts+'/2)…';
    timer=setTimeout(reload,wait);return;
   }
   entry.note.textContent='Comprobando conexión con Drive…';
   entry.probe=new AbortController();
   const info=await driveDiagnostic(url,code,entry.probe);
   if(entry.dead||id!==generation)return;
   const retry=make('button',{type:'button',className:'secondary',textContent:'Reintentar en EROS'});
   retry.onclick=()=>{attempts=0;reload()};
   const drive=make('button',{type:'button',className:'secondary',textContent:'Abrir visor de Drive'});
   drive.onclick=()=>entry.fallbackDrive(info);
   entry.note.replaceChildren(info,make('br'),retry,' ',drive);
  }
  function watch(){
   if(entry.dead||pending||el.paused||el.ended)return;
   clearTimeout(timer);
   timer=setTimeout(()=>{if(!el.paused&&!el.ended&&el.readyState<3)failure()},18000);
  }
  el.addEventListener('play',()=>{
   if(entry.dead)return;
   if(!started){started=true;if(!el.querySelector("track")&&!entry.loadingTracks){entry.loadingTracks=true;addTracks(el,asset,entry).finally(()=>entry.loadingTracks=false)}}
   for(const other of [...active])if(other!==entry&&other.park&&!other.dead)other.park();
   if(el.readyState<3)watch();
  });
  entry.park=()=>{
   if(!started&&!pending)return;
   position=el.ended?0:(el.currentTime||position);
   clear(); attempts=0;el.pause();el.removeAttribute('src');el.load();
   el.src=url;entry.note.textContent='';
   started=false;
  };
  el.addEventListener('loadedmetadata',()=>{
   if(position>0&&position<el.duration)el.currentTime=position;
   position=0;
  });
  el.addEventListener('timeupdate',()=>{if(el.currentTime>0&&!el.error&&el.readyState>=1)position=el.currentTime});
  el.addEventListener('waiting',watch);
  el.addEventListener('playing',()=>{clear();attempts=0});
  el.addEventListener('pause',()=>{if(!pending)clearTimeout(timer)});
  el.addEventListener('error',failure);
 }
 function timed(tag) {
  return ({ box, asset, url, opts, entry, ref }) => {
   const el = make(tag, { controls: true, preload: asset.directDrive ? 'none' : 'metadata' });
   if (asset.directDrive) el.crossOrigin = 'anonymous';
   if (opts.title) el.setAttribute('aria-label', opts.title);
   if (tag === 'video') { el.playsInline = true; if (entry.posterUrl) el.poster = entry.posterUrl }
   if(asset.directDrive) supervise(el,entry,url,asset);
   else {
   let retryAt = 0, retries = 0;
   el.addEventListener('loadedmetadata', () => {
    if (retryAt > 0 && retryAt < el.duration) el.currentTime = retryAt;
    retryAt = 0;
   });
   // Un enlace firmado puede vencer: se pide otro y se continúa donde iba.
   el.addEventListener('error', async () => {
    if (entry.dead) return;
    if (retries++ >= 1) {
     entry.note.textContent = 'No se pudo reproducir. Revisa el archivo (MP4 H.264/AAC o MP3) y sus permisos.'; return }
    if (asset.directDrive) el.removeAttribute('crossorigin');
    const shouldPlay = !el.paused;
    retryAt = el.currentTime;
    try { const fresh = entry.renew ? await entry.renew() : await resolve(ref); if (entry.dead) return; el.src = fresh.url; el.load(); if (shouldPlay) el.play().catch(() => {}) }
    catch (e) { if (entry.fallbackDrive) entry.fallbackDrive(e.message); else entry.note.textContent = e.message }
   });
   }
   const base = tag === 'video' ? 0.95 : 1; // los videos arrancan a 0.95×
   el.defaultPlaybackRate = el.playbackRate = base;
   const speed = make('select', { ariaLabel: 'Velocidad' });
   [0.75, 0.87, 0.9, 0.95, 1, 1.25, 1.5, 2].forEach(v => speed.add(new Option((v < 1 ? v.toFixed(2) : v) + '×', v, v === base, v === base)));
   speed.onchange = () => { entry.speedChosen=true; el.playbackRate = el.defaultPlaybackRate = +speed.value };
   const speedControl = make('label', { className: 'pbar-speed' });
   speedControl.append('Velocidad', speed);
   const bar = make('div', { className: 'pbar' }); bar.append(speedControl);
   // Controles nativos: el navegador gestiona la pantalla completa y la orientación.
   if (asset.directDrive) {
    const surface = make('div', { className: 'eros-drive-direct-frame' });
    surface.append(el);
    box.append(surface, bar);
   } else box.append(el, bar);
   entry.el = el;
   if(tag==='video') {
    const subs=subtitleButton();
    const paint=on=>{subs.setAttribute('aria-pressed',String(on));subs.title=on?'Desactivar subtítulos':'Activar subtítulos'};
    if((asset.tracks||[]).some(t=>/^es(?:[-_]|$)/i.test(t.lang||''))) {
     paint(subsOn());
     subs.onclick=()=>{
      const on=subs.getAttribute('aria-pressed')!=='true';
      saveSubs(on);paint(on);
      Array.from(el.textTracks).forEach((t,i)=>t.mode=on&&i===0?'showing':'disabled');
     };
     // Los subtítulos de Drive se cargan al reproducir: no forzar el estado mientras no haya pistas.
     el.textTracks.addEventListener?.('change',()=>{if(el.textTracks.length)paint(Array.from(el.textTracks).some(t=>t.mode==='showing'))});
    } else {subs.disabled=true;subs.title='Este video no tiene subtítulos'}
    const cinema=cinemaButton();
    bar.append(subs,cinema);
    cinema.onclick=()=>{
     if(entry.close||entry.dead)return;
     const placeholder=make('div',{className:'eros-cinema-placeholder'});
     placeholder.style.height=`${el.getBoundingClientRect().height}px`;
     const hadControls=el.controls;
     const time=el.currentTime;
     const toggle=()=>{if(el.paused)el.play().catch(()=>{});else el.pause()};
     el.controls=false;
     el.addEventListener('click',toggle);
     el.before(placeholder);
     const restore=()=>{
      const playing=!el.paused;const position=el.currentTime;
      el.controls=hadControls;
      el.removeEventListener('click',toggle);
      placeholder.replaceWith(el);entry.close=null;
      if(!entry.dead){if(Number.isFinite(position)&&Math.abs(el.currentTime-position)>0.5)try{el.currentTime=position}catch(_){};if(playing&&el.paused)el.play().catch(()=>{})}
     };
     try{entry.close=overlay(el,opts.title||'Pantalla completa',restore,true);if(Number.isFinite(time)&&Math.abs(el.currentTime-time)>0.5)try{el.currentTime=time}catch(_){};if(el.paused)el.play().catch(()=>{})}catch(e){if(placeholder.isConnected)restore();console.warn('Pantalla completa:',e)}
    };
    el.addEventListener('waiting',()=>{if(!entry.dead&&!entry.note.childElementCount)entry.note.textContent='Cargando video…'});
    el.addEventListener('playing',()=>{entry.note.textContent=''});
    el.addEventListener('canplay',()=>{if(entry.note.textContent==='Cargando video…')entry.note.textContent=''});
   }
   if (tag === 'video' && !asset.directDrive) addTracks(el, asset, entry);
   if (asset.directDrive) el.addEventListener('loadedmetadata', () => {
    if (!entry.speedChosen) el.playbackRate = el.defaultPlaybackRate = base;
   });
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


 // Solicita pistas firmadas. El video siempre sale de Drive.
 async function driveError(error) {
  try {
   const response = error?.context;
   if (response && typeof response.clone === 'function') {
    const body = await response.clone().json().catch(() => null);
    return { code: body?.code, text: body?.error || body?.message || `HTTP ${response.status}` };
   }
  } catch (_) {}
  return { text: error?.message || 'sin respuesta de drive-media' };
 }
 async function askDrive(assetId, location) {
  const { data, error } = await db.functions.invoke('drive-media', { body: { assetId } });
  if (error) {
   const info = await driveError(error);
   const failure = new Error(info.text);
   failure.silent = info.code === 'sin-subtitulos'; // un video sin SRT simplemente usa el visor de Drive
   throw failure;
  }
  if (!Array.isArray(data?.tracks)) throw new Error('respuesta incompleta de drive-media');
  const tracks = (Array.isArray(data.tracks) ? data.tracks : []).map(t => ({ lang: t.lang, label: t.label, provider: 'https', location: https(t.location) }));
  const key = window.EROS_CONFIG?.driveApiKey?.trim();
  if (!key || !location) throw Error('Falta la configuración de Drive');
  const url = `https://www.googleapis.com/drive/v3/files/${driveId(location)}?alt=media&supportsAllDrives=true&key=${encodeURIComponent(key)}`;
  return { url, tracks };
 }
 const driveStreamOn = () => window.EROS_CONFIG?.driveStream !== false;

 async function mount(host, asset, opts = {}) {
  const original = asset;
  const entry = { host, blobs: [], note: make('p', { className: 'pnote' }), dead: false };
  entry.note.setAttribute('role', 'status');
  active.add(entry);
  // Videos de lecciones: MP4 + SRT desde Drive para que los subtítulos funcionen. Si falla, visor incrustado de Drive.
  const stream = driveStreamOn() && asset.kind === 'video' && asset.provider === 'drive' && asset.id && !asset.resource && !opts.keepDriveEmbed;
  if (stream) {
   entry.fallbackDrive = reason => {
    if (entry.dead) return;
    release(host);
    mount(host, original, { ...opts, keepDriveEmbed: true, driveNote: reason });
   };
  }
  let ref = { provider: asset.provider, location: asset.location };
  const open = async () => {
   if (entry.dead || entry.started) return;
   entry.started = true; entry.observer?.disconnect();
   host.textContent = 'Cargando…';
   try {
    let src;
    if (stream) {
     let drive;
     try { drive = await askDrive(asset.id, asset.location) }
     catch (e) {
      if (entry.dead) return;
      if (!e.silent) console.warn('drive-media:', e.message);
      entry.fallbackDrive(e.silent ? '' : e.message);
      return;
     }
     if (entry.dead) return;
     src = { url: drive.url };

     asset = { ...asset, provider: 'https', directDrive: true, tracks: drive.tracks };
     ref = { provider: 'https', location: drive.url };
    } else src = await resolve(ref);
    if (entry.dead) return;
    const box = make('div', { className: `player ${asset.kind}${src.embed ? ' embed' : ''}` });
    if (src.embed) {
     if (asset.kind === 'image' && asset.provider === 'drive') drivePicture(box,asset,src,opts,entry);
     else if (asset.kind === 'video') driveVideo(box, src, opts, entry);
     else box.append(frame(src.url, opts.title || 'Contenido de Drive'));
     if (asset.kind === 'animation') { const expand = make('button', { type: 'button', className: 'eros-expand', textContent: '⛶ Ampliar imagen' }); expand.onclick = () => { if (!entry.close) entry.close = overlay(frame(src.url, opts.title || 'Imagen de Drive'), 'Imagen ampliada', () => { entry.close = null }) }; box.append(expand) }
    } else {
     (PLAYERS[asset.kind] || PLAYERS.link)({ box, asset, url: src.url, opts, entry, ref });
    }
    if (!entry.dead) {
     host.replaceChildren(box, entry.note);
     if (opts.driveNote) entry.note.textContent = `Visor de Drive sin controles de EROS. Diagnóstico · ${opts.driveNote}`;
    }
   } catch (e) {
    if (entry.dead) return;
    entry.started = false;
    const retry = make('button', { type: 'button', className: 'secondary', textContent: 'Reintentar' });
    retry.onclick = () => open();
    host.replaceChildren(document.createTextNode(e.message + ' '), retry);
   }
  };
  // Portada opcional (imagen registrada en assets); las de Drive no se usan.
  const loadPoster = async () => {
   if (!opts.poster || opts.poster.provider === 'drive') return;
   try {
    const { url } = await resolve(opts.poster);
    if (entry.dead) return;
    entry.posterUrl = url;
    if (entry.el?.tagName === 'VIDEO') entry.el.poster = url;
   } catch (e) { console.warn('Portada no disponible', e) }
  };
  if (asset.kind === 'video') loadPoster();
  if (asset.kind === 'video' && !asset.resource && 'IntersectionObserver' in window) {
   const load = make('button', { type: 'button', className: 'eros-load', textContent: '▶ Preparar video' }); load.onclick = () => open(); host.replaceChildren(load);
   entry.observer = new IntersectionObserver(entries => { if (entries.some(x => x.isIntersecting)) open() }, { rootMargin: '100px 0px' }); entry.observer.observe(host);
  } else await open();
 }

 // Detiene y libera todo lo que esté dentro de root.
 function release(root) {
  for (const e of [...active]) if (root.contains(e.host)) {
   e.dead = true; e.stop?.(); e.observer?.disconnect(); e.trackRequest?.abort(); e.driveObserver?.disconnect(); e.driveCleanup?.(); e.close?.(); active.delete(e);
   if (e.el) { e.el.pause(); e.el.removeAttribute('src'); e.el.load() }
   e.blobs.forEach(URL.revokeObjectURL);
  }
 }
 document.addEventListener('play', e => { if (e.target.dataset?.loop) return; document.querySelectorAll('video,audio').forEach(m => { if (m !== e.target && !m.dataset.loop) m.pause() }) }, true);
 return { mount, release };
})();