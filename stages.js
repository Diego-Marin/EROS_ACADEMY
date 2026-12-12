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
 STAGES=stages;STUDY_PLAN=plan;TOPIC_ALIASES=aliases;TOPIC_INDEX=index;academy=doc;
}
async function loadAcademy(){
 render();
 try{const r=await fetch('academia.json?v=451',{cache:'no-store'});if(!r.ok)throw Error('No se pudo leer academia.json (HTTP '+r.status+').');configureAcademy(await r.json());academyState='ready';syncRoute();}
 catch(e){academyState='error';academyError=e.message;render();}
}
const courseTopic = c => {const p=TOPIC_ALIASES[c.slug];return p?TOPIC_INDEX[p[1]]:null;};
const courseStageId = c => TOPIC_ALIASES[c.slug]?.[0] || stageId(c.category);
const courseTitle = c => courseTopic(c)?.title || c.title;
const visibleCourse = c => {const hidden=academy?.hiddenCourses||[];if(hidden.includes(c.slug))return false;let t=courseTopic(c);if(!t)return academy?.autoIncludeUnlisted===true;while(t){if(hidden.includes(t.slug))return false;t=TOPIC_INDEX[t.parent];}return true;};
const stageOf = id => STAGES.find(s => s.id === stageId(id));
const svgIcon = (d, s = 20) => `<svg class="ico" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${esc(d)}"/></svg>`;
const topicRoute = p => {const m=/^tema\/([a-z][a-z0-9]*(?:-[a-z0-9]+)*)\/([a-z0-9-]+)$/.exec(p);if(!m)return null;const pair=TOPIC_ALIASES[m[2]],topic=pair&&TOPIC_INDEX[pair[1]];return topic&&topic.area===m[1]?{id:topic.area,topic}:null;};
const topicPage = t => `tema/${t.area}/${t.slug}`;
const parentPage = t => t.parent ? topicPage(TOPIC_INDEX[t.parent]) : 's'+t.area;
const courseBackPage = c => {const t=courseTopic(c);return t?(t.children.length?topicPage(t):parentPage(t)):(stageOf(courseStageId(c))?'s'+courseStageId(c):'Cursos');};
const courseBackTitle = c => {const t=courseTopic(c);return t?(t.children.length?t.title:t.parent?TOPIC_INDEX[t.parent].title:stageOf(t.area)?.title):stageOf(courseStageId(c))?.title||'Cursos';};
const isPage = p => !!topicRoute(p) || p === 'Cursos' || p === 'Progreso' || (/^s[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(p) && !!stageOf(p.slice(1)));

const inStage = id => courses.filter(c => visibleCourse(c) && courseStageId(c) === stageId(id));
// Las lecciones reales pesan igual dentro de su curso de contenido.
function lessonStats(ls) {
 const unique=[...new Map(ls.map(l=>[l.id,l])).values()];
 const t=unique.length,d=unique.filter(l=>lprog[l.id]?.done===true).length;
 return {t,d,p:t?d/t*100:0};
}
function stats(cs) {const ids=new Set(cs.map(c=>c.id));return lessonStats(lessons.filter(l=>ids.has(l.course_id)));}
// Cada hijo planificado tiene el mismo peso dentro de su padre.
// Un tema sin contenido conserva su plaza en el denominador (0%).
function groupStats(items,unit){
 const t=items.length,d=items.filter(x=>x.t>0&&x.d===x.t).length;
 return {t,d,p:t?items.reduce((sum,x)=>sum+x.p,0)/t:0,unit};
}
function topicStats(t){
 const children=t.children.filter(x=>!hiddenTopic(x));
 const own=topicCourses(t);
 if(!children.length)return stats(own);
 const parts=children.map(topicStats);
 if(own.length)parts.push(stats(own));
 return groupStats(parts,'lecciones');
}
function stageStats(id){
 const plan=(STUDY_PLAN[id]||[]).filter(t=>!hiddenTopic(t));
 const extra=inStage(id).filter(c=>!courseTopic(c));
 return groupStats([...plan.map(topicStats),...extra.map(c=>stats([c]))],'temas');
}
function percent(st){return st.t&&st.d===st.t?100:Math.min(99,Math.round(st.p));}
function progressMarkup(st,cls=''){
 const n=percent(st),done=st.t>0&&st.d===st.t;
 const showPercent=cls!=='card-progress';
 return `<span class="study-progress ${cls}${done?' is-complete':''}"><span class="study-progress-head"><span class="study-progress-count">${done&&showPercent?'✓ ':''}${st.t?`${st.d}/${st.t} ${st.unit||'lecciones'} ${st.unit==='temas'||st.unit==='cursos'?'completados':'completadas'}`:'Pendiente de contenido'}</span>${showPercent?`<strong class="study-percent">${n}%</strong>`:''}</span><span class="study-track" role="progressbar" aria-label="Avance de estudio, incluidos los ${st.unit||'temas y lecciones'} en curso" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${n}"><span style="width:${st.p}%"></span></span></span>`;
}
const recentRows = () => Object.values(lprog).filter(r => lessons.some(l => l.id === r.lesson_id)).sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at)));

