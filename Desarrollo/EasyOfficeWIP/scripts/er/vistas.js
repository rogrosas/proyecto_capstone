/* =========================================================
   Vistas del diagrama ER (npm run db:er).
   Cada vista dice qué tablas muestra, qué columnas de cada una (con un
   comentario opcional) y qué relaciones dibuja, con su etiqueta.
   - Tipos, PK/FK y cardinalidad salen de easyoffice_DB.sql: el generador
     falla si aquí se nombra una tabla, columna o relación que no existe.
   - Tabla con null: caja sin columnas (es de otra área).
   - Relación: [padre, hijo, etiqueta, columna FK del hijo]. Sin columna y
     con { conceptual: true }: vínculo por código o ruta (línea punteada).
   La vista 00 (modelo completo) se arma sola con todas las tablas.
   ========================================================= */
module.exports = [
  {
    archivo: '01 Mapa general',
    titulo: 'Mapa general',
    subtitulo: 'Recorrido principal: cliente, contratos, servicios, documentos, pagos y portal',
    color: '#1f9d55',
    tablas: {
      usuarios: null, sucursales: null, empresas_emisoras: null, clientes: null, representantes_legales: null,
      contratos: null, cuentas_portal: null, plantillas_documento: null, servicios: null, documentos: null,
      pagos: null, tickets: null, tienda_planes: null
    },
    relaciones: [
      ['representantes_legales', 'clientes', 'representa a', 'representante_legal_id'],
      ['usuarios', 'clientes', 'a cargo de', 'ejecutivo_id'],
      ['usuarios', 'contratos', 'ejecutivo de', 'ejecutivo_id'],
      ['sucursales', 'contratos', 'domicilio en', 'sucursal_id'],
      ['empresas_emisoras', 'contratos', 'emite', 'empresa_id'],
      ['clientes', 'contratos', 'firma', 'cliente_id'],
      ['clientes', 'cuentas_portal', 'ingresa con', 'cliente_id'],
      ['contratos', 'pagos', 'se cobra con', 'contrato_id'],
      ['servicios', 'contratos', 'incluye', null, { conceptual: true, card: '}o--o{' }],
      ['plantillas_documento', 'documentos', 'se arma con', 'plantilla_id'],
      ['contratos', 'documentos', 'genera', 'contrato_id'],
      ['documentos', 'tickets', 'reclamo sobre', 'documento_id'],
      ['clientes', 'tickets', 'envía', 'cliente_id'],
      ['tienda_planes', 'servicios', 'se vende como', null, { conceptual: true }]
    ]
  },
  {
    archivo: '02 Clientes y portal',
    titulo: 'Clientes y portal',
    subtitulo: 'Quién es cliente, quién lo representa, quién lo atiende y quién entra a Mi cuenta',
    color: '#1f9d55',
    tablas: {
      direcciones: null, usuarios: null, tickets: null,
      representantes_legales: [['id'], ['rut', 'único'], ['nombre_completo'], ['email', 'con él ingresa al portal'], ['direccion_id']],
      clientes: [['id'], ['rut', 'único, con dígito verificador'], ['tipo_persona', 'natural o jurídica'], ['razon_social'], ['email'],
        ['representante_legal_id'], ['direccion_id'], ['ejecutivo_id', 'ejecutivo a cargo'], ['origen', 'crm, web o migración']],
      cuentas_portal: [['id'], ['cliente_id'], ['email'], ['autorizado', 'agregada desde el CRM'], ['password_hash', 'bcrypt'], ['activo']],
      prospectos: [['id'], ['nombre'], ['estado'], ['cliente_id']],
      solicitudes_titular: [['id'], ['cliente_id'], ['tipo', 'acceso, rectificación...'], ['plazo_en']],
      correspondencia: [['id'], ['cliente_id'], ['sucursal_id'], ['remitente', 'SII, TGR...'], ['estado'], ['url_archivo', 'escaneo (tabla archivos)']]
    },
    relaciones: [
      ['direcciones', 'representantes_legales', 'domicilio', 'direccion_id'],
      ['direcciones', 'clientes', 'domicilio', 'direccion_id'],
      ['representantes_legales', 'clientes', 'representa a', 'representante_legal_id'],
      ['usuarios', 'clientes', 'a cargo de', 'ejecutivo_id'],
      ['clientes', 'cuentas_portal', 'acceso al portal', 'cliente_id'],
      ['clientes', 'prospectos', 'se convierte en', 'cliente_id'],
      ['clientes', 'solicitudes_titular', 'Ley 21.719', 'cliente_id'],
      ['clientes', 'correspondencia', 'recibe', 'cliente_id'],
      ['clientes', 'tickets', 'envía', 'cliente_id']
    ]
  },
  {
    archivo: '03 Contratos y cobranza',
    titulo: 'Contratos y cobranza',
    subtitulo: 'Folios, servicios contratados, alertas de vencimiento, pagos y seguimiento',
    color: '#2a62b8',
    tablas: {
      usuarios: null, cuentas_recaudacion: null, sucursales: null, empresas_emisoras: null, clientes: null,
      contratos: [['id'], ['folio', 'LF-0152-2026'], ['cliente_id'], ['empresa_id'], ['sucursal_id'], ['cuenta_recaudacion_id'],
        ['fecha_inicio'], ['fecha_vencimiento', 'la calcula la base'], ['estado', 'pendiente, activo, vencido, cancelado'],
        ['origen', 'crm o web'], ['contrato_anterior_id', 'renovación'], ['ejecutivo_id']],
      servicios: [['id'], ['codigo', 'plan de la tienda, ej. dom-anual'], ['nombre'], ['precio_lista'], ['ciclo_pago_defecto']],
      contrato_servicios: [['id'], ['contrato_id'], ['servicio_id'], ['precio'], ['ciclo_pago']],
      alertas: [['id'], ['contrato_id'], ['fecha_alerta', '60, 30, 15 y 7 días antes'], ['notificado']],
      pagos: [['id'], ['contrato_id'], ['documento_id'], ['monto'], ['estado'], ['pasarela', 'Webpay, Mercado Pago, transferencia'], ['cuota']],
      gestiones: [['id'], ['cliente_id'], ['contrato_id'], ['usuario_id'], ['tipo', 'llamada, correo...'], ['resultado']],
      carros: [['id'], ['email'], ['servicio_id'], ['convertido_contrato_id']]
    },
    relaciones: [
      ['usuarios', 'contratos', 'ejecutivo de', 'ejecutivo_id'],
      ['cuentas_recaudacion', 'contratos', 'se paga en', 'cuenta_recaudacion_id'],
      ['sucursales', 'contratos', 'domicilio en', 'sucursal_id'],
      ['empresas_emisoras', 'contratos', 'emite', 'empresa_id'],
      ['clientes', 'contratos', 'firma', 'cliente_id'],
      ['contratos', 'contratos', 'renueva a', 'contrato_anterior_id'],
      ['contratos', 'alertas', 'avisa vencimiento', 'contrato_id'],
      ['contratos', 'pagos', 'se cobra con', 'contrato_id'],
      ['contratos', 'contrato_servicios', 'incluye', 'contrato_id'],
      ['servicios', 'contrato_servicios', 'se vende en', 'servicio_id'],
      ['contratos', 'gestiones', 'seguimiento', 'contrato_id'],
      ['contratos', 'carros', 'compra terminada', 'convertido_contrato_id'],
      ['servicios', 'carros', 'en el carro', 'servicio_id']
    ]
  },
  {
    archivo: '04 Documentos y firma',
    titulo: 'Documentos y firma',
    subtitulo: 'Plantillas Word, documentos generados, revisión del cliente, tickets y firmas',
    color: '#7e57c2',
    tablas: {
      servicios: null, contratos: null, clientes: null, pagos: null, archivos: null,
      plantillas_documento: [['id'], ['tipo_documento'], ['archivo_base', 'ruta del Word (tabla archivos)'], ['entrega', 'automática o con revisión'], ['mapa_campos', 'qué dato va en cada marca']],
      plantilla_planes: [['plantilla_id'], ['plan_codigo', 'código del plan en la tienda']],
      clausulas_documento: [['id'], ['familia'], ['titulo']],
      documentos: [['id'], ['cliente_id'], ['contrato_id'], ['plantilla_id'], ['estado', 'borrador ... firmado'], ['url_archivo', 'ruta del Word generado'],
        ['estado_cliente', 'por revisar, aceptado, objetado'], ['aceptado_en'], ['archivo_firmado', 'el cliente lo baja en PDF'], ['codigo_verificacion', 'EO-XXXX-XXXX']],
      documento_versiones: [['id'], ['documento_id'], ['version'], ['hash_sha256']],
      documento_partes: [['id'], ['documento_id'], ['rol'], ['nombre'], ['rut']],
      documento_clausulas: [['id'], ['documento_id'], ['clausula_id']],
      documento_firmantes: [['id'], ['documento_id'], ['nombre'], ['email'], ['estado', 'pendiente, firmado, rechazado'], ['firmado_en']],
      tickets: [['id'], ['cliente_id'], ['documento_id'], ['motivo'], ['estado', 'abierto ... cerrado']],
      ticket_mensajes: [['id'], ['ticket_id'], ['autor_tipo', 'cliente, personal o sistema'], ['texto']],
      movimientos_firmas: [['id'], ['cliente_id'], ['documento_id'], ['motivo', 'compra, consumo, ajuste'], ['cantidad']]
    },
    relaciones: [
      ['plantillas_documento', 'plantilla_planes', 'se vende en', 'plantilla_id'],
      ['plantillas_documento', 'documentos', 'se arma con', 'plantilla_id'],
      ['servicios', 'documentos', 'sobre', 'servicio_id'],
      ['contratos', 'documentos', 'genera', 'contrato_id'],
      ['clientes', 'documentos', 'es de', 'cliente_id'],
      ['documentos', 'documento_versiones', 'versiones', 'documento_id'],
      ['documentos', 'documento_partes', 'comparecen', 'documento_id'],
      ['documentos', 'documento_clausulas', 'incluye', 'documento_id'],
      ['clausulas_documento', 'documento_clausulas', 'se usa en', 'clausula_id'],
      ['documentos', 'documento_firmantes', 'lo firman', 'documento_id'],
      ['documentos', 'tickets', 'reclamo sobre', 'documento_id'],
      ['clientes', 'tickets', 'envía', 'cliente_id'],
      ['tickets', 'ticket_mensajes', 'conversación', 'ticket_id'],
      ['documentos', 'pagos', 'se cobra con', 'documento_id'],
      ['documentos', 'movimientos_firmas', 'consume firma', 'documento_id'],
      ['clientes', 'movimientos_firmas', 'saldo de firmas', 'cliente_id'],
      ['archivos', 'documentos', 'Word y PDF', null, { conceptual: true }]
    ]
  },
  {
    archivo: '05 Easy Office y territorio',
    titulo: 'Easy Office y territorio',
    subtitulo: 'Empresas emisoras, sucursales, cuentas, propietarios y direcciones',
    color: '#b8740f',
    tablas: {
      representantes_legales: null,
      regiones: [['id'], ['nombre_region']],
      comunas: [['id'], ['nombre_comuna'], ['region_id']],
      direcciones: [['id'], ['calle'], ['numero'], ['comuna_id']],
      empresas_emisoras: [['id'], ['nombre_comercial', 'EASY OFFICE, INOFFICE'], ['razon_social'], ['rut'], ['representante_legal_id']],
      propietarios_inmueble: [['id'], ['rut'], ['razon_social'], ['representante_legal_id'], ['direccion_id']],
      cuentas_recaudacion: [['id'], ['empresa_id'], ['banco'], ['numero_cuenta']],
      sucursales: [['id'], ['empresa_id'], ['direccion_id'], ['propietario_id'], ['prefijo_folio', 'LF, VL, SA'], ['rol_propiedad']]
    },
    relaciones: [
      ['regiones', 'comunas', 'agrupa', 'region_id'],
      ['comunas', 'direcciones', 'en', 'comuna_id'],
      ['representantes_legales', 'empresas_emisoras', 'representa a', 'representante_legal_id'],
      ['representantes_legales', 'propietarios_inmueble', 'representa a', 'representante_legal_id'],
      ['direcciones', 'propietarios_inmueble', 'domicilio', 'direccion_id'],
      ['direcciones', 'sucursales', 'ubicada en', 'direccion_id'],
      ['empresas_emisoras', 'cuentas_recaudacion', 'cobra en', 'empresa_id'],
      ['empresas_emisoras', 'sucursales', 'opera', 'empresa_id'],
      ['propietarios_inmueble', 'sucursales', 'autoriza el uso', 'propietario_id']
    ]
  },
  {
    archivo: '06 Acceso y auditoría',
    titulo: 'Acceso y auditoría',
    subtitulo: 'Personal del CRM, roles, permisos y bitácora de cambios',
    color: '#b23a3a',
    tablas: {
      roles: [['id'], ['rol', 'dueno, admin, ejecutivo, recepcion']],
      permisos: [['id'], ['permiso', 'ver_todos_los_clientes, responder_tickets...']],
      roles_permisos: [['rol_id'], ['permisos_id']],
      usuarios: [['id'], ['nombre'], ['email', 'único'], ['rol_id'], ['password_hash', 'bcrypt'], ['totp_activo', 'segundo factor'], ['activo'], ['intentos_fallidos']],
      registros_actividad: [['id'], ['usuario_id', 'personal'], ['cliente_id', 'cliente del portal'], ['tabla_afectada'], ['accion', 'INSERT, UPDATE, LOGIN...'], ['valores_anteriores'], ['valores_nuevos']]
    },
    relaciones: [
      ['roles', 'usuarios', 'tiene', 'rol_id'],
      ['roles', 'roles_permisos', 'concede', 'rol_id'],
      ['permisos', 'roles_permisos', 'se concede en', 'permisos_id'],
      ['usuarios', 'registros_actividad', 'hizo', 'usuario_id']
    ]
  },
  {
    archivo: '07 Tienda y archivos',
    titulo: 'Tienda y archivos',
    subtitulo: 'Servicios y planes del sitio (CRM → Tienda), sus documentos Word y los archivos guardados en la base',
    color: '#13897f',
    tablas: {
      servicios: null, documentos: null, correspondencia: null,
      tienda_familias: [['id'], ['codigo', 'ej. domicilio'], ['nombre', 'pestaña de /contratar'], ['nota'], ['orden'], ['activo', 'visible en el sitio']],
      tienda_planes: [['id'], ['codigo', 'ej. dom-anual'], ['familia_id'], ['nombre'], ['precio', 'NULL = se cotiza'], ['periodo'], ['caracteristicas', 'tarjeta de /contratar'], ['orden'], ['activo']],
      plantilla_planes: [['plantilla_id'], ['plan_codigo', 'código del plan']],
      plantillas_documento: [['id'], ['tipo_documento'], ['archivo_base', 'ruta del Word'], ['entrega', 'automática o con revisión']],
      archivos: [['ruta', 'misma ruta que guardan las tablas'], ['contenido', 'Word, PDF o escaneo'], ['bytes'], ['sha256', 'huella'], ['actualizado_en']]
    },
    relaciones: [
      ['tienda_familias', 'tienda_planes', 'agrupa', 'familia_id'],
      ['tienda_planes', 'plantilla_planes', 'genera documentos', null, { conceptual: true }],
      ['plantillas_documento', 'plantilla_planes', 'se vende en', 'plantilla_id'],
      ['tienda_planes', 'servicios', 'se vende como', null, { conceptual: true }],
      ['archivos', 'plantillas_documento', 'su Word', null, { conceptual: true, card: '|o--o|' }],
      ['archivos', 'documentos', 'Word y PDF', null, { conceptual: true }],
      ['archivos', 'correspondencia', 'escaneo', null, { conceptual: true, card: '|o--o|' }]
    ]
  }
];
