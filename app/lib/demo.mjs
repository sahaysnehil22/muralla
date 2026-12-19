import { MIN } from './util.mjs';

/* Invented systems, flaws and a day of ordinary sign-ins. Only ever used with DEMO=1. */
export function seedDemo({ store }) {
  const { q, tx, meta } = store;
  tx(() => {
    const A = 'Banca web|Web banking;App móvil|Mobile app;Correo|Email;Contabilidad|Accounting;Proveedores|Suppliers;Servidor central|Core server;Cajeros|ATMs;Agencia Centro|Centre branch;Agencia Norte|North branch;Agencia Sur|South branch;Red interna|Internal network;VPN|VPN;Firewall|Firewall;Base de clientes|Customer data;Créditos|Loans;Pagos|Payments;Copias|Backups;Directorio|Directory;API pagos|Payments API;Portal interno|Staff portal;Cámaras|Cameras;Nómina|Payroll;Intranet|Intranet;Wifi agencias|Branch wifi';
    const id = {}; for (const x of A.split(';')) { const [n, en] = x.split('|'); id[n] = Number(q('INSERT INTO assets(name,en) VALUES(?,?)').run(n, en).lastInsertRowid); }
    const now = Date.now();
    for (const [a, es, en, l, d] of [['Proveedores', 'Cuentas sin segundo factor', 'Accounts without a second factor', 'high', 12], ['Agencia Norte', 'Contraseña compartida en ventanilla', 'Shared password at the counter', 'medium', 9], ['Banca web', 'El certificado vence en 12 días', 'Certificate expires in 12 days', 'medium', 3], ['Intranet', 'Cabecera revela la versión del servidor', 'Header reveals the server version', 'low', 20], ['Cámaras', 'Clave de fábrica sin cambiar', 'Factory password unchanged', 'high', 6]])
      q('INSERT INTO weak(asset,title,en,level,source,found) VALUES(?,?,?,?,?,?)').run(id[a], es, en, l, 'demo', now - d * 864e5);
    meta('scan', now - 2 * 864e5);
    // A day of ordinary sign-ins so the demo map has something to show. Busier in Lima office hours.
    const busy = { 'Banca web': 300, 'App móvil': 170, Correo: 84, Contabilidad: 26, Proveedores: 24, 'Servidor central': 180, Cajeros: 90, 'Agencia Centro': 30, 'Agencia Norte': 28, 'Agencia Sur': 92, 'Red interna': 96, VPN: 186, Firewall: 310, 'Base de clientes': 98, 'Créditos': 104, Pagos: 196, Directorio: 110, 'API pagos': 200, 'Portal interno': 46, Intranet: 30, 'Nómina': 10, 'Wifi agencias': 12, 'Cámaras': 8 };
    const staff = ['r.quispe', 'm.torres', 'a.rojas', 'l.flores', 'c.mamani', 'j.salas', 'p.vega', 'd.huaman'], put = q('INSERT INTO events(ts,asset,source,type,level,actor) VALUES(?,?,?,?,?,?)');
    for (const [a, n] of Object.entries(busy)) for (let k = 0; k < n; k++) {
      const ts = now - (50 + Math.random() * 1385) * MIN, hour = (new Date(ts).getUTCHours() + 19) % 24;
      if (Math.random() < (hour >= 8 && hour < 19 ? 1 : hour > 5 && hour < 22 ? 0.4 : 0.12)) put.run(ts, id[a], 'demo', Math.random() < 0.035 ? 'login_failed' : 'login_ok', 3, staff[Math.floor(Math.random() * staff.length)]);
    }
    for (const [a, t, ago, who] of [['Directorio', 'login_ok', 47, 'r.quispe'], ['Banca web', 'alert', 31, null], ['VPN', 'login_failed', 22, 'm.torres'], ['VPN', 'login_ok', 21, 'm.torres'], ['Copias', 'alert', 8, null]])
      q('INSERT INTO events(ts,asset,source,type,level,actor,text) VALUES(?,?,?,?,?,?,?)').run(now - ago * MIN, id[a], 'demo', t, 3, who, a === 'Copias' ? 'Restauración de prueba completada' : a === 'Banca web' ? 'Escaneo semanal terminado' : null);
    q("UPDATE assets SET crit=3 WHERE name IN('Servidor central','Base de clientes','Créditos','Pagos')").run(); q("UPDATE assets SET personal=1 WHERE name IN('Base de clientes','Créditos')").run();
  });
}
