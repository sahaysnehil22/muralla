/* Loads the measuring script only after the visitor says yes. Both answers weigh the same and are kept in this browser. */
(() => {
  const src = document.currentScript.dataset.src, en = document.documentElement.lang === 'en'; let a = null;
  try { a = localStorage.getItem('muralla-medicion'); } catch { /* storage blocked: ask each time */ }
  const load = () => { const s = document.createElement('script'); s.src = src; s.defer = true; document.head.append(s); };
  if (a === 'si') return load(); if (a === 'no') return;
  const b = document.createElement('div'); b.setAttribute('role', 'region'); b.setAttribute('aria-label', en ? 'Visit measurement' : 'Medición de visitas'); b.className = 'ask';
  const p = document.createElement('p'); p.textContent = en ? 'May we count your visit to improve the site?' : '¿Podemos contar su visita para mejorar el sitio?'; b.append(p);
  for (const [v, t] of [['si', en ? 'Yes' : 'Sí'], ['no', 'No']]) { const k = document.createElement('button'); k.type = 'button'; k.textContent = t; k.onclick = () => { try { localStorage.setItem('muralla-medicion', v); } catch { /* not kept */ } b.remove(); if (v === 'si') load(); }; b.append(k); }
  document.body.append(b);
})();
