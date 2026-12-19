// One entry per sector page. Every text is [Spanish, English].
// names: the 24 systems on the map, in order. hot: which one rises in the simulation.
const law = 'https://www.smv.gob.pe/Uploads/DS016_2024_JUS.pdf';
export const SECTORS = [
  {
    slug: 'clinicas', name: ['Clínicas y laboratorios', 'Clinics and laboratories'],
    short: ['Historias clínicas, resultados y recetas: datos sensibles según la ley.', 'Medical records, results and prescriptions: sensitive data under the law.'],
    title: ['Una historia clínica no se cambia como una clave', 'You cannot reset a medical record like a password'],
    lead: ['Cuando se filtra un diagnóstico, no hay forma de recogerlo. Muralla une las señales de sus sistemas y avisa a su equipo cuando alguien saca datos que no debería.', 'Once a diagnosis leaks, there is no taking it back. Muralla joins the signals from your systems and alerts your team when someone takes data they should not.'],
    names: 'Historia clínica|Citas|Correo|Farmacia|Proveedores|Laboratorio|Imágenes|Sede Centro|Sede Norte|Sede Sur|Red interna|VPN|Firewall|Base de pacientes|Resultados|Seguros|Copias|Directorio|Portal web|Admisión|Cámaras|Nómina|Equipos médicos|Wifi de visitas', hot: 13,
    data: [
      [['Historia clínica', 'Medical records'], ['Diagnósticos, recetas y antecedentes. Es dato sensible y su pérdida no se corrige.', 'Diagnoses, prescriptions and history. It is sensitive data and its loss cannot be undone.']],
      [['Resultados de laboratorio', 'Laboratory results'], ['Suelen salir por correo, WhatsApp o un enlace abierto. Cada vía deja una puerta distinta.', 'They often leave by email, WhatsApp or an open link. Each path leaves a different door.']],
      [['Datos del seguro', 'Insurance data'], ['Pólizas, montos y tratamientos: lo que hace falta para una estafa creíble.', 'Policies, amounts and treatments: what it takes to run a believable scam.']],
      [['Equipos médicos en red', 'Networked medical equipment'], ['Muchos no reciben actualizaciones. Conviene saber con quién hablan.', 'Many get no updates. It helps to know what they talk to.']],
    ],
    ask: ['Si mañana circulan los resultados de sus pacientes, ¿quién decide qué se notifica y con qué pruebas?', 'If your patients’ results are circulating tomorrow, who decides what to report, and with what proof?'],
    note: ['Los datos de salud son sensibles. Cuando un incidente los incluye, el reglamento de la Ley 29733 prevé avisar a la autoridad en un máximo de 48 horas. Confirme cada caso con su abogado u oficial de datos.', 'Health data is sensitive. When an incident includes it, the regulations of Law 29733 call for notifying the authority within 48 hours at most. Confirm each case with your lawyer or data officer.'],
    checks: [
      ['Quién puede abrir historias clínicas y quién ya no debería', 'Who can open medical records, and who no longer should'],
      ['Cómo se entregan los resultados y si un enlace se puede adivinar', 'How results are delivered, and whether a link can be guessed'],
      ['Si los equipos médicos comparten red con recepción o con el wifi de visitas', 'Whether medical equipment shares a network with reception or the visitor wifi'],
      ['Si una copia de seguridad se puede restaurar de verdad, con una prueba', 'Whether a backup can really be restored, with a test'],
      ['Qué registros guarda cada sistema y por cuánto tiempo', 'What logs each system keeps, and for how long'],
      ['Quién avisa, a quién y con qué plantilla si hay un incidente', 'Who reports, to whom and with which template if there is an incident'],
    ],
  },
  {
    slug: 'institutos', name: ['Institutos', 'Institutes'],
    short: ['Alumnos, familias, pagos y cuentas que cambian cada ciclo.', 'Students, families, payments and accounts that change every term.'],
    title: ['Cada matrícula guarda a una familia entera', 'Every enrolment holds a whole family'],
    lead: ['Documentos, pagos, notas y el teléfono de los padres. Muralla une las señales de sus sistemas y avisa a su equipo cuando una cuenta empieza a hacer algo raro.', 'ID documents, payments, grades and the parents’ phone numbers. Muralla joins the signals from your systems and alerts your team when an account starts acting strangely.'],
    names: 'Aula virtual|App del alumno|Correo|Biblioteca|Proveedores|Matrícula|Pagos en línea|Sede Centro|Sede Norte|Sede Sur|Red interna|VPN|Firewall|Base de alumnos|Notas|Tesorería|Copias|Directorio|Portal web|Docentes|Cámaras|Nómina|Laboratorios|Wifi del campus', hot: 13,
    data: [
      [['Ficha de matrícula', 'Enrolment file'], ['DNI, dirección, apoderados y, a veces, datos de menores de edad.', 'ID number, address, guardians and, at times, data about minors.']],
      [['Pagos y deudas', 'Payments and debts'], ['Quien sabe cuánto debe un alumno puede escribirle con una factura falsa.', 'Whoever knows what a student owes can send them a fake bill.']],
      [['Notas y certificados', 'Grades and certificates'], ['Un cambio sin registro pone en duda todos los demás.', 'One unrecorded change casts doubt on all the others.']],
      [['Cuentas que nadie cerró', 'Accounts nobody closed'], ['Alumnos egresados y docentes por horas dejan accesos vivos cada ciclo.', 'Former students and hourly teachers leave live access behind every term.']],
    ],
    ask: ['Si alguien descarga la lista completa de alumnos un domingo, ¿cuándo se entera usted?', 'If someone downloads the full student list on a Sunday, when do you find out?'],
    note: ['El reglamento de la Ley 29733 prevé avisar a la autoridad en un máximo de 48 horas cuando el incidente expone muchos datos, afecta a muchas personas o incluye datos sensibles. Confirme cada caso con su abogado u oficial de datos.', 'The regulations of Law 29733 call for notifying the authority within 48 hours at most when the incident exposes a lot of data, affects many people or includes sensitive data. Confirm each case with your lawyer or data officer.'],
    checks: [
      ['Cuántas cuentas de egresados y docentes anteriores siguen activas', 'How many accounts of former students and teachers are still active'],
      ['Quién puede descargar la base de alumnos completa', 'Who can download the full student database'],
      ['Quién puede cambiar una nota y si queda registro', 'Who can change a grade, and whether it leaves a record'],
      ['Si el wifi del campus llega a los sistemas de tesorería', 'Whether the campus wifi reaches the treasury systems'],
      ['Si una copia de seguridad se puede restaurar de verdad, con una prueba', 'Whether a backup can really be restored, with a test'],
      ['Si el correo del instituto se puede suplantar', 'Whether the institute’s email can be spoofed'],
    ],
  },
  {
    slug: 'inmobiliarias', name: ['Inmobiliarias', 'Real estate'],
    short: ['Sueldos, créditos y transferencias grandes acordadas por correo.', 'Salaries, loans and large transfers agreed by email.'],
    title: ['Para vender una casa, usted guarda media vida ajena', 'To sell a home, you keep half of someone’s life'],
    lead: ['Boletas, estados de cuenta, contratos y separaciones pagadas por transferencia. Muralla une las señales de sus sistemas y avisa a su equipo cuando un buzón o una cuenta cambia de conducta.', 'Payslips, bank statements, contracts and deposits paid by transfer. Muralla joins the signals from your systems and alerts your team when a mailbox or an account changes its behaviour.'],
    names: 'Portal de ventas|App de clientes|Correo|Contratos|Proveedores|CRM|Cotizador|Caseta Norte|Caseta Sur|Caseta Centro|Red interna|VPN|Firewall|Expedientes|Cobranzas|Pagos|Copias|Directorio|Notaría|Postventa|Cámaras|Nómina|Obra|Wifi de casetas', hot: 2,
    data: [
      [['Expediente del comprador', 'Buyer’s file'], ['Boletas, estados de cuenta, DNI y datos del cónyuge en una sola carpeta.', 'Payslips, bank statements, ID and the spouse’s data in one folder.']],
      [['Correos con números de cuenta', 'Emails with account numbers'], ['Si alguien entra al buzón de ventas, puede cambiar el número justo antes del pago.', 'If someone gets into the sales mailbox, they can change the number right before the payment.']],
      [['Base de interesados', 'Prospect database'], ['Teléfonos e ingresos declarados que varios corredores pueden descargar.', 'Phone numbers and declared income that several agents can download.']],
      [['Accesos de terceros', 'Third-party access'], ['Corredores, notarías y contratistas entran con cuentas que nadie revisa.', 'Agents, notaries and contractors use accounts nobody reviews.']],
    ],
    ask: ['Si un cliente transfiere su separación a una cuenta falsa, ¿puede mostrar de dónde salió ese correo?', 'If a client sends their deposit to a fake account, can you show where that email came from?'],
    note: ['El reglamento de la Ley 29733 prevé avisar a la autoridad en un máximo de 48 horas cuando el incidente expone muchos datos, afecta a muchas personas o incluye datos sensibles. Confirme cada caso con su abogado u oficial de datos.', 'The regulations of Law 29733 call for notifying the authority within 48 hours at most when the incident exposes a lot of data, affects many people or includes sensitive data. Confirm each case with your lawyer or data officer.'],
    checks: [
      ['Reglas ocultas de reenvío en los buzones de ventas y cobranzas', 'Hidden forwarding rules in the sales and collections mailboxes'],
      ['Segundo factor en cada cuenta que maneja pagos', 'Second factor on every account that handles payments'],
      ['Carpetas de expedientes abiertas a cualquiera con el enlace', 'Buyer folders open to anyone with the link'],
      ['Accesos de corredores que ya no trabajan con usted', 'Access held by agents who no longer work with you'],
      ['Si su correo se puede suplantar', 'Whether your email can be spoofed'],
      ['Qué pasos exige su equipo antes de cambiar un número de cuenta', 'What steps your team requires before changing an account number'],
    ],
  },
  {
    slug: 'cajas', name: ['Cajas y cooperativas', 'Savings banks and cooperatives'],
    short: ['Créditos, agencias y avisos a la SBS que no esperan.', 'Loans, branches and SBS notices that do not wait.'],
    title: ['El ahorro de la gente también son datos', 'People’s savings are also data'],
    lead: ['Agencias, proveedores y banca web producen miles de avisos sueltos. Muralla los une, avisa a su equipo y guarda la cronología que después le van a pedir.', 'Branches, suppliers and online banking produce thousands of loose alerts. Muralla joins them, alerts your team and keeps the timeline you will be asked for later.'],
    names: '', hot: 14,
    data: [
      [['Base de créditos', 'Loan database'], ['Ingresos, deudas, avales y domicilios de socios y clientes.', 'Income, debts, guarantors and home addresses of members and clients.']],
      [['Cuentas de ventanilla', 'Teller accounts'], ['Una clave compartida impide saber quién hizo cada operación.', 'A shared password makes it impossible to know who did what.']],
      [['Conexión con proveedores', 'Supplier connections'], ['El core, la tarjeta y la app suelen depender de terceros con acceso propio.', 'The core system, cards and the app often depend on third parties with their own access.']],
      [['Registros dispersos', 'Scattered logs'], ['Si cada agencia guarda los suyos, armar una cronología toma días.', 'If every branch keeps its own, putting together a timeline takes days.']],
    ],
    ask: ['Si la SBS pregunta hoy qué pasó, ¿puede mostrar la hora, la cuenta y los datos que salieron?', 'If the SBS asks today what happened, can you show the time, the account and the data that got out?'],
    note: ['La SBS espera el aviso de un incidente significativo en cuanto la entidad lo advierte. Si además hay datos personales y el caso califica, el reglamento de la Ley 29733 da un máximo de 48 horas. Confirme cada caso con su abogado u oficial de cumplimiento.', 'The SBS expects notice of a significant incident as soon as the institution notices it. If personal data is also involved and the case qualifies, the regulations of Law 29733 allow 48 hours at most. Confirm each case with your lawyer or compliance officer.'],
    checks: [
      ['Cuentas compartidas en ventanilla y cuentas sin dueño', 'Shared teller accounts and accounts with no owner'],
      ['Qué proveedores entran a la red, con qué cuenta y con qué horario', 'Which suppliers enter the network, with which account and at what hours'],
      ['Si los registros de las agencias llegan a un solo lugar', 'Whether branch logs reach a single place'],
      ['Si una copia de seguridad se puede restaurar de verdad, con una prueba', 'Whether a backup can really be restored, with a test'],
      ['Si el procedimiento de aviso a la SBS tiene responsable y reemplazo', 'Whether the SBS notice procedure has a person in charge and a deputy'],
      ['Cuánto tarda su equipo en notar un ingreso extraño, con un simulacro', 'How long your team takes to notice a strange login, with a drill'],
    ],
  },
].map((s) => ({ ...s, law }));

