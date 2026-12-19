# Registro de tratamiento de datos

**BORRADOR PARA REVISIÓN DEL ABOGADO Y DEL OFICIAL DE DATOS PERSONALES. No es asesoría legal.**

| Punto | Descripción técnica (cierta para la versión 2.1.0) | Por completar |
|---|---|---|
| Responsable | La entidad | Nombre, RUC, dirección |
| Encargado | La empresa que opera Muralla | Nombre, RUC, dirección |
| Finalidad | Detectar accesos y descargas fuera de lo normal, avisar y conservar evidencia | Confirmar la base legal |
| Personas | Trabajadores, proveedores y cuentas de servicio de la entidad | ¿Hay otras? |
| Datos | Cuenta, dirección de red, país, dispositivo, hora, sistema, acción y cantidad de registros | Confirmar por cada conexión |
| Datos que no deben enviarse | Nombres de pacientes o clientes, documentos, saldos, diagnósticos, contraseñas | Firmado por el dueño de cada sistema |
| Lugar | Servidor de la entidad | Dirección y responsable |
| Copias | Cifradas, en otra ubicación | Dónde y quién accede |
| Salidas | Avisos por correo, WhatsApp o SMS con sistema, regla y cuenta enmascarada | Proveedores y países: posible flujo transfronterizo |
| Órdenes de bloqueo | Si se conecta CrowdSec o Wazuh: dirección de red, duración y número de incidente | ¿CrowdSec comparte datos con su red? Revisar esa configuración |
| Conservación | Registros 730 días; evidencia de incidentes 1.825 días | Confirmar plazos |
| Acceso | Solo personas con cuenta propia creada por la entidad; todo acceso queda registrado | Lista de personas |
| Derechos | Exportar y anonimizar una cuenta desde Ajustes. La evidencia en conservación y el registro encadenado no se alteran | Respuesta tipo del abogado |
| Término | Devolución y eliminación con acta | Plazo del contrato |
