/* CRM · Datos personales: solicitudes de los titulares (Ley 19.628 y Ley 21.719)
   Acceso, rectificación, supresión, oposición, portabilidad y bloqueo, con plazo de respuesta de 30 días.
   La respuesta le llega al titular por correo y la ve en Mi cuenta. La supresión la aplica un rol con
   el permiso eliminar_registros: sin historial se borra; con historial se conserva lo que exige la ley
   y se bloquea el resto. */
import { get, post, patch } from '../api.js';
import { esc, fecha, fechaHora, filaVacia, toast } from '../util.js';
import { tiene } from '../estado.js';
import { abrirModal, cerrarModal, confirmar } from '../modal.js';
import { abrirFicha } from './clientes.js';

const ESTADOS = { recibida: ['amb', 'Recibida'], en_proceso: ['blu', 'En proceso'], respondida: ['grn', 'Respondida'], rechazada: ['red', 'Rechazada'] };
// Qué hacer con cada tipo (ayuda para quien responde)
const GUIA = {
  acceso: 'Indique qué datos tenemos, para qué se usan y con quién se comparten. El cliente puede descargar la copia en Mi cuenta → Mis datos.',
  rectificacion: 'Corrija el dato en la ficha del cliente y responda indicando el cambio.',
  supresion: 'Use «Aplicar supresión»: sin historial se elimina; con historial se conservan contratos, documentos y pagos el plazo legal y se bloquea el resto.',
  oposicion: 'Deje de usar los datos para el fin indicado (por ejemplo, desmarque las comunicaciones) y responda.',
  portabilidad: 'El cliente descarga sus datos en JSON desde Mi cuenta → Mis datos. Responda indicándolo o adjunte la copia por correo.',
  bloqueo: 'Suspenda el uso de los datos mientras se revisa y responda indicando hasta cuándo.'
};
let contenedor = null, tipos = {};

async function cargar({ silencioso = false } = {}) {
  const tb = contenedor.querySelector('#tbPriv');
  if (!silencioso) tb.innerHTML = filaVacia(6, 'Cargando…');
  try {
    const d = await get('/privacidad?estado=' + contenedor.querySelector('#fPriv').value);
    tipos = d.tipos;
    const vencidas = d.solicitudes.filter((s) => s.vencida).length;
    contenedor.querySelector('#ntPriv').textContent = `${d.pendientes} pendiente(s) en total${vencidas ? ` · ${vencidas} con el plazo vencido` : ''}.`;
    tb.innerHTML = d.solicitudes.length ? d.solicitudes.map((s) => {
      const [bg, txt] = ESTADOS[s.estado];
      const abierta = ['recibida', 'en_proceso'].includes(s.estado);
      return `<tr>
        <td>${fechaHora(s.recibida)}<div class="sb">#${s.id}</div></td>
        <td>${s.cliente_id ? `<button class="lnk-n" data-cliente="${s.cliente_id}">${esc(s.cliente)}</button>` : '<span class="sb">Cliente eliminado</span>'}<div class="sb">${esc(s.email)}</div></td>
        <td class="nm">${esc(tipos[s.tipo] || s.tipo)}${s.detalle ? `<div class="sb">${esc(s.detalle)}</div>` : ''}</td>
        <td>${fecha(s.plazo)}${s.vencida ? '<div class="sb rojo">Plazo vencido</div>' : ''}</td>
        <td><span class="bg ${bg}">${txt}</span>${s.respondida ? `<div class="sb">${fechaHora(s.respondida)}${s.atendida_por ? ' · ' + esc(s.atendida_por) : ''}</div>` : ''}</td>
        <td class="right acciones">${abierta
          ? `${s.tipo === 'supresion' && s.cliente_id && tiene('eliminar_registros') ? `<button class="btn btn-peligro btn-row" data-suprimir="${s.id}">Aplicar supresión</button>` : ''}
             <button class="btn btn-g btn-row" data-responder="${s.id}">Responder</button>`
          : `<button class="btn btn-o btn-row" data-ver="${s.id}">Ver respuesta</button>`}</td></tr>`;
    }).join('') : filaVacia(6, 'No hay solicitudes con este filtro.');
    tb.onclick = async (e) => {
      const b = e.target.closest('[data-cliente],[data-responder],[data-suprimir],[data-ver]');
      if (!b) return;
      const s = d.solicitudes.find((x) => x.id === Number(b.dataset.responder || b.dataset.suprimir || b.dataset.ver));
      try {
        if (b.dataset.cliente) return await abrirFicha(b.dataset.cliente);
        if (b.dataset.ver) return verRespuesta(s);
        if (b.dataset.responder) return responder(s);
        if (b.dataset.suprimir) return suprimir(s, b);
      } catch (err) {
        if (err.message !== 'sesion') toast(err.message, true);
      }
    };
  } catch (err) {
    if (err.message !== 'sesion') tb.innerHTML = filaVacia(6, err.message, true);
  }
}

