/* =========================================================
   CAPA DE PRESENTACIÓN · Datos personales: solicitudes de los titulares
   (CRM y portal), consentimiento de comunicaciones y copia de los datos.
   ========================================================= */
const config = require('../../config');
const servicio = require('../../negocio/servicios/privacidad.servicio');

const responder = (fn) => async (req, res) => res.json(await fn(req));

module.exports = {
  // CRM
  listar: responder((req) => servicio.listar(req.usuario, { estado: req.query.estado })),
  responder: responder((req) => servicio.responder(req.usuario, req.params.id, req.body)),
  suprimir: responder((req) => servicio.aplicarSupresion(req.usuario, req.params.id, req.body)),

  // Portal
  delCliente: responder((req) => servicio.delCliente(req.cliente)),
  crearSolicitud: async (req, res) => res.status(201).json(await servicio.crearSolicitud(req.cliente, req.body)),
  comunicaciones: responder((req) => servicio.cambiarComunicaciones(req.cliente, req.body)),
  // Copia de los datos en JSON (formato abierto: acceso y portabilidad)
  misDatos: async (req, res) => {
    const datos = await servicio.copiaDatos(req.cliente);
    res.set({
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': `attachment; filename="mis-datos-easyoffice-${new Date().toLocaleDateString('sv-SE', { timeZone: config.bd.zonaHoraria })}.json"`,
      'Cache-Control': 'no-store'
    }).send(JSON.stringify(datos, null, 2));
  }
};
