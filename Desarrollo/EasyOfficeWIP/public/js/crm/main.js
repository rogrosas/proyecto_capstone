/* =========================================================
   CRM · arranque: sesión, menú lateral y carga de módulos.
   Cada módulo exporta { id, titulo, sub(), render(el) } y vive
   en js/crm/modulos/. Navegación por hash: /crm#contratos
   ========================================================= */
import { $, esc, iniciales, toast } from './util.js';
import { api, post, onSesionExpirada } from './api.js';
import { estado, nav, tiene } from './estado.js';
import { cerrarModal, cerrarTodo } from './modal.js';

import dashboard from './modulos/dashboard.js';
import clientes from './modulos/clientes.js';
import contratos from './modulos/contratos.js';
import renovaciones from './modulos/renovaciones.js';
import documentos from './modulos/documentos.js';
import tickets from './modulos/tickets.js';
import ventas from './modulos/ventas.js';
import auditoria from './modulos/auditoria.js';
import administracion from './modulos/administracion.js';
import tienda from './modulos/tienda.js';
import correspondencia from './modulos/correspondencia.js';
import privacidad from './modulos/privacidad.js';
import { abrirSeguridad } from './modulos/seguridad.js';

const MODULOS = [dashboard, clientes, contratos, renovaciones, documentos, tickets, privacidad, ventas, correspondencia, tienda, auditoria, administracion];
let actual = 'dashboard';

// Un módulo con permisos se muestra si el rol tiene al menos uno de ellos
function visibles() {
  return MODULOS.filter((m) => !m.permisos || m.permisos.some(tiene));
}

function renderMenu() {
  $('nav').innerHTML = visibles().map((m) => {
    const n = m.cnt && estado.conteos[m.cnt];
    return `<button class="nv ${m.id === actual ? 'on' : ''}" data-view="${m.id}">
      <svg class="ic" viewBox="0 0 16 16" fill="none" aria-hidden="true"><rect x="1.5" y="1.5" width="13" height="13" rx="2" stroke="currentColor" stroke-width="1.4"/><path d="M4.6 8.2l2.1 2.1 4.4-4.4" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>
      ${esc(m.titulo)}${n ? `<span class="cnt ${m.verde ? 'g' : ''}">${n.toLocaleString('es-CL')}</span>` : ''}</button>`;
  }).join('');
}

async function ir(id, filtros) {
  const m = visibles().find((x) => x.id === id) || dashboard;
  if (filtros) estado.filtros[m.id] = filtros;
  actual = m.id;
  if (location.hash !== '#' + m.id) history.replaceState(null, '', '#' + m.id);
  cerrarModal();
  renderMenu();
  $('tt').textContent = m.titulo;
  $('ts').textContent = m.sub();
  const vista = $('vista');
  vista.innerHTML = '';
  window.scrollTo({ top: 0 });
  try {
    await m.render(vista, { refrescarMenu: renderMenu });
  } catch (err) {
    if (err.message !== 'sesion') vista.innerHTML = `<div class="panel"><div class="empty err">${esc(err.message)}</div></div>`;
  }
}
nav.ir = ir;

/* ---------- sesión ---------- */
// Tarjetas de acceso: ingreso, código de dos pasos, olvido de contraseña y nueva contraseña
function verTarjeta(id) {
  for (const t of ['loginForm', 'codigoForm', 'olvidoForm', 'claveForm']) $(t).hidden = t !== id;
}
const mensaje = (id, texto) => { $(id).hidden = !texto; $(id).textContent = texto || ''; };
let desafio = null;

function mostrarLogin(msg) {
  estado.usuario = null;
  estado.opciones = null;
  cerrarModal();
  $('app').hidden = true;
  $('gate').hidden = false;
  verTarjeta('loginForm');
  mensaje('loginError', msg);
}
onSesionExpirada(mostrarLogin);

function mostrarRol(u) {
  const rol = String(u.rol || '');
  $('rolBadge').textContent = u.admin ? 'Administrador' : rol.charAt(0).toUpperCase() + rol.slice(1);
  $('rolBadge').className = 'bg ' + (u.admin ? 'grn' : 'gry');
  $('rolBadge').title = u.admin ? 'Administrador: todos los permisos' : u.permisos?.length ? 'Permisos: ' + u.permisos.join(', ') : 'Sin permisos asignados';
  $('sessName').textContent = `${u.nombre} · ${u.rol}`;
}

function entrar(u) {
  estado.usuario = u;
  $('gate').hidden = true;
  $('app').hidden = false;
  $('whoAv').textContent = iniciales(u.nombre);
  $('whoName').textContent = u.nombre;
  $('whoMail').textContent = u.email;
  mostrarRol(u);
  $('gPw').value = '';
  ir(location.hash.slice(1) || 'dashboard');
}

$('loginForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = $('btnLogin');
  btn.disabled = true;
  btn.textContent = 'Ingresando…';
  try {
    const r = await api('/login', { metodo: 'POST', datos: { email: $('gMail').value, password: $('gPw').value } });
    if (r.requiereCodigo) {
      desafio = r.desafio;
      $('gPw').value = '';
      verTarjeta('codigoForm');
      mensaje('codigoError');
      $('gCodigo').value = '';
      $('gCodigo').focus();
      return;
    }
    entrar(r.usuario);
  } catch (err) {
    mostrarLogin(err.message);
  } finally {
    btn.disabled = false;
    btn.textContent = 'Ingresar';
  }
});

