let courses = [], lprog = {}, catalog = new Map(), detail = new Map(), assetCache = new Map();
let catalogState = 'loading', catalogError = '';
let videoGroups = new Map();
const pendingDone = new Set();
const playIcon = () => svgIcon('M9 5l11 7-11 7z', 19);
const checkIcon = () => svgIcon('M5 12l4 4L19 6', 18);
const backIcon = () => svgIcon('M19 12H5m6-6-6 6 6 6', 18);
const topicsIcon = () => svgIcon('M4 6h16M4 12h16M4 18h16', 19);

async function allRows(query) {
 const rows = [];
 const size = 250;
 while (true) {
  const {data, error} = await query().range(rows.length, rows.length + size - 1);
  if (error) throw new Error(error.message);
  rows.push(...data);
  if (data.length < size) return rows;
 }
}

function resetCourses() {
 courses = [];
 lprog = {};
 catalog = new Map();
 videoGroups = new Map();
 detail = new Map();
 assetCache = new Map();
 catalogState = 'loading';
 catalogError = '';
}
async function loadCourses(uid) {
 const [available, modules, lessons, progress, references, assets] = await Promise.all([
  allRows(() => db.from('courses').select('*').eq('status','published').order('position').order('id')),
  allRows(() => db.from('modules').select('id,position').order('id')),
  allRows(() => db.from('lessons').select('id,course_id,module_id,title,subtitle,banner,duration_min,position').order('id')),
  allRows(() => db.from('lesson_progress').select('*').eq('user_id',uid).order('lesson_id')),
  allRows(() => db.from('lesson_blocks').select('id,lesson_id,title,position,refs:data->assets').neq('data->assets','[]').order('id')),
  allRows(() => db.from('assets').select('id,course_id,key,kind,provider,location,alt').eq('kind','video').order('id'))
 ]);
 if (user?.id !== uid) return;
 catalog = Catalog.build(lessons, modules, references, assets);
 courses = available;
 lprog = Object.fromEntries(progress.map(row => [row.lesson_id,row]));
 indexVideoProgress();
 catalogState = 'ready';
}

function courseEntries(c) { return catalog.get(c.id)?.entries || []; }
function indexVideoProgress() {
 videoGroups = new Map();
 for (const stage of STAGES) {
  const byFile = new Map();
  for (const entry of stageCourses(stage.id).flatMap(courseEntries)) {
   if (!entry.asset) continue;
   if (!byFile.has(entry.source)) byFile.set(entry.source,[]);
   const group = byFile.get(entry.source);
   group.push(entry);
   videoGroups.set(entry,group);
  }
 }
}
function progressEntries(entry) {return videoGroups.get(entry) || [entry];}
function entryDone(entry) {
 const group = progressEntries(entry);
 const marked = group.find(e=>typeof lprog[e.lesson.id]?.positions?.erosVideos?.[e.asset?.id]==='boolean');
 if (marked) return Catalog.isDone(marked,lprog[marked.lesson.id]);
 return group.some(e=>Catalog.isDone(e,lprog[e.lesson.id]));
}
function uniqueMedia(entries) {
 const seen = new Set();
 return entries.filter(entry=>{
  if (!entry.asset) return true;
  const key = progressEntries(entry)[0];
  if (seen.has(key)) return false;
  seen.add(key);
  return true;
 });
}
function entryStats(entries) {
 const videos = uniqueMedia(entries).filter(entry=>entry.asset);
 const t = videos.length, d = videos.filter(entryDone).length;
 return {t,d,p:t ? d/t*100 : 0};
}
function getRoute() {
 const match = /^#curso\/([\w-]+)(?:\/leccion\/([\w-]+)(?:\/video\/([\w-]+))?)?$/.exec(location.hash);
 return match ? {c:match[1], l:match[2], v:match[3]} : null;
}
function entryHref(entry) {
 return '#curso/' + entry.lesson.course_id + '/leccion/' + entry.lesson.id + (entry.asset ? '/video/' + entry.asset.id : '');
}
function entryKey(entry) { return entry.lesson.id + ':' + (entry.asset?.id || 'lectura'); }
function resolveEntry(c, route) {
 const {entries,aliases} = catalog.get(c.id) || {entries:[],aliases:new Map()};
 if (route.l) return aliases.get(route.v ? route.l + '/' + route.v : route.l);
 return nextEntry(entries);
}
function openCourse(id) { location.hash = '#curso/' + id; }
function nextEntry(entries) {
 return entries.find(e=>e.asset&&!entryDone(e)) || entries.find(e=>e.asset) || entries[0];
}
function resumeKey() { return 'eros.resume.' + user?.id; }
function readResume() {
 if (!user) return '';
 try {return localStorage.getItem(resumeKey()) || '';} catch {return '';}
}
function rememberEntry(entry) {
 if (!user || !entry.asset) return;
 try {localStorage.setItem(resumeKey(),entryHref(entry));} catch {}
}
function resumeEntry(entries) {
 const last = readResume();
 const current = entries.find(e => entryHref(e) === last);
 if (current && !entryDone(current)) return current;
 if (current) {
  const next = entries.slice(entries.indexOf(current)+1).find(e => e.asset && !entryDone(e));
  if (next) return next;
 }
 return nextEntry(entries);
}

