/* =========================================================
   /mi-cuenta · portal del cliente con correo y contraseña.
   1. Sin sesión: se elige empresa o persona.
      Empresa: RUT + correo vinculado + contraseña. Persona: correo + contraseña.
      → POST /api/cliente/ingresar.
   2. Sin contraseña (o si la olvidó): POST /api/cliente/clave envía un enlace al correo.
      El enlace abre /mi-cuenta?clave=<token> → se define la contraseña con
      POST /api/cliente/clave/definir (inicia la sesión) y se quita el token de la URL.
   2b. Sin cuenta: se registra como persona o empresa (POST /api/cliente/registro, con
      validaciones aquí y en el servidor). Le llega un enlace /mi-cuenta?registro=<token>;
      al abrirlo, POST /api/cliente/registro/confirmar crea el cliente e inicia la sesión.
   3. Con sesión: GET /api/cliente/panel y se dibujan las pestañas.
   4. Documentos: el cliente revisa un borrador con marca de agua (iframe de
      /api/cliente/documentos/<id>/borrador), marca "estoy de acuerdo" y lo acepta
      para descargar el documento final en PDF; si no está de acuerdo, envía un ticket.
   ========================================================= */
(function () {
  const $ = (id) => document.getElementById(id);
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const clp = (n) => (n === null || n === undefined ? '—' : '$' + Math.round(n).toLocaleString('es-CL'));
  const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  const fecha = (iso) => { if (!iso) return '—'; const [y, m, d] = iso.slice(0, 10).split('-').map(Number); return `${d} ${MESES[m - 1]} ${y}`; };
  const iniciales = (n) => String(n || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0].toUpperCase()).join('');
  const PASARELA = { transbank: 'Webpay Plus', mercado_pago: 'Mercado Pago', transferencia: 'Transferencia' };
  const CICLO = { UNICO: 'pago único', MENSUAL: 'mensual', TRIMESTRAL: 'trimestral', SEMESTRAL: 'semestral', ANUAL: 'anual' };
  const DOC = {
    borrador: ['gry', 'En preparación'], en_revision: ['blu', 'En revisión'], aprobado: ['blu', 'Aprobado'],
    enviado_firma: ['amb', 'Esperando firma'], firmado: ['grn', 'Firmado'], rechazado: ['red', 'Rechazado'], anulado: ['gry', 'Anulado']
  };
  const PAGO = { pendiente: ['amb', 'Pendiente'], pagado: ['grn', 'Pagado'], rechazado: ['red', 'Rechazado'], reembolsado: ['gry', 'Reembolsado'] };
  const badge = (mapa, v) => { const [c, t] = mapa[v] || ['gry', v]; return `<span class="bg ${c}">${esc(t)}</span>`; };

  async function api(ruta, datos) {
    const r = await fetch('/api/cliente' + ruta, {
      method: datos === undefined ? 'GET' : 'POST', credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' }, body: datos === undefined ? undefined : JSON.stringify(datos)
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(d.error || 'Error inesperado.'), { status: r.status });
    return d;
  }

  /* ---------- acceso ---------- */
  // modo: 'ingresar' (con contraseña) o 'clave' (pedir el enlace para crearla o recuperarla)
  const acceso = { tipo: null, modo: 'ingresar' };
  const TEXTOS = {
    empresa: {
      titulo: 'Ingreso empresa',
      ingresar: 'Ingrese el RUT de la empresa y el correo con que Easy Office lo tiene registrado como representante legal o persona autorizada.',
      clave: 'Le enviaremos un enlace para crear o recuperar su contraseña. Debe ser el correo del representante legal o de una persona autorizada por la empresa.',
      hint: 'Su correo personal vinculado a la empresa.'
    },
    persona: {
      titulo: 'Ingreso persona',
      ingresar: 'Ingrese el correo con que contrató sus servicios en Easy Office.',
      clave: 'Le enviaremos un enlace para crear o recuperar su contraseña al correo con que contrató.',
      hint: 'El mismo correo con el que contrató.'
    }
  };

  function aviso(id, texto) { $(id).hidden = !texto; $(id).textContent = texto || ''; }

  function verPaso(id) {
    $('gate').hidden = false;
    $('tabs').hidden = true;
    $('panelWrap').hidden = true;
    $('userbox').hidden = true;
    $('userboxOut').hidden = false;
    ['pasoTipo', 'accesoForm', 'registroForm', 'claveForm'].forEach((p) => { $(p).hidden = p !== id; });
  }

  function mostrarAcceso({ ok, error } = {}) {
    verPaso('pasoTipo');
    aviso('tipoOk', ok); aviso('tipoError', error);
  }

  function mostrarFormulario(tipo, modo, { ok, error } = {}) {
    Object.assign(acceso, { tipo, modo });
    const t = TEXTOS[tipo], clave = modo === 'clave';
    verPaso('accesoForm');
    $('accesoTitulo').textContent = clave ? 'Crear o recuperar contraseña' : t.titulo;
    $('accesoTexto').textContent = t[modo];
    $('fRut').hidden = tipo !== 'empresa';
    $('cMailLbl').textContent = tipo === 'empresa' ? 'Su correo' : 'Correo electrónico';
    $('cMailHint').textContent = t.hint;
    $('fClave').hidden = clave;
    $('btnAcceso').textContent = clave ? 'Enviarme el enlace' : 'Ingresar';
    $('accesoPie').innerHTML = clave
      ? '¿Ya tiene contraseña? <a class="link" data-modo="ingresar">Ingresar</a>.'
      : '¿Olvidó su contraseña o aún no la tiene? <a class="link" data-modo="clave">Crear o recuperar contraseña</a>.'
        + `<br>¿Aún no tiene cuenta? <a class="link" data-registro="${tipo}">Regístrese</a>.`
        + (tipo === 'empresa' ? '<br>Si su correo no está vinculado a la empresa, pida a su ejecutivo que lo autorice.' : '')
        + '<br>Si cambió de correo, escríbanos a info@easyoffice.cl.';
    aviso('accesoOk', ok); aviso('accesoError', error);
    $('cPw').value = '';
    (tipo === 'empresa' && !$('cRut').value ? $('cRut') : $('cMail')).focus();
  }

  $('accesoForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const { tipo, modo } = acceso;
    const datos = { tipo, email: $('cMail').value.trim() };
    if (tipo === 'empresa') datos.rut = $('cRut').value.trim();
    if (modo === 'ingresar') datos.password = $('cPw').value;
    const falta = (tipo === 'empresa' && !datos.rut) ? 'Ingrese el RUT de la empresa.'
      : !datos.email ? 'Ingrese su correo.'
      : (modo === 'ingresar' && !datos.password) ? 'Ingrese su contraseña.' : null;
    if (falta) return aviso('accesoError', falta);

    const btn = $('btnAcceso'), texto = btn.textContent;
    btn.disabled = true; btn.textContent = modo === 'clave' ? 'Enviando…' : 'Ingresando…';
    aviso('accesoOk'); aviso('accesoError');
    try {
      if (modo === 'clave') {
        const r = await api('/clave', datos);
        mostrarFormulario(tipo, 'ingresar', { ok: r.mensaje });
      } else {
        const { cliente } = await api('/ingresar', datos);
        mostrarPanel(cliente);
      }
    } catch (err) {
      aviso('accesoError', err.message);
    } finally {
      btn.disabled = false; btn.textContent = texto;
    }
  });

  /* ---------- registro ---------- */
  const RUT_EMPRESA = 50000000;   // las personas jurídicas tienen RUT desde 50.000.000
  const LETRAS = 'A-Za-zÁÉÍÓÚÜÑáéíóúüñ';

  // "187654327" -> { normal: '18765432-7', fmt: '18.765.432-7', valido }
  function leerRut(valor) {
    const v = String(valor || '').toUpperCase().replace(/[^0-9K]/g, '');
    if (v.length < 2) return { normal: '', fmt: v, valido: false, cuerpo: 0 };
    const cuerpo = v.slice(0, -1), dv = v.slice(-1);
    let suma = 0, mult = 2;
    for (let i = cuerpo.length - 1; i >= 0; i--) { suma += Number(cuerpo[i]) * mult; mult = mult === 7 ? 2 : mult + 1; }
    const r = 11 - (suma % 11);
    const esperado = r === 11 ? '0' : r === 10 ? 'K' : String(r);
    return {
      normal: `${cuerpo}-${dv}`, fmt: `${Number(cuerpo).toLocaleString('es-CL')}-${dv}`, cuerpo: Number(cuerpo),
      valido: /^[0-9]{7,8}$/.test(cuerpo) && dv === esperado
    };
  }
  const celular = (v) => { let d = String(v || '').replace(/\D/g, ''); if (d.length === 11 && d.startsWith('56')) d = d.slice(2); return d; };
  const emailOk = (v) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v);

  // 0 a 3 según largo y variedad (solo orienta; el mínimo lo exige la validación)
  function nivelClave(p) {
    if (!p) return 0;
    let n = 0;
    if (p.length >= 8) n++;
    if (new RegExp(`[${LETRAS}]`).test(p) && /[0-9]/.test(p)) n++;
    if (p.length >= 12 || (/[A-ZÁÉÍÓÚÑ]/.test(p) && /[a-záéíóúñ]/.test(p) && /[^A-Za-z0-9ÁÉÍÓÚÜÑáéíóúüñ]/.test(p))) n++;
    return Math.max(1, n);
  }

  const registro = { tipo: 'persona' };

  function mostrarRegistro(tipo) {
    registro.tipo = tipo; acceso.tipo = tipo;
    const empresa = tipo === 'empresa';
    verPaso('registroForm');
    $('registroTitulo').textContent = empresa ? 'Registro empresa' : 'Registro persona';
    $('registroTexto').textContent = empresa
      ? 'Registre su empresa en Easy Office. Los datos personales son los del representante legal, que será quien ingrese a la cuenta.'
      : 'Cree su cuenta de Easy Office para contratar y revisar sus servicios, contratos, documentos y pagos.';
    $('rgEmpresa').hidden = !empresa;
    $('rgRep').hidden = !empresa;
    $('rgPersonaLeyenda').textContent = empresa ? 'Representante legal' : 'Sus datos';
    $('rRutLbl').textContent = empresa ? 'RUT del representante legal' : 'RUT';
    limpiarErrores();
    aviso('registroOk'); aviso('registroError');
    $('btnRegistro').disabled = false;
    (empresa ? $('rEmpRut') : $('rNombre')).focus();
  }

  function errorCampo(id, texto) {
    const span = document.querySelector(`[data-err="${id}"]`);
    if (span) span.textContent = texto || '';
    $(id).classList?.toggle('mal', !!texto);
    if (texto) $(id).setAttribute('aria-invalid', 'true'); else $(id).removeAttribute('aria-invalid');
  }
  function limpiarErrores() {
    document.querySelectorAll('#registroForm [data-err]').forEach((s) => errorCampo(s.dataset.err));
  }

  // Devuelve { campo: mensaje } con lo que falta o está mal
  function validarRegistro() {
    const empresa = registro.tipo === 'empresa';
    const val = (id) => $(id).value.trim();
    const e = {};
    if (empresa) {
      const r = leerRut(val('rEmpRut'));
      if (!val('rEmpRut')) e.rEmpRut = 'Ingrese el RUT de la empresa.';
      else if (!r.valido) e.rEmpRut = 'El RUT no es válido (revise el dígito verificador).';
      else if (r.cuerpo < RUT_EMPRESA) e.rEmpRut = 'No es el RUT de una persona jurídica (debe ser desde 50.000.000).';
      const razon = val('rRazon').replace(/\s+/g, ' ');
      if (!razon) e.rRazon = 'Ingrese la razón social.';
      else if (razon.length < 3) e.rRazon = 'La razón social es demasiado corta.';
      if (!$('rRep').checked) e.rRep = 'Debe declarar que es el representante legal.';
    }
    const nombre = val('rNombre').replace(/\s+/g, ' ');
    if (!nombre) e.rNombre = 'Ingrese su nombre completo.';
    else if (!new RegExp(`^[${LETRAS}' .-]+$`).test(nombre)) e.rNombre = 'Use solo letras, espacios, apóstrofos y guiones.';
    else if (nombre.split(' ').filter((p) => p.replace(new RegExp(`[^${LETRAS}]`, 'g'), '').length >= 2).length < 2) e.rNombre = 'Ingrese su nombre y al menos un apellido.';

    const rut = leerRut(val('rRut'));
    if (!val('rRut')) e.rRut = 'Ingrese el RUT.';
    else if (!rut.valido) e.rRut = 'El RUT no es válido (revise el dígito verificador).';
    else if (rut.cuerpo >= RUT_EMPRESA) e.rRut = empresa ? 'Debe ser el RUT de una persona, no de una empresa.' : 'Ese RUT es de una empresa: regístrese como empresa.';
    else if (empresa && !e.rEmpRut && rut.normal === leerRut(val('rEmpRut')).normal) e.rRut = 'Debe ser distinto del RUT de la empresa.';

    const cel = celular(val('rCel'));
    if (!cel) e.rCel = 'Ingrese su celular.';
    else if (!/^9[0-9]{8}$/.test(cel)) e.rCel = 'Debe tener 9 dígitos y empezar con 9.';

    const mail = val('rMail').toLowerCase();
    if (!mail) e.rMail = 'Ingrese su correo.';
    else if (!emailOk(mail)) e.rMail = 'El correo no es válido.';
    if (mail && !e.rMail && val('rMail2').toLowerCase() !== mail) e.rMail2 = 'Los correos no coinciden.';

    const pw = $('rPw').value;
    if (pw.length < 8) e.rPw = 'Debe tener al menos 8 caracteres.';
    else if (new TextEncoder().encode(pw).length > 72) e.rPw = 'Es demasiado larga (máximo 72 caracteres).';
    else if (!new RegExp(`[${LETRAS}]`).test(pw) || !/[0-9]/.test(pw)) e.rPw = 'Debe combinar letras y números.';
    if (!e.rPw && $('rPw2').value !== pw) e.rPw2 = 'Las contraseñas no coinciden.';
    if (!$('rAcepta').checked) e.rAcepta = 'Debe aceptar las condiciones para crear la cuenta.';
    return e;
  }

  // RUT con puntos y guion al salir del campo; error del campo se borra al corregirlo
  document.querySelectorAll('#registroForm [data-rut]').forEach((el) => el.addEventListener('blur', () => {
    const r = leerRut(el.value);
    if (r.valido) el.value = r.fmt;
  }));
  $('registroForm').addEventListener('input', (e) => {
    if (e.target.id === 'rPw') {
      const n = nivelClave(e.target.value);
      $('rPwNivel').style.width = `${n * 33.4}%`;
      $('rPwNivel').className = n ? 'n' + n : '';
    }
    if (e.target.id && document.querySelector(`[data-err="${e.target.id}"]`)?.textContent) errorCampo(e.target.id);
  });

  $('registroForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    aviso('registroOk'); aviso('registroError');
    limpiarErrores();
    const errores = validarRegistro();
    const ids = Object.keys(errores);
    if (ids.length) {
      ids.forEach((id) => errorCampo(id, errores[id]));
      aviso('registroError', ids.length === 1 ? 'Revise el campo marcado.' : `Revise los ${ids.length} campos marcados.`);
      return $(ids[0]).focus();
    }
    const empresa = registro.tipo === 'empresa';
    const datos = {
      tipo: registro.tipo,
      nombre: $('rNombre').value.trim(), rut: leerRut($('rRut').value).normal, email: $('rMail').value.trim().toLowerCase(),
      celular: celular($('rCel').value), password: $('rPw').value,
      acepta: $('rAcepta').checked, comunicaciones: $('rCom').checked,
      ...(empresa ? {
        representante: $('rRep').checked,
        empresa: { rut: leerRut($('rEmpRut').value).normal, razon_social: $('rRazon').value.trim(), giro: $('rGiro').value.trim() }
      } : {})
    };
    const btn = $('btnRegistro');
    btn.disabled = true; btn.textContent = 'Enviando…';
    try {
      const r = await api('/registro', datos);
      aviso('registroOk', r.mensaje);
      $('rPw').value = ''; $('rPw2').value = ''; $('rPwNivel').style.width = '0';
      btn.textContent = 'Correo enviado';
      setTimeout(() => { btn.disabled = false; btn.textContent = 'Reenviar el correo'; }, 30000);
    } catch (err) {
      aviso('registroError', err.message);
      btn.disabled = false; btn.textContent = 'Crear mi cuenta';
    }
  });

  // Enlace del correo: /mi-cuenta?clave=<token>
  let tokenClave = null;
  $('claveForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const pw = $('nPw').value, pw2 = $('nPw2').value;
    if (pw.length < 8) return aviso('claveError', 'La contraseña debe tener al menos 8 caracteres.');
    if (pw !== pw2) return aviso('claveError', 'Las contraseñas no coinciden.');
    const btn = $('btnClave');
    btn.disabled = true; btn.textContent = 'Guardando…';
    aviso('claveError');
    try {
      const { cliente } = await api('/clave/definir', { token: tokenClave, password: pw });
      tokenClave = null;
      mostrarPanel(cliente);
    } catch (err) {
      if (err.status === 401) mostrarAcceso({ error: err.message });
      else aviso('claveError', err.message);
    } finally {
      btn.disabled = false; btn.textContent = 'Guardar e ingresar';
    }
  });

  document.addEventListener('click', (e) => {
    const t = e.target.closest('[data-tipo],[data-modo],[data-registro],[data-volver],[data-pw]');
    if (!t) return;
    if (t.dataset.pw) {
      const el = $(t.dataset.pw);
      el.type = el.type === 'password' ? 'text' : 'password';
      t.textContent = el.type === 'password' ? 'Mostrar' : 'Ocultar';
    } else if (t.dataset.tipo) mostrarFormulario(t.dataset.tipo, 'ingresar');
    else if (t.dataset.registro) mostrarRegistro(t.dataset.registro);
    else if (t.dataset.modo) mostrarFormulario(acceso.tipo, t.dataset.modo);
    else mostrarAcceso();
  });

  /* ---------- panel ---------- */
  function setTab(id) {
    document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('on', t.dataset.tab === id));
    document.querySelectorAll('.view').forEach((v) => v.classList.toggle('on', v.id === 'v-' + id));
  }

  function resumen(p) {
    // Igual que el CRM: un contrato vencido que ya tiene un contrato posterior se considera renovado
    const abiertos = p.contratos.filter((k) => ['activo', 'pendiente'].includes(k.estado));
    const renovado = (k) => k.dias < 0 && abiertos.some((k2) => k2 !== k && k2.vence > k.vence);
    const tarjetasK = abiertos.filter((k) => !renovado(k));
    const vigentes = abiertos.filter((k) => k.dias >= 0);
    const porVencer = tarjetasK.filter((k) => k.dias !== null && k.dias <= 30).sort((a, b) => a.dias - b.dias);
    const saldoTotal = p.contratos.reduce((s, k) => s + Math.max(0, k.saldo || 0), 0);
    const tramite = p.documentos.find((d) => !['firmado', 'anulado', 'rechazado'].includes(d.estado));
    const PASOS = ['borrador', 'en_revision', 'aprobado', 'enviado_firma', 'firmado'];
    const TXT = { borrador: 'Documento en preparación', en_revision: 'Revisión de un ejecutivo', aprobado: 'Aprobado para firma', enviado_firma: 'Su firma electrónica', firmado: 'Documento firmado' };

    const aviso = porVencer.length ? `
      <div class="alert ${porVencer[0].dias < 0 ? 'bad' : ''}">
        <div class="ai">!</div>
        <div>
          <div class="at">${porVencer[0].dias < 0 ? 'Su servicio venció' : 'Su servicio vence pronto'}: ${esc(porVencer[0].servicios.map((s) => s.nombre).join(', '))}</div>
          <div class="ad">Contrato ${esc(porVencer[0].folio)} · ${porVencer[0].dias < 0 ? `venció el ${fecha(porVencer[0].vence)}` : `vence el ${fecha(porVencer[0].vence)} (${porVencer[0].dias === 0 ? 'hoy' : `en ${porVencer[0].dias} día${porVencer[0].dias === 1 ? '' : 's'}`})`}.
          Para renovar, contacte a su ejecutivo${porVencer[0].ejecutivo ? ` (${esc(porVencer[0].ejecutivo)})` : ''} o escríbanos a info@easyoffice.cl.</div>
        </div>
      </div>` : '';

    const tarjetas = tarjetasK.length ? tarjetasK.map((k) => {
      const total = Math.max(1, (new Date(k.vence) - new Date(k.inicio)) / 864e5);
      const pasado = Math.min(100, Math.max(0, Math.round((total - Math.max(0, k.dias)) / total * 100)));
      const nivel = k.dias <= 7 ? 'low' : k.dias <= 30 ? 'mid' : '';
      return `
        <div class="svc">
          <div class="svc-h"><span class="t">${esc(k.servicios[0]?.nombre || 'Servicio')}${k.servicios.length > 1 ? ` +${k.servicios.length - 1}` : ''}</span>
            ${k.dias < 0 ? '<span class="bg red">Vencido</span>' : k.dias <= 30 ? '<span class="bg amb">Por vencer</span>' : k.estado === 'pendiente' ? '<span class="bg blu">Pendiente</span>' : '<span class="bg grn">Activo</span>'}</div>
          <div class="svc-b">
            <div class="kv"><span class="k">Contrato</span><span class="v mono">${esc(k.folio)}</span></div>
            <div class="kv"><span class="k">Servicios</span><span class="v">${esc(k.servicios.map((s) => s.nombre).join(' · '))}</span></div>
            <div class="kv"><span class="k">Sucursal</span><span class="v">${esc(k.sucursal)}</span></div>
            <div class="kv"><span class="k">Vigente hasta</span><span class="v" ${k.dias <= 30 ? 'style="color:var(--amber)"' : ''}>${fecha(k.vence)}</span></div>
            <div class="kv"><span class="k">Saldo por pagar</span><span class="v">${k.saldo > 0 ? `<span style="color:var(--red)">${clp(k.saldo)}</span> + IVA` : 'Al día'}</span></div>
            <div class="prog"><i class="${nivel}" style="width:${pasado}%"></i></div>
            <div class="prog-l"><span>Desde ${fecha(k.inicio)}</span><span>${k.dias < 0 ? `venció hace ${-k.dias} día${k.dias === -1 ? '' : 's'}` : `${k.dias} día${k.dias === 1 ? '' : 's'} restantes`}</span></div>
          </div>
        </div>`;
    }).join('') : '<div class="panel"><div class="empty">No tiene servicios vigentes. <a class="link" href="/contratar">Contrate en línea</a>.</div></div>';

    const pasos = tramite ? PASOS.map((s, i) => {
      const actual = PASOS.indexOf(tramite.estado);
      const cls = i < actual ? 'done' : i === actual ? 'now' : '';
      return `<div class="st ${cls}"><div class="sd">${i < actual ? '✓' : i === actual ? '…' : i + 1}</div><div><div class="t">${TXT[s]}</div></div><div class="r">${i < actual ? 'Listo' : i === actual ? 'En curso' : 'Pendiente'}</div></div>`;
    }).join('') : '';

    $('v-resumen').innerHTML = `
      ${aviso}
      <div class="sh"><h2>Mis servicios</h2><p>Lo que tiene contratado con Easy Office, con su vigencia real.</p></div>
      <div class="g3 mb20">${tarjetas}</div>
      <div class="g2">
        <div class="panel">
          <h3>Trámite en curso</h3>
          ${tramite ? `<div class="ph">${esc(tramite.tipo)}${tramite.folio ? ' · contrato ' + esc(tramite.folio) : ''}</div><div class="steps">${pasos}</div>`
            : '<div class="ph">No tiene trámites en curso.</div>'}
        </div>
        <div class="panel">
          <h3>Estado de cuenta</h3>
          <div class="ph">Valores netos de sus contratos; los montos se facturan más IVA.</div>
          <div class="kv"><span class="k">Contratos vigentes</span><span class="v">${vigentes.length}</span></div>
          <div class="kv"><span class="k">Saldo pendiente</span><span class="v" ${saldoTotal > 0 ? 'style="color:var(--red)"' : ''}>${saldoTotal > 0 ? clp(saldoTotal) : 'Al día'}</span></div>
          <div class="kv"><span class="k">Último pago</span><span class="v">${p.pagos.find((x) => x.estado === 'pagado') ? `${clp(p.pagos.find((x) => x.estado === 'pagado').monto)} · ${fecha(p.pagos.find((x) => x.estado === 'pagado').fecha)}` : '—'}</span></div>
          <button class="btn btn-o btn-w" style="margin-top:14px;" data-tab="pagos">Ver todos los pagos</button>
        </div>
      </div>`;
  }

  /* ---------- documentos: borrador con marca de agua → aceptar o enviar un ticket ---------- */
  const REVISION = {
    por_revisar: ['amb', 'Por revisar'], aceptado: ['grn', 'Aceptado'], objetado: ['red', 'Ticket enviado']
  };
  const TICKET = { abierto: ['amb', 'Recibido'], en_proceso: ['blu', 'En proceso'], resuelto: ['grn', 'Respondido'], cerrado: ['gry', 'Cerrado'] };
  let motivos = {};

  function accionDoc(d) {
    if (d.estado_cliente === 'por_revisar') return `<button class="btn btn-g btn-row" data-revisar="${d.id}">Revisar borrador</button>`;
    if (d.firma?.enlace) return `<a class="btn btn-g btn-row" href="${esc(d.firma.enlace)}" target="_blank" rel="noopener">Firmar ahora</a>`;
    if (d.con_firmado) {
      return `<a class="btn btn-g btn-row" href="/api/cliente/documentos/${d.id}/archivo" download>Descargar PDF firmado</a>
        ${d.codigo ? `<a class="btn btn-o btn-row" href="/verificar?codigo=${encodeURIComponent(d.codigo)}" target="_blank" rel="noopener">Verificar</a>` : ''}`;
    }
    if (d.estado_cliente === 'aceptado') return `<a class="btn btn-o btn-row" href="/api/cliente/documentos/${d.id}/archivo" download>Descargar PDF</a>`;
    if (d.estado_cliente === 'objetado') return `<button class="btn btn-o btn-row" data-revisar="${d.id}">Ver borrador</button>`;
    return '<span class="sb">En preparación</span>';
  }

  // Bolsas y planes con firmas incluidas (v_saldo_firmas)
  function saldoFirmas(s) {
    if (!s) return '';
    const MOV = { compra: 'Compra', consumo: 'Firma usada', ajuste: 'Ajuste' };
    return `<div class="panel" style="padding:16px 22px;margin-bottom:20px;">
      <div style="display:flex;justify-content:space-between;align-items:baseline;gap:10px;flex-wrap:wrap;">
        <h3 style="font-size:16px;">Saldo de firmas electrónicas</h3>
        <span class="sb">${s.vence ? `Vigentes hasta el ${fecha(s.vence)}` : ''}</span></div>
      <div class="saldo-f"><div><b>${s.disponibles}</b><span>disponibles</span></div><div><b>${s.consumidas}</b><span>usadas</span></div><div><b>${s.compradas}</b><span>compradas</span></div></div>
      ${s.movimientos.length ? `<div class="sb" style="margin-top:8px;">Últimos movimientos: ${s.movimientos.slice(0, 5).map((m) => `${fecha(m.fecha)} · ${MOV[m.motivo] || m.motivo} ${m.cantidad > 0 ? '+' : ''}${m.cantidad}`).join(' · ')}</div>` : ''}
    </div>`;
  }

  async function documentos(p) {
    const porRevisar = p.documentos.filter((d) => d.estado_cliente === 'por_revisar');
    const firma = p.documentos.filter((d) => d.estado === 'enviado_firma').length;
    const paraMi = p.documentos.filter((d) => d.firma?.enlace);
    const n = porRevisar.length + firma;
    $('bDocs').hidden = !n; $('bDocs').textContent = n;
    let tickets = [], corr = [];
    try { ({ tickets, motivos } = await api('/tickets')); } catch { /* sin tickets */ }
    try { ({ correspondencia: corr } = await api('/correspondencia')); } catch { /* sin correspondencia */ }
    const sinLeer = corr.filter((c) => !c.leida && ['digitalizada', 'notificada'].includes(c.estado));
    if (sinLeer.length) { $('bDocs').hidden = false; $('bDocs').textContent = n + sinLeer.length; }
    const TIPO_C = { fiscal: 'Fiscal (SII)', judicial: 'Judicial', laboral: 'Laboral', municipal: 'Municipal', bancaria: 'Bancaria', comercial: 'Comercial', otra: 'Otra' };
    const seccionCorr = corr.length ? `
      <div class="sh" style="margin-top:26px;"><h2 style="font-size:18px;">Correspondencia en su domicilio tributario</h2>
        <p>Cartas y notificaciones que recibimos por usted. Las urgentes (fiscales, judiciales y laborales) revíselas hoy.</p></div>
      <div class="panel tbl-wrap" style="padding:10px 22px;"><table>
        <thead><tr><th>Recibida</th><th>Remitente</th><th>Tipo</th><th>Estado</th><th></th></tr></thead>
        <tbody>${corr.map((c) => `<tr>
          <td>${fecha(c.recibida)}</td><td class="nm">${esc(c.remitente)}${c.descripcion ? `<div class="sb">${esc(c.descripcion)}</div>` : ''}</td>
          <td>${esc(TIPO_C[c.tipo] || c.tipo)}${c.urgente ? ' <span class="bg red">Urgente</span>' : ''}</td>
          <td>${c.estado === 'retirada' ? '<span class="bg gry">Retirada</span>' : c.estado === 'devuelta' ? '<span class="bg gry">Devuelta</span>'
            : c.leida ? '<span class="bg grn">Vista</span>' : '<span class="bg amb">Nueva</span>'}</td>
          <td class="right">${c.con_archivo ? `<a class="btn btn-o btn-row" href="/api/cliente/correspondencia/${c.id}/archivo" target="_blank" rel="noopener">Ver escaneo</a>`
            : c.estado === 'notificada' ? '<span class="sb">Retírela en nuestra oficina</span>' : ''}</td></tr>`).join('')}</tbody>
      </table></div>` : '';
    $('v-documentos').innerHTML = `
      <div class="sh"><h2>Mis documentos</h2><p>Antes de recibir cada documento, usted revisa un borrador con marca de agua y confirma que está de acuerdo. Si algo no está correcto, envíenos un ticket y lo corregimos.</p></div>
      ${porRevisar.map((d) => `<div class="alert"><div class="ai">!</div><div><div class="at">Tiene un documento para revisar: ${esc(d.tipo)}</div>
        <div class="ad">${d.folio ? `Contrato ${esc(d.folio)} · ` : ''}publicado el ${fecha(d.publicado)}. Revise el borrador y acéptelo para recibir el documento final.</div></div>
        <div class="aa"><button class="btn btn-g" data-revisar="${d.id}">Revisar ahora</button></div></div>`).join('')}
      ${paraMi.map((d) => `<div class="alert ok"><div class="ai">✎</div><div><div class="at">Firme su documento: ${esc(d.tipo)}</div>
        <div class="ad">Usted lo aceptó y ya está en la plataforma de firma electrónica. También le enviamos el enlace a su correo.</div></div>
        <div class="aa"><a class="btn btn-g" href="${esc(d.firma.enlace)}" target="_blank" rel="noopener">Firmar ahora</a></div></div>`).join('')}
      ${firma > paraMi.length ? `<div class="alert ok"><div class="ai">✎</div><div><div class="at">${firma - paraMi.length} documento(s) esperando la firma de otra persona</div>
        <div class="ad">${p.documentos.filter((d) => d.estado === 'enviado_firma' && !d.firma?.enlace).map((d) => `${esc(d.tipo)}: ${(d.firma?.firmantes || []).filter((x) => x.estado === 'pendiente').map((x) => esc(x.nombre)).join(', ') || 'firmantes'}`).join(' · ')}</div></div></div>` : ''}
      ${saldoFirmas(p.firmas)}
      <div class="panel tbl-wrap" style="padding:10px 22px;"><table>
        <thead><tr><th>Documento</th><th>Contrato</th><th>Emitido</th><th>Su revisión</th><th>Estado</th><th>Código</th><th></th></tr></thead>
        <tbody>${p.documentos.length ? p.documentos.map((d) => `<tr>
          <td class="nm">${esc(d.tipo)}</td><td class="mono">${esc(d.folio || '—')}</td><td>${fecha(d.generado)}</td>
          <td>${d.estado_cliente ? badge(REVISION, d.estado_cliente) + (d.aceptado ? `<div class="sb">${fecha(d.aceptado)}</div>` : '') : '<span class="sb">—</span>'}</td>
          <td>${badge(DOC, d.estado)}${d.firmado ? `<div class="sb">${fecha(d.firmado)}</div>` : ''}</td>
          <td class="mono">${esc(d.codigo || '—')}</td><td class="right">${accionDoc(d)}</td></tr>`).join('')
          : '<tr><td colspan="7" class="empty">Aún no tiene documentos.</td></tr>'}</tbody>
      </table></div>
      ${seccionCorr}
      <div class="sh" style="margin-top:26px;display:flex;justify-content:space-between;align-items:flex-end;gap:12px;flex-wrap:wrap;">
        <div><h2 style="font-size:18px;">Mis tickets</h2><p>Reclamos sobre documentos y consultas a la administración.</p></div>
        <button class="btn btn-o" data-ticket-nuevo>Enviar una consulta</button>
      </div>
      ${tickets.length ? tickets.map((t) => {
        // Abierto por defecto si Easy Office le escribió y espera su lectura o respuesta
        const nuevo = t.ultimo_autor === 'personal' && !['cerrado'].includes(t.estado);
        return `<details class="panel tk" ${nuevo ? 'open' : ''}>
          <summary class="tk-h"><b>#${t.id} · ${esc(motivos[t.motivo] || t.motivo)}</b> ${badge(TICKET, t.estado)}
            ${nuevo ? '<span class="bg grn">Nueva respuesta</span>' : ''}
            <span class="sb">${fecha(t.creado_en)}${t.documento ? ` · ${esc(t.documento)}` : ''} · ${t.mensajes || 1} mensaje(s)</span></summary>
          ${conversacion(t.conversacion || [])}
          ${t.estado === 'cerrado' ? '<p class="sb" style="margin:10px 0 0;">Este ticket está cerrado. Si necesita algo más, envíe una nueva consulta.</p>' : `
          <div class="chat-resp">
            <textarea rows="2" maxlength="4000" placeholder="Escriba su respuesta…" data-tk-texto="${t.id}"></textarea>
            <div class="chat-acc"><button class="btn btn-g" data-tk-responder="${t.id}">Enviar</button></div>
          </div>`}
        </details>`;
      }).join('') : '<div class="panel"><div class="empty">No ha enviado tickets.</div></div>'}`;
  }

  // Conversación de un ticket: usted a la derecha, Easy Office a la izquierda, los cambios de estado al centro
  const horaCorta = (s) => (s ? `${fecha(s)} ${s.slice(11, 16)}` : '');
  function conversacion(mensajes) {
    return `<div class="chat">${mensajes.map((m) => m.autor_tipo === 'sistema'
      ? `<div class="msg sistema">${esc(m.texto)} · ${horaCorta(m.fecha)}</div>`
      : `<div class="msg ${m.autor_tipo === 'cliente' ? 'mio' : 'otro'}">
          <div class="quien">${m.autor_tipo === 'cliente' ? 'Usted' : `${esc(m.autor)} · Easy Office`}</div>
          <div class="txt">${esc(m.texto)}</div><div class="cuando">${horaCorta(m.fecha)}</div></div>`).join('')}</div>`;
  }

  // Formulario de ticket (sobre un documento o una consulta general)
  function formTicket(doc) {
    return `
      <div class="gf"><label for="tkMotivo">Motivo</label>
        <select id="tkMotivo">${Object.entries(motivos).filter(([k]) => doc || k === 'otro' || k === 'falta_informacion')
          .map(([k, t]) => `<option value="${k}">${esc(t)}</option>`).join('')}</select></div>
      <div class="gf"><label for="tkDetalle">Cuéntenos qué hay que corregir</label>
        <textarea id="tkDetalle" rows="4" maxlength="4000" placeholder="${doc ? 'Ej: el giro de la empresa es otro, falta el segundo apellido…' : 'Escriba su consulta'}"></textarea></div>
      <div class="aviso-error" id="tkError" hidden></div>`;
  }

  function cerrarRevision() { $('revision').hidden = true; $('revision').innerHTML = ''; document.body.classList.remove('con-revision'); }

  async function abrirRevision(id) {
    const doc = documentosPanel.find((d) => d.id === Number(id));
    if (!doc) return;
    const editable = doc.estado_cliente === 'por_revisar';
    const r = $('revision');
    r.hidden = false;
    document.body.classList.add('con-revision');
    r.innerHTML = `
      <div class="rv">
        <div class="rv-h">
          <div><div class="rv-t">${esc(doc.tipo)}${doc.folio ? ` · ${esc(doc.folio)}` : ''}</div>
            <div class="sb">${editable ? 'Borrador para su revisión: tiene marca de agua y no tiene validez hasta que usted lo acepte.' : 'Envió un ticket sobre este documento: le avisaremos cuando esté corregido.'}</div></div>
          <button class="rv-x" data-cerrar-rev aria-label="Cerrar">✕</button>
        </div>
        <iframe class="rv-doc" src="/api/cliente/documentos/${doc.id}/borrador" title="Borrador del documento"></iframe>
        <div class="rv-f" id="rvPie">${editable ? `
          <label class="chk rv-chk"><input type="checkbox" id="rvAcepto"> He leído el borrador completo y estoy de acuerdo con su contenido.</label>
          <div class="aviso-error" id="rvError" hidden></div>
          <div class="rv-acc">
            <button class="btn btn-o" data-objetar>No estoy de acuerdo</button>
            <button class="btn btn-g" data-aceptar disabled>Aceptar y recibir el documento</button>
          </div>` : '<div class="rv-acc"><button class="btn btn-o" data-cerrar-rev>Cerrar</button></div>'}
        </div>
      </div>`;
    if (!editable) return;
    $('rvAcepto').addEventListener('change', (e) => { r.querySelector('[data-aceptar]').disabled = !e.target.checked; });
    r.querySelector('[data-aceptar]').addEventListener('click', async (e) => {
      e.target.disabled = true;
      try {
        const r = await api(`/documentos/${doc.id}/aceptar`, { acepto: $('rvAcepto').checked });
        // Aceptado, pasa solo a la firma electrónica (si la plataforma está activa)
        $('rvPie').innerHTML = r.en_firma
          ? `<div class="aviso-ok">Gracias. Aceptó el documento y quedó listo para su firma electrónica: le enviamos el enlace a su correo y también lo verá en "Mis documentos" con el botón "Firmar ahora".</div>`
          : `<div class="aviso-ok">Gracias. Aceptó el documento y ya puede descargarlo. Le avisaremos cuando esté listo para la firma electrónica.</div>
          <div class="rv-acc"><a class="btn btn-g" href="/api/cliente/documentos/${doc.id}/archivo" download>Descargar documento final (PDF)</a></div>`;
        recargarPanel();
      } catch (err) {
        $('rvError').hidden = false; $('rvError').textContent = err.message;
        e.target.disabled = false;
      }
    });
    r.querySelector('[data-objetar]').addEventListener('click', () => {
      $('rvPie').innerHTML = `${formTicket(doc)}
        <div class="rv-acc"><button class="btn btn-o" data-volver-rev>Volver</button><button class="btn btn-g" data-enviar-ticket>Enviar ticket</button></div>`;
      $('rvPie').querySelector('[data-volver-rev]').addEventListener('click', () => abrirRevision(doc.id));
      $('rvPie').querySelector('[data-enviar-ticket]').addEventListener('click', async (e) => {
        e.target.disabled = true;
        try {
          const t = await api(`/documentos/${doc.id}/ticket`, { motivo: $('tkMotivo').value, detalle: $('tkDetalle').value.trim() });
          $('rvPie').innerHTML = `<div class="aviso-ok">${esc(t.mensaje)}</div><div class="rv-acc"><button class="btn btn-o" data-cerrar-rev>Cerrar</button></div>`;
          recargarPanel();
        } catch (err) {
          $('tkError').hidden = false; $('tkError').textContent = err.message;
          e.target.disabled = false;
        }
      });
    });
  }

  function consultaGeneral() {
    const r = $('revision');
    r.hidden = false;
    document.body.classList.add('con-revision');
    r.innerHTML = `<div class="rv rv-chica"><div class="rv-h"><div class="rv-t">Enviar una consulta</div><button class="rv-x" data-cerrar-rev aria-label="Cerrar">✕</button></div>
      <div class="rv-f" id="rvPie">${formTicket(null)}<div class="rv-acc"><button class="btn btn-g" data-enviar-consulta>Enviar</button></div></div></div>`;
    r.querySelector('[data-enviar-consulta]').addEventListener('click', async (e) => {
      e.target.disabled = true;
      try {
        const t = await api('/tickets', { motivo: $('tkMotivo').value, detalle: $('tkDetalle').value.trim() });
        $('rvPie').innerHTML = `<div class="aviso-ok">${esc(t.mensaje)}</div><div class="rv-acc"><button class="btn btn-o" data-cerrar-rev>Cerrar</button></div>`;
        recargarPanel();
      } catch (err) {
        $('tkError').hidden = false; $('tkError').textContent = err.message;
        e.target.disabled = false;
      }
    });
  }

  function pagos(p) {
    $('v-pagos').innerHTML = `
      <div class="sh"><h2>Pagos</h2><p>Historial de pagos registrados en su cuenta. Las cuotas pendientes las puede pagar aquí en línea.</p></div>
      ${p.pagos.filter((x) => x.estado === 'pendiente' && x.contrato).map((x) => `<div class="alert"><div class="ai">$</div><div>
        <div class="at">Cuota ${x.cuota} de ${x.total_cuotas} pendiente: ${clp(x.monto)}</div><div class="ad">Contrato ${esc(x.referencia)}.</div></div>
        <div class="aa"><button class="btn btn-g" data-pagar-cuota="${x.id}">Pagar ahora</button></div></div>`).join('')}
      <div class="panel tbl-wrap" style="padding:10px 22px;"><table>
        <thead><tr><th>Fecha</th><th>Contrato</th><th>Monto</th><th>Medio</th><th>Cuota</th><th>Estado</th><th></th></tr></thead>
        <tbody>${p.pagos.length ? p.pagos.map((x) => `<tr>
          <td>${fecha(x.fecha)}</td><td class="mono">${esc(x.referencia)}</td><td class="money">${clp(x.monto)}</td>
          <td>${esc(PASARELA[x.pasarela] || x.pasarela || '—')}</td><td>${x.cuota} de ${x.total_cuotas}</td><td>${badge(PAGO, x.estado)}</td>
          <td class="right">${x.estado === 'pendiente' && x.contrato ? `<button class="btn btn-o btn-row" data-pagar-cuota="${x.id}">Pagar</button>` : ''}</td></tr>`).join('')
          : '<tr><td colspan="7" class="empty">Aún no hay pagos registrados.</td></tr>'}</tbody>
      </table></div>
      <h3 class="sub-t">Detalle por contrato</h3>
      <div class="g2e">${p.contratos.map((k) => `
        <div class="panel">
          <h3>Contrato ${esc(k.folio)}</h3>
          <div class="ph">${fecha(k.inicio)} → ${fecha(k.vence)} · ${esc(k.emisora)}</div>
          ${k.servicios.map((s) => `<div class="kv"><span class="k">${esc(s.nombre)} <span class="sb">(${esc(CICLO[s.ciclo] || s.ciclo)})</span></span><span class="v">${clp(s.precio)}</span></div>`).join('')}
          <div class="kv"><span class="k"><b>Total neto</b></span><span class="v">${clp(k.total)}</span></div>
          <div class="kv"><span class="k">Pagado</span><span class="v">${clp(k.pagado)}</span></div>
          <div class="kv"><span class="k">Saldo</span><span class="v" ${k.saldo > 0 ? 'style="color:var(--red)"' : ''}>${clp(k.saldo)}</span></div>
        </div>`).join('')}</div>`;
  }

  /* ---------- Mis datos: datos registrados y derechos sobre los datos personales (Ley 19.628 y 21.719) ---------- */
  const SOL = { recibida: ['amb', 'Recibida'], en_proceso: ['blu', 'En proceso'], respondida: ['grn', 'Respondida'], rechazada: ['red', 'Rechazada'] };
  const AYUDA_SOL = {
    acceso: 'Le informamos qué datos suyos tenemos, para qué los usamos y con quién los compartimos.',
    rectificacion: 'Corregimos un dato inexacto o incompleto. Indique cuál y el valor correcto.',
    supresion: 'Eliminamos sus datos. Los contratos, documentos y pagos se conservan solo el plazo que exige la ley tributaria; con un contrato en curso, se suprimen al terminar.',
    oposicion: 'Dejamos de usar sus datos para un fin determinado. Indique cuál.',
    portabilidad: 'Le entregamos sus datos en un formato abierto para llevarlos a otro proveedor (también puede descargarlos arriba).',
    bloqueo: 'Suspendemos temporalmente el uso de sus datos mientras se revisa una solicitud.'
  };

  async function datos(p) {
    const c = p.cliente, r = p.representante;
    let priv = null;
    try { priv = await api('/privacidad'); } catch { /* la sección de derechos se omite si falla */ }
    const com = priv?.comunicaciones;
    $('v-datos').innerHTML = `
      <div class="sh"><h2>Mis datos</h2><p>Para corregir un dato, envíe una solicitud de rectificación más abajo o contacte a su ejecutivo.</p></div>
      <div class="g2e">
        <div class="panel"><h3>${esc(c.razon_social)}</h3>
          <div class="kv"><span class="k">RUT</span><span class="v mono">${esc(c.rut)}</span></div>
          <div class="kv"><span class="k">Nombre de fantasía</span><span class="v">${esc(c.nombre_fantasia || '—')}</span></div>
          <div class="kv"><span class="k">Giro</span><span class="v">${esc(c.giro || '—')}</span></div>
          <div class="kv"><span class="k">Correo</span><span class="v">${esc(c.email || '—')}</span></div>
          <div class="kv"><span class="k">Celular</span><span class="v">${c.celular ? '+56 ' + esc(c.celular) : '—'}</span></div>
          <div class="kv"><span class="k">Cliente desde</span><span class="v">${fecha(c.desde)}</span></div>
        </div>
        <div class="panel"><h3>Representante legal</h3>
          ${r ? `<div class="kv"><span class="k">Nombre</span><span class="v">${esc(r.nombre)}</span></div>
            <div class="kv"><span class="k">RUT</span><span class="v mono">${esc(r.rut)}</span></div>
            <div class="kv"><span class="k">Domicilio</span><span class="v">${esc(r.domicilio || '—')}</span></div>` : '<div class="empty">Sin representante registrado.</div>'}
        </div>
      </div>
      ${priv ? `
      <h3 class="sub-t" id="derechos">Sus datos personales</h3>
      <div class="g2e">
        <div class="panel"><h3>Copia de sus datos</h3>
          <div class="ph">Descargue todo lo que tenemos registrado sobre usted (datos, contratos, pagos, documentos y solicitudes) en un archivo JSON, un formato abierto que puede llevar a otro proveedor.</div>
          <a class="btn btn-o" href="/api/cliente/privacidad/mis-datos" download>Descargar mis datos</a>
        </div>
        <div class="panel"><h3>Novedades y ofertas por correo</h3>
          <div class="ph">${com?.acepta_comunicaciones
            ? `Usted aceptó recibirlas el ${fecha(com.consentimiento_en)}. Puede dejar de recibirlas cuando quiera; los avisos de su servicio (vencimientos, documentos, pagos) le siguen llegando.`
            : 'No le enviamos novedades ni ofertas. Los avisos de su servicio (vencimientos, documentos, pagos) le llegan igual.'}</div>
          <button class="btn ${com?.acepta_comunicaciones ? 'btn-o' : 'btn-g'}" data-comunicaciones="${com?.acepta_comunicaciones ? 'no' : 'si'}">${com?.acepta_comunicaciones ? 'Dejar de recibirlas' : 'Quiero recibirlas'}</button>
        </div>
      </div>
      <div class="panel">
        <h3>Ejercer un derecho sobre sus datos</h3>
        <div class="ph">Acceso, rectificación, supresión, oposición, portabilidad o bloqueo. Le respondemos por correo dentro de 30 días. Más información en la <a href="/privacidad" target="_blank" rel="noopener">política de privacidad</a>.</div>
        <div class="f" style="margin-bottom:12px;"><label for="solTipo">Solicitud</label>
          <select id="solTipo">${Object.entries(priv.tipos).map(([k, txt]) => `<option value="${k}">${esc(txt)}</option>`).join('')}</select>
          <span class="hint" id="solAyuda">${esc(AYUDA_SOL.acceso)}</span></div>
        <div class="f" style="margin-bottom:12px;"><label for="solDetalle">Detalle <span id="solOpc">(opcional)</span></label>
          <textarea id="solDetalle" rows="3" maxlength="2000"></textarea></div>
        <div class="aviso-error" id="solError" hidden></div>
        <div class="aviso-ok" id="solOk" hidden></div>
        <button class="btn btn-g" id="solEnviar">Enviar solicitud</button>
        ${priv.solicitudes.length ? `<h3 style="margin-top:22px;">Mis solicitudes</h3>
        <div class="tbl-wrap"><table><thead><tr><th>Fecha</th><th>Solicitud</th><th>Plazo</th><th>Estado</th><th>Respuesta</th></tr></thead><tbody>
          ${priv.solicitudes.map((s) => `<tr><td>${fecha(s.recibida)}</td><td>${esc(priv.tipos[s.tipo] || s.tipo)}${s.detalle ? `<div class="sb">${esc(s.detalle)}</div>` : ''}</td>
            <td>${fecha(s.plazo)}</td><td>${badge(SOL, s.estado)}</td><td style="white-space:pre-line;">${esc(s.respuesta || '—')}</td></tr>`).join('')}
        </tbody></table></div>` : ''}
      </div>` : ''}`;
    if (!priv) return;
    const tipo = $('solTipo');
    tipo.addEventListener('change', () => {
      $('solAyuda').textContent = AYUDA_SOL[tipo.value];
      $('solOpc').textContent = ['rectificacion', 'oposicion'].includes(tipo.value) ? '(obligatorio)' : '(opcional)';
    });
    $('solEnviar').addEventListener('click', async (e) => {
      if (tipo.value === 'supresion' && !confirm('¿Pedir la eliminación de sus datos? Si se aplica, perderá el acceso a Mi cuenta.')) return;
      aviso('solError', ''); aviso('solOk', '');
      e.target.disabled = true;
      try {
        const r = await api('/privacidad/solicitudes', { tipo: tipo.value, detalle: $('solDetalle').value.trim() });
        await datos(p);
        aviso('solOk', r.mensaje);
        $('solOk').scrollIntoView({ block: 'center' });
      } catch (err) {
        aviso('solError', err.message);
        e.target.disabled = false;
      }
    });
    document.querySelector('[data-comunicaciones]').addEventListener('click', async (e) => {
      e.target.disabled = true;
      try {
        await api('/privacidad/comunicaciones', { acepta: e.target.dataset.comunicaciones === 'si' });
        await datos(p);
      } catch (err) { e.target.disabled = false; alert(err.message); }
    });
  }

  let documentosPanel = [];
  async function recargarPanel() {
    const p = await api('/panel');
    documentosPanel = p.documentos;
    resumen(p); await documentos(p); pagos(p); await datos(p);
  }

  /* Actualización automática: al cambiar de pestaña, cada 60 s y al volver a la pestaña del navegador.
     No interrumpe: espera si está abierta la revisión de un documento o si el cliente está escribiendo
     (un ticket o una respuesta), y deja abiertas las conversaciones que tenía desplegadas. */
  let actualizando = false, ultimaActualizacion = 0;
  async function actualizarPanel() {
    if (actualizando || $('panelWrap').hidden || !$('revision').hidden || document.visibilityState !== 'visible') return;
    const escribiendo = [...$('panelWrap').querySelectorAll('textarea, input:not([type=checkbox])')]
      .some((x) => x === document.activeElement || x.value.trim());
    if (escribiendo) return;
    const abiertos = [...document.querySelectorAll('details[open] [data-tk-texto]')].map((x) => x.dataset.tkTexto);
    actualizando = true;
    try {
      await recargarPanel();
      ultimaActualizacion = Date.now();
      abiertos.forEach((id) => document.querySelector(`[data-tk-texto="${id}"]`)?.closest('details')?.setAttribute('open', ''));
    } catch (err) {
      if (err.status === 401) mostrarAcceso({ error: 'Su sesión expiró. Ingrese nuevamente.' });
    } finally { actualizando = false; }
  }
  setInterval(actualizarPanel, 60 * 1000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && Date.now() - ultimaActualizacion > 10 * 1000) actualizarPanel();
  });

  async function mostrarPanel(cliente) {
    $('gate').hidden = true;
    $('tabs').hidden = false;
    $('panelWrap').hidden = false;
    $('userbox').hidden = false;
    $('userboxOut').hidden = true;
    $('cuAvatar').textContent = iniciales(cliente.razon_social);
    $('cuNombre').textContent = cliente.razon_social;
    $('cuDetalle').textContent = `RUT ${cliente.rut} · ${cliente.email}`;
    $('v-resumen').innerHTML = '<div class="panel"><div class="empty">Cargando su cuenta…</div></div>';
    setTab('resumen');
    try {
      await recargarPanel();
      ultimaActualizacion = Date.now();
    } catch (err) {
      if (err.status === 401) return mostrarAcceso({ error: 'Su sesión expiró. Ingrese nuevamente.' });
      $('v-resumen').innerHTML = `<div class="panel"><div class="empty" style="color:var(--red)">${esc(err.message)}</div></div>`;
    }
  }

  document.addEventListener('click', async (e) => {
    const t = e.target.closest('[data-tab],[data-action="logout"],[data-revisar],[data-cerrar-rev],[data-ticket-nuevo],[data-pagar-cuota],[data-tk-responder]');
    if (!t) return;
    // Responder en la conversación de un ticket
    if (t.dataset.tkResponder) {
      const caja = document.querySelector(`[data-tk-texto="${t.dataset.tkResponder}"]`);
      if (!caja.value.trim()) return caja.focus();
      t.disabled = true;
      try {
        await api(`/tickets/${t.dataset.tkResponder}/mensajes`, { texto: caja.value.trim() });
        await recargarPanel();
        setTab('documentos');
        document.querySelector(`[data-tk-texto="${t.dataset.tkResponder}"]`)?.closest('details')?.setAttribute('open', '');
      } catch (err) { t.disabled = false; alert(err.message); }
      return;
    }
    if (t.dataset.revisar) return abrirRevision(t.dataset.revisar);
    // Cuota pendiente: a la pasarela de pago, que vuelve a Mi cuenta
    if (t.dataset.pagarCuota) {
      t.disabled = true;
      try { location.assign((await api(`/pagos/${t.dataset.pagarCuota}/pagar`, {})).pago.url); } catch (err) { t.disabled = false; alert(err.message); }
      return;
    }
    if ('cerrarRev' in t.dataset) return cerrarRevision();
    if ('ticketNuevo' in t.dataset) return consultaGeneral();
    if (t.dataset.tab) { setTab(t.dataset.tab); return actualizarPanel(); }   // la pestaña muestra lo último
    await api('/salir', {}).catch(() => {});
    mostrarAcceso({ ok: 'Cerró su sesión.' });
  });

  /* ---------- inicio ---------- */
  (async () => {
    const registroToken = new URLSearchParams(location.search).get('registro');
    if (registroToken) {
      history.replaceState(null, '', '/mi-cuenta'); // el token no queda en el historial
      try {
        const { cliente } = await api('/registro/confirmar', { token: registroToken });
        return mostrarPanel(cliente);
      } catch (err) {
        return mostrarAcceso({ error: err.message });
      }
    }
    const token = new URLSearchParams(location.search).get('clave');
    if (token) {
      history.replaceState(null, '', '/mi-cuenta'); // el token no queda en el historial
      tokenClave = token;
      verPaso('claveForm');
      return $('nPw').focus();
    }
    try {
      const { cliente } = await api('/yo');
      mostrarPanel(cliente);
    } catch {
      mostrarAcceso();
    }
  })();
})();
