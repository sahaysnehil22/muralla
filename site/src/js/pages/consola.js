/* consola */
Muralla.page(({ LANG, DEMO, L, FLAWS, EN, bilingual }) => {
class Component extends bilingual {
  constructor(p) { super(p); this.state = { step: 0 };
    this.run = () => { clearInterval(this.t); if (this.state.step) return this.setState({ step: 0 }); this.setState({ step: 1 }); this.t = setInterval(() => { const n = this.state.step + 1; this.setState({ step: n }); if (n >= 6) clearInterval(this.t); }, 1700); }; }
  componentWillUnmount() { super.componentWillUnmount(); clearInterval(this.t); }
  renderVals() {
    const FX = DEMO.get().fixed, W = FLAWS.map((f, i) => [f, i]).filter(([, i]) => !FX.includes(i)), left = W.length;
    const n = this.state.step, C = '#ff5a36', B = '#6f88ff', G = '#5b658c', hot = n === 3 || n === 4;
    const all = [['18:42', 'Proveedores', '14 contraseñas fallidas', C], ['18:42', 'Proveedores', 'Ingreso tras los intentos fallidos', C], ['18:43', 'Créditos', '1.240 registros descargados', C], null, ['18:43', 'Créditos', 'Cuenta suspendida', B]];
    const calm = [['18:40', 'Copias', 'Restauración de prueba completa', G], ['18:31', 'Firewall', '37 conexiones rechazadas', B], ['18:22', 'VPN', 'Ingreso de m.torres', G], ['18:00', 'Banca web', 'Escaneo terminado', G], ['17:52', 'Directorio', 'Segundo factor para 3 personas', G]];
    const rows = [...all.slice(0, n).filter(Boolean).reverse(), ...calm].slice(0, n >= 3 ? 4 : 6).map(([time, where, what, color]) => ({ time, where, what, color }));
    const v = [22, 14, 9, 6, 5, 4, 4, 5, 8, 14, 30, 58, 74, 82, 78, 70, 52, 60, 76, 80, 72, 66, 50, 38], f = [2, 0, 0, 3, 0, 0, 0, 0, 2, 0, 3, 4, 3, 2, 5, 3, 0, 3, 4, 2, 3, 2, 4, n ? 54 : 3];
    return { ...this.lang(), todo: W.slice(0, 2).map(([f]) => ({ k: f[0], s: f[1], d: L(`${f[3]} días`, `${f[3]} days`) })), run: this.run, rows, hot, held: n >= 5, breach: hot ? '14' : '', heldId: n >= 5 ? '14' : '', tilt: 1, ground: hot || n === 2 ? '#1d0d12' : '#10142a', fore: hot || n === 2 ? '#ffffff' : '#f1f3fa',
      bars: v.map((x, i) => ({ ok: x + 'px', bad: f[i] + 'px', fill: i === 23 ? '#6f88ff' : '#33417f' })),
      head: hot ? 'Créditos está bajo ataque' : n >= 5 ? 'Cuenta suspendida (simulación)' : n ? 'Intentos inusuales en Proveedores' : 'Todo en calma',
      sub: hot ? 'Una cuenta de proveedor descarga datos de clientes.' : n >= 5 ? 'La cuenta quedó suspendida. El incidente sigue abierto.' : n ? 'La misma cuenta falló 14 veces en 40 segundos.' : L(`${24 + DEMO.get().systems.length} sistemas vigilados. ${left ? (left === 1 ? 'Una reparación pendiente.' : left + ' reparaciones pendientes.') : 'Todo reparado.'}`, `${24 + DEMO.get().systems.length} systems watched. ${left ? left + (left === 1 ? ' repair pending.' : ' repairs pending.') : 'Everything repaired.'}`),
      action: n === 0 ? 'Simular un ataque' : n < 6 ? 'Simulación en curso' : 'Empezar de nuevo' };
  }
}
return Component;
});
