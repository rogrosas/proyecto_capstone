/* =========================================================
   CAPA DE DATOS · Solicitudes de los titulares de datos personales
   (Ley 19.628 y Ley 21.719): acceso, rectificación, supresión, oposición,
   portabilidad y bloqueo. El plazo de respuesta lo fija la base (30 días).
   ========================================================= */
const COLUMNAS = `
  s.id, s.cliente_id, cl.razon_social AS cliente, s.email, s.tipo, s.detalle, s.estado,
  to_char(s.recibida_en AT TIME ZONE $1, 'YYYY-MM-DD HH24:MI') AS recibida,
  s.plazo_en::text AS plazo,
  to_char(s.respondida_en AT TIME ZONE $1, 'YYYY-MM-DD HH24:MI') AS respondida,
  s.respuesta, u.nombre AS atendida_por,
  (s.estado IN ('recibida', 'en_proceso') AND s.plazo_en < (now() AT TIME ZONE $1)::date) AS vencida`;
const DESDE = 'FROM solicitudes_titular s LEFT JOIN clientes cl ON cl.id = s.cliente_id LEFT JOIN usuarios u ON u.id = s.atendida_por';

// filtro: 'pendientes' (recibidas y en proceso), un estado o '' (todas)
async function listar(db, filtro, zona, limite) {
  const r = await db.query(`
    SELECT ${COLUMNAS} ${DESDE}
     WHERE CASE $2 WHEN '' THEN true WHEN 'pendientes' THEN s.estado IN ('recibida', 'en_proceso') ELSE s.estado = $2 END
     ORDER BY (s.estado IN ('recibida', 'en_proceso')) DESC, s.plazo_en, s.id
     LIMIT $3`, [zona, filtro, limite]);
  return r.rows;
}

async function pendientes(db) {
  const r = await db.query(`SELECT count(*)::int AS n FROM solicitudes_titular s WHERE s.estado IN ('recibida', 'en_proceso')`);
  return r.rows[0].n;
}

async function obtener(db, id, zona) {
  const r = await db.query(`SELECT ${COLUMNAS} ${DESDE} WHERE s.id = $2`, [zona, id]);
  return r.rows[0] || null;
}

async function crear(db, s) {
  const r = await db.query(`
    INSERT INTO solicitudes_titular (cliente_id, email, tipo, detalle) VALUES ($1, $2, $3, $4)
    RETURNING id, plazo_en::text AS plazo`, [s.cliente_id, s.email, s.tipo, s.detalle]);
  return r.rows[0];
}

// Solicitud del mismo tipo que el cliente todavía tiene pendiente
async function pendienteDelTipo(db, clienteId, tipo) {
  const r = await db.query(`SELECT id FROM solicitudes_titular s WHERE s.cliente_id = $1 AND s.tipo = $2 AND s.estado IN ('recibida', 'en_proceso')`, [clienteId, tipo]);
  return r.rows[0]?.id || null;
}

async function porCliente(db, clienteId, zona) {
  const r = await db.query(`SELECT ${COLUMNAS} ${DESDE} WHERE s.cliente_id = $2 ORDER BY s.recibida_en DESC LIMIT 50`, [zona, clienteId]);
  return r.rows;
}

// estado: en_proceso, respondida o rechazada. Solo cambia una solicitud pendiente.
async function responder(db, id, { estado, respuesta, usuarioId }) {
  const r = await db.query(`
    UPDATE solicitudes_titular s
       SET estado = $2, respuesta = COALESCE($3, respuesta), atendida_por = $4,
           respondida_en = CASE WHEN $2 IN ('respondida', 'rechazada') THEN now() ELSE NULL END
     WHERE s.id = $1 AND s.estado IN ('recibida', 'en_proceso')
     RETURNING id`, [id, estado, respuesta, usuarioId]);
  return r.rowCount > 0;
}

/* ---------- Supresión ---------- */