const encabezado = (s) => `
  <div class="sb" style="margin-bottom:10px;">${esc(s.cliente || 'Cliente eliminado')} · ${esc(s.email)} · recibida ${fechaHora(s.recibida)} · plazo ${fecha(s.plazo)}</div>
  ${s.detalle ? `<div class="note" style="margin:0 0 12px;white-space:pre-wrap;">${esc(s.detalle)}</div>` : ''}`;

function verRespuesta(s) {
  abrirModal({
    titulo: `Solicitud #${s.id} · ${tipos[s.tipo] || s.tipo}`,
    contenido: `${encabezado(s)}<div class="note" style="white-space:pre-line;">${esc(s.respuesta || '—')}</div>`,
    acciones: [{ texto: 'Cerrar' }]
  });
}

function responder(s) {
  abrirModal({
    titulo: `Solicitud #${s.id} · ${tipos[s.tipo] || s.tipo}`, ancho: 'lg',
    contenido: `${encabezado(s)}
      <div class="note" style="margin-bottom:12px;">${esc(GUIA[s.tipo] || '')}</div>
      <div class="f"><label for="privResp">Respuesta para el titular (le llega por correo y la ve en Mi cuenta)</label>
        <textarea id="privResp" rows="5" maxlength="4000"></textarea></div>`,
    acciones: [
      { texto: 'Cancelar' },
      ...(s.estado === 'recibida' ? [{ texto: 'Marcar en proceso', alHacer: () => enviar(s, 'en_proceso') }] : []),
      { texto: 'Rechazar', clase: 'btn-peligro', alHacer: () => enviar(s, 'rechazada') },
      { texto: 'Responder', clase: 'btn-g', alHacer: () => enviar(s, 'respondida') }
    ]
  });
}

async function enviar(s, estado) {
  const respuesta = document.getElementById('privResp').value.trim();
  if (estado !== 'en_proceso' && !respuesta) throw new Error('Escriba la respuesta para el titular.');
  await patch('/privacidad/' + s.id, { estado, respuesta: respuesta || undefined });
  cerrarModal();
  toast(estado === 'en_proceso' ? 'Solicitud en proceso.' : 'Respuesta enviada al titular por correo.');
  cargar();
}

async function suprimir(s, b) {
  const ok = await confirmar(`¿Aplicar la supresión de los datos de ${s.cliente}? Si no tiene historial, se elimina el cliente y su acceso a Mi cuenta. `
    + 'Si tiene contratos, documentos o pagos, esos se conservan el plazo que exige la ley y se eliminan su correo, su celular y su acceso. No se puede deshacer.',
  { titulo: 'Aplicar supresión', textoSi: 'Aplicar supresión', peligro: true });
  if (!ok) return;
  b.disabled = true;
  try {
    const r = await post(`/privacidad/${s.id}/suprimir`);
    toast(r.resultado === 'eliminado' ? 'Cliente eliminado. Se le envió la respuesta al titular.' : 'Datos bloqueados y conservados según la ley. Se le envió la respuesta al titular.');
    cargar();
  } catch (err) {
    b.disabled = false;
    throw err;
  }
}

export default {
  id: 'privacidad',
  cnt: 'solicitudes',
  actualizar: () => cargar({ silencioso: true }),   // main.js la llama cada cierto tiempo para mostrar registros nuevos
  titulo: 'Datos personales',
  sub: () => 'Solicitudes de los titulares: acceso, rectificación, supresión, oposición, portabilidad y bloqueo',
  async render(el) {
    contenedor = el;
    el.innerHTML = `
      <div class="sh"><p>Los clientes ejercen sus derechos desde Mi cuenta → Mis datos (Ley 19.628; Ley 21.719 desde el 15-10-2027).
        Hay 30 días para responder. Para rectificar, corrija la ficha del cliente y responda indicando el cambio.</p></div>
      <div class="toolbar">
        <div class="sb" id="ntPriv"></div>
        <select class="fl" id="fPriv">
          <option value="pendientes">Pendientes (recibidas y en proceso)</option>
          ${Object.entries(ESTADOS).map(([v, [, t]]) => `<option value="${v}">${t}</option>`).join('')}
          <option value="">Todas</option>
        </select>
      </div>
      <div class="panel tbl-panel tbl-wrap"><table>
        <thead><tr><th>Recibida</th><th>Titular</th><th>Solicitud</th><th>Plazo</th><th>Estado</th><th></th></tr></thead>
        <tbody id="tbPriv"></tbody>
      </table></div>`;
    el.querySelector('#fPriv').addEventListener('change', cargar);
    await cargar();
  }
};
