/* reparaciones */
Muralla.page(({ LANG, DEMO, L, FLAWS, EN, bilingual }) => {
class Component extends bilingual {
  constructor(p) { super(p); this.state = { q: '', lv: 'Todas' }; this.find = (e) => this.setState({ q: e.target.value }); }
  renderVals() {
    const { q, lv } = this.state, F = DEMO.get().fixed, plain = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(), left = FLAWS.length - F.length, say = (s) => (LANG.get() === 'en' && EN[s]) || s;
    const rows = FLAWS.map(([title, sys, lvl, d, how], i) => ({ i, title, sys, lvl, how, done: F.includes(i), d })).filter((r) => (lv === 'Todas' || r.lvl === lv) && [r.title, r.sys, say(r.title), say(r.sys)].some((s) => plain(s).includes(plain(q.trim()))));
    rows.sort((a, b) => a.done - b.done || a.i - b.i);
    const high = FLAWS.filter((f, i) => f[2] === 'Alta' && !F.includes(i)).length;
    return { ...this.lang(), q, find: this.find, head: left ? L(left + (left === 1 ? ' reparación pendiente' : ' reparaciones pendientes'), left + (left === 1 ? ' repair pending' : ' repairs pending')) : L('Todo reparado', 'Everything repaired'),
      sub: high ? L(`Empiece por las de gravedad alta: ${high === 1 ? 'queda una' : 'quedan ' + high}.`, `Start with high severity: ${high} left.`) : L('No quedan fallas de gravedad alta.', 'No high-severity flaws left.'),
      count: L(`${F.length} de ${FLAWS.length}`, `${F.length} of ${FLAWS.length}`), pct: (F.length / FLAWS.length) * 100 + '%', none: !rows.length,
      levels: ['Todas', 'Alta', 'Media', 'Baja'].map((k) => ({ k, on: k === lv, bg: k === lv ? '#3d5aff' : '#1a2038', go: () => this.setState({ lv: k }) })),
      rows: rows.map((r) => ({ title: r.title, sys: r.sys, lvl: r.lvl, how: r.how, age: r.done ? L('reparada', 'repaired') : L(`hace ${r.d} días`, `${r.d} days ago`), fade: r.done ? 0.62 : 1, line: r.done ? 'line-through' : 'none', bar: r.done ? '#39426b' : { Alta: '#ff5a36', Media: '#8ea1ff', Baja: '#5b658c' }[r.lvl], act: r.done ? L('Deshacer', 'Undo') : L('Marcar reparada', 'Mark repaired'), go: () => DEMO.set({ fixed: r.done ? F.filter((x) => x !== r.i) : [...F, r.i] }) })) };
  }
}
return Component;
});
