/* =========================================================
   npm run db:er
   Diagrama ER de la base a partir de "base de datos/scripts/easyoffice_DB.sql"
   y de las vistas de scripts/er/vistas.js.

   1. Revisa que cada tabla, columna y relación de las vistas exista en el SQL
      (si la base cambia y la vista no, falla en vez de dibujar algo falso).
   2. Escribe las fuentes Mermaid en "base de datos/Diagrama ER/fuente/*.mmd"
      (se pueden abrir en https://mermaid.live).
   3. Con --servir [puerto] levanta una página local (por defecto el 4610) que
      dibuja cada diagrama con Mermaid 11 y la distribución ELK (líneas en ángulo
      recto, sin etiquetas encimadas) y guarda los PNG en "base de datos/Diagrama ER/".
      Basta abrir http://localhost:4610 en el navegador y esperar "Listo".
   ========================================================= */
const fs = require('fs');
const path = require('path');
const http = require('http');
const { leer } = require('./esquema');
const VISTAS = require('./vistas');

const BD = path.resolve(__dirname, '..', '..', '..', 'base de datos');
const SQL = path.join(BD, 'scripts', 'easyoffice_DB.sql');
const SALIDA = path.join(BD, 'Diagrama ER');
const FUENTE = path.join(SALIDA, 'fuente');

const tablas = leer(SQL);
const errores = [];

// Relación padre → hijo por la columna FK del hijo (también compuesta: contrato_id, cliente_id)
function llave(padre, hijo, columna) {
  const t = tablas[hijo];
  return t && t.fks.find((f) => f.tabla === padre && f.cols[0] === columna);
}

function cardinalidad(padre, hijo, columna, opciones = {}) {
  if (opciones.conceptual) return (opciones.card || '|o--o{').replace('--', '..');
  const col = tablas[hijo].cols.find((c) => c.nombre === columna);
  return `${col.notNull ? '||' : '|o'}--${col.unico ? 'o|' : 'o{'}`;
}

