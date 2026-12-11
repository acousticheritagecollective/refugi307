// English / Catalan interface. The in-world signs already carry both names, so they are not translated.
export const STRINGS = {
  en: {
    doc_title: 'Refugi 307 — Aural experience · The Acoustic Heritage Collective',
    tag: 'Aural experience walking through the <em>original acoustics</em> of the Refugi 307',
    loading: 'Loading…', enter: 'Enter the shelter', opening: 'Opening the doors…', resume: 'Resume',
    preparing: 'Preparing', ready: 'Ready', placing: 'Placing the plan…', failed: 'Could not load the shelter: ',
    'Loading survey model…': 'Loading survey model…', 'Building galleries…': 'Building galleries…',
    'Texturing brick and rock…': 'Texturing brick and rock…', 'Hanging the lamps…': 'Hanging the lamps…',
    credits: 'Credits', c_ir: 'Impulse Response Recording', c_ir_who: 'Emilio Marx and Mathias Klenner (2021)',
    c_3d: '3D modeling', c_web: 'Website Production', c_voice: 'Voice script',
    disclaimer: 'This is an unofficial Refugi 307 site. It is a non-commercial platform, for educational and personal use only.',
    muhba: 'https://www.barcelona.cat/museuhistoria/en/heritages/museum-spaces/refugi-307',
    plan: 'Plan', listen: 'Listen', mute: 'Mute', space: '(Space bar)',
    hint_kbd: 'WASD · mouse · Shift to hurry · Esc for info',
    hint_touch: 'Left thumb to walk · right thumb to look',
  },
  ca: {
    doc_title: 'Refugi 307 — Experiència auditiva · The Acoustic Heritage Collective',
    tag: 'Experiència auditiva per l’<em>acústica original</em> del Refugi 307',
    loading: 'Carregant…', enter: 'Entra al refugi', opening: 'Obrint les portes…', resume: 'Continua',
    preparing: 'Preparant', ready: 'A punt', placing: 'Situant el plànol…', failed: 'No s’ha pogut carregar el refugi: ',
    'Loading survey model…': 'Carregant el model 3D…', 'Building galleries…': 'Construint les galeries…',
    'Texturing brick and rock…': 'Texturant el maó i la roca…', 'Hanging the lamps…': 'Penjant els llums…',
    credits: 'Crèdits', c_ir: 'Enregistrament de la resposta impulsional', c_ir_who: 'Emilio Marx i Mathias Klenner (2021)',
    c_3d: 'Modelatge 3D', c_web: 'Producció del web', c_voice: 'Guió de la veu',
    disclaimer: 'Aquest és un web no oficial del Refugi 307. És una plataforma sense finalitat comercial, només per a ús educatiu i personal.',
    muhba: 'https://www.barcelona.cat/museuhistoria/ca/patrimonis/els-espais-del-museu/refugi-307',
    plan: 'Plànol', listen: 'Escolta', mute: 'Silencia', space: '(barra espaiadora)',
    hint_kbd: 'WASD · ratolí · Maj per anar més de pressa · Esc per a info',
    hint_touch: 'Polze esquerre per caminar · polze dret per mirar',
  },
};

export function initialLang() {
  try {
    const q = new URLSearchParams(location.search).get('lang');
    if (q && STRINGS[q]) return q;
    const s = localStorage.getItem('r307-lang');
    if (s && STRINGS[s]) return s;
  } catch (e) { /* storage may be unavailable */ }
  return (navigator.language || '').toLowerCase().startsWith('ca') ? 'ca' : 'en';
}

export function applyLang(lang) {
  const T = STRINGS[lang];
  document.documentElement.lang = lang;
  document.title = T.doc_title;
  document.querySelectorAll('[data-i18n]').forEach((el) => { const k = el.dataset.i18n; if (T[k]) el.textContent = T[k]; });
  document.querySelectorAll('[data-i18n-html]').forEach((el) => { const k = el.dataset.i18nHtml; if (T[k]) el.innerHTML = T[k]; });
  document.querySelectorAll('.lang button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.lang === lang)));
  const m = document.getElementById('muhba-link'); if (m) m.href = T.muhba;
  try { localStorage.setItem('r307-lang', lang); } catch (e) { /* ignore */ }
}
