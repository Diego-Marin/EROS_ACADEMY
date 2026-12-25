const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let academyState = 'loading', academyError = '';
let db = null, user = null, files = [], progress = {}, page = 'Cursos', current = null;
let sessionState = 'loading';
let libraryError = '';
let studyView = null;
const config = window.EROS_CONFIG || {};
const configured = !!(config.supabaseUrl && config.supabaseAnonKey && window.supabase);

function go(p) {
 if (location.hash !== '#'+p) location.hash = '#'+p;
 else {page=p;syncRoute();}
}
function setAccount(name) {
 $('#account').innerHTML = name ? `<span class="avatar" aria-hidden="true">${esc(name[0].toUpperCase())}</span>` : '';
 $('#accountName').textContent = name;
 $('#account').hidden = !name;
}
function displayName(u) {
 const name = u?.user_metadata?.name || u?.email?.split('@')[0] || 'Miembro';
 return name[0].toUpperCase()+name.slice(1);
}
function statusPanel(message,retry=false) {
 return `<div class="empty" role="${retry?'alert':'status'}">${esc(message)}${retry?' <button class="secondary" data-reload>Reintentar</button>':''}</div>`;
}
function render() {
 const content = $('#content');
 releaseTopicMedia(content);
 studyView = null;
 if (academyState !== 'ready') {
  content.innerHTML = academyState === 'error' ? statusPanel(academyError,true) : statusPanel('Cargando academia…');
  return;
 }
 const libraryPage = ['Biblioteca','Articulos','Videos'].includes(page) && !getRoute();
 const view = getStudyPage();
 const active = view?.stage ? 's'+view.stage.id : page;
 document.body.dataset.area = view?.stage?.id || '';
 $('#navigation').innerHTML = sessionState==='ready' ? navHtml(active) : '';
 $('#mobileNavigation').innerHTML = sessionState==='ready' ? sectionNav(active) : '';
 if (!configured) {
  content.innerHTML = statusPanel('No se pudo conectar con Supabase. Revisa la conexión y recarga la app.',true);
 } else if (sessionState !== 'ready') {
  content.innerHTML = sessionState === 'loading' ? statusPanel('Cargando academia…') : '';
 } else if (libraryPage) {
  content.innerHTML = libraryHtml();
  if (page === 'Articulos') Articles.loadIndex();
 } else if (catalogState === 'error') {
  content.innerHTML = statusPanel('No se pudo cargar el catálogo. '+catalogError,true);
 } else if (catalogState !== 'ready') {
  content.innerHTML = statusPanel('Cargando cursos y lecciones…');
 } else if (view) {
  studyView = view;
  content.innerHTML = studyHtml(view);
  if (view.topic?.entries.length) paintTopicLessons(view);
 } else {
  content.innerHTML = homeHtml();
 }
}
function libraryHtml() {
 const kind = {Articulos:'Lectura',Videos:'Video'}[page];
 const rows = kind ? files.filter(f=>f.kind===kind) : files;
 const error = libraryError ? statusPanel(libraryError,true) : '';
 if (page === 'Articulos') {
  const additional = error || (rows.length ? Articles.gridHtml(rows,'data-open') : '');
  return `<h1>Artículos</h1><div id="articleCatalog">${Articles.listHtml()}</div>${additional ? `<section class="article-group" aria-labelledby="legacyArticleTitle"><h2 id="legacyArticleTitle">Lecturas de la biblioteca</h2>${additional}</section>` : ''}`;
 }
 const resources = error || rows.map(f=>`<div class="item"><div><strong>${esc(f.title)}</strong><p>${esc(f.kind)} · ${progress[f.id]?.done?'Completado':'Disponible'}</p></div><button class="secondary" data-open="${esc(f.id)}">Abrir</button></div>`).join('');
 return `<h1>${esc(page)}</h1><section class="library-list">${resources || statusPanel('Todavía no hay recursos disponibles en esta sección.')}</section>`;
}
async function loadLibrary(uid) {
 try {
  const [resources,rows] = await Promise.all([
   allRows(()=>db.from('resources').select('*').order('position').order('id')),
   allRows(()=>db.from('progress').select('*').eq('user_id',uid).order('resource_id'))
  ]);
  if (user?.id !== uid) return;
  files = resources;
  progress = Object.fromEntries(rows.map(row=>[row.resource_id,row]));
 } catch (error) {
  if (user?.id === uid) libraryError = error.message;
 }
}
async function enter(session) {
 user = session?.user || null;
 sessionState = user ? 'loading' : 'signed-out';
 resetCourses();
 files=[];progress={};libraryError='';
 $('#umenu').hidden = true;
 setAccount('');
 render();
 if (!user) {
  $('#logout').hidden = true;
  if (!$('#login').open) $('#login').showModal();
  return;
 }
 const uid = user.id;
 const {data,error} = await db.from('members').select('user_id').eq('user_id',uid).maybeSingle();
 if(error || !data) {
  if (!error) await db.auth.signOut();
  throw Error(error?.message || 'Esta cuenta no tiene acceso a la academia.');
 }
 sessionState = 'ready';
 setAccount(displayName(user));
 $('#logout').hidden = false;
 if ($('#login').open) $('#login').close();
 render();
 const libraryReady = loadLibrary(uid).then(()=>{
  if (user?.id === uid && ['Biblioteca','Articulos','Videos'].includes(page) && !getRoute()) render();
 });
 try { await loadCourses(uid); }
 catch (error) {
  if (user?.id === uid) {catalogState='error';catalogError=error.message;}
 }
 if (user?.id === uid && !['Biblioteca','Articulos','Videos'].includes(page)) render();
 await libraryReady;
}
$('#login').addEventListener('cancel',e=>e.preventDefault());
$('#loginForm').onsubmit = async e => {
 e.preventDefault();
 $('#loginError').textContent = '';
 const pin = $('#code').value.trim();
 if (!/^\d{6}$/.test(pin)) {$('#loginError').textContent='Introduce seis dígitos.';return;}
 const button = $('#loginForm button');
 button.disabled = true;
 try {
  const {data,error} = await db.functions.invoke('pin-login',{body:{pin}});
  if (error || !data?.access_token) throw Error('Acceso rechazado o temporalmente limitado.');
  const result = await db.auth.setSession({access_token:data.access_token,refresh_token:data.refresh_token});
  if (result.error) throw result.error;
  await enter(result.data.session);
  $('#code').value = '';
 } catch(error) {$('#loginError').textContent=error.message;}
 finally {button.disabled=false;}
};
$('#logout').onclick = async () => {
 if ($('#viewer').open) $('#viewer').close();
 await db.auth.signOut();
 go('Cursos');
 await enter(null);
};

