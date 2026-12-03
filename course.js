let courses=[],modules=[],lessons=[],lprog={},detail={},queue=Promise.resolve(),season={},pendingLesson=new Set(),pendingDone=new Set();
// Tipos de bloque: etiqueta visible. Un tipo nuevo sin etiqueta se muestra como lectura simple.
const BLOCK_LABEL={intro:'Concepto',perspective:'Perspectivas',variation:'Variación',practice:'Práctica',text:'Lectura',video:'Video',audio:'Audio',image:'Ilustraciones',animation:'Animación',gallery:'Galería',document:'Documento',application:'Aplicación'};
const FORMAT={text:'☰ Lectura',video:'▶ Video',audio:'♪ Audio',image:'▧ Imágenes',animation:'◐ Animación',document:'▤ Documento'};
// Al inicio solo se carga el catálogo; el contenido de cada lección se pide al abrirla.
async function loadCourses(){
 const [c,m,l,p]=await Promise.all([db.from('courses').select('*').order('position'),db.from('modules').select('*').order('position'),db.from('lessons').select('*').order('position'),db.from('lesson_progress').select('*').eq('user_id',user.id)]);
 const err=c.error||m.error||l.error||p.error;if(err)throw new Error(err.message);
 courses=c.data;modules=m.data;lessons=l.data;detail={};lprog=Object.fromEntries(p.data.map(x=>[x.lesson_id,x]));
}
async function loadLesson(l){
 const d=detail[l.id]={loading:true};
 const [b,a]=await Promise.all([db.from('lesson_blocks').select('*').eq('lesson_id',l.id).order('position'),db.from('assets').select('*').eq('course_id',l.course_id)]);
 if(detail[l.id]!==d)return;
 const err=b.error||a.error;
 detail[l.id]=err?{error:err.message}:{blocks:b.data,assets:Object.fromEntries(a.data.map(x=>[x.key,x]))};
 if(getRoute()?.l===l.id)render();
}
function directLesson(c){
 const ms=modules.filter(m=>m.course_id===c),ls=lessons.filter(l=>l.course_id===c);
 return ms.length===1&&ls.length===1&&ls[0].module_id===ms[0].id&&String(ms[0].title||'').startsWith('[directo] ')?ls[0]:null;
}
function getRoute(){let m=location.hash.match(/^#curso\/([\w-]+)(?:\/leccion\/([\w-]+))?$/);return m?{c:m[1],l:m[2]||directLesson(m[1])?.id||null}:null}
function inCourse(){let r=getRoute();return !!(r&&courses.some(c=>c.id===r.c))}
function leaveCourse(){if(location.hash)history.replaceState(null,'',location.pathname+location.search)}
function openCourse(id){location.hash='#curso/'+id}
function openLesson(id){let l=lessons.find(x=>x.id===id);if(l){if(user&&!lprog[id])saveLesson(id,{});location.hash='#curso/'+l.course_id+'/leccion/'+id}}
function startCourse(){courses.length===1?openCourse(courses[0].id):go('Cursos')}

function formats(l){return Object.keys(FORMAT).filter(k=>(l.formats||[]).includes(k)).map(k=>FORMAT[k]).join(' · ')}
const coverOf=c=>courseTopic(c)?.cover||c.cover||stageOf(courseStageId(c))?.cover||`assets/${c.category}.svg`;
function courseCards(q='', collection=courses){
 return collection.filter(c=>!q||`${c.title} ${c.description}`.toLowerCase().includes(q)).map(c=>{
  let ls=lessons.filter(l=>l.course_id===c.id),n=ls.filter(l=>lprog[l.id]?.done).length;
  return `<div class="course-tile"><button class="tile" data-course="${esc(c.id)}"><img class="cover" src="${esc(coverOf(c))}" alt=""><strong>${esc(courseTitle(c))}</strong><p class="detail">${esc(c.description)}</p>${progressMarkup(lessonStats(ls))}</button></div>`}).join('');
}
function lessonImagePath(path){return String(path||'').replace(/^\/(?=assets\/)/,'')}
function lessonCard(l,n,showLabel=true){
 const d=lprog[l.id]?.done,f=formats(l),tick=d?'<i class="tick" aria-label="Completada">✓</i>':'',label=showLabel?`<span class="card-ribbon">Lección ${n}</span>`:'';
 const cover=l.cover?`<img class="stage-art" src="${esc(lessonImagePath(l.cover))}" alt="">`:'<span class="lesson-placeholder" aria-hidden="true">◇</span>';
 return `<button class="path-card lesson-path-card${d?' done':''}" data-lesson="${esc(l.id)}"><span class="path-visual">${cover}${tick}</span><span class="path-copy">${label}<strong>${esc(l.title)}</strong>${l.subtitle?`<span class="detail">${esc(l.subtitle)}</span>`:''}${f||l.duration_min?`<span class="badges">${f}${l.duration_min?`${f?' · ':''}${l.duration_min} min`:''}</span>`:''}${progressMarkup(lessonStats([l]))}</span></button>`;
}
function groups(c,ls,all){
 let g=modules.filter(m=>m.course_id===c.id).map(m=>({title:m.title,a:ls.filter(l=>l.module_id===m.id)})),rest=ls.filter(l=>!modules.some(m=>m.id===l.module_id));
 if(rest.length)g.push({title:'Lecciones',a:rest});
 return all?g:g.filter(x=>x.a.length);
}
const ordered=c=>groups(c,lessons.filter(l=>l.course_id===c.id)).flatMap(g=>g.a);
function courseHtml(c,ls){
 const gs=groups(c,ls,true),done=ls.filter(l=>lprog[l.id]?.done).length,num=new Map(ls.map((l,i)=>[l.id,i+1]));
 let i=season[c.id];if(!(i>=0&&i<gs.length))i=Math.max(0,gs.findIndex(g=>g.a.some(l=>!lprog[l.id]?.done)));
 const g=gs[i];
 const tabs=gs.length>1?`<div class="seasons">${gs.map((x,k)=>{const n=x.a.filter(l=>lprog[l.id]?.done).length;return `<button class="tile season${k===i?' active':''}" data-season="${k}"><strong>${esc(x.title)}</strong><p class="detail">${x.a.length?`${n} de ${x.a.length} lecciones`:'Próximamente'}</p>${progressMarkup(lessonStats(x.a))}</button>`}).join('')}</div>`:'';
 const body=g&&g.a.length?`<div class="grid lessons ${c.slug==='tecnicas-del-tacto'?'technique-grid':'lesson-list'}">${g.a.map(l=>lessonCard(l,num.get(l.id),!courseTopic(c)?.parent)).join('')}</div>`:'<div class="empty">Esta temporada estará disponible próximamente.</div>';
 return `<div class="crumbs"><button data-back="1">← ${esc(courseBackTitle(c))}</button></div><section class="chero"><h1>${esc(courseTitle(c))}</h1>${progressMarkup(lessonStats(ls),'summary-progress')}</section>${tabs}<section class="section">${body}</section>`;
}
function paras(s){
 let out='',ul=[];const flush=()=>{if(ul.length){out+=`<ul>${ul.map(x=>`<li>${esc(x)}</li>`).join('')}</ul>`;ul=[]}};
 String(s||'').split('\n').forEach(x=>{let t=x.trim();if(!t){flush();return}if(/^[-•]\s+/.test(t))ul.push(t.replace(/^[-•]\s+/,''));else{flush();out+=`<p>${esc(t)}</p>`}});
 flush();return out;
}
function blockHtml(b,assets){
 if(b.type==='review')return `<section class="block review"><details><summary>${esc(b.title||'Repaso activo')}</summary>${paras(b.body)}</details></section>`;
 let keys=b.data?.assets||[];
 // Cada recurso elige su reproductor según assets.kind, no según el tipo de bloque.
 let slots=keys.map(k=>assets[k]?`<div class="vhost" data-b="${esc(b.key)}" data-title="${esc(b.title||'')}" data-asset="${esc(k)}">Cargando…</div>`:'<div class="vhost ph">Recurso no encontrado</div>').join('');
 if(!keys.length&&['video','audio','image','animation','document','gallery'].includes(b.type))slots='<div class="vhost ph">Contenido próximamente</div>';
 if(b.type==='gallery')slots=`<div class="gallery">${slots}</div>`;
 let text=paras(b.body);if(b.type==='text'&&!text&&!keys.length)text='<div class="vhost ph">Lectura próximamente</div>';
 return `<section class="block ${esc(b.type)}">${b.title?`<h3>${esc(b.title)}</h3>`:''}${slots}${text}${b.tip?`<div class="callout"><strong>Ojo</strong>${paras(b.tip)}</div>`:''}${b.why?`<div class="callout"><strong>¿Por qué?</strong>${paras(b.why)}</div>`:''}</section>`;
}

function completionLabel(l){return lprog[l.id]?.done?'✓ Lección completada · Desmarcar':'Marcar lección como completada';}
function completionControl(l){return `<div class="lesson-completion" id="lessonCompletion">${progressMarkup(lessonStats([l]))}<button class="primary completion-button${lprog[l.id]?.done?' completed':''}" id="cdone" data-done="${esc(l.id)}" aria-pressed="${!!lprog[l.id]?.done}" ${pendingDone.has(user?.id+':'+l.id)?'disabled':''}>${completionLabel(l)}</button></div>`;}
function lessonHtml(c,ls,l){
 const direct=directLesson(c.id)?.id===l.id;
 let i=ls.indexOf(l),prev=ls[i-1],next=ls[i+1],d=detail[l.id],mod=modules.find(m=>m.id===l.module_id);
 let body=!d||d.loading?'<div class="empty">Cargando lección…</div>':d.error?`<div class="empty">${esc(d.error)} <button class="secondary" data-retry="${esc(l.id)}">Reintentar</button></div>`:d.blocks.map(b=>blockHtml(b,d.assets)).join('')||'<div class="empty">Esta lección aún no tiene contenido.</div>';
 return `<div class="crumbs lesson-crumbs">${direct?`<button data-back="1">← ${esc(courseBackTitle(c))}</button>`:`<button data-course="${esc(c.id)}">← ${esc(courseTitle(c))}</button>${courseTopic(c)?.parent?'':`<span>Lección ${i+1} de ${ls.length}</span>`}`}</div><div class="llayout"><article class="lmain">${l.banner?`<img class="lbanner" src="${esc(lessonImagePath(l.banner))}" alt="">`:''}<h1 class="ltitle">${esc(direct?courseTitle(c):l.title)}</h1><p class="lsub">${esc(l.subtitle)}</p><div id="lessonProgressTop">${progressMarkup(lessonStats([l]),'summary-progress')}</div>${body}<p id="cstatus" role="status"></p><div class="lactions">${completionControl(l)}</div><div class="lnav">${prev?`<button class="secondary" data-lesson="${esc(prev.id)}">← ${esc(prev.title)}</button>`:'<span></span>'}${next?`<button class="secondary" data-lesson="${esc(next.id)}">${esc(next.title)} →</button>`:''}</div></article></div>`;
}
function courseView(){
 let r=getRoute();if(!r)return '';
 let c=courses.find(x=>x.id===r.c);if(!c)return '';
 let ls=ordered(c),l=r.l&&ls.find(x=>x.id===r.l);
 return l?lessonHtml(c,ls,l):courseHtml(c,ls);
}
function afterCourse(){
 let l=lessons.find(x=>x.id===getRoute()?.l);if(!l)return;
 if(directLesson(l.course_id)?.id===l.id&&user&&!lprog[l.id])saveLesson(l.id,{});
 let d=detail[l.id];if(!d){loadLesson(l);return}
 document.querySelectorAll('#content .vhost[data-asset]').forEach(async h=>{
  let a=d.assets[h.dataset.asset],pos=`${h.dataset.b}:${a.key}`,poster;
  if(a.poster&&d.assets[a.poster]&&d.assets[a.poster].provider!=='drive'){try{poster=(await Media.resolve({...d.assets[a.poster],assetId:d.assets[a.poster].id})).url}catch(e){console.warn(e)}}
  if(!h.isConnected)return;
  Media.mount(h,a,{title:h.dataset.title||a.alt||l.title,poster,start:lprog[l.id]?.positions?.[pos]||0,onPosition:t=>saveLesson(l.id,{positions:{[pos]:t}})});
 });
}
// Las escrituras van en cola para que posición, nota y avance no se pisen.
function refreshLessonProgress(id,msg){
 const route=getRoute(),c=courses.find(x=>x.id===route?.c);
 if(route?.l===id){
  const l=lessons.find(x=>x.id===id);
  if(l&&$('#lessonCompletion'))$('#lessonCompletion').outerHTML=completionControl(l);
  if(l&&$('#lessonProgressTop'))$('#lessonProgressTop').innerHTML=progressMarkup(lessonStats([l]),'summary-progress');
  if($('#cstatus'))$('#cstatus').textContent=msg||'';
  if(c)$('#navigation').innerHTML=navHtml('s'+courseStageId(c));
 }else if(!route?.l){render();}
 else if(c){$('#navigation').innerHTML=navHtml('s'+courseStageId(c));}
}
function saveLesson(id,patch,msg){
 if(!user)return;
 const uid=user.id,token=uid+':'+id,manual=Object.hasOwn(patch,'done'),initial=!Object.keys(patch).length;
 if(initial&&(lprog[id]||pendingLesson.has(token)))return;
 if(manual&&pendingDone.has(token))return;
 if(initial)pendingLesson.add(token);
 if(manual){pendingDone.add(token);if($('#cdone'))$('#cdone').disabled=true;}
 queue=queue.then(async()=>{
  if(user?.id!==uid)return;
  const old=lprog[id]||{};
  const row={user_id:uid,lesson_id:id,done:old.done||false,note:old.note||'',...patch,positions:{...old.positions,...patch.positions},updated_at:new Date().toISOString()};
  const {error}=await db.from('lesson_progress').upsert(row);if(error)throw error;
  if(user?.id===uid)lprog[id]=row;
 }).then(()=>{
  if(initial)pendingLesson.delete(token);if(manual)pendingDone.delete(token);
  if(manual&&user?.id===uid)refreshLessonProgress(id,msg);
 }).catch(e=>{
  if(initial)pendingLesson.delete(token);if(manual)pendingDone.delete(token);
  if(user?.id===uid&&manual)refreshLessonProgress(id,'No se guardó el avance. Intenta nuevamente. '+e.message);
  else console.warn('Avance:',e);
 });
}
function syncRoute(){const p=location.hash.slice(1);if(p==='Inicio'||p==='Camino'||!p){history.replaceState(null,'',location.pathname+location.search+'#Cursos');page='Cursos';}else if(!getRoute()) page=isPage(p)||p==='Biblioteca'?p:'Cursos'; render();scrollTo(0,0);document.querySelector('main').scrollTop=0}
addEventListener('hashchange',syncRoute);
$('#logout').addEventListener('click',()=>{courses=[];modules=[];lessons=[];detail={};lprog={};leaveCourse()});
document.addEventListener('click',e=>{
 let b=e.target.closest('button');if(!b)return;let d=b.dataset;
 if(d.course)openCourse(d.course);
 if(d.lesson)openLesson(d.lesson);
 if(d.start!==undefined)startCourse();
 if(d.back){const c=courses.find(x=>x.id===getRoute()?.c);go(c?courseBackPage(c):'Cursos')}
 if(d.season!==undefined){let r=getRoute();if(r){season[r.c]=+d.season;render()}}
 if(d.retry){delete detail[d.retry];render()}
 if(d.done)saveLesson(d.done,{done:!lprog[d.done]?.done},'Avance guardado.');
});