/* =========================================================
   CAPA DE NEGOCIO · Derechos de los titulares de datos personales
   (Ley 19.628 vigente y Ley 21.719, que rige desde el 15-10-2027).

   - El cliente, desde Mi cuenta: descarga una copia de sus datos (acceso y
     portabilidad), deja o vuelve a recibir comunicaciones (consentimiento)
     y envía solicitudes de acceso, rectificación, supresión, oposición,
     portabilidad o bloqueo. La base fija el plazo de respuesta (30 días).
   - El personal, en el CRM (Datos personales): responde cada solicitud y le
     llega al cliente por correo. Rectificar es editar la ficha del cliente.
   - Supresión (permiso eliminar_registros): si el cliente no tiene historial,
     se borra; si lo tiene (contratos, documentos, pagos), se conserva lo que
     exige la ley (Código Tributario, art. 17 y 200) y se bloquea el resto:
     sin correo ni celular, sin comunicaciones y sin acceso al portal.
     Con contratos en curso no se aplica: sus datos se necesitan para cumplirlos.
   ========================================================= */
const config = require('../../config');
const { conUsuario, conSistema, conCliente } = require('../../datos/conexion');
const { errores } = require('../../comun/errores');
const v = require('../validacion');
const { exigirPermiso } = require('../roles');
const correo = require('../../datos/correo');
const repo = require('../../datos/repositorios/solicitudesTitular.repositorio');
const sesionesRepo = require('../../datos/repositorios/sesiones.repositorio');
const { esc, boton, cuerpo, titulo, pie, fechaCl } = require('../../comun/correos');

const ZONA = config.bd.zonaHoraria;
const TIPOS = {
  acceso: 'Acceso a mis datos',
  rectificacion: 'Rectificación (corregir datos)',
  supresion: 'Supresión (eliminar mis datos)',
  oposicion: 'Oposición a un tratamiento',
  portabilidad: 'Portabilidad (copia para otro proveedor)',
  bloqueo: 'Bloqueo temporal del tratamiento'
};
const ESTADOS = { recibida: 'Recibida', en_proceso: 'En proceso', respondida: 'Respondida', rechazada: 'Rechazada' };
const FILTROS = ['pendientes', '', ...Object.keys(ESTADOS)];

/* ---------- CRM ---------- */

async function listar(usuario, { estado } = {}) {
  const filtro = FILTROS.includes(estado) ? estado : 'pendientes';
  return conUsuario(usuario, async (db) => ({
    solicitudes: await repo.listar(db, filtro, ZONA, 300),
    pendientes: await repo.pendientes(db),
    tipos: TIPOS
  }));
}

async function obtener(usuario, id) {
  const s = await conUsuario(usuario, (db) => repo.obtener(db, v.id(id, 'Solicitud'), ZONA));
  if (!s) throw errores.noEncontrado('Solicitud no encontrada o de un cliente fuera de su cartera.');
  return s;
}

async function avisarRespuesta(s, estado, respuesta) {
  try {
    await correo.enviar({
      para: s.email,
      asunto: `Respuesta a su solicitud de datos personales #${s.id} · Easy Office`,
      texto: `Su solicitud de ${TIPOS[s.tipo].toLowerCase()} fue ${ESTADOS[estado].toLowerCase()}.\n\n${respuesta}`,
      html: cuerpo(`${titulo('Respuesta a su solicitud de datos personales')}
        <p>Solicitud #${s.id} · ${esc(TIPOS[s.tipo])} · <b>${esc(ESTADOS[estado])}</b></p>
        <p style="background:#F4F6F7;padding:10px 14px;border-left:3px solid #24D356;white-space:pre-line;">${esc(respuesta)}</p>
        ${s.cliente_id ? boton(`${config.appUrl}/mi-cuenta`, 'Ir a Mi cuenta') : ''}${pie}`)
    });
  } catch (err) { console.warn('[privacidad] no se pudo enviar la respuesta a', s.email, err.message); }
}

/*
 * Responder (o dejar en proceso) una solicitud. Respondida o rechazada exige el texto de la
 * respuesta, que le llega al titular por correo.
 */
async function responder(usuario, id, d = {}) {
  await exigirPermiso(usuario, 'responder_tickets');
  const estado = v.opcion(d.estado, ['en_proceso', 'respondida', 'rechazada'], 'Estado');
  const respuesta = v.texto(d.respuesta, 'Respuesta', { opcional: estado === 'en_proceso', max: 4000 });
  const s = await obtener(usuario, id);
  if (!(await conUsuario(usuario, (db) => repo.responder(db, s.id, { estado, respuesta, usuarioId: usuario.id })))) {
    throw errores.conflicto('Esta solicitud ya fue respondida.');
  }
  if (estado !== 'en_proceso') await avisarRespuesta(s, estado, respuesta);
  return { ok: true };
}

