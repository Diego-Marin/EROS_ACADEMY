let courses = [], lprog = {}, catalog = new Map(), detail = new Map(), assetCache = new Map();
let catalogState = 'loading', catalogError = '';
let videoGroups = new Map();
const pendingDone = new Set();
const playIcon = () => svgIcon('M9 5l11 7-11 7z', 19);
const checkIcon = () => svgIcon('M5 12l4 4L19 6', 18);
const backIcon = () => svgIcon('M19 12H5m6-6-6 6 6 6', 18);
let studyNotice = null;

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
 return catalog.get(c.id)?.aliases.get(route.v ? route.l + '/' + route.v : route.l);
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
 let result;
 try {
  const [blocks,assets] = await Promise.all([
   allRows(() => db.from('lesson_blocks').select('*').eq('lesson_id',id).order('position').order('id')),
   fetchAssets(entry.lesson.course_id)
  ]);
  result = {blocks,assets};
 } catch (error) {
  result = {error:error.message};
 }
 if (detail.get(id) !== request) return;
 detail.set(id,result);
 if (studyView?.entry?.lesson.id === id) paintLesson(studyView.entry);
}
function mountSlots(root,assets,entry) {
 root.querySelectorAll('.vhost[data-asset]').forEach(host => {
  const a = assets.get(host.dataset.asset);
  if (a) Media.mount(host,a,{title:host.dataset.title || a.alt || entry.title,poster:assets.get(a.poster)});
 });
}

function topicHref(topic) {return '#tema/'+topic.area+'/'+topic.slug;}
function courseHref(c) {return '#curso/'+c.id;}
function standaloneTopic(c) {
 const entries = courseEntries(c);
 return {title:c.title,desc:c.description,href:courseHref(c),entries,allEntries:entries,groups:[],outline:[]};
}
function studyTopic(topic) {
 const groups = topic.children.filter(t=>!hiddenTopic(t)).map(studyTopic);
 const entries = topicCourses(topic).flatMap(courseEntries);
 return {
  title:topic.title,desc:topic.desc,href:topicHref(topic),
  groups,entries,allEntries:[...entries,...groups.flatMap(t=>t.allEntries)],outline:topic.topics
 };
}
function getStudyPage() {
 if (catalogState !== 'ready') return null;
 const route = getRoute();
 if (route) {
  const c = courses.find(item=>item.id===route.c && visibleCourse(item));
  if (!c) return {missing:true};
  const stage = stageOf(courseStageId(c));
  const config = courseTopic(c);
  const topic = config ? studyTopic(config) : standaloneTopic(c);
  const entry = route.l ? resolveEntry(c,route) : null;
  return {stage,topic,entry,missingLesson:!!route.l&&!entry};
 }
 const r = topicRoute(page);
 if (r) return hiddenTopic(r.topic) ? {missing:true} : {stage:stageOf(r.id),topic:studyTopic(r.topic)};
 const stage = page.startsWith('s') ? stageOf(page.slice(1)) : null;
 if (!stage) return null;
 const groups = (STUDY_PLAN[stage.id] || []).filter(t=>!hiddenTopic(t)).map(studyTopic);
 const extra = stageCourses(stage.id).filter(c=>!courseTopic(c)).map(standaloneTopic);
 return {stage,groups:[...groups,...extra]};
}

function topicCard(topic) {
 const stats = entryStats(topic.allEntries);
 const complete = stats.t && stats.d===stats.t;
 const label = stats.t
  ? stats.t+' '+(stats.t===1?'lección':'lecciones')
  : topic.allEntries.length ? 'Lecturas' : 'Próximamente';
 return `<li><a class="topic-cover${complete?' is-complete':''}" href="${esc(topic.href)}">
 <h3>${esc(topic.title)}</h3>
 ${topic.desc?`<p>${esc(topic.desc)}</p>`:''}
 <div class="topic-cover-meta"><span>${esc(label)}</span>${complete?`<span>${checkIcon()} Completado</span>`:stats.d?`<span>${stats.d} de ${stats.t} completadas</span>`:''}</div>
 ${stats.t?`<span class="topic-cover-track" aria-hidden="true"><span style="width:${percent(stats)}%"></span></span>`:''}
 </a></li>`;
}
function topicList(groups) {
 return `<ul class="topic-grid">${groups.map(topicCard).join('')}</ul>`;
}
function roadmapProgress(stats) {
 return progressMarkup(stats,'roadmap-progress') + (stats.topics
  ? `<p class="roadmap-topic-count">${stats.topicsDone} de ${stats.topics} ${stats.topics===1?'tema completado':'temas completados'}</p>`
  : '');
}
function backLink(href,label,returnToTopic=false) {
 return `<div class="study-back"><a class="text-button" href="${esc(href)}"${returnToTopic?' data-topic-back':''}>${backIcon()} ${esc(label)}</a></div>`;
}
function coursePage({stage,groups}) {
 return `<div class="study-view">
 ${backLink('#Cursos','Cursos')}
 <header class="home-feature course-hero" data-palette="${esc(stage.id)}">
  <div class="feature-copy"><h1 id="studyTitle" tabindex="-1">${esc(stage.title)}</h1>${stage.desc?`<p class="feature-topic">${esc(stage.desc)}</p>`:''}
  <div id="courseProgress">${roadmapProgress(stageStats(stage.id))}</div></div>
 </header>
 <section class="study-syllabus" aria-labelledby="syllabusTitle">
  <div class="syllabus-heading"><h2 id="syllabusTitle">Temario</h2><span>${groups.length} ${groups.length===1?'tema':'temas'}</span></div>
  ${groups.length?topicList(groups):'<p class="empty">El contenido aparecerá cuando se publiquen las lecciones.</p>'}
 </section></div>`;
}

