/* Datos personales (Ley 19.628 y Ley 21.719): consentimiento, copia de los datos, solicitudes de los
   titulares, respuesta del personal y supresión (eliminar sin historial, bloquear con historial). */
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const entorno = require('../apoyo/entorno');

const paso = entorno.pasos(it, assert);
let ctx;
before(async () => { ctx = await entorno.iniciar(); });
after(() => entorno.terminar());

const perezosa = () => { let s; return (...a) => (s ||= ctx.sesion())(...a); };
const A = perezosa(), E = perezosa(), P = perezosa(), Q = perezosa();
const cli = {}, sinHistorial = {}, sol = {};

// RUT válido a partir del número (módulo 11)
function rut(n) {
  let s = 0, m = 2;
  for (const d of String(n).split('').reverse()) { s += Number(d) * m; m = m === 7 ? 2 : m + 1; }
  const dv = 11 - (s % 11);
  return `${n}-${dv === 11 ? 0 : dv === 10 ? 'K' : dv}`;
}

// Crea la contraseña de Mi cuenta con el enlace del correo e inicia sesión
async function entrarPortal(S, email, clave) {
  await S('POST', '/api/cliente/clave', { tipo: 'persona', email });
  return S('POST', '/api/cliente/clave/definir', { token: ctx.correos(email).at(-1).token, password: clave });
}

const hoyMas = (dias) => {
  const f = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/Santiago' }));
  f.setDate(f.getDate() + dias);
  return `${f.getFullYear()}-${String(f.getMonth() + 1).padStart(2, '0')}-${String(f.getDate()).padStart(2, '0')}`;
};