const comillas = (s) => String(s).replace(/"/g, "'");
const tipoMermaid = (t) => t.replace(/\[\]$/, '_array');

function atributo(tabla, nombre, comentario) {
  const c = tablas[tabla].cols.find((x) => x.nombre === nombre);
  const llaves = [c.pk && 'PK', c.fk && 'FK'].filter(Boolean).join(', ');
  return `    ${tipoMermaid(c.tipo)} ${nombre}${llaves ? ' ' + llaves : ''}${comentario ? ` "${comillas(comentario)}"` : ''}`;
}

function mermaid(vista) {
  const lineas = ['erDiagram'];
  for (const [t, cols] of Object.entries(vista.tablas)) {
    if (!tablas[t]) { errores.push(`${vista.archivo}: la tabla ${t} no existe`); continue; }
    if (!cols) { lineas.push(`  ${t} { }`); continue; }
    const filas = [];
    for (const [c, com] of cols) {
      if (!tablas[t].cols.some((x) => x.nombre === c)) { errores.push(`${vista.archivo}: la columna ${t}.${c} no existe`); continue; }
      filas.push(atributo(t, c, com));
    }
    lineas.push(`  ${t} {`, ...filas, '  }');
  }
  for (const [padre, hijo, etiqueta, columna, opciones] of vista.relaciones) {
    if (!vista.tablas[padre] && vista.tablas[padre] !== null) errores.push(`${vista.archivo}: ${padre} no está en la vista`);
    if (!vista.tablas[hijo] && vista.tablas[hijo] !== null) errores.push(`${vista.archivo}: ${hijo} no está en la vista`);
    if (!opciones?.conceptual && !llave(padre, hijo, columna)) { errores.push(`${vista.archivo}: no hay llave foránea ${hijo}.${columna} → ${padre}`); continue; }
    lineas.push(`  ${padre} ${cardinalidad(padre, hijo, columna, opciones)} ${hijo} : "${comillas(etiqueta)}"`);
  }
  return lineas.join('\n');
}

// Etiquetas de las vistas para reutilizarlas en el modelo completo
const etiquetas = {};
for (const v of VISTAS) for (const [p, h, e, c] of v.relaciones) if (c) etiquetas[`${p}>${h}.${c}`] ||= e;

// Vista 00: todas las tablas, todas las columnas, todas las llaves foráneas
const completo = {
  archivo: '00 Modelo ER completo',
  titulo: 'Modelo ER completo',
  subtitulo: `Las ${Object.keys(tablas).length} tablas de easyoffice_DB.sql con todas sus columnas. No se dibujan las líneas hacia usuarios (registrado_por, revisado_por, ejecutivo_id...): ver 06 y las demás vistas`,
  color: '#1f9d55',
  tablas: Object.fromEntries(Object.values(tablas).map((t) => [t.nombre, t.cols.map((c) => [c.nombre])])),
  // Casi todas las tablas apuntan a usuarios (quién registró, revisó o atiende): esas líneas cruzarían todo el diagrama
  relaciones: Object.values(tablas).flatMap((t) => t.fks.filter((f) => f.tabla !== 'usuarios' || t.nombre === 'usuarios')
    .map((f) => [f.tabla, t.nombre, etiquetas[`${f.tabla}>${t.nombre}.${f.cols[0]}`] || f.cols[0].replace(/_id$/, ''), f.cols[0]]))
};

const todas = [completo, ...VISTAS].map((v) => ({ ...v, mmd: mermaid(v) }));
if (errores.length) {
  console.error('Las vistas del ER no coinciden con easyoffice_DB.sql:\n  ' + errores.join('\n  '));
  process.exit(1);
}

fs.mkdirSync(FUENTE, { recursive: true });
for (const v of todas) fs.writeFileSync(path.join(FUENTE, v.archivo + '.mmd'), v.mmd + '\n');
console.log(`Fuentes Mermaid: ${todas.length} vistas en ${FUENTE}`);

/* ---------- Página que dibuja y guarda los PNG ---------- */
function pagina() {
  const datos = JSON.stringify(todas.map(({ archivo, titulo, subtitulo, color, mmd }) => ({ archivo, titulo, subtitulo, color, mmd }))).replace(/</g, '\\u003c');
  return `<!doctype html><html lang="es"><meta charset="utf-8"><title>Diagrama ER · Easy Office</title>
<style>body{font-family:Segoe UI,Arial,sans-serif;margin:24px;color:#222}li{margin:4px 0}.ok{color:#1f9d55}.mal{color:#b23a3a}</style>
<h1>Diagrama ER</h1><p id="estado">Dibujando…</p><ul id="lista"></ul><div id="tmp" style="position:absolute;left:-99999px;top:0"></div>
<script type="module">
// Mermaid 11 con la distribución ELK: líneas en ángulo recto, menos cruces y etiquetas que no se pisan
import mermaid from 'https://cdn.jsdelivr.net/npm/mermaid@11.8.0/dist/mermaid.esm.min.mjs';
import elk from 'https://cdn.jsdelivr.net/npm/@mermaid-js/layout-elk@0.1.8/dist/mermaid-layout-elk.esm.min.mjs';
mermaid.registerLayoutLoaders(elk);
const VISTAS = ${datos};
const FUENTE = "'Segoe UI', 'Helvetica Neue', Arial, sans-serif";
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const lista = document.getElementById('lista');
const item = (t, cl) => { const li = document.createElement('li'); li.textContent = t; if (cl) li.className = cl; lista.appendChild(li); };

async function dibujar(v, i) {
  const init = { theme: 'base', themeVariables: {
    fontFamily: FUENTE, fontSize: '16px', primaryColor: '#f3f5f4', primaryBorderColor: v.color, primaryTextColor: '#222',
    lineColor: '#7a7a7a', tertiaryColor: '#ffffff', attributeBackgroundColorOdd: '#ffffff', attributeBackgroundColorEven: '#f6f7f7'
  }, layout: 'elk', look: 'classic', htmlLabels: false,
  elk: { nodePlacementStrategy: 'NETWORK_SIMPLEX', mergeEdges: false, cycleBreakingStrategy: 'GREEDY' },
  er: { useMaxWidth: false, diagramPadding: 40, entityPadding: 15, minEntityWidth: 110, minEntityHeight: 60, fontSize: 16, nodeSpacing: 90, rankSpacing: 110 } };
  // Tema por vista: se configura antes de dibujar cada una (el borde lleva el color de la vista)
  mermaid.initialize({ startOnLoad: false, securityLevel: 'strict', ...init });
  const { svg } = await mermaid.render('er' + i, v.mmd);
  const tmp = document.getElementById('tmp'); tmp.innerHTML = svg;
  const el = tmp.querySelector('svg');
  const vb = el.viewBox.baseVal; const w = vb.width, h = vb.height;
  el.setAttribute('width', w); el.setAttribute('height', h); el.removeAttribute('style');
  const interior = new XMLSerializer().serializeToString(el);

  // Encabezado y leyenda como en las imágenes anteriores
  const M = 80, ENC = 230, PIE = 140;
  const ancho = Math.max(w + 2 * M, 1500), alto = ENC + h + PIE;
  const x0 = (ancho - w) / 2;
  const ley = [['||—o{', 'uno a muchos'], ['|o—o{', 'vínculo opcional'], ['}o—o{', 'muchos a muchos'], ['- - -', 'vínculo por código o ruta'], ['PK · FK', 'llave primaria · foránea']];
  // Leyenda: se mide cada texto para que no se salga (si no cabe, sigue en otra línea)
  ley.push(['', 'Cajas sin columnas: tablas de otra área']);
  const medir = document.createElement('canvas').getContext('2d');
  const anchoTexto = (t, negrita) => { medir.font = (negrita ? '700 ' : '') + '20px ' + FUENTE; return medir.measureText(t).width; };
  let lx = M, ly = alto - 80, leyenda = '';
  for (const [s, t] of ley) {
    const largo = anchoTexto(s, true) + anchoTexto(' ' + t) + 50;
    if (lx + largo > ancho - M && lx > M) { lx = M; ly += 34; }
    leyenda += '<text x="' + lx + '" y="' + ly + '" font-family="' + esc(FUENTE) + '" font-size="20"><tspan fill="' + v.color + '" font-weight="700">' + esc(s) + '</tspan><tspan fill="#555">' + (s ? ' ' : '') + esc(t) + '</tspan></text>';
    lx += largo;
  }
  const total = '<svg xmlns="http://www.w3.org/2000/svg" width="' + ancho + '" height="' + alto + '" viewBox="0 0 ' + ancho + ' ' + alto + '">'
    + '<rect width="100%" height="100%" fill="#ffffff"/>'
    + '<rect x="' + M + '" y="60" width="10" height="150" fill="' + v.color + '"/>'
    + '<text x="' + (M + 40) + '" y="96" font-family="' + esc(FUENTE) + '" font-size="24" font-weight="700" letter-spacing="2.5" fill="#56615c">EASY OFFICE · BASE DE DATOS (easyoffice_DB.sql) · POSTGRESQL</text>'
    + '<text x="' + (M + 40) + '" y="160" font-family="Georgia, \\'Times New Roman\\', serif" font-size="58" font-weight="700" fill="#222">' + esc(v.titulo) + '</text>'
    + '<text x="' + (M + 40) + '" y="200" font-family="' + esc(FUENTE) + '" font-size="26" fill="#56615c">' + esc(v.subtitulo) + '</text>'
    + '<g transform="translate(' + x0 + ',' + ENC + ')">' + interior + '</g>' + leyenda + '</svg>';

  // A PNG (doble resolución, con tope para el modelo completo)
  const escala = Math.min(2, 14000 / ancho, 14000 / alto);
  const img = new Image();
  await new Promise((ok, mal) => { img.onload = ok; img.onerror = mal; img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(total); });
  const c = document.createElement('canvas'); c.width = Math.round(ancho * escala); c.height = Math.round(alto * escala);
  const g = c.getContext('2d'); g.scale(escala, escala); g.drawImage(img, 0, 0);
  const png = c.toDataURL('image/png');
  const r = await fetch('/guardar?archivo=' + encodeURIComponent(v.archivo), { method: 'POST', body: png });
  if (!r.ok) throw new Error(await r.text());
  return c.width + '×' + c.height;
}

let fallas = 0;
for (const [i, v] of VISTAS.entries()) {
  try { item(v.archivo + '.png · ' + await dibujar(v, i), 'ok'); } catch (e) { fallas++; item(v.archivo + ': ' + e.message, 'mal'); }
}
document.getElementById('estado').textContent = fallas ? 'Terminado con ' + fallas + ' error(es)' : 'Listo: ' + VISTAS.length + ' imágenes guardadas en base de datos/Diagrama ER';
document.title = fallas ? 'ER con errores' : 'ER listo';
</script></html>`;
}

const i = process.argv.indexOf('--servir');
if (i >= 0) {
  const puerto = Number(process.argv[i + 1]) || 4610;
  const permitidos = new Set(todas.map((v) => v.archivo));
  http.createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost');
    if (req.method === 'GET' && url.pathname === '/') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      return res.end(pagina());
    }
    if (req.method === 'POST' && url.pathname === '/guardar' && permitidos.has(url.searchParams.get('archivo'))) {
      const partes = [];
      req.on('data', (d) => partes.push(d));
      req.on('end', () => {
        const datos = Buffer.concat(partes).toString().replace(/^data:image\/png;base64,/, '');
        const destino = path.join(SALIDA, url.searchParams.get('archivo') + '.png');
        fs.writeFileSync(destino, Buffer.from(datos, 'base64'));
        console.log('  ✔ ' + path.basename(destino));
        res.end('ok');
      });
      return;
    }
    res.writeHead(404); res.end('no');
  }).listen(puerto, '127.0.0.1', () => console.log(`Abra http://localhost:${puerto} para dibujar y guardar los PNG.`));
}
