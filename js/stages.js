// Motor de navegación. Edita academia.json, no este archivo.
let STAGES = [], STUDY_PLAN = {}, TOPIC_ALIASES = {}, academy = null, TOPIC_INDEX = {};
let courseCategory = 'Seducción';
const stageCategory = stage => nonempty(stage.courseCategory) ? stage.courseCategory.trim() : 'Seducción';
const stageId = id => id;
const validId = x => typeof x === 'string' && /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(x);
const validSlug = x => typeof x === 'string' && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(x);
const nonempty = x => typeof x === 'string' && !!x.trim();
function configureAcademy(doc){
 if (!doc || doc.version!==1 || !Array.isArray(doc.areas) || !doc.areas.length) throw Error('academia.json: se requiere version 1 y areas.');
 if (doc.autoIncludeUnlisted!==undefined && typeof doc.autoIncludeUnlisted!=='boolean') throw Error('autoIncludeUnlisted debe ser true o false.');
 if (doc.hiddenCourses!==undefined && (!Array.isArray(doc.hiddenCourses)||!doc.hiddenCourses.every(validSlug))) throw Error('hiddenCourses debe ser una lista de slugs.');
 const ids=new Set(), aliases=Object.create(null), plan=Object.create(null), index=Object.create(null);
 function node(t,id,parent=null){
  if(!t||!validSlug(t.slug)||!nonempty(t.title))throw Error('Tema inválido en '+id);
  if(t.aliases!==undefined&&(!Array.isArray(t.aliases)||!t.aliases.every(validSlug)))throw Error('aliases inválidos: '+t.slug);
  if(t.topics!==undefined&&!Array.isArray(t.topics))throw Error('topics inválidos: '+t.slug);
  for(const k of new Set([t.slug,...(t.aliases||[])])){if(aliases[k])throw Error('Slug/alias repetido: '+k);aliases[k]=[id,t.slug];}
  const n={...t,area:id,parent,topics:[],children:[],cover:nonempty(t.cover)?t.cover.trim():''}; index[t.slug]=n;
  for(const x of t.topics||[]){if(nonempty(x))n.topics.push(x);else if(x&&typeof x==='object'&&!Array.isArray(x))n.children.push(node(x,id,t.slug));else throw Error('topics inválidos: '+t.slug);}
  return n;
 }
 const stages=doc.areas.map((a,i)=>{
  if(!a||!validId(a.id)||ids.has(a.id)||!nonempty(a.title)||!Array.isArray(a.topics))throw Error('Área inválida o repetida en posición '+(i+1));
  ids.add(a.id);plan[a.id]=a.topics.map(t=>node(t,a.id));return {...a,number:i+1,cover:nonempty(a.cover)?a.cover.trim():'',icon:nonempty(a.icon)?a.icon:'M4 4h16v16H4z'};
 });
 STAGES=stages;STUDY_PLAN=plan;TOPIC_ALIASES=aliases;TOPIC_INDEX=index;academy=doc;indexVideoProgress();
}
async function loadAcademy(){
 render();
 try{const r=await fetch('academia.json?v=470',{cache:'no-store'});if(!r.ok)throw Error('No se pudo leer academia.json (HTTP '+r.status+').');configureAcademy(await r.json());academyState='ready';syncRoute();}
 catch(e){academyState='error';academyError=e.message;render();}
}
const courseTopic = c => {const p=TOPIC_ALIASES[c.slug];return p?TOPIC_INDEX[p[1]]:null;};
const courseStageId = c => TOPIC_ALIASES[c.slug]?.[0] || stageId(c.category);
const courseTitle = c => courseTopic(c)?.title || c.title;
const visibleCourse = c => {const hidden=academy?.hiddenCourses||[];if(hidden.includes(c.slug))return false;let t=courseTopic(c);if(!t)return academy?.autoIncludeUnlisted===true;while(t){if(hidden.includes(t.slug))return false;t=TOPIC_INDEX[t.parent];}return true;};
const stageOf = id => STAGES.find(s => s.id === stageId(id));
const svgIcon = (d, s = 20) => `<svg class="ico" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${esc(d)}"/></svg>`;
const topicRoute = p => {const m=/^tema\/([a-z][a-z0-9]*(?:-[a-z0-9]+)*)\/([a-z0-9-]+)$/.exec(p);if(!m)return null;const pair=TOPIC_ALIASES[m[2]],topic=pair&&TOPIC_INDEX[pair[1]];return topic&&topic.area===m[1]?{id:topic.area,topic}:null;};
const isPage = p => !!topicRoute(p) || p === 'Cursos' || (/^s[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(p) && !!stageOf(p.slice(1)));
const hiddenTopic = t => (academy?.hiddenCourses || []).includes(t.slug);
const inStage = id => courses.filter(c => visibleCourse(c) && courseStageId(c) === stageId(id));
function topicCourses(topic) {
 return inStage(topic.area).filter(c=>courseTopic(c)===topic).sort((a,b)=>Number(b.slug===topic.slug)-Number(a.slug===topic.slug));
}
function descendantCourses(topic) {
 return [...topicCourses(topic),...topic.children.filter(t=>!hiddenTopic(t)).flatMap(descendantCourses)];
}
function stageCourses(id) {
 return [
  ...(STUDY_PLAN[id] || []).filter(t=>!hiddenTopic(t)).flatMap(descendantCourses),
  ...inStage(id).filter(c=>!courseTopic(c))
 ];
}
function topicStats(topic) {return entryStats(descendantCourses(topic).flatMap(courseEntries));}
function stageStats(id) {
 const plan = (STUDY_PLAN[id] || []).filter(t=>!hiddenTopic(t));
 const byTopic = [
  ...plan.map(topicStats),
  ...inStage(id).filter(c=>!courseTopic(c)).map(c=>entryStats(courseEntries(c)))
 ].filter(st=>st.t>0);
 return {...entryStats(stageCourses(id).flatMap(courseEntries)), topics:byTopic.length, topicsDone:byTopic.filter(st=>st.d===st.t).length};
}
function percent(st) {return st.t && st.d===st.t ? 100 : Math.min(99,Math.round(st.p));}
function progressText(st) {
 return st.t ? st.d+' de '+st.t+' '+(st.t===1?'lección':'lecciones') : 'Próximamente';
}
function progressMarkup(st,cls='') {
 const n=percent(st),done=st.t>0&&st.d===st.t;
 return `<div class="study-progress ${cls}${done?' is-complete':''}">
 <div class="study-progress-head"><span>${progressText(st)}${st.t?' completada'+(st.t===1?'':'s'):''}</span>${st.t?`<strong>${n}%</strong>`:''}</div>
 ${st.t?`<div class="study-track" role="progressbar" aria-label="Lecciones completadas" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${n}"><span style="width:${n}%"></span></div>`:''}</div>`;
}
function sectionNav(active) {
 const sections = [
  ['Cursos','Cursos','M3 5h7v14H3z M14 5h7v14h-7z'],
  ['Articulos','Artículos','M5 3h14v18H5z M8 8h8 M8 12h8 M8 16h5'],
  ['Videos','Videos','M3 5h18v14H3z M10 9l5 3-5 3z']
 ];
 const current = ['Articulos','Videos'].includes(active)?active:'Cursos';
 return sections.map(([id,label,icon])=>`<button type="button" data-page="${id}"${current===id?' class="active" aria-current="page"':''}>${svgIcon(icon)}<span>${label}</span></button>`).join('');
}
function navHtml(active) {
 const stage = topicRoute(active)?.id;
 if (stage) active='s'+stage;
 return `<div class="section-navigation">${sectionNav(active)}</div>
 <p class="navlabel">Mis cursos</p>
 <div class="sidebar-courses">${STAGES.map(s=>{
  const st=stageStats(s.id), current=active==='s'+s.id;
  return `<button type="button" data-page="s${esc(s.id)}" data-palette="${esc(s.id)}"${current?' class="active" aria-current="page"':''}>${svgIcon(s.icon,19)}<span>${esc(s.title)}</span>${st.t?`<small>${percent(st)}%</small>`:''}</button>`;
 }).join('')}</div>`;
}

function courseCard(stage) {
 const st = stageStats(stage.id);
 return `<button class="academy-card" type="button" data-page="s${esc(stage.id)}" data-palette="${esc(stage.id)}">
 <span class="academy-card-art" aria-hidden="true"><span class="academy-icon">${svgIcon(stage.icon,26)}</span></span>
 <span class="academy-card-copy"><strong>${esc(stage.title)}</strong><span class="academy-card-description">${esc(stage.desc)}</span>
 <span class="academy-card-details">${st.t?`${st.topics} ${st.topics===1?'tema':'temas'} <span aria-hidden="true">·</span> ${st.t} ${st.t===1?'lección':'lecciones'}`:'Próximamente'}</span>
 ${st.t?`<span class="academy-card-track" aria-hidden="true"><span style="width:${percent(st)}%"></span></span><span class="academy-card-progress">${progressText(st)} completada${st.t===1?'':'s'}</span>`:''}</span>
 </button>`;
}
function homeHtml() {
 const categories = [...new Set(['Seducción','Tecnología',...STAGES.map(stageCategory)])];
 const stages = STAGES.filter(s=>stageCategory(s)===courseCategory);
 const available = stages.flatMap(s=>stageCourses(s.id).flatMap(courseEntries)).filter(e=>e.asset);
 const entry = resumeEntry(available);
 const c = entry && courses.find(c=>c.id===entry.lesson.course_id);
 const s = c && stageOf(courseStageId(c));
 const featured = entry ? `<section class="home-feature" data-palette="${esc(s?.id || '')}" aria-label="Lección recomendada">
  <div class="feature-copy">
   <p class="feature-course">${esc(s?.title || c.title)}</p>
   <h2>${esc(entry.title)}</h2>
   <p class="feature-topic">${esc(courseTitle(c))} <span aria-hidden="true">·</span> Lección ${entry.number}</p>
   <a class="primary feature-action" href="${esc(entryHref(entry))}">${playIcon()}${entryDone(entry)?'Volver a ver':readResume()?'Continuar':'Ver lección'}</a>
  </div>
 </section>` : '';
 return `<div class="academy-home">
 <header class="home-heading"><h1>Cursos</h1></header>
 ${featured}
 <div class="academy-section-head"><h2>${featured?'Explora los cursos':'Catálogo'}</h2>
 <div class="course-filters" role="group" aria-label="Categorías de cursos">
 ${categories.map(label=>`<button type="button" data-course-category="${esc(label)}" aria-pressed="${label===courseCategory}">${esc(label)}</button>`).join('')}
 </div></div>
 ${stages.length?`<div class="academy-grid">${stages.map(courseCard).join('')}</div>`:'<p class="empty">Todavía no hay cursos en esta categoría.</p>'}</div>`;
}
loadAcademy();
