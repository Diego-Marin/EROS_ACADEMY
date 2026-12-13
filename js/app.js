const $ = s => document.querySelector(s), esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let academyState = "loading", academyError = "";
let db = null, user = null, files = [], progress = {}, page = 'Cursos', current = null;
const config = window.EROS_CONFIG || {}; const configured = !!(config.supabaseUrl && config.supabaseAnonKey && window.supabase);
// Al abrir la app siempre se empieza en el Inicio (Cursos), sin restaurar la última lección.
if (location.hash && location.hash !== '#Cursos') history.replaceState(null, '', location.pathname + location.search + '#Cursos');
// Si vuelves a la app tras estar fuera más de 5 minutos, también regresa al Inicio.
{ let hiddenAt = 0; document.addEventListener('visibilitychange', () => { if (document.hidden) { hiddenAt = Date.now(); return } if (hiddenAt && Date.now() - hiddenAt > 5 * 60 * 1000 && location.hash !== '#Cursos') location.hash = '#Cursos'; hiddenAt = 0 }) }
function go(p) { page = (p === 'Inicio' || p === 'Camino') ? 'Cursos' : p; if(location.hash !== '#'+page) location.hash = '#'+page; else render(); }
function setAccount(n, sub) { $('#account').innerHTML = n ? `<span class="avatar">${esc(n.charAt(0).toUpperCase())}</span><span class="pname"><strong>${esc(n)}</strong><small>${esc(sub || 'Miembro')}</small></span><span class="chev">⌄</span>` : '' }
function displayName(u) { let n = u?.user_metadata?.name || u?.email?.split('@')[0] || ''; return n.charAt(0).toUpperCase() + n.slice(1) }
function render() {
    if(academyState!=="ready") { $('#content').innerHTML=academyState==='error'?`<div class="empty" role="alert">${esc(academyError)} <button class="secondary" onclick="location.reload()">Reintentar</button></div>`:'<p role="status">Cargando academia…</p>'; return; }
    Media.release($('#content'));
    const route = getRoute(); const active = route ? 's'+(courses.find(c=>c.id===route.c)?courseStageId(courses.find(c=>c.id===route.c)):'') : page; document.body.dataset.area = /^s[a-z]/.test(active) && stageOf(active.slice(1)) ? active.slice(1) : (topicRoute(active)?.id || ''); $('#navigation').innerHTML = navHtml(active); $('#mobileNavigation').innerHTML = sectionNav(active);

    let cv = typeof courseView === 'function' ? courseView() : '';
    if (cv) { $('#content').innerHTML = cv; if (typeof afterCourse === 'function') afterCourse() }
    else {
        const resourceKind = { Articulos: 'Lectura', Videos: 'Video' }[page];
        const title = page === 'Articulos' ? 'Artículos' : page;
        const a = resourceKind ? files.filter(file => file.kind === resourceKind) : files;
        let list = a.map(f => `<div class="item"><div class="info"><strong>${esc(f.title)}</strong><div class="detail">${esc(f.kind)} · ${progress[f.id]?.done ? 'Completado' : 'Disponible'}</div></div><button class="secondary" data-open="${esc(f.id)}">Abrir →</button></div>`).join('');
        let h;
        if (isPage(page)) h = pageView(page);
        else h = `<h1>${esc(title)}</h1><section class="section">${list || '<div class="empty">Todavía no hay recursos disponibles en esta sección.</div>'}</section>`;
        $('#content').innerHTML = h;
    }
    if (!configured) setAccount('Vista previa', 'Sin conexión');
}
async function load() { const [r, p] = await Promise.all([db.from('resources').select('*').order('position'), db.from('progress').select('*').eq('user_id', user.id)]); if (r.error || p.error) throw new Error(r.error?.message || p.error?.message); files = r.data; progress = Object.fromEntries(p.data.map(x => [x.resource_id, x])); await loadCourses(); render() }
async function enter(session) { user = session?.user || null; files = []; progress = {}; courses=[]; modules=[]; lessons=[]; lprog={}; detail={}; render(); if (!user) { setAccount(''); $('#logout').hidden = true; if (!$('#login').open) $('#login').showModal(); return } const { data, error } = await db.from('members').select('user_id').eq('user_id', user.id).maybeSingle(); if (error || !data) { await db.auth.signOut(); throw new Error('Esta cuenta no tiene acceso a la academia.') } await load(); setAccount(displayName(user)); $('#logout').hidden = false; if ($('#login').open) $('#login').close() }
$('#login').addEventListener('cancel', e => e.preventDefault()); $('#loginForm').onsubmit = async e => { e.preventDefault(); $('#loginError').textContent = ''; let code = $('#code').value.trim(); if (!/^\d{6}$/.test(code)) { $('#loginError').textContent = 'Introduce seis dígitos.'; return } let button = $('#loginForm button'); button.disabled = true; try { let { data, error } = await db.functions.invoke('pin-login', { body: { pin: code } }); if (error || !data?.access_token) throw new Error('Acceso rechazado o temporalmente limitado.'); let result = await db.auth.setSession({ access_token: data.access_token, refresh_token: data.refresh_token }); if (result.error) throw result.error; await enter(result.data.session); $('#code').value = '' } catch (err) { $('#loginError').textContent = err.message } finally { button.disabled = false } };
$('#logout').onclick = async () => { await db.auth.signOut(); if ($('#viewer').open) $('#viewer').close(); await enter(null) };
async function update(id, patch) { if (!user || !db) throw new Error('Inicia sesión primero.'); let old = progress[id] || {}; let row = { user_id: user.id, resource_id: id, done: old.done || false, note: old.note || '', ...patch, updated_at: new Date().toISOString() }; let { error } = await db.from('progress').upsert(row); if (error) throw error; progress[id] = row; render() }
const RKIND = { Video: 'video', Audio: 'audio', Imagen: 'image', Libro: 'document', Lectura: 'link' };
async function openFile(id) { let f = files.find(x => x.id === id); if (!f) return; current = f; Media.release($('#media')); $('#vtitle').textContent = f.title; $('#note').value = progress[id]?.note || ''; $('#viewerStatus').textContent = ''; $('#media').textContent = 'Cargando…'; $('#viewer').showModal(); await Media.mount($('#media'), { id: f.id, resource: true, kind: RKIND[f.kind] || 'link', provider: f.provider, location: f.location, tracks: [] }, { title: f.title }) }
$('#close').onclick = () => $('#viewer').close();
$('#viewer').addEventListener('close', () => { Media.release($('#media')); $('#media').replaceChildren(); current = null; });
$('#complete').onclick = async () => { if (!current) return; try { await update(current.id, { done: true }); $('#viewerStatus').textContent = 'Avance guardado.' } catch (e) { $('#viewerStatus').textContent = e.message } }; $('#saveNote').onclick = async () => { if (!current) return; try { await update(current.id, { note: $('#note').value }); $('#viewerStatus').textContent = 'Nota guardada.' } catch (e) { $('#viewerStatus').textContent = e.message } };
document.addEventListener('click', e => { let b = e.target.closest('button'); if (!b) return; if (b.dataset.page) go(b.dataset.page); if (b.hasAttribute('data-course-category')) { courseCategory = b.dataset.courseCategory; render(); $('#content .course-filters [aria-pressed="true"]')?.focus({preventScroll:true}); } if (b.dataset.open) openFile(b.dataset.open) }); if (configured) { db = window.supabase.createClient(config.supabaseUrl, config.supabaseAnonKey); addEventListener('DOMContentLoaded', () => db.auth.getSession().then(({ data, error }) => { if (error) throw error; return enter(data.session) }).catch(e => { $('#loginError').textContent = e.message; if (!$('#login').open) $('#login').showModal() })) }
$('#account').onclick = e => { e.stopPropagation(); $('#umenu').hidden = !$('#umenu').hidden };
document.addEventListener('click', () => { $('#umenu').hidden = true });