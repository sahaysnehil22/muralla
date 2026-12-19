/* index */
Muralla.page(({ LANG, DEMO, L, FLAWS, EN, bilingual }) => {
class Component extends bilingual {
  constructor(p) { super(p); this.state = { on: false, v: 0, s: 1, f: 0 }; this.days = Array.from({ length: 247 }, (_, i) => ({ bg: i === 0 ? 'linear-gradient(90deg, #ff5a36 2px, #2f4dff 2px)' : i < 14 ? '#2f4dff' : '#c3cbe6' })); }
  componentDidMount() { super.componentDidMount(); this.mq = matchMedia('(prefers-reduced-motion: reduce)'); this.t = setInterval(() => { if (!this.mq.matches) this.setState({ on: !this.state.on }); }, 5200); }
  componentWillUnmount() { super.componentWillUnmount(); clearInterval(this.t); }
  renderVals() {
    const { v, s, f } = this.state;
    const V = [['Fallas sin parchar', 31, 'Por primera vez en 19 años del estudio, una falla sin corregir abre más brechas que una contraseña robada.'], ['Con un tercero involucrado', 48, 'Casi la mitad de las brechas pasa por un proveedor. Verizon calcula un alza de 60% en un año.'], ['Sin programa malicioso', 82, 'De las detecciones de CrowdStrike en 2025, estas no usaron un programa malicioso. El antivirus no tenía qué revisar.']];
    const T = [['Detecta', 'Catorce intentos fallidos y un ingreso dejan de ser quince avisos sueltos.', '18:42:07  14 contraseñas fallidas  proveedor.externo'], ['Señala', 'El sistema atacado sale del mapa. Nadie tiene que buscarlo en una tabla.', '18:43:20  1.240 registros salen de Créditos'], ['Responde', 'Avisa a una persona, propone suspender la cuenta y prepara el borrador del reporte.', '18:43:20  aviso enviado  incidente 1 abierto']];
    const F = [['¿Mis datos salen de la entidad?', 'No. Muralla se instala en sus propios servidores y el mapa se abre desde su red.'], ['¿Reemplaza a mi equipo?', 'No. Le quita la parte de unir avisos y redactar cronologías, para que decida con calma.'], ['¿Con qué funciona?', 'Recibe alertas de Wazuh y resultados de Nuclei, dos proyectos de código abierto. Otros sistemas pueden enviar eventos por una API.'], ['¿Puede suspender cuentas solo?', 'Solo si conectamos su sistema de accesos. Sin esa conexión se lo dice en pantalla y la decisión queda en sus manos.'], ['¿Vigilan de madrugada?', 'El software detecta y avisa a cualquier hora. Que una persona de guardia responda de noche depende de lo que se acuerde en el contrato.'], ['¿Bloquea los ataques?', 'No por sí misma. Muralla detecta, avisa y reúne la evidencia. Puede pedir que se suspenda una cuenta si conectamos su sistema de accesos y usted lo autoriza. No reemplaza al firewall ni al antivirus.'], ['¿Con esto cumplo la Ley 29733?', 'Ayuda a reunir registros, evidencia y borradores. Decidir si un caso se notifica y cumplir la ley le toca a la entidad, con su abogado u oficial de datos.']];
    return { ...this.lang(), breach: this.state.on ? '14' : '', heroCap: this.state.on ? 'Simulación: alguien descarga datos de Créditos. El bloque sube en coral y Muralla avisa a su equipo.' : 'Simulación: así se ven 24 sistemas. Cada destello es un intento detectado que Muralla registra y, si hace falta, convierte en aviso.', days: this.days, vec: { n: V[v][1], t: V[v][2] },
      vecs: V.map(([k, n], i) => ({ k, n, w: n + '%', bg: i === v ? '#ffffff' : 'transparent', fg: i === v ? '#07080e' : '#ffffff', tr: i === v ? '#dfe4f5' : 'rgba(255,255,255,.22)', bar: i === v ? '#ff5a36' : '#ffffff', go: () => this.setState({ v: i }) })),
      steps: T.map(([k, t], i) => ({ k, t, bg: i === s ? '#2f4dff' : '#dfe3f0', fg: i === s ? '#ffffff' : '#07080e', go: () => this.setState({ s: i }) })), log: T[s][2], sBreach: s === 1 ? '14' : '', sHeld: s === 2 ? '14' : '',
      faqs: F.map(([q, a], i) => ({ q, a, on: i === f, rot: i === f ? 'rotate(45deg)' : 'none', go: () => this.setState({ f: i === f ? -1 : i }) })) };
  }
}
return Component;
});