async function updateResource(id,patch) {
 if (!user || !db) throw Error('Inicia sesión primero.');
 const old=progress[id]||{};
 const row={user_id:user.id,resource_id:id,done:old.done||false,note:old.note||'',...patch,updated_at:new Date().toISOString()};
 const {error}=await db.from('progress').upsert(row);
 if(error) throw error;
 progress[id]=row;
 render();
}
const RKIND = {Video:'video',Audio:'audio',Imagen:'image',Libro:'document',Lectura:'link'};
function showResource(entry, readingOnly=false) {
 const viewer = $('#viewer');
 const media = $('#media');
 current = entry;
 Media.release(media);
 viewer.classList.toggle('article-view',readingOnly);
 $('#vtitle').textContent=entry.title;
 $('#resourceActions').hidden=readingOnly;
 $('#note').value=readingOnly ? '' : progress[entry.id]?.note||'';
 $('#viewerStatus').textContent='';
 media.innerHTML='<p role="status">Cargando…</p>';
 if (!viewer.open) viewer.showModal();
 viewer.scrollTop=0;
}
async function openFile(id) {
 const f=files.find(x=>x.id===id);
 if(!f) return;
 showResource(f,page==='Articulos' && f.kind==='Lectura');
 await Media.mount($('#media'),{id:f.id,resource:true,kind:RKIND[f.kind]||'link',provider:f.provider,location:f.location,tracks:[]},{title:f.title});
}
$('#close').onclick=()=>$('#viewer').close();
$('#viewer').addEventListener('close',()=>{
 if ($('#viewer').open) return;
 Media.release($('#media'));
 $('#media').replaceChildren();
 current=null;
});
async function saveResource(patch,message) {
 const entry = current;
 if(!entry || $('#resourceActions').hidden) return;
 try {
  await updateResource(entry.id,patch);
  if (current === entry) $('#viewerStatus').textContent=message;
 } catch(error) {
  if (current === entry) $('#viewerStatus').textContent=error.message;
 }
}
$('#complete').onclick=()=>saveResource({done:true},'Avance guardado.');
$('#saveNote').onclick=()=>saveResource({note:$('#note').value},'Nota guardada.');
$('#account').onclick=e=>{
 e.stopPropagation();
 const menu = $('#umenu');
 menu.hidden = !menu.hidden;
 $('#account').setAttribute('aria-expanded',String(!menu.hidden));
};
document.addEventListener('click',e=>{
 if(!e.target.closest('.user')) {
  $('#umenu').hidden=true;
  $('#account').setAttribute('aria-expanded','false');
 }
 const b=e.target.closest('button');
 if(!b) return;
 if(b.dataset.page) go(b.dataset.page);
 if(b.hasAttribute('data-course-category')) {
  courseCategory=b.dataset.courseCategory;
  render();
  $('.course-filters [aria-pressed="true"]')?.focus({preventScroll:true});
 }
 if(b.dataset.open) openFile(b.dataset.open);
 if(b.dataset.article) Articles.open(b.dataset.article);
 if(b.hasAttribute('data-retry-articles')) Articles.loadIndex(true);
 if(b.hasAttribute('data-reload')) location.reload();
});
document.addEventListener('keydown',e=>{
 if(e.key==='Escape'&&!$('#umenu').hidden) {
  $('#umenu').hidden = true;
  $('#account').setAttribute('aria-expanded','false');
  $('#account').focus();
 }
});
if (configured) {
 db = window.supabase.createClient(config.supabaseUrl,config.supabaseAnonKey);
 addEventListener('DOMContentLoaded',async()=>{
  try {
   const {data,error} = await db.auth.getSession();
   if(error) throw error;
   await enter(data.session);
  } catch(error) {
   $('#loginError').textContent=error.message;
   if(!$('#login').open) $('#login').showModal();
  }
 });
}