// Contratos que el cliente todavía tiene en curso: sus datos se necesitan para cumplirlos
async function contratosEnCurso(db, clienteId) {
  const r = await db.query("SELECT count(*)::int AS n FROM contratos WHERE cliente_id = $1 AND estado IN ('pendiente', 'activo')", [clienteId]);
  return r.rows[0].n;
}

/*
 * Intenta borrar al cliente con su representante legal y sus direcciones (si nadie más los usa).
 * Las solicitudes quedan como constancia, sin vínculo al cliente. Si el cliente tiene historial que
 * la ley obliga a conservar (contratos, documentos, pagos, correspondencia o gestiones), la base lo
 * impide y no se borra nada: devuelve false.
 */
async function borrarCliente(db, clienteId) {
  const c = (await db.query('SELECT representante_legal_id AS rep, direccion_id AS dir FROM clientes WHERE id = $1', [clienteId])).rows[0];
  if (!c) return false;
  await db.query('SAVEPOINT supresion');
  try {
    await db.query('UPDATE solicitudes_titular SET cliente_id = NULL WHERE cliente_id = $1', [clienteId]);
    await db.query('DELETE FROM clientes WHERE id = $1', [clienteId]);
  } catch (err) {
    await db.query('ROLLBACK TO SAVEPOINT supresion');
    if (err.code === '23503') return false;
    throw err;
  }
  const repDir = c.rep && (await db.query('SELECT direccion_id FROM representantes_legales WHERE id = $1', [c.rep])).rows[0]?.direccion_id;
  const borrar = [
    ['DELETE FROM representantes_legales WHERE id = $1', c.rep],
    ['DELETE FROM direcciones WHERE id = $1', c.dir],
    ['DELETE FROM direcciones WHERE id = $1', repDir]
  ];
  for (const [sql, id] of borrar) {
    if (!id) continue;
    await db.query('SAVEPOINT extra');
    try {
      await db.query(sql, [id]);
    } catch (err) {
      await db.query('ROLLBACK TO SAVEPOINT extra');   // la usa otro cliente o un contrato: se conserva
      if (err.code !== '23503') throw err;
    }
  }
  return true;
}

/*
 * Bloqueo: el cliente con historial se conserva para cumplir la ley (SII, contratos), pero deja de
 * usarse para todo lo demás: sin correo ni celular de contacto, sin comunicaciones y sin acceso al portal.
 */
async function bloquearCliente(db, clienteId) {
  const r = await db.query(`
    UPDATE clientes SET email = NULL, celular = NULL, acepta_comunicaciones = false
     WHERE id = $1 RETURNING representante_legal_id AS rep`, [clienteId]);
  if (!r.rowCount) return false;
  const rep = r.rows[0].rep;
  if (rep) await db.query('UPDATE representantes_legales SET email = NULL WHERE id = $1 AND NOT EXISTS (SELECT 1 FROM clientes WHERE representante_legal_id = $1 AND id <> $2)', [rep, clienteId]);
  await db.query('DELETE FROM cuentas_portal WHERE cliente_id = $1', [clienteId]);
  return true;
}

/* ---------- Portal: consentimiento y copia de los datos ---------- */

// La fecha del consentimiento se entrega en hora de Chile ('YYYY-MM-DD')
async function cambiarComunicaciones(db, clienteId, acepta, zona) {
  const r = await db.query(`UPDATE clientes SET acepta_comunicaciones = $2 WHERE id = $1
                            RETURNING acepta_comunicaciones, to_char(consentimiento_en AT TIME ZONE $3, 'YYYY-MM-DD') AS consentimiento_en`, [clienteId, acepta, zona]);
  return r.rows[0] || null;
}

async function comunicaciones(db, clienteId, zona) {
  const r = await db.query(`SELECT acepta_comunicaciones, to_char(consentimiento_en AT TIME ZONE $2, 'YYYY-MM-DD') AS consentimiento_en
                              FROM clientes WHERE id = $1`, [clienteId, zona]);
  return r.rows[0] || null;
}