function lessonLink(entry) {
 const done = entryDone(entry);
 const kind = entry.asset ? 'Lección '+entry.number : 'Lectura';
 const icon = done ? checkIcon() : entry.asset ? playIcon() : svgIcon('M5 3h14v18H5z M8 8h8m-8 4h8',18);
 return `<li><a class="lesson-link${done?' is-complete':''}" href="${esc(entryHref(entry))}" data-open-lesson>
 <span class="lesson-icon">${icon}</span><span class="lesson-heading"><strong>${esc(entry.title)}</strong><small>${kind}${done?' · Completada':''}</small></span>
 </a></li>`;
}
function topicPage({stage,topic,missingLesson}) {
 const notice = studyNotice?.href===location.hash ? studyNotice.message : '';
 const stats = entryStats(topic.allEntries);
 return `<div class="topic-view">
 ${backLink(stage?'#s'+stage.id:'#Cursos',stage?.title || 'Cursos')}
 <header class="topic-page-heading">
  <h1 id="studyTitle" tabindex="-1">${esc(topic.title)}</h1>
  ${topic.desc?`<p>${esc(topic.desc)}</p>`:''}
  ${stats.t?`<div class="topic-progress">${progressMarkup(stats)}</div>`:''}
 </header>
 ${missingLesson?'<p class="route-message" role="status">La lección solicitada ya no está disponible.</p>':''}
 ${notice?`<p class="completion-notice" role="status">${checkIcon()} ${esc(notice)}</p>`:''}
 ${topic.outline.length?`<ul class="topic-outline">${topic.outline.map(item=>`<li>${esc(item)}</li>`).join('')}</ul>`:''}
 ${topic.groups.length?`<section class="study-syllabus" aria-labelledby="subtopicsTitle"><h2 id="subtopicsTitle">Subtemas</h2>${topicList(topic.groups)}</section>`:''}
 ${topic.entries.length?`<section class="topic-lessons" aria-labelledby="lessonsTitle"><h2 id="lessonsTitle">Lecciones</h2><ul class="lesson-list">${topic.entries.map(lessonLink).join('')}</ul></section>`:''}
 ${!topic.groups.length&&!topic.entries.length?'<p class="empty">Las lecciones aparecerán cuando se publique este tema.</p>':''}
 </div>`;
}

