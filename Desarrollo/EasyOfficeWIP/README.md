# Easy Office · Front end (WIP)

Sitio web de Easy Office hecho con **HTML, CSS y JavaScript**, servido con **Node.js (Express)**.
Se basa en los mockups de `Desarrollo/MuckUps` y en el contenido del sitio actual (easyoffice.cl).

## Cómo correrlo

```bash
npm install
npm run dev      # se reinicia solo al guardar
```

Abrir <http://localhost:3000>. Otro puerto: `PORT=8080 npm start`.

Publicarlo en internet (Render + PostgreSQL en Neon): ver [DESPLIEGUE.md](DESPLIEGUE.md).

## Base de datos (CRM)

El CRM (`/crm`) lee y escribe en la base **EO_ER** de PostgreSQL (la de pgAdmin 4). En `Desarrollo/base de datos/scripts/`
hay solo dos scripts:

| Script | Qué hace |
|---|---|
| `easyoffice_DB.sql` | **La base completa** (entrega final): tablas, reglas, vistas, funciones, auditoría, seguridad por fila, roles, permisos, comunas y la tienda. Se ejecuta sobre una base vacía. |
| `easyoffice_DB_datos_muestra.sql` | Datos de ejemplo: clientes y contratos reales de la muestra, más correos ficticios `.test` para probar el portal, correspondencia, gestiones de cobranza, prospectos y una bolsa de firmas. |

`npm run db:cargar` ejecuta los dos (`-- --vacia`, solo el primero). Los scripts anteriores (el primer modelo
`easyoffice_er.sql` y las migraciones `easyoffice_v2_*.sql`) quedaron en `scripts/historicos_ya_no_se_usan/`: ya no
se usan, ver "Migraciones".

1. Completar `PGPASSWORD` en el archivo `.env` (copia de `.env.example`; no se sube a git).
2. `npm run db:revisar` → comprueba la conexión, los roles, los usuarios del personal y **qué migraciones le faltan**
   a la base (ver "Migraciones", abajo).
3. `npm run crear-usuario` → crea un usuario del CRM (o restablece su contraseña). La contraseña se
   guarda solo como hash bcrypt en `usuarios.password_hash`.
   Opcional: `npm run crear-perfiles` crea de una vez un dueño, un ejecutivo y una persona natural
   con acceso a /mi-cuenta (contraseñas al azar, anotadas en `credenciales-demo.txt`;
   `npm run crear-perfiles -- --restablecer` genera contraseñas nuevas).
4. `npm run dev` y entrar a <http://localhost:3000/crm>.

### Migraciones (solo para bases anteriores)

Una base creada con `easyoffice_DB.sql` ya tiene todo y **no necesita ninguna**. Solo una base creada antes con una
versión anterior del esquema (por ejemplo, una de Neon con datos que no se quieren perder) necesita los scripts que se
agregaron después. Están en `scripts/historicos_ya_no_se_usan/` y se aplican una vez cada uno, en este orden:

| Script | Qué agrega |
|---|---|
| `easyoffice_v2_cuentas_portal.sql` | Contraseñas del portal de clientes (`cuentas_portal`) |
| `easyoffice_v2_documentos_tienda.sql` | Documentos de la tienda y tickets (`plantilla_planes`, `tickets`) |
| `easyoffice_v2_trl4.sql` | Avisos de vencimiento, firma electrónica y verificación |
| `easyoffice_v2_tickets_conversacion.sql` | Tickets como conversación (`ticket_mensajes`) |
| `easyoffice_v2_comunas_permisos.sql` | Las 346 comunas y los permisos de tickets |
| `easyoffice_v2_cartera.sql` | Ejecutivo a cargo de cada cliente (`clientes.ejecutivo_id`) |
| `easyoffice_v2_tienda.sql` | Servicios y planes de la tienda (`tienda_familias`, `tienda_planes`) |
| `easyoffice_v2_archivos.sql` | Word y PDF guardados en la base (`archivos`) |

`npm run db:revisar` dice cuáles faltan. Se aplican con `npm run db:migrar -- <archivo.sql>` (sobre `DATABASE_URL` si
está en `.env`, si no sobre la base local), en pgAdmin (Query Tool → abrir el archivo → F5) o pegándolos en el
SQL Editor de Neon. Cada uno corre en una transacción: si falla, no queda nada a medias.
`easyoffice_v2_perfiles_prueba.sql` no es una migración: creaba perfiles de prueba (hoy: `npm run crear-perfiles`).