/*
 * Aplicar una solicitud de supresión. Devuelve { resultado: 'eliminado' | 'bloqueado' } y deja la
 * solicitud respondida con el detalle de lo que se hizo.
 */
async function aplicarSupresion(usuario, id, d = {}) {
  await exigirPermiso(usuario, 'eliminar_registros');
  const s = await obtener(usuario, id);
  if (s.tipo !== 'supresion') throw errores.solicitudInvalida('Solo se aplica a solicitudes de supresión.');
  if (!['recibida', 'en_proceso'].includes(s.estado)) throw errores.conflicto('Esta solicitud ya fue respondida.');
  if (!s.cliente_id) throw errores.conflicto('La solicitud no está vinculada a un cliente: respóndala indicando lo que se hizo.');
  const nota = v.texto(d.nota, 'Nota', { opcional: true, max: 1000 });

  const r = await conUsuario(usuario, async (db) => {
    if (await repo.contratosEnCurso(db, s.cliente_id)) {
      throw errores.conflicto('El cliente tiene contratos en curso: sus datos se necesitan para cumplirlos. Responda la solicitud indicando que se suprimirán al terminar el contrato.');
    }
    let resultado = 'eliminado';
    if (!(await repo.borrarCliente(db, s.cliente_id))) {
      await repo.bloquearCliente(db, s.cliente_id);
      resultado = 'bloqueado';
    }
    const respuesta = (resultado === 'eliminado'
      ? 'Eliminamos sus datos personales de nuestros sistemas, junto con su acceso a Mi cuenta.'
      : 'Eliminamos su correo, su celular y su acceso a Mi cuenta, y dejamos de enviarle comunicaciones. '
        + 'Conservamos solo los contratos, documentos y pagos, con los datos que contienen, durante el plazo que exige la ley '
        + '(fiscalización tributaria, Código Tributario art. 17 y 200); vencido ese plazo, se eliminan.')
      + (nota ? `\n\n${nota}` : '');
    await repo.responder(db, s.id, { estado: 'respondida', respuesta, usuarioId: usuario.id });
    return { resultado, respuesta };
  }, { elevado: true });
  sesionesRepo.eliminarDeCliente(s.cliente_id);   // ya no tiene acceso a Mi cuenta
  await avisarRespuesta(s, 'respondida', r.respuesta);
  return { ok: true, resultado: r.resultado };
}

/* ---------- Portal del cliente ---------- */

async function delCliente(sesion) {
  return conCliente(async (db) => ({
    solicitudes: await repo.porCliente(db, sesion.id, ZONA),
    comunicaciones: await repo.comunicaciones(db, sesion.id, ZONA),
    tipos: TIPOS
  }));
}

async function crearSolicitud(sesion, d = {}) {
  const tipo = v.opcion(d.tipo, Object.keys(TIPOS), 'Tipo de solicitud');
  const detalle = v.texto(d.detalle, 'Detalle', { opcional: !['rectificacion', 'oposicion'].includes(tipo), max: 2000 });
  const s = await conSistema(async (db) => {
    if (await repo.pendienteDelTipo(db, sesion.id, tipo)) throw errores.conflicto('Ya tiene una solicitud de este tipo en curso: le responderemos dentro del plazo.');
    return repo.crear(db, { cliente_id: sesion.id, email: sesion.email, tipo, detalle });
  });
  await require('./personal.servicio').avisar(sesion.id, {
    asunto: `Solicitud de datos personales #${s.id} de ${sesion.razon_social}`,
    titulo: 'Un cliente ejerció un derecho sobre sus datos personales',
    lineas: [`${sesion.razon_social} (${sesion.email}) · ${TIPOS[tipo]}${detalle ? ':' : ''}`, ...(detalle ? [detalle] : []),
      `Plazo para responder: ${fechaCl(s.plazo)}.`],
    seccion: 'privacidad'
  });
  return { ok: true, id: s.id, plazo: s.plazo, mensaje: `Recibimos su solicitud #${s.id}. Le responderemos por correo a más tardar el ${fechaCl(s.plazo)}.` };
}

async function cambiarComunicaciones(sesion, d = {}) {
  if (typeof d.acepta !== 'boolean') throw errores.solicitudInvalida('Indique si acepta recibir comunicaciones.');
  return { ok: true, ...(await conSistema((db) => repo.cambiarComunicaciones(db, sesion.id, d.acepta, ZONA))) };
}

async function copiaDatos(sesion) {
  const datos = await conCliente((db) => repo.copiaDatos(db, sesion.id, ZONA));
  return {
    generado_en: new Date().toISOString(),
    responsable: 'Easy Office',
    nota: 'Copia de sus datos personales (Ley 19.628 y Ley 21.719). Los contratos y documentos firmados los descarga en PDF desde Mi cuenta.',
    ...datos
  };
}

module.exports = { TIPOS, ESTADOS, listar, responder, aplicarSupresion, delCliente, crearSolicitud, cambiarComunicaciones, copiaDatos };
