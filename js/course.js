let courses = [], lprog = {}, catalog = new Map(), detail = new Map(), assetCache = new Map();
let catalogState = 'loading', catalogError = '';
let videoGroups = new Map();
const pendingDone = new Set();
const playIcon = () => svgIcon('M9 5l11 7-11 7z', 19);
const checkIcon = () => svgIcon('M5 12l4 4L19 6', 18);
const backIcon = () => svgIcon('M19 12H5m6-6-6 6 6 6', 18);
let openLesson = null;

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
 if (openLesson?.entry.lesson.id === id) paintLesson();
}
function mountSlots(root,assets,entry) {
 root.querySelectorAll('.vhost[data-asset]').forEach(host => {
  const a = assets.get(host.dataset.asset);
  if (a) Media.mount(host,a,{title:host.dataset.title || a.alt || entry.title,poster:assets.get(a.poster)});
 });
}

function studyTopic(topic) {
 const children = topic.children.filter(t=>!hiddenTopic(t)).map(studyTopic);
 const entries = topicCourses(topic).flatMap(courseEntries);
 return {...topic,entries,children,allEntries:[...entries,...children.flatMap(t=>t.allEntries)]};
}
function studyPage(stage,c,topic,entry) {
 const groups = stage
  ? (STUDY_PLAN[stage.id] || []).filter(t=>!hiddenTopic(t)).map(studyTopic)
  : [];
 const extras = stage ? stageCourses(stage.id).filter(item=>!courseTopic(item)) : c ? [c] : [];
 for (const extra of extras) {
  const entries = courseEntries(extra);
  groups.push({slug:extra.id,title:extra.title,desc:extra.description,entries,allEntries:entries,children:[]});
 }
 const entries = groups.flatMap(t=>t.allEntries);
 return {
  stage,c,topic,entry,groups,entries,
  byKey:new Map(entries.map(item=>[entryKey(item),item])),
  baseHash:stage ? '#s'+stage.id : '#curso/'+c.id
 };
}
function getStudyPage() {
 if (catalogState !== 'ready') return null;
 const route = getRoute();
 if (route) {
  const c = courses.find(c => c.id === route.c && visibleCourse(c));
  if (!c) return {missing:true};
  const entry = route.l ? resolveEntry(c,route) : null;
  return {...studyPage(stageOf(courseStageId(c)),c,courseTopic(c),entry), missingLesson:!!route.l&&!entry};
 }
 const r = topicRoute(page);
 if (r) return hiddenTopic(r.topic) ? {missing:true} : studyPage(stageOf(r.id),null,r.topic,null);
 const stage = page.startsWith('s') ? stageOf(page.slice(1)) : null;
 return stage ? studyPage(stage,null,null,null) : null;
}
function lessonId(entry) {return 'lesson-'+entryKey(entry);}
function lessonPanelId(entry) {return lessonId(entry)+'-panel';}
function lessonStatus(entry) {
 const kind = entry.asset ? 'Lección '+entry.number : 'Lectura';
 return entryDone(entry) ? kind+' · Completada' : kind;
}
function lessonIcon(entry) {
 if (entryDone(entry)) return checkIcon();
 return entry.asset ? playIcon() : svgIcon('M5 3h14v18H5z M8 8h8m-8 4h8',18);
}
function lessonRow(entry) {
 const done = entryDone(entry);
 return `<article class="lesson-card${done?' is-complete':''}" id="${esc(lessonId(entry))}" data-lesson-card="${esc(entryKey(entry))}">
 <h3><button class="lesson-toggle" type="button" data-lesson="${esc(entryKey(entry))}" aria-expanded="false" aria-controls="${esc(lessonPanelId(entry))}">
 <span class="lesson-icon">${lessonIcon(entry)}</span><span class="lesson-heading"><strong>${esc(entry.title)}</strong><small>${lessonStatus(entry)}</small></span><span class="study-chevron" aria-hidden="true"></span>
 </button></h3><div class="lesson-panel" id="${esc(lessonPanelId(entry))}" hidden></div></article>`;
}
function topicSummary(entries) {
 const {t,d} = entryStats(entries);
 if (!t) return entries.length ? 'Lecturas' : 'Próximamente';
 const count = t+' '+(t===1?'lección':'lecciones');
 return d ? d+' de '+count+' completada'+(t===1?'':'s') : count;
}
function topicGroup(group) {
 const {slug,title,desc,topics,children,entries,allEntries} = group;
 return `<details class="study-topic" data-study-topic="${esc(slug)}">
 <summary><span class="topic-heading"><strong>${esc(title)}</strong><small data-topic-count>${topicSummary(allEntries)}</small></span><span class="study-chevron" aria-hidden="true"></span></summary>
 <div class="topic-panel">
 ${desc?`<p class="topic-description">${esc(desc)}</p>`:''}
 ${topics?.length?`<ul class="topic-outline">${topics.map(text=>`<li>${esc(text)}</li>`).join('')}</ul>`:''}
 ${entries.map(lessonRow).join('')}${children.map(topicGroup).join('')}
 ${allEntries.length||children.length?'':'<p class="topic-description">Las lecciones aparecerán cuando se publique este tema.</p>'}
 </div></details>`;
}
function roadmapProgress(stats) {
 return progressMarkup(stats,'roadmap-progress') + (stats.topics
  ? `<p class="roadmap-topic-count">${stats.topicsDone} de ${stats.topics} ${stats.topics===1?'tema completado':'temas completados'}</p>`
  : '');
}
function courseProgress(view) {
 return view.stage ? stageStats(view.stage.id) : entryStats(view.entries);
}
function studyHtml(view) {
 if (view.missing) return '<div class="empty">Este curso ya no está disponible. <button class="secondary" data-page="Cursos">Volver a cursos</button></div>';
 const {stage,c,groups} = view;
 const title = stage?.title || c?.title || 'Curso';
 const desc = stage?.desc || c?.description;
 return `<div class="study-view">
 <div class="study-back"><a class="text-button" href="#Cursos">${backIcon()} Cursos</a></div>
 <header class="home-feature course-hero" data-palette="${esc(stage?.id || '')}">
  <div class="feature-copy"><h1 id="courseTitle" tabindex="-1">${esc(title)}</h1>${desc?`<p class="feature-topic">${esc(desc)}</p>`:''}
  <div id="courseProgress">${roadmapProgress(courseProgress(view))}</div></div>
 </header>
 ${view.missingLesson?'<p class="route-message" role="status">La lección solicitada ya no está disponible.</p>':''}
 <section class="study-syllabus" aria-labelledby="syllabusTitle">
 <div class="syllabus-heading"><h2 id="syllabusTitle">Temario</h2><span>${groups.length} ${groups.length===1?'tema':'temas'}</span></div>
 <p id="studyAnnouncement" role="status" class="visually-hidden"></p>
 ${groups.map(topicGroup).join('')||'<p class="empty">El contenido aparecerá cuando se publiquen las lecciones.</p>'}
 </section></div>`;
}

