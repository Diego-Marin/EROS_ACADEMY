const Articles = (() => {
 const directory = new URL('articulos/',document.baseURI);
 const slug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
 let groups = [];
 let state = 'idle';

 async function readJson(file) {
  const response = await fetch(new URL(file,directory),{cache:'no-cache'});
  if (!response.ok) throw Error('No se pudo cargar el archivo.');
  return response.json();
 }

 function gridHtml(items,attribute='data-article') {
  return `<ul class="article-grid">${items.map(item=>`<li>
   <button type="button" class="article-card" ${attribute}="${esc(item.id)}" aria-label="Leer ${esc(item.title)}">
    <span class="article-card-title">${esc(item.title)}</span>
    ${svgIcon('m9 6 6 6-6 6',16)}
    ${item.summary ? `<span class="article-card-summary">${esc(item.summary)}</span>` : ''}
   </button>
  </li>`).join('')}</ul>`;
 }

 function listHtml() {
  if (state === 'error') {
   return '<div class="empty" role="alert">No se pudieron cargar los artículos. <button class="secondary" data-retry-articles>Reintentar</button></div>';
  }
  if (state !== 'ready') return statusPanel('Cargando artículos…');
  if (!groups.length) return statusPanel('Todavía no hay artículos en esta sección.');
  return groups.map((group,index)=>`<section class="article-group" aria-labelledby="articleGroup${index}">
   <h2 id="articleGroup${index}">${esc(group.title)}</h2>
   ${gridHtml(group.articles)}
  </section>`).join('');
 }

 async function loadIndex(retry=false) {
  if (state !== 'idle' && !(retry && state === 'error')) return;
  state = 'loading';
  const catalog = $('#articleCatalog');
  if (catalog && retry) catalog.innerHTML = listHtml();
  try {
   const index = await readJson('indice.json');
   if (!Array.isArray(index.groups) || !index.groups.every(group=>
    typeof group?.title === 'string' && Array.isArray(group.articles) && group.articles.every(item=>
     typeof item?.id === 'string' && slug.test(item.id) && typeof item.title === 'string' && typeof item.summary === 'string'
    )
   )) throw Error('El índice de artículos tiene un formato inválido.');
   groups = index.groups;
   state = 'ready';
  } catch {
   state = 'error';
  }
  const visibleCatalog = $('#articleCatalog');
  if (visibleCatalog) visibleCatalog.innerHTML = listHtml();
 }

 function readerHtml(article) {
  const blocks = article.sections.map(section=>`<section>
   <h3>${esc(section.title)}</h3>
   ${section.paragraphs.map(paragraph=>`<p>${esc(paragraph)}</p>`).join('')}
  </section>`).join('');
  const sources = article.references?.map(source=>{
   if (typeof source?.url !== 'string' || !source.url.startsWith('https://')) return '';
   return `<li><a href="${esc(source.url)}" target="_blank" rel="noopener noreferrer">${esc(source.title)}</a></li>`;
  }).join('');
  return `<article class="article-reader" aria-labelledby="vtitle">
   <p class="article-credit">Adaptación al español de ${esc(article.source.publisher)}</p>
   ${blocks}
   ${sources ? `<section><h3>Fuentes de consulta</h3><ul>${sources}</ul></section>` : ''}
  </article>`;
 }

 async function open(id) {
  const item = groups.flatMap(group=>group.articles).find(article=>article.id===id);
  if (!item || !user) return;
  const entry = {...item};
  const uid = user.id;
  showResource(entry,true);
  const media = $('#media');
  try {
   const article = await readJson(id+'.json');
   if (article.id !== id) throw Error('El artículo no coincide con el índice.');
   if (current !== entry || !$('#viewer').open || user?.id !== uid) return;
   media.innerHTML = readerHtml(article);
  } catch {
   if (current !== entry || !$('#viewer').open || user?.id !== uid) return;
   media.innerHTML = `<div class="empty" role="alert">No se pudo cargar este artículo. <button class="secondary" data-article="${id}">Reintentar</button></div>`;
  }
 }

 return {gridHtml,listHtml,loadIndex,open};
})();