export const PACKAGES = [
  { key: 'PRICE_DIAGNOSTIC', name: ['Diagnóstico', 'Diagnostic'], what: ['Una revisión con fecha de término. Sirve aunque después no contrate nada más.', 'A review with an end date. It is useful even if you buy nothing else.'], list: [['Inventario de sistemas, cuentas y accesos de terceros', 'Inventory of systems, accounts and third-party access'], ['Una copia de seguridad restaurada como prueba', 'One backup restored as a test'], ['Informe con prioridades, dueño y fecha para cada falla', 'Report with a priority, an owner and a date for each flaw']] },
  { key: 'PRICE_HARDENING', name: ['Endurecimiento', 'Hardening'], what: ['Se cierran las fallas del informe junto con su equipo y se conecta Muralla.', 'The flaws in the report get closed with your team, and Muralla is connected.'], list: [['Segundo factor, cuentas por persona y permisos revisados', 'Second factor, one account per person and reviewed permissions'], ['Muralla instalada en un servidor suyo, con sus fuentes conectadas', 'Muralla installed on your own server, with your sources connected'], ['Un simulacro de incidente con las personas que responderían', 'An incident drill with the people who would respond']] },
  { key: 'PRICE_SOC_MONTHLY', monthly: true, name: ['Vigilancia compartida', 'Shared monitoring'], what: ['Un equipo de seguridad compartido entre varias entidades, cada una con su propio servidor.', 'One security team shared by several institutions, each with its own server.'], list: [['El software detecta y avisa a cualquier hora', 'The software detects and alerts at any hour'], ['Las personas atienden en el horario que fija el contrato', 'People respond during the hours set in the contract'], ['Informe mensual en español, con cronología y evidencia', 'Monthly report in Spanish, with timeline and evidence']] },
];

