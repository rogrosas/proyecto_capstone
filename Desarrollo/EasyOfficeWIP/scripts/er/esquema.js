/* =========================================================
   Lee las tablas de easyoffice_DB.sql: columnas, tipo, NOT NULL,
   llave primaria y llaves foráneas (en la columna o al final de la
   tabla, también compuestas). Lo usa el generador del diagrama ER.
   ========================================================= */
const fs = require('fs');

// Divide el cuerpo de un CREATE TABLE en sus partes (comas fuera de paréntesis)
function partes(cuerpo) {
  const salida = [];
  let prof = 0, actual = '';
  // Sin los comentarios "-- ..." (pueden traer comas o paréntesis)
  for (const c of cuerpo.replace(/--[^\n]*/g, '')) {
    if (c === '(') prof++;
    if (c === ')') prof--;
    if (c === ',' && prof === 0) { salida.push(actual); actual = ''; } else actual += c;
  }
  if (actual.trim()) salida.push(actual);
  return salida.map((p) => p.replace(/--[^\n]*/g, '').replace(/\s+/g, ' ').trim()).filter(Boolean);
}

// Tipo corto para el diagrama: numeric(12, 0) → numeric, timestamp with time zone → timestamptz, text[] → text[]
function tipoCorto(t) {
  const x = t.toLowerCase();
  if (/^(int|integer|int4)\b/.test(x)) return 'int';
  if (/^bigint\b/.test(x)) return 'bigint';
  if (/^smallint\b/.test(x)) return 'smallint';
  if (/^boolean\b/.test(x)) return 'bool';
  if (/^numeric|^decimal/.test(x)) return 'numeric';
  if (/^timestamptz|^timestamp with time zone/.test(x)) return 'timestamptz';
  if (/^timestamp/.test(x)) return 'timestamp';
  if (/^varchar|^character varying/.test(x)) return 'text';
  return x.replace(/\s*\(.*\)/, '').split(' ')[0];
}

function leer(rutaSql) {
  const sql = fs.readFileSync(rutaSql, 'utf8');
  const tablas = {};
  for (const m of sql.matchAll(/^CREATE TABLE (\w+) \(([\s\S]*?)\n\);/gm)) {
    const [, nombre, cuerpo] = m;
    const t = { nombre, cols: [], fks: [] };
    for (const p of partes(cuerpo)) {
      const pk = p.match(/^PRIMARY KEY \(([^)]+)\)/i);
      if (pk) { pk[1].split(',').map((s) => s.trim()).forEach((c) => { const col = t.cols.find((x) => x.nombre === c); if (col) col.pk = true; }); continue; }
      const fk = p.match(/^(?:CONSTRAINT \w+ )?FOREIGN KEY \(([^)]+)\) REFERENCES (\w+)/i);
      if (fk) { t.fks.push({ cols: fk[1].split(',').map((s) => s.trim()), tabla: fk[2] }); continue; }
      if (/^(CONSTRAINT|UNIQUE|CHECK|EXCLUDE)\b/i.test(p)) continue;
      const c = p.match(/^(\w+)\s+(\w+(?:\s+(?:with|without)\s+time\s+zone)?(?:\s*\([^)]*\))?(?:\[\])?)(.*)$/i);
      if (!c) continue;
      const resto = c[3] || '';
      const col = {
        nombre: c[1], tipo: tipoCorto(c[2]),
        notNull: /NOT NULL|PRIMARY KEY/i.test(resto), pk: /PRIMARY KEY/i.test(resto), unico: /\bUNIQUE\b/i.test(resto)
      };
      t.cols.push(col);
      const ref = resto.match(/REFERENCES (\w+)/i);
      if (ref) t.fks.push({ cols: [col.nombre], tabla: ref[1] });
    }
    for (const f of t.fks) for (const c of f.cols) { const col = t.cols.find((x) => x.nombre === c); if (col) col.fk = true; }
    tablas[nombre] = t;
  }
  return tablas;
}

module.exports = { leer };