describe('Datos personales', () => {
  paso('login administrador', () => A('POST', '/api/crm/login', { email: ctx.cred.admin[0], password: ctx.cred.admin[1] }));
  paso('cliente con contrato y acceso a Mi cuenta', async () => {
    Object.assign(cli, await A('POST', '/api/crm/clientes', { rut: rut(23456781), razon_social: 'Titular Con Historial', email: 'titular@prueba.test', celular: '912345678' }));
    const op = (await A('GET', '/api/crm/opciones')).cuerpo;
    const e = op.empresas[0];
    const k = await A('POST', '/api/crm/contratos', { cliente_id: cli.id, empresa_id: e.id, sucursal_id: op.sucursales.find((s) => s.empresa_id === e.id).id, cuenta_recaudacion_id: op.cuentas.find((x) => x.empresa_id === e.id).id, fecha_inicio: '2026-11-01', duracion_meses: 12, servicios: [{ servicio_id: op.servicios[0].id }] });
    cli.contrato = k.id;
    return entrarPortal(P, 'titular@prueba.test', 'Titular-Prueba-1');
  });

  describe('consentimiento de comunicaciones', () => {
    paso('Mi cuenta muestra que no acepta comunicaciones', () => P('GET', '/api/cliente/privacidad'),
      (r) => r.status === 200 && r.comunicaciones.acepta_comunicaciones === false && r.solicitudes.length === 0 && r.tipos.supresion);
    paso('acepta: la base guarda la fecha del consentimiento', () => P('POST', '/api/cliente/privacidad/comunicaciones', { acepta: true }),
      (r) => r.acepta_comunicaciones === true && !!r.consentimiento_en);
    paso('lo retira con la misma facilidad: la fecha se borra', () => P('POST', '/api/cliente/privacidad/comunicaciones', { acepta: false }),
      (r) => r.acepta_comunicaciones === false && r.consentimiento_en === null);
    paso('un valor que no es sí o no → 400', () => P('POST', '/api/cliente/privacidad/comunicaciones', { acepta: 'si' }), (r) => r.status === 400);
    paso('sin sesión → 401', () => Q('POST', '/api/cliente/privacidad/comunicaciones', { acepta: true }), (r) => r.status === 401);
  });

  describe('copia de los datos (acceso y portabilidad)', () => {
    const copia = paso('se descarga como archivo JSON', () => P('GET', '/api/cliente/privacidad/mis-datos', undefined, { crudo: true }),
      (r) => r.status === 200 && /application\/json/.test(r.tipo) && /attachment; filename="mis-datos-easyoffice-/.test(r.cabeceras.get('content-disposition')));
    it('trae sus datos, su contrato y nada de otros clientes', () => {
      const d = JSON.parse(copia.texto);
      assert.equal(d.cliente.razon_social, 'Titular Con Historial');
      assert.equal(d.cliente.email, 'titular@prueba.test');
      assert.equal(d.contratos.length, 1);
      assert.ok(d.contratos[0].servicios.length >= 1);
      assert.deepEqual(d.personas_con_acceso.map((x) => x.email), ['titular@prueba.test']);
      assert.ok(!copia.texto.includes('password') && !copia.texto.includes('hash'));
    });
    paso('sin sesión → 401', () => Q('GET', '/api/cliente/privacidad/mis-datos'), (r) => r.status === 401);
  });

  describe('solicitudes del titular', () => {
    paso('tipo inválido → 400', () => P('POST', '/api/cliente/privacidad/solicitudes', { tipo: 'olvido' }), (r) => r.status === 400);
    paso('rectificación sin decir qué corregir → 400', () => P('POST', '/api/cliente/privacidad/solicitudes', { tipo: 'rectificacion' }), (r) => r.status === 400);
    Object.assign(sol, {});
    const acceso = paso('solicitud de acceso → 201 con plazo de 30 días', () => P('POST', '/api/cliente/privacidad/solicitudes', { tipo: 'acceso', detalle: 'Quiero saber qué datos tienen' }),
      (r) => r.status === 201 && r.plazo === hoyMas(30) && /a más tardar el/.test(r.mensaje));
    paso('otra del mismo tipo mientras está en curso → 409', () => P('POST', '/api/cliente/privacidad/solicitudes', { tipo: 'acceso' }), (r) => r.status === 409);
    it('el equipo recibe el aviso por correo', () => {
      const c = ctx.correos().filter((x) => /Solicitud de datos personales #/.test(x.asunto || ''));
      assert.ok(c.length >= 1);
      assert.ok(c.at(-1).html.includes('/crm#privacidad'));
    });
    paso('aparece en el CRM como pendiente, con el contador del menú', async () => {
      const l = await A('GET', '/api/crm/privacidad');
      const d = await A('GET', '/api/crm/dashboard');
      return { ...l, n: d.conteos.solicitudes };
    }, (r) => r.status === 200 && r.solicitudes.some((s) => s.id === acceso.id && s.estado === 'recibida' && !s.vencida) && r.pendientes >= 1 && r.n >= 1);

    describe('ejecutivo', () => {
      paso('login', () => E('POST', '/api/crm/login', { email: ctx.cred.ejec[0], password: ctx.cred.ejec[1] }));
      paso('no ve las solicitudes de clientes fuera de su cartera', () => E('GET', '/api/crm/privacidad?estado='), (r) => r.status === 200 && !r.solicitudes.some((s) => s.id === acceso.id));
      paso('ni las responde → 404', () => E('PATCH', `/api/crm/privacidad/${acceso.id}`, { estado: 'en_proceso' }), (r) => r.status === 404);
      paso('con el cliente en su cartera la deja en proceso', async () => {
        await entorno.sql('UPDATE clientes SET ejecutivo_id = (SELECT id FROM usuarios WHERE email = $1) WHERE id = $2', [ctx.cred.ejec[0], cli.id]);
        return E('PATCH', `/api/crm/privacidad/${acceso.id}`, { estado: 'en_proceso' });
      });
      paso('responder sin texto → 400', () => E('PATCH', `/api/crm/privacidad/${acceso.id}`, { estado: 'respondida' }), (r) => r.status === 400);
      paso('responde', () => E('PATCH', `/api/crm/privacidad/${acceso.id}`, { estado: 'respondida', respuesta: 'Le enviamos la copia: también la puede descargar en Mi cuenta.' }));
      paso('una ya respondida no se vuelve a responder → 409', () => E('PATCH', `/api/crm/privacidad/${acceso.id}`, { estado: 'rechazada', respuesta: 'x' }), (r) => r.status === 409);
      paso('no puede aplicar una supresión (falta eliminar_registros) → 403', () => E('POST', `/api/crm/privacidad/${acceso.id}/suprimir`), (r) => r.status === 403);
    });

    it('al titular le llega la respuesta y la base guarda quién y cuándo', async () => {
      const c = ctx.correos('titular@prueba.test').at(-1);
      assert.match(c.asunto, /Respuesta a su solicitud de datos personales/);
      assert.ok(c.html.includes('también la puede descargar'));
      const [s] = await entorno.sql('SELECT estado, respondida_en IS NOT NULL AS r, atendida_por IS NOT NULL AS a FROM solicitudes_titular WHERE id = $1', [acceso.id]);
      assert.deepEqual(s, { estado: 'respondida', r: true, a: true });
    });
    paso('Mi cuenta muestra la respuesta', () => P('GET', '/api/cliente/privacidad'),
      (r) => r.solicitudes.find((s) => s.id === acceso.id)?.respuesta?.includes('Mi cuenta'));
    paso('id inválido → 400', () => A('PATCH', '/api/crm/privacidad/abc', { estado: 'en_proceso' }), (r) => r.status === 400);
  });

  describe('supresión', () => {
    const sup = paso('el titular pide eliminar sus datos', () => P('POST', '/api/cliente/privacidad/solicitudes', { tipo: 'supresion' }), (r) => r.status === 201);
    paso('solo se aplica a solicitudes de supresión → 400', async () => {
      const otra = await P('POST', '/api/cliente/privacidad/solicitudes', { tipo: 'oposicion', detalle: 'No usar mis datos para estadísticas' });
      return A('POST', `/api/crm/privacidad/${otra.id}/suprimir`);
    }, (r) => r.status === 400);
    paso('con un contrato en curso no se aplica → 409', () => A('POST', `/api/crm/privacidad/${sup.id}/suprimir`), (r) => r.status === 409 && /contratos en curso/.test(r.error));
    paso('con el contrato terminado y historial: se bloquea, no se borra', async () => {
      await entorno.sql("UPDATE contratos SET estado = 'vencido' WHERE id = $1", [cli.contrato]);
      return A('POST', `/api/crm/privacidad/${sup.id}/suprimir`, { nota: 'Atendida por la administración.' });
    }, (r) => r.status === 200 && r.resultado === 'bloqueado');
    it('se conserva el contrato, pero sin contacto, sin comunicaciones y sin acceso al portal', async () => {
      const [c] = await entorno.sql('SELECT email, celular, acepta_comunicaciones AS a, (SELECT count(*)::int FROM cuentas_portal WHERE cliente_id = $1) AS cuentas, (SELECT count(*)::int FROM contratos WHERE cliente_id = $1) AS contratos FROM clientes WHERE id = $1', [cli.id]);
      assert.deepEqual(c, { email: null, celular: null, a: false, cuentas: 0, contratos: 1 });
      const [s] = await entorno.sql('SELECT estado, respuesta FROM solicitudes_titular WHERE id = $1', [sup.id]);
      assert.equal(s.estado, 'respondida');
      assert.match(s.respuesta, /Código Tributario/);
      assert.match(s.respuesta, /Atendida por la administración/);
    });
    it('la respuesta llega al correo con que hizo la solicitud', () => {
      assert.match(ctx.correos('titular@prueba.test').at(-1).html, /Conservamos solo los contratos/);
    });
    paso('su sesión de Mi cuenta se cerró → 401', () => P('GET', '/api/cliente/panel'), (r) => r.status === 401);
    paso('ya aplicada no se repite → 409', () => A('POST', `/api/crm/privacidad/${sup.id}/suprimir`), (r) => r.status === 409);

    describe('cliente sin historial', () => {
      paso('cliente con acceso a Mi cuenta y sin contratos', async () => {
        Object.assign(sinHistorial, await A('POST', '/api/crm/clientes', { rut: rut(23456782), razon_social: 'Titular Sin Historial', email: 'sinhistorial@prueba.test' }));
        return entrarPortal(Q, 'sinhistorial@prueba.test', 'Sin-Historial-1');
      });
      const s2 = paso('pide eliminar sus datos', () => Q('POST', '/api/cliente/privacidad/solicitudes', { tipo: 'supresion', detalle: 'Ya no usaré el servicio' }), (r) => r.status === 201);
      paso('se elimina', () => A('POST', `/api/crm/privacidad/${s2.id}/suprimir`), (r) => r.status === 200 && r.resultado === 'eliminado');
      it('el cliente y su acceso ya no existen; la solicitud queda como constancia', async () => {
        const [c] = await entorno.sql('SELECT count(*)::int AS n FROM clientes WHERE id = $1', [sinHistorial.id]);
        assert.equal(c.n, 0);
        const [cp] = await entorno.sql("SELECT count(*)::int AS n FROM cuentas_portal WHERE email = 'sinhistorial@prueba.test'");
        assert.equal(cp.n, 0);
        const [s] = await entorno.sql('SELECT cliente_id, estado, email FROM solicitudes_titular WHERE id = $1', [s2.id]);
        assert.deepEqual(s, { cliente_id: null, estado: 'respondida', email: 'sinhistorial@prueba.test' });
      });
      it('la auditoría registra la eliminación', async () => {
        const [a] = await entorno.sql("SELECT count(*)::int AS n FROM registros_actividad WHERE tabla_afectada = 'clientes' AND accion = 'DELETE' AND registro_id = $1", [String(sinHistorial.id)]);
        assert.equal(a.n, 1);
      });
      paso('ya no puede entrar a Mi cuenta → 401', () => Q('GET', '/api/cliente/privacidad'), (r) => r.status === 401);
    });
  });
});