// The texts themselves must come from a Peruvian lawyer. Until then each page says so and only lists what it will cover.
export const LEGAL = [
  { slug: 'privacidad', title: ['Aviso de privacidad', 'Privacy notice'], covers: [['Quién es responsable de los datos y cómo contactarlo', 'Who is responsible for the data and how to reach them'], ['Qué datos se piden en este sitio y para qué', 'What data this site asks for, and why'], ['Cuánto tiempo se guardan y quién los recibe', 'How long they are kept and who receives them'], ['Cómo pedir acceso, corrección o eliminación', 'How to request access, correction or deletion']], fact: ['Hoy este sitio no usa cookies, no carga rastreadores y no guarda lo que usted escribe en el formulario: el formulario solo abre su WhatsApp o su correo.', 'Today this site uses no cookies, loads no trackers and does not store what you type in the form: the form only opens your WhatsApp or your email.'] },
  { slug: 'terminos', title: ['Términos del servicio', 'Terms of service'], covers: [['Alcance de cada paquete y lo que no incluye', 'Scope of each package and what it does not include'], ['Horario de atención humana y tiempos de respuesta', 'Hours of human support and response times'], ['Responsabilidades de cada parte', 'Responsibilities of each party'], ['Precio, impuestos, plazo y término', 'Price, taxes, term and termination']], fact: ['Muralla detecta y avisa. No reemplaza al firewall, al antivirus ni a las copias de seguridad, y ningún software garantiza que no habrá incidentes.', 'Muralla detects and alerts. It does not replace the firewall, the antivirus or backups, and no software guarantees there will be no incidents.'] },
  { slug: 'tratamiento', title: ['Tratamiento de datos del cliente', 'Processing of client data'], covers: [['Qué datos procesa Muralla y por encargo de quién', 'What data Muralla processes, and on whose behalf'], ['Dónde se guardan y por cuánto tiempo', 'Where they are kept and for how long'], ['Qué proveedores intervienen, si los hay', 'Which suppliers are involved, if any'], ['Cómo se devuelven o eliminan al terminar el contrato', 'How they are returned or deleted when the contract ends']], fact: ['Muralla se instala en un servidor de la entidad. El equipo de Muralla solo entra si la entidad crea una cuenta para esa persona.', 'Muralla is installed on a server that belongs to the institution. Muralla’s team only gets in if the institution creates an account for that person.'] },
];