function sectionNav(active) {
 const sections = [
  ['Cursos','Cursos','M3 5h7v14H3z M14 5h7v14h-7z'],
  ['Articulos','Artículos','M5 3h14v18H5z M8 8h8 M8 12h8 M8 16h5'],
  ['Videos','Videos','M3 5h18v14H3z M10 9l5 3-5 3z']
 ];
 const current = active === 'Articulos' || active === 'Videos' ? active : 'Cursos';
 return sections.map(([id,label,icon]) => `<button type="button" data-page="${id}"${current===id?' class="active" aria-current="page"':''}>${svgIcon(icon,20)}<span>${label}</span></button>`).join('');
}

function navHtml(active) {
 const topic=topicRoute(active); if(topic) active="s"+topic.id; else if(/^s[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(active)) active="s"+stageId(active.slice(1));
 const b = (p, ic, t, x = '') => `<button data-page="${p}" data-palette="${esc(p.slice(1))}" class="${p === active ? 'active' : ''}">${ic}<span>${t}</span>${x}</button>`;
 return `<div class="section-navigation">${sectionNav(active)}</div><p class="navlabel">Cursos</p>`
  + STAGES.map(s => { const st = stageStats(s.id); return b('s' + s.id, svgIcon(s.icon), `<em>${s.number}</em>${esc(s.title)}`, `<small class="nav-percent${st.t&&st.d===st.t?' is-complete':''}">${percent(st)}%</small>`) }).join('')
  ;
}
function resume() {
 for (const r of recentRows()) {
  const l = lessons.find(x => x.id === r.lesson_id), c = courses.find(x => x.id === l.course_id); if (!c) continue;
  const o = ordered(c), t = r.done ? o.slice(o.indexOf(l) + 1).find(x => !lprog[x.id]?.done) : l;
  if (t) return { c, l: t };
  const pending=o.find(x=>!lprog[x.id]?.done); if(pending)return {c,l:pending};
 }
 return null;
}
// Las portadas son opcionales; el fondo de la tarjeta permanece visible.
function optionalCover(path, cls='stage-art') {
 if(!nonempty(path)) return '';
 const src=path.trim().replace(/^\/(?=assets\/)/,'');
 if(/\/$/.test(src)) return '';
 return `<img class="${esc(cls)}" src="${esc(src)}" alt="" onerror="this.remove()">`;
}
function stageArt(s) {return optionalCover(s.cover);}
function visualCard({title,cover,number,action,progress,label="Curso",area="",done=false,aviso}) {
 const status=aviso==='actualizado'?'Actualizado':aviso==='en-construccion'?'En construcción':'';
 const suffix=title.match(/\s*\(([^()]*)\)\s*$/);
 const pending=suffix&&/^en construcci[oó]n$/i.test(suffix[1].normalize('NFKC').trim());
 const name=pending?title.slice(0,suffix.index).trimEnd():title;
 const tag=number==null?label:`${label} ${number}`;
 return `<button class="path-card" ${area?`data-palette="${esc(area)}"`:""} ${action}><span class="path-visual">${optionalCover(cover)}</span><span class="path-copy"><span class="card-ribbon">${esc(tag)}</span><strong>${esc(name)}</strong>${status||pending?`<span class="card-status">${esc(status||'Próximamente')}</span>`:''}${progressMarkup(progress,'card-progress')}</span>${done?'<span class="card-check" aria-hidden="true">✓</span>':''}</button>`;
}
function stageCard(s) {return visualCard({title:s.title,cover:s.cover,aviso:s.aviso,number:s.number,label:"Curso",area:s.id,action:`data-page="s${s.id}"`,progress:stageStats(s.id)});}
function matchesTopic(c,t){return c.slug===t.slug || (t.aliases||[]).includes(c.slug)}
const hiddenTopic=t=>(academy.hiddenCourses||[]).includes(t.slug);
function topicCourses(t){return inStage(t.area).filter(c=>courseTopic(c)===t).sort((a,b)=>Number(b.slug===t.slug)-Number(a.slug===t.slug));}
function descendantCourses(t){return [...topicCourses(t),...t.children.filter(x=>!hiddenTopic(x)).flatMap(descendantCourses)];}
function topicCard(t,i){const cs=topicCourses(t);return visualCard({title:t.title,cover:t.cover,aviso:t.aviso,label:t.parent?"Lección":"Tema",number:i+1,action:!t.children.length&&cs.length===1?`data-course="${esc(cs[0].id)}"`:`data-page="${esc(topicPage(t))}"`,progress:topicStats(t)});}
function attractionRoute(stage, topics){
 const titles = topics.map((t,i)=>{
  const cs=topicCourses(t), st=topicStats(t);
  const action=!t.children.length&&cs.length===1?`data-course="${esc(cs[0].id)}"`:`data-page="${esc(topicPage(t))}"`;
  const done=st.t>0&&st.d===st.t;
  return `<li><button type="button" class="attraction-topic" ${action}><span class="attraction-step" aria-label="Tema ${i+1}">${String(i+1).padStart(2,'0')}</span><span class="attraction-topic-copy"><strong>${esc(t.title)}</strong>${progressMarkup(st,'card-progress')}</span><span class="attraction-arrow" aria-hidden="true">${done?'✓':'›'}</span></button></li>`;
 }).join('');
 return `<button class="stage-back" data-page="Cursos">← Cursos</button><section class="stagehead attraction-heading"><h1>${esc(stage.title)}</h1><p>${esc(stage.desc||'')}</p>${progressMarkup(stageStats(stage.id),'summary-progress')}</section><ol class="attraction-route" aria-label="Temas de Atracción y seducción">${titles}</ol>`;
}

function stageHtml(id){const s=stageOf(id);if(!s)return '<div class="empty">Curso no encontrado.</div>';const plan=STUDY_PLAN[s.id]||[];
 const extra=inStage(s.id).filter(c=>!courseTopic(c));
 if(id==='atraccion'&&!extra.length)return attractionRoute(s,plan.filter(t=>!hiddenTopic(t)));
 return `<button class="stage-back" data-page="Cursos">← Cursos</button><section class="stagehead compact-stage"><h1>${esc(s.title)}</h1>${progressMarkup(stageStats(s.id),'summary-progress')}</section><div class="path-gallery topic-gallery">${plan.filter(t=>!hiddenTopic(t)).map(topicCard).join('')}${extra.map((c,i)=>visualCard({title:c.title,cover:coverOf(c),label:"Tema",number:plan.filter(t=>!hiddenTopic(t)).length+i+1,action:`data-course="${esc(c.id)}"`,progress:stats([c])})).join('')}</div>`;
}
function topicHtml(r){const t=r.topic,s=stageOf(r.id),cs=topicCourses(t),children=t.children.filter(x=>!hiddenTopic(x));const back=parentPage(t),label=t.parent?TOPIC_INDEX[t.parent].title:s.title;
 const cards=children.map(topicCard).join('');const own=cs.map((c,i)=>visualCard({title:children.length&&c.slug===t.slug?'Contenido del curso':courseTitle(c),cover:coverOf(c),label:"Lección",number:children.length+i+1,action:`data-course="${esc(c.id)}"`,progress:stats([c])})).join('');
 return `<button class="stage-back" data-page="${esc(back)}">← ${esc(label)}</button><section class="stagehead compact-stage"><h1>${esc(t.title)}</h1>${progressMarkup(topicStats(t),'summary-progress')}</section>${cards||own?`<div class="path-gallery topic-gallery">${cards}${own}</div>`:''}${t.topics.length?`<section class="topic-outline"><h2>Temas a estudiar</h2><ul>${t.topics.map(x=>`<li>${esc(x)}</li>`).join('')}</ul></section>`:''}${!cards&&!own?'<section class="topic-empty"><p>Contenido pendiente de incorporar.</p><small>Texto · Imágenes · Audio · Video</small></section>':''}`;
}
function progressHtml() {
 const all = groupStats(STAGES.map(s=>stageStats(s.id)),'cursos'), rows = STAGES.map(s => ({ s, st: stageStats(s.id) }));
 return `<section class="stagehead"><span class="eyebrow">RECURSOS PERSONALES</span><h1>Mi progreso</h1>${all.t ? `${progressMarkup(all,'summary-progress')}<p class="detail">${all.d} de ${all.t} cursos completados</p>` : '<p>Aún no hay lecciones disponibles.</p>'}</section>`
  + (rows.length ? `<section class="section">${rows.map(({ s, st }) => `<button class="item prow" data-palette="${esc(s.id)}" data-page="s${s.id}">${svgIcon(s.icon)}<div class="info"><strong>${esc(s.title)}</strong>${progressMarkup(st)}</div><span class="detail">${st.d}/${st.t}</span></button>`).join('')}</section>` : '');
}
function pageView(p) { const r=topicRoute(p); if(r)return topicHtml(r); return p === 'Progreso' ? progressHtml() : p === 'Cursos' ? pathHtml() : stageHtml(p.slice(1)) }
function pathHtml() {
 const labels = [...new Set(['Seducción', 'Tecnología', ...STAGES.map(stageCategory)])];
 const filters = labels.map(label => [label,label]);
 const buttons = filters.map(([id,label]) => `<button type="button" data-course-category="${esc(id)}" aria-pressed="${id===courseCategory}">${esc(label)}</button>`).join('');
 const stages = STAGES.filter(stage => stageCategory(stage) === courseCategory);
 const content = stages.length
  ? `<div class="path-gallery path-root">${stages.map(stageCard).join('')}</div>`
  : '<p class="empty">Todavía no hay cursos en esta categoría.</p>';
 return `<div class="course-filters" role="group" aria-label="Categorías de cursos">${buttons}</div>${content}`;
}
loadAcademy();
