let courses = [], lprog = {}, catalog = new Map(), topicContents = new Map(), assetCache = new Map();
let catalogState = 'loading', catalogError = '';
let videoGroups = new Map();
const pendingDone = new Set();
const progressWrites = new Map();
const checkIcon = () => svgIcon('M5 12l4 4L19 6', 18);
const backIcon = () => svgIcon('M19 12H5m6-6-6 6 6 6', 18);
let lessonMediaObserver = null;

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
 topicContents = new Map();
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
function assetSlot(key,title,kind) {
 const label = kind==='video' ? 'Preparar video' : 'Cargar recurso';
 return `<div class="vhost" data-title="${esc(title)}" data-asset="${esc(key)}" role="group" aria-label="${esc(title || 'Recurso de la lección')}"><button type="button" class="${kind==='video'?'eros-load':'resource-load secondary'}">${label}</button></div>`;
}
function blockHtml(b, assets, separateVideo) {
 const keys = Array.isArray(b.data?.assets) ? b.data.assets : [];
 const visible = separateVideo ? keys.filter(k=>assets.get(k)?.kind !== 'video') : keys;
 const text = paras(b.body);
 const slots = visible.map(k=>assets.has(k)?assetSlot(k,b.title,assets.get(k).kind):'<div class="vhost ph">Recurso no encontrado</div>').join('');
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
function loadTopicContent(topic) {
 if (!topicContents.has(topic.href)) {
  const cache = topicContents;
  const ids = [...new Set(topic.entries.map(entry=>entry.lesson.id))];
  const courses = [...new Set(topic.entries.map(entry=>entry.lesson.course_id))];
  const batches = [];
  for (let i=0;i<ids.length;i+=35) {
   const batch = ids.slice(i,i+35);
   batches.push(allRows(()=>db.from('lesson_blocks').select('*').in('lesson_id',batch).order('position').order('id')));
  }
  const request = Promise.all([
   Promise.all(batches),
   Promise.all(courses.map(async id=>[id,await fetchAssets(id)]))
  ]).then(([pages,available])=>{
   const blocks = new Map();
   for (const block of pages.flat()) {
    if (!blocks.has(block.lesson_id)) blocks.set(block.lesson_id,[]);
    blocks.get(block.lesson_id).push(block);
   }
   return {blocks,assets:new Map(available)};
  }).catch(error=>{
   cache.delete(topic.href);
   throw error;
  });
  cache.set(topic.href,request);
 }
 return topicContents.get(topic.href);
}
function releaseTopicMedia(content) {
 lessonMediaObserver?.disconnect();
 lessonMediaObserver = null;
 Media.release(content);
}
function prepareTopicMedia(topic,assetsByCourse) {
 const slots = new Map();
 function mount(host) {
  const item = slots.get(host);
  if (!item || !host.isConnected) return;
  lessonMediaObserver?.unobserve(host);
  slots.delete(host);
  const {asset,poster,title} = item;
  Media.mount(host,asset,{title,poster});
 }
 if ('IntersectionObserver' in window) {
  lessonMediaObserver = new IntersectionObserver(items=>{
   for (const item of items) if (item.isIntersecting) mount(item.target);
  },{rootMargin:'220px 0px'});
 }
 for (const entry of topic.entries) {
  const article = document.getElementById(lessonId(entry));
  const assets = assetsByCourse.get(entry.lesson.course_id);
  if (!article || !assets) continue;
  for (const host of article.querySelectorAll('.vhost[data-asset]')) {
   const asset = assets.get(host.dataset.asset);
   if (!asset) continue;
   slots.set(host,{asset,poster:assets.get(asset.poster),title:host.dataset.title || asset.alt || entry.title});
   host.querySelector('button')?.addEventListener('click',()=>mount(host),{once:true});
   if (lessonMediaObserver) lessonMediaObserver.observe(host);
   else mount(host);
  }
 }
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
 const label = stats.t ? stats.t+' '+(stats.t===1?'lección':'lecciones')
  : topic.allEntries.length ? 'Lecturas' : 'Próximamente';
 return `<li><a class="topic-cover${complete?' is-complete':''}" href="${esc(topic.href)}">
 <h3>${esc(topic.title)}</h3>
 <div class="topic-cover-meta"><span>${esc(label)}</span>${complete?`<span>${checkIcon()} Completado</span>`:stats.d?`<span>${stats.d} de ${stats.t} completadas</span>`:''}</div>
 ${stats.d?`<span class="topic-cover-track" aria-hidden="true"><span style="width:${percent(stats)}%"></span></span>`:''}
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
function backLink(href,label) {
 return `<div class="study-back"><a class="text-button" href="${esc(href)}">${backIcon()} ${esc(label)}</a></div>`;
}
function coursePage({stage,groups}) {
 return `<div class="study-view">
 ${backLink('#Cursos','Cursos')}
 <header class="course-hero">
  <div><h1 id="studyTitle" tabindex="-1">${esc(stage.title)}</h1>${stage.desc?`<p class="course-description">${esc(stage.desc)}</p>`:''}</div>
  <div id="courseProgress">${roadmapProgress(stageStats(stage.id))}</div>
 </header>
 <section class="study-syllabus" aria-labelledby="syllabusTitle">
  <div class="syllabus-heading"><h2 id="syllabusTitle">Temario</h2><span>${groups.length} ${groups.length===1?'tema':'temas'}</span></div>
  ${groups.length?topicList(groups):'<p class="empty">El contenido aparecerá cuando se publiquen las lecciones.</p>'}
 </section></div>`;
}

function topicPage({stage,topic,missingLesson}) {
 const stats = entryStats(topic.allEntries);
 return `<div class="topic-view">
 ${backLink(stage?'#s'+stage.id:'#Cursos',stage?.title || 'Cursos')}
 <header class="topic-page-heading">
  <h1 id="studyTitle" tabindex="-1">${esc(topic.title)}</h1>
  ${topic.desc?`<p>${esc(topic.desc)}</p>`:''}
  <div class="topic-progress"${stats.t?'':' hidden'}>${progressMarkup(stats)}</div>
 </header>
 ${missingLesson?'<p class="route-message" role="status">La lección solicitada ya no está disponible.</p>':''}
 ${topic.outline.length?`<ul class="topic-outline">${topic.outline.map(item=>`<li>${esc(item)}</li>`).join('')}</ul>`:''}
 ${topic.groups.length?`<section class="study-syllabus" aria-labelledby="subtopicsTitle"><h2 id="subtopicsTitle">Subtemas</h2>${topicList(topic.groups)}</section>`:''}
 ${topic.entries.length?'<div class="lesson-stack" aria-label="Lecciones del tema"><p class="route-message" role="status">Cargando lecciones…</p></div>':''}
 ${!topic.groups.length&&!topic.entries.length?'<p class="empty">Las lecciones aparecerán cuando se publique este tema.</p>':''}
 </div>`;
}

function lessonId(entry) {return 'leccion-'+(entry.asset?.id || entry.lesson.id);}
function pendingKey(entry) {return user?.id+':'+entryKey(progressEntries(entry)[0]);}
function actionLabel(entry) {return entryDone(entry) ? 'Desmarcar como completada' : 'Marcar como completada';}
function lessonArticle(entry,blocks,assets) {
 const id = lessonId(entry);
 const done = entryDone(entry);
 const video = entry.asset && (assets.has(entry.asset.key)
  ? assetSlot(entry.asset.key,entry.title,'video')
  : '<div class="video-placeholder">El recurso de este video no está disponible.</div>');
 const text = blocks.map(b=>blockHtml(b,assets,!!entry.asset)).join('');
 const subtitle = entry.lesson.subtitle?.trim();
 return `<article class="lesson-content" id="${esc(id)}" aria-labelledby="${esc(id)}-titulo">
 <header class="lesson-title">
  <div class="lesson-status"><p>${entry.asset?'Lección '+entry.number:'Lectura'}</p>
  <span class="lesson-done"${done?'':' hidden'}>${checkIcon()} Completada</span></div>
  <h2 id="${esc(id)}-titulo" tabindex="-1">${esc(entry.title)}</h2>
 </header>
 ${video?`<div class="lesson-player" aria-label="Reproductor de la lección">${video}</div>`:''}
 <div class="lesson-material">${subtitle?`<p class="lesson-intro">${esc(subtitle)}</p>`:''}${text}</div>
 <footer class="lesson-footer"><button class="primary lesson-complete${done?' completed':''}" type="button" data-done${pendingDone.has(pendingKey(entry))?' disabled':''}>${done?checkIcon():''}${actionLabel(entry)}</button><p class="lesson-feedback" role="status"></p></footer>
 </article>`;
}
function studyHtml(view) {
 if (view.missing) return '<div class="empty">Este curso ya no está disponible. <a class="secondary" href="#Cursos">Volver a cursos</a></div>';
 return view.topic ? topicPage(view) : coursePage(view);
}
async function paintTopicLessons(view) {
 const stack = $('.lesson-stack');
 if (!stack || !view.topic) return;
 stack.innerHTML = '<p class="route-message" role="status">Cargando lecciones…</p>';
 try {
  const {blocks,assets} = await loadTopicContent(view.topic);
  if (studyView!==view || !stack.isConnected) return;
  const related = new Map();
  for (const entry of view.topic.entries) {
   const id = entry.lesson.id;
   if (!related.has(id)) related.set(id,[]);
   related.get(id).push(entry);
  }
  stack.innerHTML = view.topic.entries.map(entry=>{
   const id = entry.lesson.id;
   const content = Catalog.context(blocks.get(id) || [],entry,related.get(id));
   return lessonArticle(entry,content,assets.get(entry.lesson.course_id));
  }).join('');
  if (view.entry) {
   const heading = document.getElementById(lessonId(view.entry)+'-titulo');
   heading?.focus({preventScroll:true});
   heading?.closest('article')?.scrollIntoView({block:'start'});
  }
  prepareTopicMedia(view.topic,assets);
 } catch (error) {
  if (studyView===view) stack.innerHTML = `<p class="route-message" role="alert">${esc(error.message)}</p><button type="button" class="secondary" data-retry>Reintentar</button>`;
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

function queueProgressWrite(target,done,uid) {
 const key = uid+':'+target.lesson.id;
 const previous = progressWrites.get(key) || Promise.resolve();
 const write = previous.catch(()=>{}).then(async ()=>{
  if (user?.id !== uid) throw Error('La sesión cambió.');
  const row = await writeEntryDone(target,done,uid);
  if (user?.id === uid) lprog[target.lesson.id] = row;
 });
 progressWrites.set(key,write);
 return write.finally(()=>{
  if (progressWrites.get(key)===write) progressWrites.delete(key);
 });
}
function refreshLessonAction(entry) {
 const article = document.getElementById(lessonId(entry));
 if (!article) return;
 const button = article.querySelector('[data-done]');
 const done = entryDone(entry);
 article.querySelector('.lesson-done').hidden = !done;
 button.classList.toggle('completed',done);
 button.innerHTML = (done?checkIcon():'') + actionLabel(entry);
 button.disabled = pendingDone.has(pendingKey(entry));
}
function refreshTopicProgress() {
 const {topic,stage} = studyView;
 $('.topic-progress').innerHTML = progressMarkup(entryStats(topic.allEntries));
 if (stage) $('#navigation').innerHTML = navHtml('s'+stage.id);
 topic.entries.forEach(refreshLessonAction);
}
async function saveEntry(entry,article) {
 if (!user) return;
 const uid = user.id, token = pendingKey(entry);
 if (pendingDone.has(token)) return;
 const done = !entryDone(entry);
 pendingDone.add(token);
 article.querySelector('[data-done]').disabled = true;
 const feedback = article.querySelector('.lesson-feedback');
 feedback.textContent = '';
 let message, saved = false;
 try {
  const group = progressEntries(entry);
  const target = group.find(item=>typeof lprog[item.lesson.id]?.positions?.erosVideos?.[item.asset?.id]==='boolean') || group[0];
  await queueProgressWrite(target,done,uid);
  saved = true;
  message = done ? 'Lección completada.' : 'Quitaste la marca de completada.';
 } catch (error) { message = 'No se guardó el avance. '+error.message; }
 finally {pendingDone.delete(token);}
 if (user?.id !== uid) return;
 if (studyView?.topic) refreshTopicProgress();
 else if (saved && !['Biblioteca','Articulos','Videos'].includes(page)) render();
 if (article.isConnected) feedback.textContent = message;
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
 if (focusHeading && !studyView?.entry) $('#studyTitle')?.focus({preventScroll:true});
}
addEventListener('hashchange',()=>syncRoute(true));
document.addEventListener('click',e=>{
 const button = e.target.closest('button');
 if (!button || !studyView?.topic) return;
 if (button.hasAttribute('data-retry')) paintTopicLessons(studyView);
 if (button.hasAttribute('data-done')) {
  const article = button.closest('.lesson-content');
  const entry = studyView.topic.entries.find(item=>lessonId(item)===article?.id);
  if (entry) saveEntry(entry,article);
 }
});