Cada consulta corre con el rol del usuario (`rol_admin` o `rol_ejecutivo`) y con `app.usuario_actual`,
así PostgreSQL aplica la seguridad por fila (el ejecutivo ve solo su cartera) y registra la auditoría.
Los usuarios cuyo rol se llama `admin` o `dueno` ven todo.

### Roles y permisos

Cada rol tiene los permisos marcados en **CRM → Administración → Roles y permisos** (tabla `roles_permisos`).
El servidor los revisa en cada acción (`src/negocio/roles.js`, `exigirPermiso`) leyéndolos de la base, así
un cambio rige de inmediato, también para las sesiones abiertas. Sin el permiso la API responde **403** y la
acción queda como `DENEGADO` en la auditoría. El CRM vuelve a leer los permisos cada 30 s y muestra u oculta
módulos y botones (es solo visual: la revisión real es la del servidor). `admin` y `dueno` tienen siempre todos.

| Permiso | Qué habilita |
|---|---|
| `ver_todos_los_clientes` | Ver y operar todos los clientes (sin él, solo su cartera; también en el tablero) |
| `asignar_clientes` | Elegir el ejecutivo a cargo de clientes, contratos y documentos |
| `ver_todos_los_tickets` | Ver los tickets de todos los clientes |
| `responder_tickets` | Responder un ticket y cambiar su estado |
| `aprobar_documentos` | Aprobar un documento y publicarlo al cliente |
| `registrar_pagos` | Registrar un pago o cambiar su estado |
| `gestionar_renovaciones` | Renovar contratos, notificar alertas, enviar y ver los avisos de vencimiento |
| `registrar_correspondencia` | Registrar, escanear, avisar y cerrar correspondencia |
| `ver_reportes` | Exportar listados a Excel (CSV) |
| `ver_auditoria` | Ver la auditoría |
| `eliminar_registros` | Eliminar clientes y quitar servicios de un contrato |
| `administrar_usuarios` | Usuarios, roles y permisos |
| `administrar_catalogos` | Catálogos, plantillas y documentos de la tienda |

Las acciones de administración (auditoría, usuarios, catálogos, eliminar) se ejecutan con `rol_admin` en la base
solo después de revisar el permiso; la seguridad por fila sigue aplicando el rol real del usuario.

## Contratos Word (reemplaza Excel + combinar correspondencia)

Las plantillas y los contratos generados se identifican por su ruta relativa a la carpeta
`Desarrollo/base de datos/Contratos` (configurable con `CONTRATOS_DIR` en `.env`). Las tablas guardan esa ruta:

| Qué | Dónde se guarda la ruta | Ejemplo |
|---|---|---|
| Plantilla Word | `plantillas_documento.archivo_base` | `CONTRATO DE SERVICIOS OFICINA EASY OFFICE 2026 (1).docx` |
| Plantilla subida desde el CRM | `plantillas_documento.archivo_base` | `plantillas/Poder simple.docx` |
| Contrato generado | `documentos.url_archivo` (+ `documento_versiones` con hash si la BD es v2) | `generados/2026/LF-0152-2026 Contrato de servicios oficina_v1.docx` |
| Contrato firmado | `documentos.archivo_firmado` (+ `hash_firmado`) | `generados/2026/LF-0152-2026 Contrato de servicios oficina_v1_firmado.docx` |
| Escaneo de correspondencia | `correspondencia.url_archivo` | `correspondencia/2026/C12-1a2b3c4d.pdf` |
| PDF que descarga el cliente | (se deriva del Word) | `pdf/<sha256 del Word>.pdf` |

1. **Administración → Plantillas de documento**: se elige un `.docx` (o se sube uno nuevo, queda como `plantillas/…`).
2. **Contrato → "Generar contrato Word"**: llena los campos `MERGEFIELD` del Word (los mismos del Excel:
   `FOLIO`, `RAZON_SOCIAL`, `SERVICIO_1`…) con los datos de `v_datos_contrato`, quita el enlace al Excel y guarda el
   archivo en `generados/<año>/`. El documento queda en *borrador*; si se vuelve a generar se crea la versión siguiente
   (las anteriores se conservan). No se regenera un documento en revisión, aprobado, enviado a firma o firmado.
3. El archivo se descarga desde el detalle del contrato o del documento (`GET /api/crm/documentos/:id/archivo`),
   respetando la cartera del ejecutivo.