function paras(s){
 let out='',ul=[];
 const flush=()=>{if(ul.length){out+=`<ul>${ul.map(x=>`<li>${esc(x)}</li>`).join('')}</ul>`;ul=[]}};
 for(const line of String(s||'').split('\n')){
  const t=line.trim();
  if(!t){flush();continue}
  if(/^[-•]\s+/.test(t))ul.push(t.replace(/^[-•]\s+/,''));
  else{flush();out+=`<p>${esc(t)}</p>`}
 }
 flush();return out;
}
function assetSlot(key, title) {
 return `<div class="vhost" data-title="${esc(title)}" data-asset="${esc(key)}" role="group" aria-label="${esc(title || 'Recurso de la lección')}"><p role="status">Cargando recurso…</p></div>`;
}
function blockHtml(b, assets, separateVideo) {
 const keys = Array.isArray(b.data?.assets) ? b.data.assets : [];
 const visible = separateVideo ? keys.filter(k=>assets.get(k)?.kind !== 'video') : keys;
 const text = paras(b.body);
 const slots = visible.map(k=>assets.has(k)?assetSlot(k,b.title):'<div class="vhost ph">Recurso no encontrado</div>').join('');
 const tip = b.tip ? `<div class="callout"><strong>Ten en cuenta</strong>${paras(b.tip)}</div>` : '';
 const why = b.why ? `<div class="callout"><strong>¿Por qué?</strong>${paras(b.why)}</div>` : '';
 if (!text && !slots && !tip && !why) return '';
 const title = b.title || (b.type==='practice' ? 'Ponlo en práctica' : '');
 if(b.type==='review') return `<section class="block review"><details><summary>${esc(title || 'Repaso activo')}</summary>${text}${slots}${tip}${why}</details></section>`;
 return `<section class="block ${esc(b.type)}">${title?`<h3>${esc(title)}</h3>`:''}${b.type==='gallery'?`<div class="gallery">${slots}</div>`:slots}${text}${tip}${why}</section>`;
}

function fetchAssets(courseId) {
 if (!assetCache.has(courseId)) {
  const cache = assetCache;
  const promise = allRows(() => db.from('assets').select('*').eq('course_id',courseId).order('id'))
    .then(rows => new Map(rows.map(a => [a.key,a])))
    .catch(error => {cache.delete(courseId);throw error;});
  cache.set(courseId,promise);
 }
 return assetCache.get(courseId);
}
async function loadEntry(entry) {
 const id = entry.lesson.id;
 const request = {loading:true};
 detail.set(id,request);
 try {
  const [blocks,assets] = await Promise.all([
   allRows(() => db.from('lesson_blocks').select('*').eq('lesson_id',id).order('position').order('id')),
   fetchAssets(entry.lesson.course_id)
  ]);
  if (detail.get(id) === request) detail.set(id,{blocks,assets});
 } catch (error) {
  if (detail.get(id) === request) detail.set(id,{error:error.message});
 }
 if (detail.has(id) && studyView?.entry?.lesson.id === id) paintMaterial(studyView,false);
}
function mountSlots(root,assets,entry) {
 root.querySelectorAll('.vhost[data-asset]').forEach(host => {
  const a = assets.get(host.dataset.asset);
  if (a) Media.mount(host,a,{title:host.dataset.title || a.alt || entry.title,poster:assets.get(a.poster)});
 });
}

