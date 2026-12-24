// El catálogo usa el modelo existente de Supabase. Una referencia a un video
// genera una lección y conserva la fila original para sus lecturas y prácticas.
const Catalog = (() => {
 const videoProviders = new Set(['drive', 'local', 'https', 'supabase']);
 const byPosition = (a, b) => a.position - b.position || String(a.id).localeCompare(String(b.id));
 function groupBy(items, field) {
  const groups = new Map();
  for (const item of items) {
   const key = item[field];
   if (!groups.has(key)) groups.set(key, []);
   groups.get(key).push(item);
  }
  return groups;
 }
 function videoIdentity(asset) {
  if (asset.provider === 'drive') {
   const location = asset.location.trim();
   return 'drive:' + (location.match(/(?:\/d\/|[?&]id=)([\w-]+)/)?.[1] || location);
  }
  return asset.provider + ':' + asset.location.trim();
 }
 function build(lessons, modules, references, assets) {
  const refs = groupBy(references, 'lesson_id');
  const videos = groupBy(assets.filter(a => a.kind === 'video' && videoProviders.has(a.provider) && a.location?.trim()), 'course_id');
  const moduleOrder = new Map(modules.map(m => [m.id, m.position]));
  const content = new Map();
  for (const [courseId, rows] of groupBy(lessons, 'course_id')) {
   const available = new Map((videos.get(courseId) || []).map(a => [a.key, a]));
   const seen = new Map(), entries = [], aliases = new Map();
   rows.sort((a,b) => (moduleOrder.get(a.module_id) ?? Infinity) - (moduleOrder.get(b.module_id) ?? Infinity) || byPosition(a,b));
   for (const lesson of rows) {
    let hasVideo = false, index = 0;
    for (const block of (refs.get(lesson.id) || []).sort(byPosition)) {
     for (const key of Array.isArray(block.refs) ? block.refs : []) {
      const asset = available.get(key);
      if (!asset) continue;
      hasVideo = true;
      const source = videoIdentity(asset);
      const route = lesson.id + '/' + asset.id;
      if (seen.has(source)) {
       aliases.set(route, seen.get(source));
       if (!aliases.has(lesson.id)) aliases.set(lesson.id, seen.get(source));
       continue;
      }
      index++;
      const entry = {lesson, asset, block, source, title: block.title?.trim() || asset.alt?.trim() || (index === 1 ? lesson.title : lesson.title + ' · Video ' + index), number: 0};
      seen.set(source, entry);
      aliases.set(route, entry);
      if (!aliases.has(lesson.id)) aliases.set(lesson.id, entry);
      entries.push(entry);
     }
    }
    if (!hasVideo) {
     const entry = {lesson, title: lesson.title, number: 0};
     aliases.set(lesson.id, entry);
     entries.push(entry);
    }
   }
   let number = 0;
   for (const entry of entries) if (entry.asset) entry.number = ++number;
   content.set(courseId, {entries, aliases});
  }
  return content;
 }

 function context(blocks, selected, entries) {
  if (!selected.asset) return blocks;
  const videoBlocks = new Set(entries.filter(x => x.asset).map(x => x.block.id));
  const selectedIndex = blocks.findIndex(b => b.id === selected.block.id);
  if (selectedIndex < 0) return [];
  const starts = blocks.flatMap((block, i) => {
   if (!videoBlocks.has(block.id)) return [];
   const prior = blocks[i - 1];
   if (prior && prior.type === 'text' && !videoBlocks.has(prior.id)) return [i - 1];
   return [i];
  });
  const videoIndices = blocks.flatMap((b, i) => videoBlocks.has(b.id) ? [i] : []);
  const index = videoIndices.indexOf(selectedIndex);
  return blocks.slice(index === 0 ? 0 : starts[index], starts[index + 1] ?? blocks.length);
 }

 function isDone(entry, row) {
  const marked = row?.positions?.erosVideos?.[entry.asset?.id];
  return entry.asset && typeof marked === 'boolean' ? marked : row?.done === true;
 }

 return {build, context, isDone};
})();