**El contenido se guarda en la base**, en la tabla `archivos` (clave: la misma ruta), para que no se pierda cuando
el servidor borra su disco (Render). Al leer, `src/datos/archivos.js` busca primero en la tabla y, si no está, en la
carpeta; lo que encuentra en la carpeta (las plantillas de git) lo copia a la tabla. Todo lo que se guarda (plantillas
subidas desde el CRM, contratos generados y firmados, escaneos de correspondencia, PDF de Mi cuenta) va a la tabla.
`easyoffice_DB.sql` ya trae la tabla; una base anterior necesita `easyoffice_v2_archivos.sql`; mientras no lo tenga, se usa
solo la carpeta (y en Render se pierde al reiniciar). Por eso una plantilla subida desde el CRM ya no aparece en la
carpeta: para llevarla a git, descárguela del CRM.

`npm run regenerar-archivos` (va en el arranque de Render) vuelve a crear los contratos y firmados que la base menciona
pero que no están guardados ni en la tabla ni en la carpeta, por ejemplo los creados antes de la tabla `archivos` o una
base cargada en otro equipo sin sus archivos. Con todo guardado, no hace nada.

El código está en `src/datos/archivos.js` (tabla y carpeta, sin permitir rutas fuera de ella), `src/datos/word.js`
(combinación) y `src/negocio/servicios/archivos.servicio.js` (equivalencia campo del Word → dato de la base).
`generados/` está en `.gitignore`: contiene datos personales de clientes.

## Tienda (CRM → Tienda)

Toda la tienda del sitio se arma en **CRM → Tienda → Servicios y planes** (permiso `administrar_catalogos`):

- **Servicios** (`tienda_familias`): cada uno es una pestaña de `/contratar`, con su nota. Se crean, editan, ordenan
  con flechas y se ocultan; solo se borran si no tienen planes.
- **Planes** (`tienda_planes`): nombre, precio (o *se cotiza* con un texto como "UF 14"), cobro (único, mensual,
  semestral, anual o bolsa), vigencia, características (tarjeta de `/contratar`), detalle (página del servicio) y, en
  firmas, la lista de precios donde aparece. El editor muestra una vista previa de la tarjeta. El código (ej.
  `dom-anual`) no se cambia después de creado; un plan ya vendido no se borra, se oculta. Al cambiar el precio también
  se actualiza el precio de lista del catálogo comercial (`servicios`); los contratos ya hechos no cambian.
- **Documentos** de cada plan: el enlace "Vincular documento" de cada plan (o **Tienda → Documentos Word**, abajo).

El sitio lee el catálogo de la base: `/js/catalogo.js` ya no es un archivo, lo arma el servidor
(`catalogo.controlador.js`) con la misma forma de antes, así que `contratar.js` y `planes.js` no cambiaron. Los cambios
se ven al instante. `public/js/catalogo.js` queda solo como respaldo: se usa si la base aún no tiene las tablas
(falta `easyoffice_v2_tienda.sql`) o no responde. Las páginas de cada servicio muestran planes fijos
(`data-planes="..."`); `/domicilio-tributario` muestra todos los de su servicio (`data-familia`), y un plan nuevo de
otro servicio aparece en `/contratar`.

Base de datos: `easyoffice_DB.sql` ya lo trae, con los planes de siempre; una base anterior necesita la migración
`easyoffice_v2_tienda.sql` (ver "Migraciones").

API: `GET /api/crm/admin/tienda`, `POST|PUT|DELETE /api/crm/admin/tienda/servicios[/:codigo]`,
`POST|PUT|DELETE /api/crm/admin/tienda/planes[/:codigo]`, `PUT /api/crm/admin/tienda/orden/familias|planes`,
`PUT /api/crm/admin/tienda/planes/:codigo/documentos`.

## Documentos de la tienda (Word → borrador con marca de agua → aceptación)

Base de datos: `easyoffice_DB.sql` ya lo trae (tablas `plantilla_planes` y `tickets`, columnas `entrega`/`mapa_campos`
en plantillas y `estado_cliente`/`aceptado_*` en documentos); una base anterior necesita la migración
`easyoffice_v2_documentos_tienda.sql`.

1. **CRM → Tienda → Documentos Word** (permiso `administrar_catalogos`): se sube el `.docx` (queda en
   la base como `plantillas/…`), se vincula a uno o más **planes de la tienda** y se elige la **entrega**:
   - *Automática*: al comprar, el cliente recibe el borrador para revisarlo.
   - *Con revisión*: al comprar queda esperando que el personal lo revise y lo publique.
   En **Tienda → Servicios y planes** se ve al revés: cada plan con los documentos que genera su compra, con un aviso
   en los que se venden en línea sin ningún documento.