function pendingKey(entry) {return user?.id+':'+entryKey(progressEntries(entry)[0]);}
function actionLabel(entry) {return entryDone(entry) ? 'Desmarcar como completada' : 'Marcar como completada';}
function doneButton(entry) {
 const done = entryDone(entry);
 return `<button class="primary lesson-complete${done?' completed':''}" type="button" data-done${pendingDone.has(pendingKey(entry))?' disabled':''}>${done?checkIcon():''}${actionLabel(entry)}</button>`;
}
function lessonPage({topic,entry}) {
 return `<div class="lesson-view">
 ${backLink(topic.href,topic.title,true)}
 <article class="lesson-content" aria-labelledby="studyTitle">
 <header class="lesson-title">
  <p>${entry.asset?'Lección '+entry.number:'Lectura'}</p>
  <h1 id="studyTitle" tabindex="-1">${esc(entry.title)}</h1>
 </header>
 ${entry.asset?'<div class="lesson-player" aria-label="Reproductor de la lección"><div class="video-placeholder" role="status">Cargando video…</div></div>':''}
 <div class="lesson-material"></div>
 <footer class="lesson-footer">${doneButton(entry)}<p class="lesson-feedback" role="status"></p></footer>
 </article></div>`;
}
function studyHtml(view) {
 if (view.missing) return '<div class="empty">Este curso ya no está disponible. <a class="secondary" href="#Cursos">Volver a cursos</a></div>';
 if (view.entry) return lessonPage(view);
 return view.topic ? topicPage(view) : coursePage(view);
}
function paintLesson(entry) {
 const root = $('.lesson-material');
 const player = $('.lesson-player');
 if (!root) return;
 const d = detail.get(entry.lesson.id);
 if (!d || d.loading) {
  root.innerHTML = '<p role="status">Cargando material de la lección…</p>';
  if (!d) loadEntry(entry);
  return;
 }
 if (d.error) {
  root.innerHTML = `<p role="alert">${esc(d.error)}</p><button type="button" class="secondary" data-retry>Reintentar</button>`;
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
 const c = courses.find(item=>item.id===entry.lesson.course_id);
 const blocks = Catalog.context(d.blocks,entry,courseEntries(c).filter(item=>item.lesson.id===entry.lesson.id));
 const material = blocks.map(b=>blockHtml(b,d.assets,!!entry.asset)).join('');
 const subtitle = entry.lesson.subtitle?.trim();
 root.innerHTML = (subtitle?`<p class="lesson-intro">${esc(subtitle)}</p>`:'') + material;
 mountSlots(root,d.assets,entry);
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

function refreshLessonAction(entry) {
 const button = $('[data-done]');
 const done = entryDone(entry);
 button.classList.toggle('completed',done);
 button.innerHTML = (done?checkIcon():'') + actionLabel(entry);
 button.disabled = pendingDone.has(pendingKey(entry));
}
function returnToTopic(topic) {
 if (history.state?.erosTopic === topic.href) {
  history.back();
 } else {
  history.replaceState(null,'',topic.href);
  syncRoute(true);
 }
}
async function saveEntry() {
 const active = studyView;
 const entry = active?.entry;
 if (!entry || !user) return;
 const uid = user.id, token = pendingKey(entry);
 if (pendingDone.has(token)) return;
 const done = !entryDone(entry);
 pendingDone.add(token);
 $('[data-done]').disabled = true;
 $('.lesson-feedback').textContent = '';
 let message, saved = false;
 try {
  const group = progressEntries(entry);
  const target = group.find(e=>typeof lprog[e.lesson.id]?.positions?.erosVideos?.[e.asset?.id]==='boolean') || group[0];
  const row = await writeEntryDone(target,done,uid);
  if (user?.id === uid) lprog[target.lesson.id] = row;
  saved = true;
  message = done ? 'Lección completada.' : 'Quitaste la marca de completada.';
 } catch (error) { message = 'No se guardó el avance. '+error.message; }
 finally {pendingDone.delete(token);}
 if (user?.id !== uid) return;
 if (studyView !== active) {
  if (studyView?.entry) refreshLessonAction(studyView.entry);
  else if (saved) render();
  return;
 }
 if (saved && done) {
  studyNotice = {href:active.topic.href,entryHref:entryHref(entry),message};
  returnToTopic(active.topic);
  return;
 }
 refreshLessonAction(entry);
 $('.lesson-feedback').textContent = message;
}

function syncRoute(focusHeading=false) {
 const p = location.hash.slice(1);
 if (p==='Inicio'||p==='Camino'||!p) {
  history.replaceState(null,'',location.pathname+location.search+'#Cursos');
  page='Cursos';
 } else if (!getRoute() && academyState==='ready') {
  page=isPage(p)||['Biblioteca','Articulos','Videos'].includes(p)?p:'Cursos';
 }
 scrollTo(0,0);
 render();
 const notice = studyNotice;
 studyNotice = null;
 if (notice?.href===location.hash) {
  const link = Array.from(document.querySelectorAll('[data-open-lesson]')).find(item=>item.hash===notice.entryHref);
  if (link) link.focus();
  else $('#studyTitle')?.focus({preventScroll:true});
 } else if (focusHeading) $('#studyTitle')?.focus({preventScroll:true});
}
addEventListener('hashchange',()=>syncRoute(true));
document.addEventListener('click',e=>{
 const link = e.target.closest('a');
 if (link && !e.defaultPrevented && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey) {
  if (link.hasAttribute('data-open-lesson') && studyView?.topic) {
   e.preventDefault();
   const topic = location.hash===studyView.topic.href ? studyView.topic.href : null;
   history.pushState(topic?{erosTopic:topic}:null,'',link.hash);
   syncRoute(true);
  } else if (link.hasAttribute('data-topic-back') && history.state?.erosTopic===link.hash) {
   e.preventDefault();
   history.back();
  }
 }
 const button = e.target.closest('button');
 if (!button || !studyView?.entry) return;
 if (button.hasAttribute('data-retry')) {
  detail.delete(studyView.entry.lesson.id);
  paintLesson(studyView.entry);
 }
 if (button.hasAttribute('data-done')) saveEntry();
});
