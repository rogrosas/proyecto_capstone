# Scripts históricos: ya no se usan

**Para crear la base use `../easyoffice_DB.sql`** (y `../easyoffice_DB_datos_muestra.sql` si quiere datos de
ejemplo). Ese archivo ya trae todo lo que hacían los scripts de esta carpeta.

Estos scripts se guardan solo como registro de cómo evolucionó la base durante el proyecto. Sirvieron en su
momento para actualizar una base ya cargada sin perder sus datos.

| Script | Para qué sirvió |
|---|---|
| `easyoffice_er.sql` | Primer modelo de la base (antes de la versión 2) |
| `easyoffice_datos_muestra.sql` | Datos de ejemplo para ese primer modelo |
| `easyoffice_v2_cuentas_portal.sql` | Agregó las contraseñas del portal de clientes (`cuentas_portal`) |
| `easyoffice_v2_documentos_tienda.sql` | Agregó los documentos de la tienda y los tickets |
| `easyoffice_v2_trl4.sql` | Agregó avisos de vencimiento, firma electrónica y verificación |
| `easyoffice_v2_tickets_conversacion.sql` | Agregó los tickets como conversación (`ticket_mensajes`) |
| `easyoffice_v2_comunas_permisos.sql` | Agregó las 346 comunas y los permisos de tickets |
| `easyoffice_v2_cartera.sql` | Agregó el ejecutivo a cargo de cada cliente |
| `easyoffice_v2_tienda.sql` | Agregó los servicios y planes de la tienda (CRM → Tienda) |
| `easyoffice_v2_archivos.sql` | Agregó la tabla `archivos` (Word y PDF guardados en la base) |
| `easyoffice_v2_perfiles_prueba.sql` | Creaba perfiles de prueba en el SQL Editor de Neon (hoy: `npm run crear-perfiles`) |

## ¿Cuándo podría necesitarse alguno?

Solo si existe una base **creada antes** con una versión anterior y no se quiere volver a cargar desde cero (por
ejemplo, una base de Neon con datos reales). `npm run db:revisar` dice cuáles le faltan, y
`npm run db:migrar -- <archivo.sql>` los aplica en orden, desde esta carpeta.

Una base nueva **no** necesita ninguno.
