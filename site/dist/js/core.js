/* Shared by every page: language, demo state and the bilingual base class. */
(() => {
/* Each language has its own address, so the page itself says which one it is. */
const LANG = { get: () => (document.documentElement.lang === 'en' ? 'en' : 'es'), on: () => () => {} };
/* Demo state: shared by the console boards and kept in this browser only. */
const DEMO = { get() { if (window.__murallaDemo) return window.__murallaDemo; let v = {}; try { v = JSON.parse(localStorage.getItem('muralla-demo') || '{}') || {}; } catch { /* storage blocked */ } return (window.__murallaDemo = { fixed: [], two: false, auto: true, systems: [], people: [], ...v }); },
  set(p) { window.__murallaDemo = { ...DEMO.get(), ...p }; try { localStorage.setItem('muralla-demo', JSON.stringify(window.__murallaDemo)); } catch { /* storage blocked */ } window.dispatchEvent(new Event('muralla-demo')); },
  reset() { window.__murallaDemo = null; try { localStorage.removeItem('muralla-demo'); } catch { /* storage blocked */ } window.dispatchEvent(new Event('muralla-demo')); },
  on(f) { const g = () => f(), s = (e) => { if (e.key === 'muralla-demo') { window.__murallaDemo = null; f(); } }; addEventListener('muralla-demo', g); addEventListener('storage', s); return () => { removeEventListener('muralla-demo', g); removeEventListener('storage', s); }; } };
const L = (es, en) => (LANG.get() === 'en' ? en : es);
const FLAWS = [
  ['Cuentas sin segundo factor', 'Proveedores', 'Alta', 12, 'Active el segundo factor en cada cuenta externa y cierre las que no tengan dueño interno.'],
  ['Clave de fábrica sin cambiar', 'Cámaras', 'Alta', 6, 'Cambie la clave de cada cámara y sepárelas de la red de la entidad.'],
  ['Contraseña compartida en ventanilla', 'Agencia Norte', 'Media', 9, 'Cree una cuenta por persona y retire la compartida.'],
  ['El certificado vence en 12 días', 'Banca web', 'Media', 3, 'Renueve el certificado y deje activa la renovación automática.'],
  ['La intranet revela la versión del servidor', 'Intranet', 'Baja', 20, 'Oculte la versión en la configuración del servidor web.'],
];
/* Walks the finished page and swaps Spanish for English using the page's EN dictionary. */
const EN = window.MURALLA_EN || {};
const bilingual = class Bilingual extends Muralla.View {
  constructor(p) { super(p); this.setRoot = (el) => { this.root = el; }; }
  lang() { return { setRoot: this.setRoot }; }
  componentDidMount() { this.off = LANG.on(() => this.forceUpdate ? this.forceUpdate() : this.setState({})); this.off2 = DEMO.on(() => this.forceUpdate ? this.forceUpdate() : this.setState({})); this.speak(); }
  componentDidUpdate() { this.speak(); }
  componentWillUnmount() { this.off && this.off(); this.off2 && this.off2(); }
  speak() {
    if (!this.root) return; const en = LANG.get() === 'en'; this.said ??= new WeakMap();
    const word = (s) => { const k = s.trim(); if (!k) return s; let v = Object.hasOwn(EN, k) ? EN[k] : /^\d{1,3}(\.\d{3})+$/.test(k) ? k.replaceAll('.', ',') : k.replace(/^Faltan (\d+) pasos$/, '$1 steps left'); return s.replace(k, () => v); };
    const swap = (o, key, get, put) => { let m = this.said.get(o); if (!m) this.said.set(o, (m = {})); const now = get(), was = m[key]; const src = was && now === was.out ? was.src : now; const out = en ? word(src) : src; if (out !== now) put(out); m[key] = { src, out }; };
    const w = document.createTreeWalker(this.root, 5);
    for (let n = w.currentNode; n; n = w.nextNode()) {
      if (n.nodeType === 3) { if (!/^(STYLE|SCRIPT)$/.test(n.parentNode.nodeName)) swap(n, 't', () => n.nodeValue, (v) => { n.nodeValue = v; }); }
      else for (const a of ['aria-label', 'title', 'placeholder', 'alt']) if (n.hasAttribute(a)) swap(n, a, () => n.getAttribute(a), (v) => n.setAttribute(a, v));
    }
  }
};
Object.assign(window.Muralla, { LANG, DEMO, L, FLAWS, EN, bilingual });
})();