$('codigoForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('btnCodigo').disabled = true;
  try {
    const { usuario } = await api('/login/codigo', { metodo: 'POST', datos: { desafio, codigo: $('gCodigo').value.replace(/\s/g, '') } });
    desafio = null;
    entrar(usuario);
  } catch (err) {
    // Vencido o demasiados intentos: vuelve al ingreso
    if (/Ingrese de nuevo|venció|Escriba de nuevo/.test(err.message)) mostrarLogin(err.message);
    else mensaje('codigoError', err.message);
  } finally {
    $('btnCodigo').disabled = false;
  }
});

$('olvidoForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('btnOlvido').disabled = true;
  mensaje('olvidoError'); mensaje('olvidoOk');
  try {
    const r = await api('/clave', { metodo: 'POST', datos: { email: $('gMailOlvido').value } });
    mensaje('olvidoOk', r.mensaje);
  } catch (err) {
    mensaje('olvidoError', err.message);
  } finally {
    $('btnOlvido').disabled = false;
  }
});

$('claveForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  if ($('gNueva').value !== $('gNueva2').value) return mensaje('claveError', 'Las contraseñas no coinciden.');
  $('btnClave').disabled = true;
  try {
    const r = await api('/clave/definir', { metodo: 'POST', datos: { token: new URLSearchParams(location.search).get('clave'), password: $('gNueva').value } });
    history.replaceState(null, '', '/crm');
    mostrarLogin();
    $('loginError').hidden = true;
    toast(r.mensaje);
  } catch (err) {
    mensaje('claveError', err.message);
  } finally {
    $('btnClave').disabled = false;
  }
});

document.addEventListener('click', async (e) => {
  const t = e.target.closest('[data-view],[data-action],[data-pw],[data-olvido],[data-volver-login]');
  if (!t) return;
  if (t.dataset.view) return ir(t.dataset.view);
  if ('olvido' in t.dataset) { verTarjeta('olvidoForm'); $('gMailOlvido').value = $('gMail').value; return; }
  if ('volverLogin' in t.dataset) { desafio = null; return mostrarLogin(); }
  if (t.dataset.action === 'seguridad') return abrirSeguridad().catch((err) => { if (err.message !== 'sesion') toast(err.message, true); });
  if (t.dataset.pw) {
    const el = $(t.dataset.pw);
    const show = el.type === 'password';
    el.type = show ? 'text' : 'password';
    t.textContent = show ? 'Ocultar' : 'Mostrar';
    return;
  }
  await post('/logout').catch(() => {});
  mostrarLogin();
});

/* ---------- actualización automática ----------
   Cada 30 s (y al volver a la pestaña del navegador) la sección abierta vuelve a pedir sus datos,
   sin "Cargando…" y con los mismos filtros: así aparecen los registros nuevos sin recargar la página.
   No interrumpe: espera si hay una ventana abierta, si se está escribiendo en un campo, si la
   pestaña no se ve o si la sección lo pide (puedeActualizar, por ejemplo con clientes marcados). */
const CADA_MS = 30 * 1000;
let ultimaActualizacion = Date.now();
let actualizando = false;

// Rol y permisos vigentes: si un administrador los cambió, el menú y la sección se ajustan solos
const firma = (u) => JSON.stringify([u.rol, u.admin, [...(u.permisos || [])].sort()]);
async function revisarPermisos() {
  const r = await fetch('/api/crm/yo', { credentials: 'same-origin' });
  if (!r.ok) return false;
  const { usuario } = await r.json();
  if (!estado.usuario || firma(usuario) === firma(estado.usuario)) return false;
  estado.usuario = usuario;
  mostrarRol(usuario);
  toast('Sus permisos cambiaron: el menú se actualizó.');
  return true;
}

async function actualizarVista() {
  if (!estado.usuario || actualizando || document.visibilityState !== 'visible') return;
  if (!$('modalRaiz').hidden) return;
  try {
    if (await revisarPermisos()) { await ir(actual); ultimaActualizacion = Date.now(); return; }
  } catch { /* sin conexión: se reintenta en la próxima vuelta */ }
  const m = visibles().find((x) => x.id === actual);
  if (!m?.actualizar) return;
  const foco = document.activeElement;
  if (foco && $('vista').contains(foco) && foco.matches('input, select, textarea')) return;
  if (m.puedeActualizar && !m.puedeActualizar()) return;
  actualizando = true;
  try {
    await m.actualizar($('vista'), { refrescarMenu: renderMenu });
    ultimaActualizacion = Date.now();
  } catch { /* se reintenta en la próxima vuelta; una sesión vencida la maneja api.js */ }
  finally { actualizando = false; }
}
setInterval(actualizarVista, CADA_MS);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && Date.now() - ultimaActualizacion > 10 * 1000) actualizarVista();
});

document.addEventListener('keydown', (e) => { if (e.key === 'Escape') cerrarTodo(); });
window.addEventListener('hashchange', () => { if (estado.usuario && location.hash.slice(1) !== actual) ir(location.hash.slice(1)); });
window.addEventListener('unhandledrejection', (e) => { if (e.reason?.message && e.reason.message !== 'sesion') toast(e.reason.message, true); });

/* ---------- inicio: enlace para una nueva contraseña, o ¿sesión abierta? ---------- */
if (new URLSearchParams(location.search).get('clave')) {
  $('gate').hidden = false;
  verTarjeta('claveForm');
} else fetch('/api/crm/yo', { credentials: 'same-origin' })
  .then((r) => (r.ok ? r.json() : null))
  .then((d) => (d ? entrar(d.usuario) : mostrarLogin()))
  .catch(() => mostrarLogin());