function pendingKey(entry) {return user?.id+':'+entryKey(progressEntries(entry)[0]);}
function actionLabel(entry) {return entryDone(entry) ? 'Desmarcar como completada' : 'Marcar como completada';}
function doneButton(entry) {
 const done = entryDone(entry);
 return `<button class="primary lesson-complete${done?' completed':''}" type="button" data-done${pendingDone.has(pendingKey(entry))?' disabled':''}>${done?checkIcon():''}${actionLabel(entry)}</button>`;
}
function lessonBody(view,entry) {
 const next = view.entries.slice(view.entries.indexOf(entry)+1).find(e=>e.asset&&e.source!==entry.source);
 return `${entry.asset?'<div class="lesson-player" aria-label="Reproductor de la lección"><div class="video-placeholder" role="status">Cargando video…</div></div>':''}
 <div class="lesson-material"></div>
 <footer class="lesson-footer">
 <div class="lesson-actions">${doneButton(entry)}
 ${next?`<button class="secondary lesson-next" type="button" data-next-lesson="${esc(entryKey(next))}"><span>Siguiente lección <small>${esc(next.title)}</small></span><span class="study-chevron" aria-hidden="true"></span></button>`:''}
 </div><p class="lesson-feedback" role="status"></p></footer>`;
}
function paintLesson() {
 if (!openLesson) return;
 const {entry,panel} = openLesson;
 const root = panel.querySelector('.lesson-material');
 const player = panel.querySelector('.lesson-player');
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
function replaceStudyHash(hash,view) {
 if (location.hash !== hash) history.replaceState(history.state,'',hash);
 if (view.stage) page = 's'+view.stage.id;
}
function closeLesson() {
 if (!openLesson) return;
 const {card,panel,toggle} = openLesson;
 openLesson = null;
 Media.release(panel);
 panel.replaceChildren();
 panel.hidden = true;
 card.classList.remove('is-open');
 toggle.setAttribute('aria-expanded','false');
}
function showLesson(view,entry,{sync=true,focus=true}={}) {
 const card = document.getElementById(lessonId(entry));
 if (!card) return;
 closeLesson();
 for(let parent=card.parentElement;parent;parent=parent.parentElement) {
  if(parent.matches('[data-study-topic]')) parent.open = true;
 }
 const panel = document.getElementById(lessonPanelId(entry));
 const toggle = card.querySelector('[data-lesson]');
 openLesson = {entry,card,panel,toggle};
 panel.innerHTML = lessonBody(view,entry);
 panel.hidden = false;
 card.classList.add('is-open');
 toggle.setAttribute('aria-expanded','true');
 if (sync) replaceStudyHash(entryHref(entry),view);
 rememberEntry(entry);
 paintLesson();
 if (focus) {
  toggle.focus({preventScroll:true});
  toggle.scrollIntoView({block:'start'});
 }
}
function initStudyPage(view) {
 if (view.missing) return;
 if (view.entry) {
  showLesson(view,view.entry,{sync:false});
 } else if (view.topic) {
  const match = Array.from(document.querySelectorAll('[data-study-topic]')).find(el=>el.dataset.studyTopic===view.topic.slug);
  for(let parent=match;parent;parent=parent.parentElement) {
   if(parent.matches('[data-study-topic]')) parent.open = true;
  }
 }
}
function refreshStudyProgress(view) {
 $('#courseProgress').innerHTML = roadmapProgress(courseProgress(view));
 $('#navigation').innerHTML = navHtml(view.stage ? 's'+view.stage.id : page);
 function updateTopic(group) {
  const summary = document.querySelector(`[data-study-topic="${CSS.escape(group.slug)}"] > summary [data-topic-count]`);
  if(summary) summary.textContent = topicSummary(group.allEntries);
  group.children.forEach(updateTopic);
 }
 view.groups.forEach(updateTopic);
 for (const entry of view.entries) {
  const card = document.getElementById(lessonId(entry));
  if (!card) continue;
  card.classList.toggle('is-complete',entryDone(entry));
  card.querySelector('.lesson-icon').innerHTML = lessonIcon(entry);
  card.querySelector('.lesson-heading small').textContent = lessonStatus(entry);
 }
 if (openLesson) {
  const entry = openLesson.entry;
  const button = openLesson.panel.querySelector('[data-done]');
  const done = entryDone(entry);
  button.classList.toggle('completed',done);
  button.innerHTML = (done?checkIcon():'') + actionLabel(entry);
  button.disabled = pendingDone.has(pendingKey(entry));
 }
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

async function saveEntry() {
 if (!openLesson || !user) return;
 const active = openLesson;
 const {entry,panel,toggle} = active;
 const uid = user.id, token = pendingKey(entry);
 if (pendingDone.has(token)) return;
 const done = !entryDone(entry);
 pendingDone.add(token);
 panel.querySelector('[data-done]').disabled = true;
 panel.querySelector('.lesson-feedback').textContent = '';
 let message, saved = false;
 try {
  const group = progressEntries(entry);
  const target = group.find(e=>typeof lprog[e.lesson.id]?.positions?.erosVideos?.[e.asset?.id]==='boolean') || group[0];
  const row = await writeEntryDone(target,done,uid);
  if (user?.id === uid) lprog[target.lesson.id] = row;
  saved = true;
  message = done ? 'Lección completada. Avance guardado.' : 'Quitaste la marca de completada.';
 } catch (error) { message = 'No se guardó el avance. '+error.message; }
 finally {pendingDone.delete(token);}
 if (user?.id !== uid) return;
 if (!studyView || studyView.missing) {
  if (saved && page==='Cursos' && !getRoute()) render();
  return;
 }
 refreshStudyProgress(studyView);
 if (openLesson !== active) return;
 if (saved && done) {
  closeLesson();
  replaceStudyHash(studyView.baseHash,studyView);
  $('#studyAnnouncement').textContent = message;
  toggle.focus({preventScroll:true});
  toggle.scrollIntoView({block:'nearest'});
 } else panel.querySelector('.lesson-feedback').textContent = message;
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
 if (focusHeading && !openLesson) $('#courseTitle')?.focus({preventScroll:true});
}
addEventListener('hashchange',()=>syncRoute(true));
document.addEventListener('click',e=>{
 const button = e.target.closest('button');
 if (!button || !studyView || studyView.missing) return;
 if (button.dataset.lesson) {
  const entry = studyView.byKey.get(button.dataset.lesson);
  if (!entry) return;
  if (entry === openLesson?.entry) {
   closeLesson();
   replaceStudyHash(studyView.baseHash,studyView);
  } else showLesson(studyView,entry);
 }
 if (button.dataset.nextLesson) {
  const entry = studyView.byKey.get(button.dataset.nextLesson);
  if (entry) showLesson(studyView,entry);
 }
 if (button.hasAttribute('data-retry') && openLesson) {
  detail.delete(openLesson.entry.lesson.id);
  paintLesson();
 }
 if (button.hasAttribute('data-done')) saveEntry();
});
document.addEventListener('toggle',e=>{
 const topic = e.target;
 if (!topic.matches?.('[data-study-topic]') || topic.open || !openLesson || !topic.contains(openLesson.card)) return;
 closeLesson();
 replaceStudyHash(studyView.baseHash,studyView);
},true);
