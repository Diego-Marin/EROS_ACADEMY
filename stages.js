// Motor de navegación. Edita academia.json, no este archivo.
let STAGES = [], STUDY_PLAN = {}, TOPIC_ALIASES = {}, academy = null;
const stageId = id => id;
const validId = x => typeof x === 'string' && /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(x);
const validSlug = x => typeof x === 'string' && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(x);
const nonempty = x => typeof x === 'string' && !!x.trim();
function configureAcademy(doc){
 if (!doc || doc.version!==1 || !Array.isArray(doc.areas) || !doc.areas.length) throw Error('academia.json: se requiere version 1 y areas.');
 if (doc.autoIncludeUnlisted!==undefined && typeof doc.autoIncludeUnlisted!=='boolean') throw Error('autoIncludeUnlisted debe ser true o false.');
 if (doc.hiddenCourses!==undefined && (!Array.isArray(doc.hiddenCourses)||!doc.hiddenCourses.every(validSlug))) throw Error('hiddenCourses debe ser una lista de slugs.');
 const ids=new Set(), slugs=new Set(), aliases=Object.create(null), plan=Object.create(null);
 const stages=doc.areas.map((a,i)=>{
  if(!a || !validId(a.id)||ids.has(a.id)||!nonempty(a.title)||!Array.isArray(a.topics))throw Error('Área inválida o repetida en posición '+(i+1));
  ids.add(a.id); plan[a.id]=a.topics.map(t=>{
   if(!t||!validSlug(t.slug)||slugs.has(t.slug)||!nonempty(t.title))throw Error('Tema inválido o slug repetido en '+a.title);
   if(t.aliases!==undefined&&(!Array.isArray(t.aliases)||!t.aliases.every(validSlug)))throw Error('aliases inválidos: '+t.slug);
   if(t.topics!==undefined&&(!Array.isArray(t.topics)||!t.topics.every(nonempty)))throw Error('topics inválidos: '+t.slug);
   slugs.add(t.slug); for(const k of new Set([t.slug,...(t.aliases||[])])){if(aliases[k])throw Error('Slug/alias repetido: '+k);aliases[k]=[a.id,t.slug];}
   return {...t,topics:t.topics||[],cover:t.cover||`assets/topics/${t.slug}.svg`};
  }); return {...a,number:String(i+1).padStart(2,'0'),cover:a.cover||`assets/stages/${a.id}.svg`,icon:nonempty(a.icon)?a.icon:'M4 4h16v16H4z'};
 });
 STAGES=stages;STUDY_PLAN=plan;TOPIC_ALIASES=aliases;academy=doc;
}
async function loadAcademy(){
 render();
 try{const r=await fetch('academia.json',{cache:'no-store'});if(!r.ok)throw Error('No se pudo leer academia.json (HTTP '+r.status+').');configureAcademy(await r.json());academyState='ready';syncRoute();}
 catch(e){academyState='error';academyError=e.message;render();}
}
const courseTopic = c => {const p=TOPIC_ALIASES[c.slug];return p?(STUDY_PLAN[p[0]]||[]).find(t=>t.slug===p[1]):null;};
const courseStageId = c => TOPIC_ALIASES[c.slug]?.[0] || stageId(c.category);
const courseTitle = c => {const t=courseTopic(c);return t&&c.slug===t.slug?t.title:c.title;};
const visibleCourse = c => !(academy?.hiddenCourses||[]).includes(c.slug) && (!!courseTopic(c)||academy?.autoIncludeUnlisted!==false);
const stageOf = id => STAGES.find(s => s.id === stageId(id));
const svgIcon = (d, s = 20) => `<svg class="ico" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${esc(d)}"/></svg>`;
const topicRoute = p => { const m = /^tema\/([a-z][a-z0-9]*(?:-[a-z0-9]+)*)\/([a-z0-9-]+)$/.exec(p); if (!m) return null; const pair=TOPIC_ALIASES[m[2]]; const id=stageId(pair?.[0] || m[1]); const topic=(STUDY_PLAN[id]||[]).find(t=>t.slug===(pair?.[1] || m[2])); return topic?{id,topic}:null; };
const isPage = p => !!topicRoute(p) || p === 'Inicio' || p === 'Progreso' || p === 'Camino' || (/^s[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(p) && !!stageOf(p.slice(1)));

const inStage = id => courses.filter(c => visibleCourse(c) && courseStageId(c) === stageId(id));
function stats(cs) { let t = 0, d = 0; cs.forEach(c => lessons.forEach(l => { if (l.course_id === c.id) { t++; if (lprog[l.id]?.done) d++ } })); return { t, d, p: t ? d / t * 100 : 0 } }
const bar = (p, cls = '') => `<div class="bar ${cls}"><i style="width:${p}%"></i></div>`;
const recentRows = () => Object.values(lprog).filter(r => lessons.some(l => l.id === r.lesson_id)).sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at)));