function getStudyPage() {
 if (catalogState !== 'ready') return null;
 const route = getRoute();
 if (route) {
  const c = courses.find(c => c.id === route.c && visibleCourse(c));
  if (!c) return {missing:true};
  return {stage:stageOf(courseStageId(c)), topic:courseTopic(c), c, entry:resolveEntry(c,route)};
 }
 const r = topicRoute(page);
 if (r) {
  if (hiddenTopic(r.topic)) return {missing:true};
  const entry = nextEntry(descendantCourses(r.topic).flatMap(courseEntries));
  const c = entry && courses.find(x=>x.id===entry.lesson.course_id);
  return {stage:stageOf(r.id),topic:r.topic,c,entry,topicPage:true};
 }
 const stage = page.startsWith('s') ? stageOf(page.slice(1)) : null;
 if (!stage) return null;
 const entry = resumeEntry(stageCourses(stage.id).flatMap(courseEntries));
 const c = entry && courses.find(x=>x.id===entry.lesson.course_id);
 return {stage,topic:c&&courseTopic(c),c,entry};
}

function lessonStatus(entry) {
 return entryDone(entry) ? 'Completada' : entry.asset ? 'Video' : 'Lectura';
}
function lessonLink(entry, current) {
 const active = current && entryKey(entry) === entryKey(current);
 return `<a class="playlist-item${active?' is-current':''}" href="${esc(entryHref(entry))}"${active?' aria-current="true"':''}>
 <span class="playlist-state" data-entry-state="${esc(entryKey(entry))}">${entryDone(entry)?checkIcon():entry.asset?playIcon():svgIcon('M5 3h14v18H5z M8 8h8m-8 4h8',18)}</span>
 <span><strong>${esc(entry.title)}</strong><small data-entry-label="${esc(entryKey(entry))}">${entry.number?'Lección '+entry.number+' · ':''}${lessonStatus(entry)}</small></span></a>`;
}
function roadmapGroup(label, entries, current, id, desc) {
 const n = entryStats(entries);
 const active = entries.some(entry=>current&&entryKey(entry)===entryKey(current));
 return `<details class="playlist-theme${active?' is-current':''}"${active?' open':''}>
 <summary><span><strong>${esc(label)}</strong><small data-topic-count="${esc(id)}">${n.t ? progressText(n) : entries.length ? 'Lecturas' : 'Próximamente'}</small></span><span class="theme-toggle" aria-hidden="true"></span></summary>
 <div class="playlist-entries">${desc?`<p>${esc(desc)}</p>`:''}${entries.map(e=>lessonLink(e,current)).join('')}${entries.length?'':'<p>Contenido pendiente de publicar.</p>'}</div></details>`;
}
function roadmapProgress(stats) {
 return progressMarkup(stats,'roadmap-progress') + (stats.topics
  ? `<p class="roadmap-topic-count">${stats.topicsDone} de ${stats.topics} ${stats.topics===1?'tema completado':'temas completados'}</p>`
  : '');
}
function roadmap(view) {
 const {stage,c,entry} = view;
 const plan = stage ? (STUDY_PLAN[stage.id] || []).filter(t=>!hiddenTopic(t)) : [];
 const extra = stage ? stageCourses(stage.id).filter(x=>!courseTopic(x)) : c ? [c] : [];
 const n = stage ? stageStats(stage.id) : entryStats(extra.flatMap(courseEntries));
 return `<section class="study-roadmap" id="temario" aria-labelledby="roadmapTitle">
 <div class="roadmap-head"><h2 id="roadmapTitle" tabindex="-1">Temario</h2><div id="roadmapProgress">${roadmapProgress(n)}</div></div>
 <div class="playlist">${plan.map(t=>roadmapGroup(t.title,descendantCourses(t).flatMap(courseEntries),entry,t.slug,t.desc)).join('')}
 ${extra.map(x=>roadmapGroup(x.title,courseEntries(x),entry,x.id,x.description)).join('')}</div></section>`;
}
function actionLabel(entry) {return entryDone(entry) ? 'Completada' : entry.asset ? 'Marcar como completada' : 'Marcar lectura como completada';}
function entryActions(view) {
 const {entry,stage,c} = view;
 const entries = (stage ? stageCourses(stage.id) : [c]).flatMap(courseEntries);
 const index = entries.indexOf(entry);
 const next = entries.slice(index+1).find(e=>e.asset && e.source!==entry.source);
 const done = entryDone(entry);
 return `<div class="watch-actions">
 <button class="primary watch-complete${done?' completed':''}" data-done aria-pressed="${done}"${pendingDone.has(user?.id+':'+entryKey(entry))?' disabled':''}>${done?checkIcon():''}${esc(actionLabel(entry))}</button>
 ${next?`<a class="watch-next secondary" href="${esc(entryHref(next))}">Siguiente lección</a>`:''}
 </div><p id="watchStatus" class="watch-status" role="status"></p>`;
}
function studyHtml(view) {
 if (view.missing) return '<div class="empty">Esta lección ya no está disponible. <button class="secondary" data-page="Cursos">Volver a cursos</button></div>';
 const {stage,topic,c,entry} = view;
 const topicTitle = topic?.title || c?.title;
 const title = stage?.title || c?.title || topicTitle || 'Curso';
 const lessonTitle = view.topicPage ? topicTitle : c && topicTitle;
 const parts = [lessonTitle,entry?.asset?'Lección '+entry.number:entry?'Lectura':null].filter(Boolean);
 return `<section class="watch-view">
 <div class="watch-back"><button class="text-button" data-page="Cursos">${backIcon()} Cursos</button><a class="text-button watch-jump" href="#temario" data-roadmap>${topicsIcon()} Temario</a></div>
 <header class="watch-heading"><h1>${esc(title)}</h1>${!entry&&stage?.desc?`<p>${esc(stage.desc)}</p>`:''}</header>
 <div class="watch-layout">
 <article class="watch-main">
 ${entry?`<div class="watch-title">${parts.length?`<p class="watch-meta">${parts.map(esc).join(' <span aria-hidden="true">/</span> ')}</p>`:''}<h2 tabindex="-1" id="watchTitle">${esc(entry.title)}</h2></div>
 ${entry.asset?'<div id="watchPlayer" class="watch-player" aria-label="Reproductor de la lección"><div class="video-placeholder" role="status">Cargando video…</div></div>':''}
 ${entryActions(view)}<div id="studyMaterial" class="study-material"></div>`
 :`<div class="course-empty"><h2>${esc(view.topicPage?topicTitle:'Próximas lecciones')}</h2><p>${esc(view.topicPage&&topic?.desc?topic.desc:'Los videos aparecerán aquí cuando se publique el contenido del curso.')}</p>${view.topicPage&&topic?.topics?.length?`<ul>${topic.topics.map(t=>`<li>${esc(t)}</li>`).join('')}</ul>`:''}</div>`}
 </article>${roadmap(view)}</div></section>`;
}