2. **Dónde van los datos**: se detectan los campos de combinación de Word y los textos entre corchetes
   (`[RAZÓN SOCIAL DE LA EMPRESA]`, `[RUT EMPRESA]`, `[FECHA]`…) y se sugiere el dato del cliente que corresponde
   (diccionario y sinónimos en `src/negocio/camposDocumento.js`). Lo que no es dato del cliente se marca como
   *lo responde el cliente en la tienda*, *lo completa el personal al generar* o *dejar tal cual*.
3. **Tienda** (`/contratar`): la compra se guarda de verdad (cliente `origen = 'web'` con su domicilio, contrato
   `pendiente`, pago `pendiente` —el cobro sigue siendo de demostración— y los documentos del plan). Si el plan aún no
   tiene servicio en la base (`servicios.codigo` = código del plan de la tienda), se crea. Un RUT que ya es cliente
   solo compra con un correo vinculado.
   - **Con cuenta**: la compra queda en su cuenta. Si ya tiene contraseña de Mi cuenta por otro cliente (por ejemplo,
     compra para una empresa nueva), esa misma contraseña le sirve para entrar por el nuevo.
   - **Sin cuenta**: cuando el documento se publica (al comprar, si la entrega es automática, o cuando el personal lo
     publica), le llega al correo del formulario el **borrador en Word con marca de agua** adjunto y el enlace para
     crear su contraseña. Si no hay documento que enviar, recibe solo el enlace.
4. **Mi cuenta → Mis documentos**: el cliente siempre ve primero un **borrador con marca de agua** (HTML generado desde
   el Word con `mammoth`; el `.docx` no se entrega aún), marca *"he leído el borrador y estoy de acuerdo"* y lo acepta
   → descarga el documento final **en PDF** (y, una vez firmado, el PDF firmado). Si no está de acuerdo envía un
   **ticket** (el documento queda "objetado").

   El cliente nunca recibe el Word editable. `src/datos/wordPdf.js` lee el XML del Word y arma el PDF con **pdfmake**,
   solo JavaScript (no instala nada en el servidor, 10–250 ms por documento). Conserva tamaño de página y márgenes,
   encabezado y pie (con el logo), secciones con texto a dos columnas (mide cada bloque con pdfmake y lo reparte entre
   columnas como Word), saltos de sección, alineación, sangrías, interlineado, negritas/cursivas/subrayado, tamaños y
   colores, tablas con celdas combinadas y bordes por celda, imágenes PNG/JPG (también giradas), enlaces y saltos de
   página. Comparado con LibreOffice, todas las plantillas quedan con las mismas páginas. No usa las fuentes exactas:
   dibuja con Times, Helvetica y Courier (las estándar de PDF) usando el alto de línea de la fuente original, y si el
   Word usa una fuente que no existe (ej. gobCL) toma el reemplazo que el propio Word indica (`w:altName` en
   `word/fontTable.xml`, ej. Calibri). En documentos en Calibri alguna palabra puede pasar a la línea siguiente.
   Cada PDF se guarda en la tabla `archivos` como `pdf/<sha256 del Word>.pdf` y además es determinista (el mismo Word da
   el mismo PDF byte a byte), así que el cliente siempre recibe el mismo archivo; `/verificar` acepta tanto la huella
   del Word firmado como la de ese PDF. El personal sigue descargando el Word en el CRM.
   `PDF_PROVEEDOR=libreoffice` usa LibreOffice si está instalado (PDF idéntico al Word, pero ocupa cientos de MB);
   `PDF_PROVEEDOR=texto` entrega solo el texto (lo usan las pruebas). Si la conversión falla, el cliente ve un aviso
   (503) y no se le entrega el Word.
5. **CRM → Tickets de clientes** y el detalle del documento: el personal responde (le llega por correo), corrige,
   genera una nueva versión desde el contrato y vuelve a publicar. No se regenera un documento ya aceptado.

Una persona natural comparece por sí: en las plantillas pensadas para empresas, los datos del "representante" son
los suyos.

API: `GET /api/tienda/planes/:codigo/preguntas`, `GET /api/tienda/comunas`, `POST /api/tienda/compras` ·
portal: `GET /api/cliente/documentos/:id/borrador`, `POST …/aceptar`, `POST …/ticket`, `GET …/archivo`,
`GET|POST /api/cliente/tickets` · CRM: `GET /documentos/:id/borrador`, `POST /documentos/:id/publicar`,
`GET /tickets`, `PATCH /tickets/:id`, `GET /plantillas/:id/preguntas`, `GET /admin/documentos-tienda`,
`GET /admin/plantillas/:id/campos`, `PUT /admin/plantillas/:id/tienda`.

