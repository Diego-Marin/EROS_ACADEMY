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
  if(t.lessonPlan!==undefined&&(!Array.isArray(t.lessonPlan)||!t.lessonPlan.every(l=>
   l&&validSlug(l.folder)&&nonempty(l.title)&&(l.titles===undefined||Array.isArray(l.titles)&&l.titles.every(nonempty))
  )||new Set(t.lessonPlan.map(l=>l.folder)).size!==t.lessonPlan.length))throw Error('Lecciones inválidas: '+t.slug);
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
 try{const r=await fetch('academia.json?v=482',{cache:'no-store'});if(!r.ok)throw Error('No se pudo leer academia.json (HTTP '+r.status+').');configureAcademy(await r.json());academyState='ready';syncRoute();}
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
const videoIcon = () => svgIcon('M3 5h18v14H3z M10 9l5 3-5 3z',16);
const lessonIcon = () => svgIcon('M5 3h13v18H5z M8 8h7 M8 12h7 M8 16h4',16);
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

function courseCover(stage) {
 const st = stageStats(stage.id);
 const plan = (STUDY_PLAN[stage.id] || []).filter(t=>!hiddenTopic(t));
 const topics = plan.length + inStage(stage.id).filter(c=>!courseTopic(c)).length;
 const lessons = plan.reduce((total,topic)=>total+(topic.lessonPlan?.length || 0),0);
 return `<article>
 <a class="home-feature course-cover" href="#s${esc(stage.id)}" data-palette="${esc(stage.id)}" aria-label="Curso ${stage.number}. Ver temario de ${esc(stage.title)}">
 <div class="feature-copy">
  <p class="course-number">Curso ${stage.number}</p>
  <h2>${esc(stage.title)}</h2>
  <p class="feature-topic">${topics} ${topics===1?'tema':'temas'} <span aria-hidden="true">·</span> ${lessons?`${lessons} ${lessons===1?'lección':'lecciones'}`:st.t?`${st.t} ${st.t===1?'video':'videos'}`:'Próximamente'}${st.d?` <span aria-hidden="true">·</span> ${percent(st)}% de los videos vistos`:''}</p>
  <span class="feature-action" aria-hidden="true">${lessonIcon()} <span>Ver temario</span></span>
 </div></a></article>`;
}
function homeHtml() {
 const categories = [...new Set(['Seducción','Tecnología',...STAGES.map(stageCategory)])];
 const stages = STAGES.filter(s=>stageCategory(s)===courseCategory);
 return `<div class="academy-home">
 <header class="home-heading"><h1>Cursos</h1>
 <div class="course-filters" role="group" aria-label="Categorías de cursos">
 ${categories.map(label=>`<button type="button" data-course-category="${esc(label)}" aria-pressed="${label===courseCategory}">${esc(label)}</button>`).join('')}
 </div></header>
 ${stages.length?`<div class="course-covers">${stages.map(courseCover).join('')}</div>`:'<p class="empty">Todavía no hay cursos en esta categoría.</p>'}</div>`;
}
loadAcademy();
