/* incidente */
Muralla.page(({ LANG, DEMO, L, FLAWS, EN, bilingual }) => {
class Component extends bilingual {
  constructor(p) { super(p); this.state = { done: [0, 1], shut: false, copied: 0 }; this.shut = () => this.setState({ shut: !this.state.shut });
    this.copy = async () => { const text = L('BORRADOR DE REPORTE DE INCIDENTE\nEntidad: Caja Valle Claro (ficticia)\nNúmero: 1\nHecho: descarga no autorizada con la cuenta de un proveedor\nDatos: 1.240 registros de clientes del sistema de Créditos\nContención: cuenta suspendida a las 18:43:24\n\nSIMULACRO. NO ES UN INCIDENTE REAL.', 'DRAFT INCIDENT REPORT\nInstitution: Caja Valle Claro (fictional)\nNumber: 1\nEvent: unauthorized download using a supplier’s account\nData: 1,240 customer records from the Loans system\nContainment: account suspended at 18:43:24\n\nDRILL. NOT A REAL INCIDENT.'); let ok = false;
      try { await navigator.clipboard.writeText(text); ok = true; } catch { const a = document.createElement('textarea'); a.value = text; a.style.cssText = 'position:fixed;opacity:0'; document.body.append(a); a.select(); try { ok = document.execCommand('copy'); } catch { /* not allowed here */ } a.remove(); }
      this.setState({ copied: ok ? 1 : 2 }); clearTimeout(this.tc); this.tc = setTimeout(() => this.setState({ copied: 0 }), 2600); }; }
  renderVals() {
    const d = this.state.done, names = ['Avisar a la SBS', 'Confirmar qué datos salieron', 'Notificar a la autoridad de datos personales', 'Informar a los clientes afectados', 'Activar segundo factor en la cuenta'];
    const n = names.length - d.length, s = this.state; return { ...this.lang(), shut: this.shut, copy: this.copy, shutLabel: s.shut ? L('Reabrir incidente', 'Reopen incident') : L('Cerrar incidente', 'Close incident'), stage: s.shut ? L('Cerrado', 'Closed') : L('Borrador', 'Draft'), leftText: s.shut ? L('Incidente cerrado', 'Incident closed') : n === 0 ? L('Listo para cerrar', 'Ready to close') : n === 1 ? L('Falta 1 paso', '1 step left') : L(`Faltan ${n} pasos`, `${n} steps left`), copyLabel: s.copied === 1 ? L('Copiado', 'Copied') : s.copied === 2 ? L('No se pudo copiar aquí', 'Could not copy here') : L('Copiar reporte', 'Copy report'), left: names.length - d.length, locked: d.length < names.length, fade: d.length < names.length ? 0.4 : 1, tasks: names.map((x, i) => ({ x, on: d.includes(i), color: d.includes(i) ? '#aab1c8' : '#f1f3fa', flip: () => this.setState({ shut: false, done: d.includes(i) ? d.filter((q) => q !== i) : [...d, i] }) })) };
  }
}
return Component;
});