## Portal de clientes (`/mi-cuenta`)

Al entrar se elige **Empresa** o **Persona**:

| Tipo | Ingresa con | Quién puede |
|---|---|---|
| Empresa (`clientes.tipo_persona = 'juridica'`) | RUT de la empresa + su correo + contraseña | El representante legal (`representantes_legales.email`) y las personas que el ejecutivo autorice en la ficha del cliente |
| Persona (`'natural'`) | Correo + contraseña | El propio cliente (`clientes.email`) |

Las contraseñas están en la tabla **`cuentas_portal`** (bcrypt, una por persona y por cliente: quien representa a
varias empresas tiene una contraseña en cada una). `easyoffice_DB.sql` ya trae la tabla; una base anterior necesita
la migración `easyoffice_v2_cuentas_portal.sql`.

1. **Crear o recuperar contraseña**: la persona indica tipo, (RUT) y correo. Si está vinculada, recibe un enlace
   por cada cliente. La respuesta es siempre la misma, exista o no la cuenta.
2. El enlace lleva un token firmado (HMAC con `CLIENTE_SECRETO`), vence en 15 minutos, sirve una vez y deja de
   servir si la persona ya no está vinculada. Al abrirlo define su contraseña y queda con la sesión iniciada.
3. **Ingresar**: tipo, (RUT), correo y contraseña. El mensaje de error no dice qué dato falló. Máximo 10 intentos
   cada 15 minutos por IP y por correo.
4. **Registrarse** (quien aún no es cliente), como persona o como empresa. Se valida en el navegador y otra vez en
   el servidor: RUT con dígito verificador (persona bajo 50.000.000, empresa desde 50.000.000, distintos entre sí),
   nombre y apellido, correo (repetido), celular chileno, contraseña de 8 a 72 caracteres con letras y números
   (repetida), aceptación de las condiciones y, en empresa, razón social y la declaración de ser representante legal.
   Si el RUT ya es cliente, o el RUT del representante está registrado con otro correo, se rechaza (409).
   El registro queda pendiente 15 minutos y llega un enlace al correo (`/mi-cuenta?registro=…`, sirve una vez):
   recién al abrirlo se crea el cliente (`origen = 'web'`, con su consentimiento de comunicaciones si lo marcó),
   su cuenta del portal, y queda con la sesión iniciada. Máximo 5 solicitudes cada 15 minutos por IP y por correo.
5. La sesión de cliente usa la cookie `eo_cli`, separada de la del personal. El panel muestra servicios vigentes,
   documentos, pagos y datos con consultas de **solo lectura** filtradas por el `cliente_id` de la sesión.
   Los ingresos y salidas quedan en `registros_actividad`.

En el CRM, la ficha del cliente tiene la sección **Acceso al portal**: muestra quién puede ingresar, si ya creó su
contraseña y su último ingreso; permite **autorizar personas** (solo empresas), quitarlas y **bloquear** un acceso.

Configuración en `.env`: `APP_URL` (para armar el enlace), `CLIENTE_SECRETO` y `SMTP_*`.
**Sin SMTP** (desarrollo) los correos se guardan en `correos-dev/` y el enlace aparece en la consola
del servidor; con un servidor SMTP (Gmail/Workspace, Brevo, etc.) se envían de verdad.

API: `POST /api/cliente/ingresar`, `POST /api/cliente/clave` (pide el enlace), `POST /api/cliente/clave/definir`,
`POST /api/cliente/registro`, `POST /api/cliente/registro/confirmar`,
`POST /api/cliente/salir`, `GET /api/cliente/yo`, `GET /api/cliente/panel`.

### Datos personales (Ley 19.628 y Ley 21.719)

La Ley 21.719 rige desde el 15-10-2027 (Ley 21.855); mientras tanto rige la Ley 19.628. Lo que ya cumple el sistema:

- **Mi cuenta → Mis datos:** el cliente descarga una **copia de sus datos** en JSON (acceso y portabilidad), acepta o
  retira el **consentimiento** de novedades por correo (la base guarda la fecha: `clientes.consentimiento_en`) y envía
  **solicitudes** de acceso, rectificación, supresión, oposición, portabilidad o bloqueo (`solicitudes_titular`, con
  plazo de respuesta de 30 días que fija la base). No puede tener dos pendientes del mismo tipo.