function navHtml(active) {
 const topic=topicRoute(active); if(topic) active="s"+topic.id; else if(/^s[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(active)) active="s"+stageId(active.slice(1));
 const b = (p, ic, t, x = '') => `<button data-page="${p}" class="${p === active ? 'active' : ''}">${ic}<span>${t}</span>${x}</button>`;
 return b('Inicio', '<i class="gl">⌂</i>', 'Inicio') + '<p class="navlabel">El camino</p>'
  + STAGES.map(s => { const st = stats(inStage(s.id)); return b('s' + s.id, svgIcon(s.icon), `<em>${s.number}</em>${esc(s.title)}`, `<u style="--p:${st.p}%" title="${st.t?Math.round(st.p)+'%':'Sin cursos'}"></u>`) }).join('')
  + '<p class="navlabel">Recursos personales</p>' + b('Biblioteca', '<i class="gl">▧</i>', 'Biblioteca') + b('Progreso', '<i class="gl">◔</i>', 'Mi progreso');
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
function stageArt(s) {return `<img class="stage-art" src="${esc(s.cover)}" alt="" width="240" height="160">`;}
function visualCard({title,cover,number,action,progress}) {
 return `<button class="path-card" ${action}><span class="path-visual"><img class="stage-art" src="${esc(cover)}" alt="" width="240" height="160"><span class="path-no">${number}</span></span><span class="path-copy"><strong>${esc(title)}</strong><span class="path-meta" aria-hidden="true">→</span>${progress?.t?bar(progress.p):''}</span></button>`;
}
function stageCard(s) {return visualCard({title:s.title,cover:s.cover,number:s.number,action:`data-page="s${s.id}"`,progress:stats(inStage(s.id))});}
function homeHtml() {
 const rec = [...new Set(recentRows().map(x => lessons.find(l => l.id === x.lesson_id).course_id))].map(id => courses.find(c => c.id === id)).filter(c=>c&&visibleCourse(c)).slice(0, 4);
 return `<section class="section home-recent"><h2>Cursos iniciados</h2>${rec.length ? `<div class="grid big">${courseCards('', rec)}</div>` : `<div class="empty home-empty"><p>Todavía no has iniciado ningún curso.</p><button class="secondary" data-page="Camino">Explorar el camino →</button></div>`}</section>`;
}
function matchesTopic(c,t){return c.slug===t.slug || (t.aliases||[]).includes(c.slug)}
function stageHtml(id) {
 const s=stageOf(id); if(!s)return '<div class="empty">Etapa no encontrada.</div>';
 id=s.id; const cs=inStage(id), plan=STUDY_PLAN[id]||[], used=new Set();
 const entries=plan.filter(t=>!(academy.hiddenCourses||[]).includes(t.slug)).map(t=>{const c=cs.find(c=>!used.has(c.id)&&c.slug===t.slug)||cs.find(c=>!used.has(c.id)&&matchesTopic(c,t));if(c)used.add(c.id);return {title:t.title,cover:t.cover||c?.cover||`assets/topics/${t.slug}.svg`,action:c?`data-course="${esc(c.id)}"`:`data-page="tema/${id}/${esc(t.slug)}"`,progress:c?stats([c]):null};});
 cs.filter(c=>!used.has(c.id)).forEach(c=>entries.push({title:c.title,cover:coverOf(c),action:`data-course="${esc(c.id)}"`,progress:stats([c])}));
 return `<button class="stage-back" data-page="Camino">← El camino</button><section class="stagehead compact-stage"><h1>${esc(s.title)}</h1></section><div class="path-gallery topic-gallery">${entries.map((e,i)=>visualCard({...e,number:String(i+1).padStart(2,'0')})).join('')}</div>`;
}
function topicHtml(r){const s=stageOf(r.id),t=r.topic,c=inStage(r.id).find(c=>matchesTopic(c,t));return `<button class="stage-back" data-page="s${r.id}">← ${esc(s.title)}</button><section class="stagehead compact-stage"><h1>${esc(t.title)}</h1></section>${c?`<div class="grid big">${courseCards('',[c])}</div>`:`<section class="topic-outline"><h2>Temas a estudiar</h2><ul>${t.topics.map(x=>`<li>${esc(x)}</li>`).join('')}</ul></section><section class="topic-empty"><p>Contenido pendiente de incorporar.</p><small>Texto · Imágenes · Audio · Video</small></section>`}`;}
function progressHtml() {
 const all = stats(courses.filter(visibleCourse)), rows = STAGES.map(s => ({ s, st: stats(inStage(s.id)) })).filter(x => x.st.t);
 return `<section class="stagehead"><span class="eyebrow">RECURSOS PERSONALES</span><h1>Mi progreso</h1>${all.t ? `${bar(all.p, 'wide')}<p class="detail">${all.d} de ${all.t} lecciones completadas</p>` : '<p>Aún no hay lecciones disponibles.</p>'}</section>`
  + (rows.length ? `<section class="section">${rows.map(({ s, st }) => `<button class="item prow" data-page="s${s.id}">${svgIcon(s.icon)}<div class="info"><strong>${esc(s.title)}</strong>${bar(st.p)}</div><span class="detail">${st.d}/${st.t}</span></button>`).join('')}</section>` : '');
}
function pageView(p) { const r=topicRoute(p); if(r)return topicHtml(r); return p === 'Inicio' ? homeHtml() : p === 'Progreso' ? progressHtml() : p === 'Camino' ? pathHtml() : stageHtml(p.slice(1)) }
function pathHtml(){return `<div class="path-gallery path-root">${STAGES.map(stageCard).join('')}</div>`}
function mobileNav(active){const entries=[['Inicio','M3 10l9-7 9 7v10h-6v-6H9v6H3z','Inicio'],['Camino','M4 6h16M4 12h16M4 18h16','Camino'],['Biblioteca','M4 4h5v16H4zM12 4h5v16h-5zM19 5l2 14','Biblioteca'],['Progreso','M4 20V13M10 20V8M16 20V4M22 20H2','Progreso']];return entries.map(([id,ic,label])=>{const on=active===id||(id==='Camino'&&(/^s[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(active)||!!topicRoute(active)));return `<button data-page="${id}" class="${on?'active':''}" ${on?'aria-current="page"':''}>${svgIcon(ic,23)}<span>${label}</span></button>`}).join('')}
loadAcademy();
