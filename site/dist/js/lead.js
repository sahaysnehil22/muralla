/* The contact form. Without a server it opens a ready message that the visitor reviews and sends. */
document.addEventListener('submit', async (e) => {
  const f = e.target.closest('[data-lead]'); if (!f) return; e.preventDefault();
  const en = document.documentElement.lang === 'en', d = Object.fromEntries(new FormData(f)), said = f.querySelector('[data-said]');
  if (d.web) return;
  const text = en ? `Hello. I'm ${d.nombre}. I'd like a Muralla demo.\nSector: ${d.rubro}\nSize: ${d.tamano}\nContact: ${d.contacto}` : `Hola. Soy ${d.nombre}. Quiero una demostración de Muralla.\nRubro: ${d.rubro}\nTamaño: ${d.tamano}\nContacto: ${d.contacto}`;
  if (f.dataset.to === 'server') {
    let ok = false; try { ok = (await fetch('/contacto', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...d, idioma: en ? 'en' : 'es' }) })).ok; } catch { /* shown below */ }
    if (ok) f.reset(); said.textContent = ok ? (en ? 'Received. We will write to you.' : 'Recibido. Le vamos a escribir.') : (en ? 'It could not be sent. Please write to us directly.' : 'No se pudo enviar. Escríbanos directo, por favor.'); return;
  }
  const to = f.dataset.to === 'whatsapp' ? `https://wa.me/${f.dataset.phone}?text=${encodeURIComponent(text)}` : `mailto:${f.dataset.email}?subject=${encodeURIComponent(en ? 'Muralla demo' : 'Demostración de Muralla')}&body=${encodeURIComponent(text)}`;
  said.textContent = en ? 'Your message is ready. Review it and send it.' : 'Su mensaje está listo. Revíselo y envíelo.';
  window.open(to, f.dataset.to === 'whatsapp' ? '_blank' : '_self', 'noopener');
});