- **CRM → Datos personales:** el personal responde (permiso `responder_tickets`) y la respuesta le llega al titular por
  correo y queda en Mi cuenta. Las de plazo vencido se marcan en rojo; el menú muestra cuántas hay pendientes.
- **Supresión** (permiso `eliminar_registros`): con un contrato pendiente o activo no se aplica (sus datos se necesitan
  para cumplirlo). Sin historial, se **elimina** el cliente con su acceso, su representante y sus direcciones (si nadie
  más los usa); la solicitud queda como constancia sin vínculo al cliente. Con historial (contratos, documentos, pagos,
  correspondencia o gestiones) se **bloquea**: se borran correo, celular, consentimiento y acceso a Mi cuenta, y se
  conserva lo que exige la ley tributaria (Código Tributario, art. 17 y 200). Se cierran sus sesiones de Mi cuenta.
- La auditoría (`registros_actividad`) es inmutable y conserva los cambios, también los de una supresión, como registro
  de seguridad; la política de privacidad lo declara con su plazo.
- **Política de privacidad:** `/privacidad`, enlazada desde el pie del sitio, el registro de Mi cuenta y la tienda.

No requirió cambios en la base: la tabla `solicitudes_titular`, sus políticas de seguridad por fila y los permisos del
portal ya estaban en `easyoffice_DB.sql`.

API del portal: `GET /api/cliente/privacidad`, `POST /api/cliente/privacidad/solicitudes`,
`POST /api/cliente/privacidad/comunicaciones`, `GET /api/cliente/privacidad/mis-datos`.

### Módulos del CRM y tablas que usan

| Módulo | Qué permite | Tablas / vistas |
|---|---|---|
| Dashboard | Indicadores, vencimientos, pendientes del día, carga por ejecutivo | contratos, contrato_servicios, alertas, documentos, pagos, usuarios |
| Clientes | Listado, ficha, alta y edición con representante y domicilio; acceso al portal (personas autorizadas, bloqueo) | clientes, representantes_legales, direcciones, comunas, regiones, cuentas_portal |
| Contratos | Alta (folio, vencimiento y alertas los pone la BD), servicios, edición, renovación, alertas, pagos, impresión | contratos, contrato_servicios, alertas, pagos, v_saldo_contrato, v_datos_contrato, v_datos_contrato_servicios |
| Renovaciones | Etapas D-60 a D+30, avisos, saldo, renovar | contratos, alertas, v_saldo_contrato |
| Documentos | Alta desde plantilla con partes y cláusulas; revisión, aprobación, firma con código de verificación | documentos, documento_partes, documento_clausulas, plantillas_documento, clausulas_documento |
| Datos personales | Solicitudes de los titulares (acceso, rectificación, supresión, oposición, portabilidad, bloqueo): responder y aplicar la supresión | solicitudes_titular, clientes, cuentas_portal |
| Ventas y pagos | Pagos y cuotas por pasarela; cambio de estado | pagos |
| Auditoría (permiso `ver_auditoria`) | Bitácora de cambios, ingresos y salidas | registros_actividad |
| Tienda (`administrar_catalogos`) | Servicios y planes del sitio (precios, orden, ocultar), documentos Word de cada plan | tienda_familias, tienda_planes, plantilla_planes, plantillas_documento, archivos |
| Administración (`administrar_usuarios` / `administrar_catalogos`) | Usuarios, roles y permisos, y 13 catálogos (servicios, plantillas, cláusulas, emisoras, sucursales, cuentas, propietarios, representantes, regiones, comunas, permisos, plazos de alertas, correlativos de folio) | usuarios, roles, permisos, roles_permisos y las tablas de cada catálogo |

El detalle por tabla y columna está en `Desarrollo/base de datos/diccionario_datos_easyoffice.html`
(se regenera con `npm run db:diccionario`; el uso en la app se describe en `scripts/diccionario/uso-app.js`).

El **diagrama ER** está en `Desarrollo/base de datos/Diagrama ER/`: `00 Modelo ER completo` (las 42 tablas con todas sus
columnas) y una imagen por área (`01 Mapa general` … `07 Tienda y archivos`). Se regenera con `npm run db:er` y abriendo
<http://localhost:4610>: lee `easyoffice_DB.sql`, dibuja con Mermaid y guarda los PNG; las fuentes `.mmd` quedan en
`Diagrama ER/fuente/` (se pueden abrir en <https://mermaid.live>). Qué muestra cada vista (tablas, columnas, comentarios
y etiquetas de las relaciones) está en `scripts/er/vistas.js`; si una vista nombra una tabla, columna o llave foránea
que ya no existe en el SQL, el comando falla en vez de dibujar un diagrama desactualizado.