// Copia de los datos personales del cliente (derecho de acceso y portabilidad), en formato abierto
async function copiaDatos(db, clienteId, zona) {
  const uno = async (sql) => (await db.query(sql, [clienteId])).rows[0] || null;
  const varios = async (sql) => (await db.query(sql, [clienteId])).rows;
  const cliente = await uno(`
    SELECT fn_rut_formato(cl.rut) AS rut, cl.tipo_persona, cl.razon_social, cl.nombre_fantasia, cl.giro_principal AS giro,
           cl.email, cl.celular, d.calle || ' ' || COALESCE(d.numero, '') AS direccion, co.nombre_comuna AS comuna,
           cl.fecha_escritura::text, cl.sitio_notaria, cl.origen, cl.acepta_comunicaciones,
           cl.consentimiento_en, cl.creado_en
      FROM clientes cl LEFT JOIN direcciones d ON d.id = cl.direccion_id LEFT JOIN comunas co ON co.id = d.comuna_id
     WHERE cl.id = $1`);
  return {
    cliente,
    representante_legal: await uno(`
      SELECT fn_rut_formato(r.rut) AS rut, r.nombre_completo, r.nacionalidad, r.estado_civil, r.profesion, r.email,
             d.calle || ' ' || COALESCE(d.numero, '') AS direccion, co.nombre_comuna AS comuna
        FROM clientes cl JOIN representantes_legales r ON r.id = cl.representante_legal_id
        LEFT JOIN direcciones d ON d.id = r.direccion_id LEFT JOIN comunas co ON co.id = d.comuna_id
       WHERE cl.id = $1`),
    personas_con_acceso: await varios('SELECT email, nombre, autorizado, activo, ultimo_ingreso FROM cuentas_portal WHERE cliente_id = $1 ORDER BY email'),
    contratos: await varios(`
      SELECT k.folio, k.estado, k.fecha_inicio::text AS inicio, k.fecha_vencimiento::text AS vence,
             (SELECT json_agg(json_build_object('servicio', sv.nombre, 'precio', cs.precio, 'ciclo', cs.ciclo_pago)) FROM contrato_servicios cs
                JOIN servicios sv ON sv.id = cs.servicio_id WHERE cs.contrato_id = k.id) AS servicios
        FROM contratos k WHERE k.cliente_id = $1 ORDER BY k.fecha_inicio`),
    pagos: await varios(`
      SELECT p.fecha_pago AS fecha, p.monto, p.estado, p.pasarela, p.cuota, p.total_cuotas, k.folio AS contrato
        FROM pagos p JOIN contratos k ON k.id = p.contrato_id WHERE k.cliente_id = $1 ORDER BY p.id`),
    documentos: await varios(`
      SELECT d.tipo, d.estado, d.generado_en::date::text AS generado, d.firmado_en::date::text AS firmado, d.codigo_verificacion
        FROM documentos d WHERE d.cliente_id = $1 ORDER BY d.id`),
    correspondencia: await varios(`
      SELECT remitente, tipo, estado, recibida_en FROM correspondencia WHERE cliente_id = $1 ORDER BY recibida_en`),
    tickets: await varios('SELECT motivo, detalle, estado, creado_en FROM tickets WHERE cliente_id = $1 ORDER BY id'),
    solicitudes_datos_personales: (await porCliente(db, clienteId, zona))
      .map(({ tipo, detalle, estado, recibida, plazo, respondida, respuesta }) => ({ tipo, detalle, estado, recibida, plazo, respondida, respuesta }))
  };
}

module.exports = {
  listar, pendientes, obtener, crear, pendienteDelTipo, porCliente, responder,
  contratosEnCurso, borrarCliente, bloquearCliente, cambiarComunicaciones, comunicaciones, copiaDatos
};
