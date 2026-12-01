// Configuración central del recorrido. Para añadir o editar una etapa basta con tocar STAGES.
// id = categoría de courses.category; STUDY_PLAN contiene cursos previstos, no publicados.
const STAGES = [
 { id: '01', title: 'Mentalidad y confianza', desc: 'Seguridad, presencia y la base interior de todo lo demás.', icon: 'M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z' },
 { id: '02', title: 'Conocer mujeres', desc: 'Habilidades sociales y primeros encuentros.', icon: 'M9 11a3 3 0 100-6 3 3 0 000 6zM3 20c0-3 3-5 6-5s6 2 6 5M17 8a2.5 2.5 0 110 5M18 15c2 .5 3 2 3 5' },
 { id: '03', title: 'Atracción y seducción', desc: 'Atracción, coqueteo y lenguaje corporal.', icon: 'M12 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2z' },
 { id: '04', title: 'Conversación y conexión', desc: 'Conversaciones que crean conexión real.', icon: 'M4 5h16v10H9l-5 4z' },
 { id: '05', title: 'Comprender a las mujeres', desc: 'Psicología de las relaciones y perspectiva femenina.', icon: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 15a3 3 0 100-6 3 3 0 000 6z' },
 { id: '06', title: 'Citas y romance', desc: 'Citas, romanticismo y experiencias memorables.', icon: 'M12 20s-8-5-8-11a4.5 4.5 0 018-2.5A4.5 4.5 0 0120 9c0 6-8 11-8 11z' },
 { id: '07', title: 'Intimidad y deseo', desc: 'Cercanía, deseo y respuesta sexual.', icon: 'M12 3c1 4 5 5 5 10a5 5 0 01-10 0c0-2 1-3 2-4 0 2 1 3 2 3 0-3-1-5 1-9z' },
 { id: '08', title: 'El arte del tacto', desc: 'Contacto, sensibilidad y comunicación del placer.', icon: 'M8 13V6a1.5 1.5 0 013 0v5M11 11V4.5a1.5 1.5 0 013 0V11M14 11V6a1.5 1.5 0 013 0v8c0 4-2 7-6 7-3 0-4-2-6-5l-1-3a1.5 1.5 0 012.5-1L8 13' },
 { id: '09', title: 'Sexualidad femenina', desc: 'Anatomía y placer femenino.', icon: 'M12 4a5 5 0 100 10 5 5 0 000-10zM12 14v7M9 18h6' },
 { id: '10', title: 'Sexo oral', desc: 'Educación sobre sexo oral, con comunicación y consentimiento.', icon: 'M3 12c3-4 6-4 9-2 3-2 6-2 9 2-3 5-6 6-9 6s-6-1-9-6zM3 12h18' },
 { id: '11', title: 'Posiciones sexuales', desc: 'Posiciones y variaciones centradas en la comodidad mutua.', icon: 'M7 8a4 4 0 100 8c4 0 6-8 10-8a4 4 0 110 8c-4 0-6-8-10-8z' },
 { id: '12', title: 'Dominio sexual masculino', desc: 'Control, rendimiento y salud sexual masculina.', icon: 'M10 9a5 5 0 100 10 5 5 0 000-10zM14 10l6-6M15 4h5v5' },
 { id: '13', title: 'Relaciones conscientes', desc: 'Compatibilidad, acuerdos y vínculos de pareja.', icon: 'M9 7a5 5 0 100 10 5 5 0 000-10zM15 7a5 5 0 100 10 5 5 0 000-10z' }
];
const STUDY_PLAN = {
  "01": [
    {
      "title": "Autoestima y autoconocimiento",
      "topics": [
        "Identidad",
        "valores",
        "diálogo interior"
      ],
      "slug": "autoestima-y-autoconocimiento"
    },
    {
      "title": "Confianza y presencia",
      "topics": [
        "Seguridad",
        "postura",
        "expresión personal"
      ],
      "slug": "confianza-y-presencia"
    },
    {
      "title": "Gestión del rechazo",
      "topics": [
        "Resiliencia",
        "miedo al juicio",
        "tolerancia a la incertidumbre"
      ],
      "slug": "gestion-del-rechazo"
    },
    {
      "title": "Autonomía emocional",
      "topics": [
        "Hábitos",
        "vida propia",
        "límites"
      ],
      "slug": "autonomia-emocional"
    }
  ],
  "02": [
    {
      "title": "Ampliar el círculo social",
      "topics": [
        "Amistades",
        "espacios sociales",
        "actividades"
      ],
      "slug": "ampliar-el-circulo-social"
    },
    {
      "title": "Primer acercamiento",
      "topics": [
        "Contexto",
        "presentación",
        "respeto del espacio"
      ],
      "slug": "primer-acercamiento"
    },
    {
      "title": "Iniciar conversaciones",
      "topics": [
        "Preguntas abiertas",
        "temas comunes"
      ],
      "slug": "iniciar-conversaciones"
    },
    {
      "title": "Conocer personas en línea",
      "topics": [
        "Perfil auténtico",
        "seguridad",
        "expectativas"
      ],
      "slug": "conocer-personas-en-linea"
    }
  ],
  "03": [
    {
      "title": "Fundamentos de la atracción",
      "topics": [
        "Preferencias individuales",
        "compatibilidad",
        "reciprocidad"
      ],
      "slug": "fundamentos-de-la-atraccion"
    },
    {
      "title": "Lenguaje corporal",
      "topics": [
        "Comunicación no verbal",
        "contexto",
        "señales ambiguas"
      ],
      "slug": "lenguaje-corporal"
    },
    {
      "title": "El arte del coqueteo",
      "topics": [
        "Humor",
        "espontaneidad",
        "interés mutuo"
      ],
      "slug": "el-arte-del-coqueteo"
    },
    {
      "title": "Expresar interés y aceptar límites",
      "topics": [
        "Claridad",
        "consentimiento",
        "rechazo"
      ],
      "slug": "expresar-interes-y-aceptar-limites"
    }
  ],
  "04": [
    {
      "title": "Conversaciones naturales",
      "topics": [
        "Escucha",
        "preguntas",
        "intercambio"
      ],
      "slug": "conversaciones-naturales"
    },
    {
      "title": "Conexión emocional",
      "topics": [
        "Vulnerabilidad gradual",
        "empatía",
        "confianza"
      ],
      "slug": "conexion-emocional"
    },
    {
      "title": "Comunicación asertiva",
      "topics": [
        "Necesidades",
        "límites",
        "desacuerdos"
      ],
      "slug": "comunicacion-asertiva"
    },
    {
      "title": "Comunicación digital",
      "topics": [
        "Mensajes",
        "expectativas",
        "reciprocidad"
      ],
      "slug": "comunicacion-digital"
    }
  ],
  "05": [
    {
      "title": "Individualidad y perspectiva femenina",
      "topics": [
        "Diversidad de experiencias",
        "evitar estereotipos"
      ],
      "slug": "individualidad-y-perspectiva-femenina"
    },
    {
      "title": "Inteligencia emocional",
      "topics": [
        "Empatía",
        "validación",
        "regulación"
      ],
      "slug": "inteligencia-emocional"
    },
    {
      "title": "Estilos de apego",
      "topics": [
        "Seguridad",
        "ansiedad",
        "evitación"
      ],
      "slug": "estilos-de-apego"
    },
    {
      "title": "Necesidades y límites",
      "topics": [
        "Escucha",
        "autonomía",
        "preferencias"
      ],
      "slug": "necesidades-y-limites"
    }
  ],
  "06": [
    {
      "title": "La primera cita",
      "topics": [
        "Invitación",
        "planificación",
        "comodidad"
      ],
      "slug": "la-primera-cita"
    },
    {
      "title": "Romanticismo cotidiano",
      "topics": [
        "Detalles",
        "atención",
        "afecto"
      ],
      "slug": "romanticismo-cotidiano"
    },
    {
      "title": "De la cita a la conexión",
      "topics": [
        "Interés mutuo",
        "expectativas",
        "comunicación"
      ],
      "slug": "de-la-cita-a-la-conexion"
    },
    {
      "title": "Compatibilidad en las citas",
      "topics": [
        "Valores",
        "ritmos",
        "decisiones"
      ],
      "slug": "compatibilidad-en-las-citas"
    }
  ],
  "07": [
    {
      "title": "Deseo y respuesta sexual",
      "topics": [
        "Deseo espontáneo y responsivo",
        "contexto"
      ],
      "slug": "deseo-y-respuesta-sexual"
    },
    {
      "title": "Construir intimidad",
      "topics": [
        "Confianza",
        "cercanía",
        "vulnerabilidad"
      ],
      "slug": "construir-intimidad"
    },
    {
      "title": "Consentimiento y comunicación íntima",
      "topics": [
        "Acuerdos",
        "límites",
        "cambios de opinión"
      ],
      "slug": "consentimiento-y-comunicacion-intima"
    },
    {
      "title": "Salud y seguridad sexual",
      "topics": [
        "Protección",
        "pruebas de ITS",
        "anticoncepción"
      ],
      "slug": "salud-y-seguridad-sexual"
    }
  ],
  "08": [
    {
      "title": "Comprender el placer",
      "topics": [
        "Sensibilidad y preferencias"
      ],
      "slug": "curso-1a507d6a8781"
    },
    {
      "title": "Contacto físico y sensibilidad",
      "topics": [
        "Percepción sensorial",
        "comodidad",
        "límites"
      ],
      "slug": "contacto-fisico-y-sensibilidad"
    },
    {
      "title": "Comunicación durante la intimidad",
      "topics": [
        "Retroalimentación",
        "preferencias",
        "consentimiento"
      ],
      "slug": "comunicacion-durante-la-intimidad"
    },
    {
      "title": "Masaje y bienestar",
      "topics": [
        "Relajación",
        "cuidado",
        "acuerdos"
      ],
      "slug": "masaje-y-bienestar"
    }
  ],
  "09": [
    {
      "title": "Anatomía femenina",
      "topics": [
        "Vulva",
        "clítoris",
        "vagina",
        "variabilidad anatómica"
      ],
      "slug": "anatomia-femenina"
    },
    {
      "title": "Respuesta sexual femenina",
      "topics": [
        "Excitación",
        "lubricación",
        "orgasmo"
      ],
      "slug": "respuesta-sexual-femenina"
    },
    {
      "title": "Autoexploración y masturbación femenina",
      "topics": [
        "Educación sexual",
        "diversidad de preferencias"
      ],
      "slug": "autoexploracion-y-masturbacion-femenina"
    },
    {
      "title": "Salud sexual femenina",
      "topics": [
        "Dolor",
        "ciclo",
        "bienestar",
        "consulta profesional"
      ],
      "slug": "salud-sexual-femenina"
    }
  ],
  "10": [
    {
      "title": "Fundamentos del sexo oral",
      "topics": [
        "Anatomía",
        "consentimiento",
        "preferencias"
      ],
      "slug": "fundamentos-del-sexo-oral"
    },
    {
      "title": "Comunicación y comodidad",
      "topics": [
        "Acuerdos",
        "retroalimentación",
        "límites"
      ],
      "slug": "comunicacion-y-comodidad"
    },
    {
      "title": "Higiene y prevención de ITS",
      "topics": [
        "Barreras",
        "cuidados",
        "salud sexual"
      ],
      "slug": "higiene-y-prevencion-de-its"
    }
  ],
  "11": [
    {
      "title": "Fundamentos de las posiciones sexuales",
      "topics": [
        "Comodidad",
        "movilidad",
        "comunicación"
      ],
      "slug": "fundamentos-de-las-posiciones-sexuales"
    },
    {
      "title": "Adaptaciones y variaciones",
      "topics": [
        "Ergonomía",
        "necesidades individuales"
      ],
      "slug": "adaptaciones-y-variaciones"
    },
    {
      "title": "Intimidad y movimiento",
      "topics": [
        "Coordinación",
        "pausas",
        "bienestar"
      ],
      "slug": "intimidad-y-movimiento"
    }
  ],
  "12": [
    {
      "title": "Control eyaculatorio",
      "topics": [
        "Respuesta sexual",
        "opciones de tratamiento",
        "expectativas"
      ],
      "slug": "control-eyaculatorio"
    },
    {
      "title": "Ansiedad de rendimiento",
      "topics": [
        "Atención",
        "presión",
        "comunicación"
      ],
      "slug": "ansiedad-de-rendimiento"
    },
    {
      "title": "Erección y salud masculina",
      "topics": [
        "Fisiología",
        "hábitos",
        "evaluación clínica"
      ],
      "slug": "ereccion-y-salud-masculina"
    },
    {
      "title": "Suelo pélvico y bienestar",
      "topics": [
        "Anatomía",
        "coordinación",
        "orientación profesional"
      ],
      "slug": "suelo-pelvico-y-bienestar"
    },
    {
      "title": "Hábitos sexuales conscientes",
      "topics": [
        "Pornografía",
        "compulsividad",
        "autocuidado"
      ],
      "slug": "habitos-sexuales-conscientes"
    }
  ],
  "13": [
    {
      "title": "Compatibilidad y elección mutua",
      "topics": [
        "Valores",
        "expectativas",
        "proyectos"
      ],
      "slug": "compatibilidad-y-eleccion-mutua"
    },
    {
      "title": "Apego y seguridad emocional",
      "topics": [
        "Autonomía",
        "confianza",
        "vínculos"
      ],
      "slug": "apego-y-seguridad-emocional"
    },
    {
      "title": "Conflictos y reparación",
      "topics": [
        "Escucha",
        "acuerdos",
        "responsabilidad"
      ],
      "slug": "conflictos-y-reparacion"
    },
    {
      "title": "Relaciones a largo plazo",
      "topics": [
        "Deseo",
        "intimidad",
        "cambios vitales"
      ],
      "slug": "relaciones-a-largo-plazo"
    },
    {
      "title": "Cerrar ciclos",
      "topics": [
        "Separaciones",
        "duelo",
        "límites"
      ],
      "slug": "cerrar-ciclos"
    }
  ]
};
const stageOf = id => STAGES.find(s => s.id === id);
const svgIcon = (d, s = 20) => `<svg class="ico" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
const topicRoute = p => { const m = /^tema\/(\d{2})\/([a-z0-9-]+)$/.exec(p); if (!m) return null; const topic=(STUDY_PLAN[m[1]]||[]).find(t=>t.slug===m[2]); return topic?{id:m[1],topic}:null; };
const isPage = p => !!topicRoute(p) || p === 'Inicio' || p === 'Progreso' || p === 'Camino' || STAGES.some(s=>'s'+s.id===p);

const inStage = id => courses.filter(c => c.category === id);
function stats(cs) { let t = 0, d = 0; cs.forEach(c => lessons.forEach(l => { if (l.course_id === c.id) { t++; if (lprog[l.id]?.done) d++ } })); return { t, d, p: t ? d / t * 100 : 0 } }
const bar = (p, cls = '') => `<div class="bar ${cls}"><i style="width:${p}%"></i></div>`;
const recentRows = () => Object.values(lprog).filter(r => lessons.some(l => l.id === r.lesson_id)).sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at)));

function navHtml(active) {
 const topic=topicRoute(active); if(topic) active="s"+topic.id;
 const b = (p, ic, t, x = '') => `<button data-page="${p}" class="${p === active ? 'active' : ''}">${ic}<span>${t}</span>${x}</button>`;
 return b('Inicio', '<i class="gl">⌂</i>', 'Inicio') + '<p class="navlabel">El camino</p>'
  + STAGES.map(s => { const st = stats(inStage(s.id)); return b('s' + s.id, svgIcon(s.icon), `<em>${s.id}</em>${esc(s.title)}`, `<u style="--p:${st.p}%" title="${st.t?Math.round(st.p)+'%':'Sin cursos'}"></u>`) }).join('')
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
function stageArt(s) {return `<img class="stage-art" src="assets/stages/${s.id}.svg" alt="" width="240" height="160">`;}
function stageCard(s) {
 const cs=inStage(s.id), st=stats(cs);
 return `<button class="path-card" data-page="s${s.id}"><span class="path-visual">${stageArt(s)}<span class="path-no">${s.id}</span></span><span class="path-copy"><strong>${esc(s.title)}</strong><span class="path-meta">${cs.length ? cs.length+' '+(cs.length===1?'curso disponible':'cursos disponibles') : 'Temario previsto'}<span aria-hidden="true">→</span></span>${st.t?bar(st.p):''}</span></button>`;
}
function homeHtml() {
 const rec = [...new Set(recentRows().map(x => lessons.find(l => l.id === x.lesson_id).course_id))].map(id => courses.find(c => c.id === id)).filter(Boolean).slice(0, 4);
 return `<section class="section home-recent"><h2>Cursos iniciados</h2>${rec.length ? `<div class="grid big">${courseCards('', rec)}</div>` : `<div class="empty home-empty"><p>Todavía no has iniciado ningún curso.</p><button class="secondary" data-page="Camino">Explorar el camino →</button></div>`}</section>`;
}
function normalizeTitle(t){return String(t||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim()}
function matchesTopic(c,t){return c.slug===t.slug || normalizeTitle(c.title)===normalizeTitle(t.title)}
function stageHtml(id) {
 const s=stageOf(id); if(!s)return '<div class="empty">Etapa no encontrada.</div>';
 const cs=inStage(id), plan=STUDY_PLAN[id]||[], extra=cs.filter(c=>!plan.some(t=>matchesTopic(c,t)));
 const cards=plan.map((t,i)=>{const c=cs.find(c=>matchesTopic(c,t));return `<button class="topic-card" ${c?`data-course="${esc(c.id)}"`:`data-page="tema/${id}/${esc(t.slug)}"`}><span class="topic-number">${String(i+1).padStart(2,'0')}</span><span class="topic-copy"><strong>${esc(t.title)}</strong><small>${c?'Disponible':'Por incorporar'}</small>${c&&stats([c]).t?bar(stats([c]).p):''}</span><span class="topic-arrow" aria-hidden="true">→</span></button>`}).join('');
 return `<button class="stage-back" data-page="Camino">← El camino</button><section class="stagehead compact-stage"><h1>${esc(s.title)}</h1><p>${esc(s.desc)}</p></section><div class="topic-grid">${cards}</div>${extra.length?`<section class="section"><h2>Más cursos</h2><div class="grid big">${courseCards('',extra)}</div></section>`:''}`;
}
function topicHtml(r){const s=stageOf(r.id),t=r.topic,c=inStage(r.id).find(c=>matchesTopic(c,t));return `<button class="stage-back" data-page="s${r.id}">← ${esc(s.title)}</button><section class="stagehead compact-stage"><h1>${esc(t.title)}</h1></section>${c?`<div class="grid big">${courseCards('',[c])}</div>`:`<section class="topic-outline"><h2>Temas a estudiar</h2><ul>${t.topics.map(x=>`<li>${esc(x)}</li>`).join('')}</ul></section><section class="topic-empty"><p>Contenido pendiente de incorporar.</p><small>Texto · Imágenes · Audio · Video</small></section>`}`;}
function progressHtml() {
 const all = stats(courses), rows = STAGES.map(s => ({ s, st: stats(inStage(s.id)) })).filter(x => x.st.t);
 return `<section class="stagehead"><span class="eyebrow">RECURSOS PERSONALES</span><h1>Mi progreso</h1>${all.t ? `${bar(all.p, 'wide')}<p class="detail">${all.d} de ${all.t} lecciones completadas</p>` : '<p>Aún no hay lecciones disponibles.</p>'}</section>`
  + (rows.length ? `<section class="section">${rows.map(({ s, st }) => `<button class="item prow" data-page="s${s.id}">${svgIcon(s.icon)}<div class="info"><strong>${esc(s.title)}</strong>${bar(st.p)}</div><span class="detail">${st.d}/${st.t}</span></button>`).join('')}</section>` : '');
}
function pageView(p) { const r=topicRoute(p); if(r)return topicHtml(r); return p === 'Inicio' ? homeHtml() : p === 'Progreso' ? progressHtml() : p === 'Camino' ? pathHtml() : stageHtml(p.slice(1)) }
function pathHtml(){return `<section class="stagehead path-head"><h1>El camino</h1><p>Explora el recorrido a tu ritmo.</p></section><div class="path-gallery">${STAGES.map(stageCard).join('')}</div>`}
function mobileNav(active){const entries=[['Inicio','M3 10l9-7 9 7v10h-6v-6H9v6H3z','Inicio'],['Camino','M4 6h16M4 12h16M4 18h16','Camino'],['Biblioteca','M4 4h5v16H4zM12 4h5v16h-5zM19 5l2 14','Biblioteca'],['Progreso','M4 20V13M10 20V8M16 20V4M22 20H2','Progreso']];return entries.map(([id,ic,label])=>{const on=active===id||(id==='Camino'&&(/^s\d{2}$/.test(active)||!!topicRoute(active)));return `<button data-page="${id}" class="${on?'active':''}" ${on?'aria-current="page"':''}>${svgIcon(ic,23)}<span>${label}</span></button>`}).join('')}
syncRoute();