### API del CRM (`/api/crm`, requiere sesión)

| Recurso | Rutas |
|---|---|
| Sesión | `POST /login`, `POST /logout`, `GET /yo` |
| Listas para formularios | `GET /opciones` |
| Clientes | `GET/POST /clientes`, `GET/PUT/DELETE /clientes/:id`, `PUT /clientes/:id/accesos` |
| Contratos | `GET/POST /contratos`, `GET/PATCH /contratos/:id`, `POST /contratos/:id/servicios`, `DELETE /contratos/:id/servicios/:csId`, `POST /contratos/:id/renovar`, `GET /contratos/:id/impresion`, `POST /contratos/:id/notificar-alertas`, `POST /alertas/:id/notificar`, `GET /renovaciones` |
| Documentos | `GET/POST /documentos`, `GET /documentos/:id`, `POST /documentos/:id/aprobar`, `POST /documentos/:id/estado` |
| Pagos | `GET /ventas`, `POST /pagos`, `PATCH /pagos/:id` |
| Datos personales | `GET /privacidad`, `PATCH /privacidad/:id`, `POST /privacidad/:id/suprimir` |
| Auditoría | `GET /auditoria` |
| Administración | `GET/POST /admin/usuarios`, `PATCH /admin/usuarios/:id`, `GET/POST /admin/roles`, `PUT/DELETE /admin/roles/:id`, `GET /admin/catalogos`, `GET/POST /admin/catalogos/:nombre`, `PUT/DELETE /admin/catalogos/:nombre/:clave` |

El front end del CRM está en `public/js/crm/` (ES modules): `main.js` arma el menú y carga un módulo
por sección desde `modulos/`; `modal.js` genera los formularios; `api.js` llama a la API.

## Páginas

| URL | Archivo | Origen |
|---|---|---|
| `/` | `public/index.html` | sitio actual |
| `/domicilio-tributario` | `public/domicilio-tributario.html` | sitio actual |
| `/contabilidad` | `public/contabilidad.html` | sitio actual |
| `/firmas-electronicas` | `public/firmas-electronicas.html` | sitio actual |
| `/asesoria-empresas` | `public/asesoria-empresas.html` | sitio actual |
| `/rebaja-tributaria` | `public/rebaja-tributaria.html` | sitio actual |
| `/contratar` (`?plan=<id>` preselecciona) — guarda la compra | `public/contratar.html` | `ecommerce_easyoffice.html` |
| `/mi-cuenta` | `public/mi-cuenta.html` | `panel_cliente_easyoffice.html` |
| `/crm` | `public/crm.html` | `crm_easyoffice.html` |
| `/privacidad` | `public/privacidad.html` | nueva (política de privacidad) |
| `/api/catalogo` | `server.js` | catálogo en JSON |

El **cobro** de la tienda y el formulario de contacto del inicio son **de demostración**: la compra se guarda, pero el pago queda pendiente hasta que el personal lo confirme.

## Arquitectura por capas

```
 Navegador ──HTTP──▶ PRESENTACIÓN ──▶ NEGOCIO ──▶ DATOS ──SQL──▶ PostgreSQL (EO_ER)
 (public/)           rutas            servicios   repositorios
                     controladores    reglas      conexión
                     middleware       roles       (rol + app.usuario_actual)
```

Cada capa solo llama a la de abajo: un controlador nunca escribe SQL y un repositorio nunca
conoce Express ni las reglas de negocio.

| Capa | Carpeta | Qué hace | Qué NO hace |
|---|---|---|---|
| Presentación (cliente) | `public/` | HTML, CSS y JS del navegador; llama a `/api` | Acceder a la BD |
| Presentación (servidor) | `src/presentacion/` | Rutas, controladores (petición → servicio → JSON), sesión por cookie, errores HTTP | Reglas ni SQL |
| Negocio | `src/negocio/` | Casos de uso y reglas: quién puede qué, validaciones, límites, sesiones; abre la transacción con la identidad del usuario | HTTP ni SQL |
| Datos | `src/datos/` | Conexión, repositorios con el SQL, conversión de tipos, traducción de errores de PostgreSQL | Reglas de negocio |
| Transversal | `src/config/`, `src/comun/` | Configuración y `AppError` | — |