function paintMaterial(view,load=true) {
 if (!view?.entry || !$('#studyMaterial')) return;
 const {entry,c} = view;
 const root = $('#studyMaterial');
 const d = detail.get(entry.lesson.id);
 const player = $('#watchPlayer');
 if (!d || d.loading) {
  root.innerHTML = '<p role="status">Cargando material de la lección…</p>';
  if (!d && load) loadEntry(entry);
  return;
 }
 if (d.error) {
  root.innerHTML = `<p role="alert">${esc(d.error)}</p><button class="secondary" data-retry>Reintentar</button>`;
  if (player) player.innerHTML = '<div class="video-placeholder">No se pudo preparar el video.</div>';
  return;
 }
 if (player) {
  if (d.assets.has(entry.asset.key)) {
   player.innerHTML = assetSlot(entry.asset.key,entry.title);
   mountSlots(player,d.assets,entry);
  } else {
   player.innerHTML = '<div class="video-placeholder" role="status">El recurso de este video no está disponible.</div>';
  }
 }
 const blocks = Catalog.context(d.blocks, entry, courseEntries(c).filter(x=>x.lesson.id===entry.lesson.id));
 const material = blocks.map(b=>blockHtml(b,d.assets,!!entry.asset)).join('');
 const subtitle = entry.lesson.subtitle;
 root.innerHTML = material || subtitle
  ? `${subtitle?`<p class="watch-summary">${esc(subtitle)}</p>`:''}${material?`<h2>${entry.asset?'Material de la lección':'Lectura'}</h2>${material}`:''}`
  : '';
 mountSlots(root,d.assets,entry);
}