```
src/
├── app.js                          # ensambla Express con las capas
├── config/index.js                 # puerto, sesión, límites, roles admin
├── comun/errores.js                # AppError compartido
├── presentacion/
│   ├── rutas/        crm.rutas.js, catalogo.rutas.js
│   ├── controladores/ auth, crm, administracion, catalogo
│   └── middleware/   sesion.js, cookies.js, errores.js
├── negocio/
│   ├── roles.js                    # esAdmin (igual que app_es_admin()), tienePermiso, exigirPermiso
│   ├── validacion.js               # RUT, celular, fechas, montos (igual que los CHECK de la BD)
│   ├── catalogos.definiciones.js   # lista blanca de catálogos editables en Administración
│   └── servicios/    auth, dashboard, opciones, clientes, contratos, renovaciones, documentos, pagos, auditoria, administracion, catalogos, catalogo
└── datos/
    ├── conexion.js                 # pool, conUsuario(), traducción de errores
    ├── conversion.js               # numeric/count de pg -> Number
    ├── archivos.js                 # Word, PDF y escaneos: tabla archivos (o la carpeta de contratos)
    ├── word.js                     # combinar campos del Word, marca de agua
    ├── wordPdf.js                  # Word -> PDF con pdfmake (lo que descarga el cliente)
    ├── pdf.js                      # elige el conversor (javascript, libreoffice, texto) y guarda cada PDF
    ├── correo.js, firma/, pago/    # correo saliente y proveedores (simuladores de laboratorio)
    ├── sql/fragmentos.js           # SQL reutilizado
    └── repositorios/ usuarios, sesiones, roles, dashboard, opciones, clientes, representantes, direcciones, contratos, alertas, documentos, pagos, auditoria, catalogos, catalogo
```

**Agregar un módulo nuevo** (por ejemplo, registrar pagos): repositorio en `datos/repositorios/` con el
SQL → servicio en `negocio/servicios/` con las validaciones y `conUsuario()` → función en el controlador →
ruta en `crm.rutas.js` → pantalla en `public/`.

## Estructura de archivos

```
EasyOfficeWIP/
├── server.js            # punto de entrada (levanta src/app.js)
├── package.json
├── .env.example         # plantilla de conexión a PostgreSQL (.env no se sube)
├── scripts/             # herramientas: db:revisar, db:migrar, db:cargar, db:er, db:diccionario, crear-usuario, crear-perfiles, regenerar-archivos
├── tests/               # npm test (API y base en bases desechables) · npm run test:unidad
├── src/                 # backend por capas (ver arriba)
├── public/              # todo lo que ve el navegador
│   ├── *.html           # una página por archivo
│   ├── css/
│   │   ├── base.css     # colores, tipografía, botones, tablas, formularios
│   │   ├── sitio.css    # cabecera, pie, hero, tarjetas de plan
│   │   ├── contratar.css
│   │   ├── cuenta.css
│   │   └── crm.css
│   ├── js/
│   │   ├── layout.js    # cabecera y pie comunes (menú, teléfono, correo, redes)
│   │   ├── catalogo.js  # respaldo del catálogo (la tienda vive en la base y se edita en CRM → Tienda)
│   │   ├── planes.js    # dibuja las tarjetas de planes en las páginas de servicio
│   │   ├── contratar.js # flujo de compra en 4 pasos
│   │   ├── cuenta.js    # panel del cliente
│   │   ├── crm/         # CRM: main.js, api.js, modal.js, util.js, direccion.js, impresion.js y modulos/
│   │   └── contacto.js  # formulario del inicio
│   └── img/             # imágenes con nombres descriptivos
└── referencia/          # sitio WordPress original (sólo consulta, no se publica)
    ├── site/
    └── tools/mirror.py  # script Python que descarga el sitio original
```

## Dónde cambiar cosas

- **Precios o planes** → CRM → Tienda. Cambia al instante en `/contratar`, en las páginas de servicio y en la API.
- **Menú, teléfono, correo, horario, redes** → objeto `SITIO` al inicio de `public/js/layout.js`.
- **Colores y fuentes** → variables `:root` en `public/css/base.css`.
- **Nueva página** → copiar una página de servicio, cambiar `data-activo` en `<header id="cabecera">`
  y agregarla al menú en `layout.js`.

## Sitio anterior

```bash
python -m http.server 8080 -d referencia/site
```