function refreshVideoProgress(view) {
 const area = view.stage?.id;
 const c = view.c;
 $('#roadmapProgress').innerHTML = roadmapProgress(area ? stageStats(area) : entryStats(courseEntries(c)));
 const active = area ? 's'+area : page;
 $('#navigation').innerHTML = navHtml(active);
 const statsByTopic = new Map(area ? (STUDY_PLAN[area] || []).map(t=>[t.slug,topicStats(t)]) : []);
 for (const course of area ? stageCourses(area) : [c]) statsByTopic.set(course.id,entryStats(courseEntries(course)));
 for (const count of document.querySelectorAll('[data-topic-count]')) {
  const st = statsByTopic.get(count.dataset.topicCount);
  if (st?.t) count.textContent = progressText(st);
 }
 const entries = (area ? stageCourses(area) : [c]).flatMap(courseEntries);
 for (const entry of entries) {
  const key = CSS.escape(entryKey(entry));
  const icon = document.querySelector(`[data-entry-state="${key}"]`);
  const label = document.querySelector(`[data-entry-label="${key}"]`);
  if (icon && entry.asset) icon.innerHTML = entryDone(entry) ? checkIcon() : playIcon();
  if (label) label.textContent = (entry.number?'Lección '+entry.number+' · ':'') + lessonStatus(entry);
 }
 const done = entryDone(view.entry);
 const button = $('[data-done]');
 button.classList.toggle('completed',done);
 button.setAttribute('aria-pressed',String(done));
 button.innerHTML = (done?checkIcon():'') + esc(actionLabel(view.entry));
 button.disabled = pendingDone.has(user?.id+':'+entryKey(view.entry));
}

async function writeEntryDone(entry,done,uid) {
 const lessonId = entry.lesson.id;
 const select = () => db.from('lesson_progress').select('*').eq('user_id',uid).eq('lesson_id',lessonId);
 // Reintentar ante escrituras desde otra pestaña, conservando las marcas y notas previas.
 for (let attempt=0;attempt<4;attempt++) {
  const {data:old,error} = await select().maybeSingle();
  if (error) throw error;
  const patch = {updated_at:new Date().toISOString()};
  if (entry.asset) {
   const positions = old?.positions || {};
   patch.positions = {...positions,erosVideos:{...positions.erosVideos,[entry.asset.id]:done}};
  } else patch.done = done;
  const write = old
   ? db.from('lesson_progress').update(patch).eq('user_id',uid).eq('lesson_id',lessonId).eq('updated_at',old.updated_at).eq('positions',JSON.stringify(old.positions))
   : db.from('lesson_progress').upsert({user_id:uid,lesson_id:lessonId,...patch},{onConflict:'user_id,lesson_id',ignoreDuplicates:true});
  const result = await write.select().maybeSingle();
  if (result.error) throw result.error;
  if (result.data) return result.data;
 }
 throw Error('El avance cambió en otra sesión. Intenta nuevamente.');
}

async function saveEntry(view) {
 if (!view?.entry || !user) return;
 const entry = view.entry, uid = user.id, key = entryKey(entry), token = uid+':'+key;
 if (pendingDone.has(token)) return;
 const done = !entryDone(entry);
 pendingDone.add(token);
 $('[data-done]').disabled = true;
 $('#watchStatus').textContent = '';
 let message = '';
 try {
  const group = progressEntries(entry);
  const target = group.find(e=>typeof lprog[e.lesson.id]?.positions?.erosVideos?.[e.asset?.id]==='boolean') || group[0];
  const row = await writeEntryDone(target,done,uid);
  if (user?.id === uid) lprog[target.lesson.id] = row;
  message = done ? 'Avance guardado.' : 'Quitaste la marca de completada.';
 } catch (error) { message = 'No se guardó el avance. ' + error.message; }
 finally {pendingDone.delete(token);}
 if (user?.id !== uid) return;
 const current = studyView;
 if (!current?.entry) {render();return;}
 if (entryKey(current.entry) === key) {
  refreshVideoProgress(current);
  $('#watchStatus').textContent = message;
 } else refreshVideoProgress(current);
}

function syncRoute(focusLesson=false) {
 const p = location.hash.slice(1);
 if (p==='Inicio'||p==='Camino'||!p) {
  history.replaceState(null,'',location.pathname+location.search+'#Cursos');
  page='Cursos';
 } else if (!getRoute() && academyState==='ready') {
  page=isPage(p)||['Biblioteca','Articulos','Videos'].includes(p)?p:'Cursos';
 }
 render();
 scrollTo(0,0);
 if (focusLesson === true) $('#watchTitle')?.focus({preventScroll:true});
}
addEventListener('hashchange',()=>syncRoute(true));
document.addEventListener('click',e=>{
 const button = e.target.closest('button');
 if (button?.dataset.course) openCourse(button.dataset.course);
 if (button?.hasAttribute('data-retry')) {
  const view = studyView;
  if (view?.entry) {
   detail.delete(view.entry.lesson.id);
   paintMaterial(view);
  }
 }
 if (button?.hasAttribute('data-done')) saveEntry(studyView);
 const jump = e.target.closest('[data-roadmap]');
 if (jump) {
  e.preventDefault();
  $('#roadmapTitle')?.focus({preventScroll:true});
  $('#temario')?.scrollIntoView({block:'start'});
 }
});
