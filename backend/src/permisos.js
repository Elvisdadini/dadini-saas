// Catálogo único de módulos y acciones. Lo consume el backend (req.permisos /
// requirePermiso) y el frontend (menú, botones y formularios de usuario).
const MODULOS = [
  { codigo: 'dashboard', etiqueta: 'Panel general', grupo: 'General', descripcion: 'Ver el resumen operativo' },
  { codigo: 'ventas', etiqueta: 'Ventas', grupo: 'Operación', descripcion: 'Consultar pedidos e informes de ventas' },
  { codigo: 'venta_nueva', etiqueta: 'Nueva venta (POS)', grupo: 'Operación', descripcion: 'Registrar ventas en mostrador, ruta o WhatsApp' },
  { codigo: 'rutas_venta', etiqueta: 'Rutas y zonas de venta', grupo: 'Operación', descripcion: 'Crear rutas, zonas, días de visita y vendedores' },
  { codigo: 'clientes', etiqueta: 'Clientes', grupo: 'Operación', descripcion: 'Consultar y mantener la cartera de clientes' },
  { codigo: 'datos', etiqueta: 'Alcance de información', grupo: 'General', descripcion: 'Permiso datos.ver_todos para ver registros de otros usuarios' },
  { codigo: 'mi_camion', etiqueta: 'Mi camión', grupo: 'Operación', descripcion: 'Stock, solicitudes y devoluciones del almacén móvil' },
  { codigo: 'cobranzas', etiqueta: 'Cobranzas', grupo: 'Operación', descripcion: 'Consultar cuentas por cobrar y registrar cobros' },
  { codigo: 'objetivos', etiqueta: 'Objetivos', grupo: 'Gestión', descripcion: 'Generar metas mensuales por vendedor' },
  { codigo: 'compras', etiqueta: 'Compras y gastos', grupo: 'Gestión', descripcion: 'Solicitudes, órdenes, proveedores, gastos y sueldos' },
  { codigo: 'rentabilidad', etiqueta: 'Rentabilidad', grupo: 'Gestión', descripcion: 'Consultar márgenes y costos' },
  { codigo: 'inventario', etiqueta: 'Inventario', grupo: 'Catálogo', descripcion: 'Productos, stock, promociones y almacenes móviles' },
  { codigo: 'catalogo', etiqueta: 'Catálogo', grupo: 'Catálogo', descripcion: 'Generar y compartir catálogos PDF' },
  { codigo: 'distribucion', etiqueta: 'Distribución', grupo: 'Logística', descripcion: 'Programar rutas y controlar entregas' },
  { codigo: 'cambios', etiqueta: 'Cambios de producto', grupo: 'Operación', descripcion: 'Registrar cambios con foto y razón, y confirmarlos desde distribución' },
  { codigo: 'reportes', etiqueta: 'Reportes', grupo: 'Análisis', descripcion: 'Consultar reportes mensuales y exportar' },
  { codigo: 'contabilidad', etiqueta: 'Contabilidad', grupo: 'Gestión', descripcion: 'Libros, impuestos, arqueos y validación de movimientos' },
  { codigo: 'mi_reporte', etiqueta: 'Mi reporte', grupo: 'Análisis', descripcion: 'Reporte diario y mensual exclusivo de mis resultados' },
  { codigo: 'administracion', etiqueta: 'Administración', grupo: 'Sistema', descripcion: 'Usuarios, roles, permisos y auditoría' },
  { codigo: 'dueno', etiqueta: 'Panel del dueño', grupo: 'Sistema', descripcion: 'Indicadores ejecutivos de la empresa' },
];

const ACCIONES = [
  { codigo: 'clientes_crear', etiqueta: 'Crear clientes', grupo: 'Operación', descripcion: 'Registrar clientes nuevos' },
  { codigo: 'clientes_editar', etiqueta: 'Editar clientes', grupo: 'Operación', descripcion: 'Modificar datos de clientes y asignaciones' },
  { codigo: 'rutas_crear', etiqueta: 'Crear rutas de venta', grupo: 'Operación', descripcion: 'Crear rutas, zonas y días de visita' },
  { codigo: 'rutas_eliminar', etiqueta: 'Eliminar rutas de venta', grupo: 'Operación', descripcion: 'Dar de baja rutas y zonas' },
  { codigo: 'pedidos_editar', etiqueta: 'Editar pedidos', grupo: 'Operación', descripcion: 'Modificar pedidos ya registrados o cancelarlos' },
  { codigo: 'pedidos_eliminar', etiqueta: 'Eliminar pedidos', grupo: 'Operación', descripcion: 'Eliminar pedidos (solo administración)' },
  { codigo: 'cobranzas_editar', etiqueta: 'Editar cobranzas', grupo: 'Operación', descripcion: 'Modificar pagos y reglas de cobranza' },
  { codigo: 'cobranzas_eliminar', etiqueta: 'Eliminar cobranzas', grupo: 'Operación', descripcion: 'Eliminar pagos registrados (solo administración)' },
  { codigo: 'reportes_editar', etiqueta: 'Editar reportes', grupo: 'Análisis', descripcion: 'Ajustar parámetros de los reportes mensuales' },
  { codigo: 'usuarios_gestionar', etiqueta: 'Gestionar usuarios', grupo: 'Sistema', descripcion: 'Crear usuarios y asignar roles y permisos' },
  { codigo: 'configuracion_editar', etiqueta: 'Editar configuración', grupo: 'Sistema', descripcion: 'Cambiar empresa, marca, APK e integraciones' },
];

const { CATALOGO, CRUD, CODIGOS_DETALLADOS, expandir } = require('./permisos-detallados');

const TODOS = [...new Set([...[...MODULOS, ...ACCIONES].map((p) => p.codigo), ...CODIGOS_DETALLADOS])];

// Solo vendedores, distribuidores y cobranzas pueden consultar su propio
// reporte. Nunca se otorga a almacén ni a supervisión por plantilla.
const SUB_MI_REPORTE = [
  'mi_reporte.ver_ventas', 'mi_reporte.ver_objetivo', 'mi_reporte.ver_entregas',
  'mi_reporte.ver_cobranzas', 'mi_reporte.ver_devoluciones',
];
const PERMISOS_MI_REPORTE = expandir('mi_reporte', ['ver'], SUB_MI_REPORTE);

// Modelos listos para seleccionar al crear un usuario. Cada modelo otorga
// solamente las funciones que corresponden a ese puesto.
const PLANTILLAS = [
  {
    id: 'vendedor', nombre: 'Vendedor', rol: 'preventista', color: 'blue',
    descripcion: 'Preventa por ruta y zona. Crea clientes y pedidos; no edita ni elimina pedidos ni cobranzas.',
    permisos: [
      'dashboard',
      ...expandir('ventas', ['ver', 'crear'], ['ventas.registrar_pedidos', 'ventas.registrar_cobranza']),
      ...expandir('clientes', ['ver', 'crear', 'editar']),
      ...expandir('rutas_venta', ['ver']),
      ...expandir('distribucion', ['ver', 'crear', 'editar'], ['distribucion.registrar_entregas']),
      ...expandir('objetivos', ['ver'], ['objetivos.ver_mios']),
      ...expandir('cobranzas', ['ver', 'crear'], ['cobranzas.registrar', 'cobranzas.mis_comprobantes']),
      'catalogo.ver', 'catalogo.compartir_whatsapp',
      ...expandir('cambios', ['ver', 'crear']),
      ...expandir('reportes', ['ver'], ['reportes.consultar_exportar', 'reportes.ver_diarios_ventas', 'reportes.ver_diarios_clientes']),
      ...PERMISOS_MI_REPORTE,
    ],
  },
  {
    id: 'mostrador', nombre: 'Vendedor de mostrador (post-venta)', rol: 'ventas', color: 'blue',
    descripcion: 'Atiende en tienda: vende, cobra sus créditos al día y registra cambios. No entrega rutas ni cobra mora.',
    permisos: [
      'dashboard',
      ...expandir('ventas', ['ver', 'crear'], ['ventas.registrar_pedidos', 'ventas.registrar_cobranza']),
      ...expandir('clientes', ['ver', 'crear', 'editar']),
      ...expandir('caja', ['ver', 'crear'], ['caja.apertura']),
      ...expandir('cobranzas', ['ver', 'crear'], ['cobranzas.registrar', 'cobranzas.mis_comprobantes']),
      'catalogo.ver', 'catalogo.compartir_whatsapp',
      ...expandir('cambios', ['ver', 'crear']),
      ...expandir('reportes', ['ver'], ['reportes.consultar_exportar', 'reportes.ver_diarios_ventas', 'reportes.ver_diarios_clientes']),
      ...PERMISOS_MI_REPORTE,
    ],
  },
  {
    id: 'distribuidor', nombre: 'Distribuidor', rol: 'distribucion', color: 'purple',
    descripcion: 'Recibe rutas y gestiona entregas. No puede borrar pedidos ni cobranzas.',
    permisos: [
      'dashboard',
      'ventas.ver',
      ...expandir('clientes', ['ver']),
      ...expandir('rutas_venta', ['ver']),
      ...expandir('distribucion', ['ver', 'crear', 'editar'], ['distribucion.registrar_entregas']),
      ...expandir('devoluciones', ['ver', 'crear'], ['devoluciones.reportes_mios']),
      'cobranzas.registrar',
      ...expandir('cambios', ['ver', 'editar'], ['cambios.confirmar']),
      'catalogo.ver', 'catalogo.compartir_whatsapp',
      ...expandir('reportes', ['ver'], ['reportes.ver_diarios_entregas']),
      ...PERMISOS_MI_REPORTE,
    ],
  },
  {
    id: 'almacen', nombre: 'Encargado de almacén', rol: 'almacen', color: 'green',
    descripcion: 'Controla stock, conteo, preparado de carga y compras. Sin acceso a cobranzas.',
    permisos: [
      'dashboard',
      ...expandir('inventario', ['ver', 'crear', 'editar']),
      ...expandir('conteo_inventario', ['ver', 'crear', 'editar']),
      ...expandir('preparado_carga', ['ver', 'crear', 'editar']),
      ...expandir('almacenes_moviles', ['ver', 'crear', 'editar']),
      ...expandir('catalogo', ['ver', 'crear', 'editar'], ['catalogo.ver', 'catalogo.generar_pdf', 'catalogo.compartir_whatsapp']),
      ...expandir('gastos', ['ver', 'crear', 'editar']),
      ...expandir('proveedores', ['ver', 'crear', 'editar']),
      ...expandir('solicitudes_compra', ['ver', 'crear', 'editar']),
      ...expandir('ordenes_pago', ['ver', 'crear', 'editar']),
      ...expandir('devoluciones', ['ver', 'editar']),
      ...expandir('reportes', ['ver']),
    ],
  },
  {
    id: 'supervisor', nombre: 'Supervisor', rol: 'supervisor', color: 'amber',
    descripcion: 'Supervisa ventas, objetivos, rentabilidad y reportes. Puede corregir, pero no eliminar.',
    permisos: [
      'dashboard',
      'datos.ver_todos',
      ...expandir('ventas', ['ver', 'editar']),
      ...expandir('clientes', ['ver', 'editar']),
      ...expandir('rutas_venta', ['ver', 'editar']),
      ...expandir('objetivos', ['ver', 'crear', 'editar']),
      ...expandir('cobranzas', ['ver']),
      ...expandir('distribucion', ['ver']),
      ...expandir('cambios', ['ver', 'editar', 'eliminar']),
      ...expandir('rentabilidad', ['ver']),
      ...expandir('devoluciones', ['ver'], ['devoluciones.reportes_mios']),
      ...expandir('catalogo', ['ver', 'crear', 'editar'], ['catalogo.ver', 'catalogo.generar_pdf', 'catalogo.compartir_whatsapp']),
      ...expandir('reportes', ['ver', 'editar'], ['reportes.consultar_exportar', 'reportes.ver_diarios_ventas', 'reportes.ver_diarios_entregas', 'reportes.ver_diarios_clientes', 'reportes.ver_diarios_objetivos', 'reportes.editar', 'reportes.ajustar_parametros']),
    ],
  },
  {
    id: 'venta_directa', nombre: 'Ventas directa', rol: 'vendedor_camion', color: 'amber',
    descripcion: 'Venta desde el camión y almacén móvil. Crea clientes y ventas; no edita cobranzas.',
    permisos: [
      'dashboard',
      ...expandir('ventas', ['ver', 'crear'], ['ventas.registrar_pedidos']),
      ...expandir('clientes', ['ver', 'crear']),
      ...expandir('mi_camion', ['ver', 'crear'], ['mi_camion.realizar_ventas']),
      'catalogo.ver', 'catalogo.compartir_whatsapp',
      ...expandir('cambios', ['ver', 'crear']),
      ...expandir('cobranzas', ['ver', 'crear'], ['cobranzas.registrar', 'cobranzas.mis_comprobantes']),
      ...PERMISOS_MI_REPORTE,
    ],
  },
  {
    id: 'cobranzas', nombre: 'Cobranzas', rol: 'cobranzas', color: 'amber',
    descripcion: 'Gestiona cuentas por cobrar y comprobantes. No puede borrar pagos ni modificar reportes.',
    permisos: [
      'dashboard',
      ...expandir('ventas', ['ver']),
      ...expandir('clientes', ['ver']),
      ...expandir('cobranzas', ['ver', 'crear', 'editar'], ['cobranzas.registrar', 'cobranzas.mis_comprobantes']),
      'catalogo.ver', 'catalogo.compartir_whatsapp',
      ...expandir('reportes', ['ver'], ['reportes.consultar_exportar']),
      ...PERMISOS_MI_REPORTE,
    ],
  },
  {
    id: 'contador', nombre: 'Contador', rol: 'contador', color: 'navy',
    descripcion: 'Cierra y valida cajas, revisa cobranzas, pagos y gastos, y lleva los libros e impuestos.',
    permisos: [
      'dashboard',
      ...expandir('ventas', ['ver']),
      ...expandir('clientes', ['ver']),
      ...expandir('caja', ['ver', 'crear', 'editar'], ['caja.apertura', 'caja.cierre']),
      ...expandir('cobranzas', ['ver']),
      ...expandir('gastos', ['ver']),
      ...expandir('ordenes_pago', ['ver']),
      ...expandir('fiscal', ['ver'], ['fiscal.emitir', 'fiscal.enviar_sin']),
      ...expandir('reportes', ['ver'], ['reportes.consultar_exportar']),
      ...expandir('contabilidad', ['ver', 'crear', 'editar'], [
        'contabilidad.libros', 'contabilidad.impuestos', 'contabilidad.validar_caja',
        'contabilidad.validar_cobranzas', 'contabilidad.validar_pagos', 'contabilidad.validar_gastos',
      ]),
      'finanzas.ver_margenes', 'inventario.ver_costos',
      'catalogo.ver', 'catalogo.compartir_whatsapp',
    ],
  },
];

function permisosPorPlantilla(id) {
  const plantilla = PLANTILLAS.find((p) => p.id === id);
  return plantilla ? [...plantilla.permisos] : null;
}

function permisosPorRol(rol) {
  if (rol === 'dueno') return [...TODOS];
  if (rol === 'admin') return TODOS.filter((c) => c !== 'dueno' && c !== 'sucursales' && !c.startsWith('sucursales.'));
  const plantilla = PLANTILLAS.find((p) => p.rol === rol) || PLANTILLAS.find((p) => p.id === rol);
  return plantilla ? [...plantilla.permisos] : ['dashboard'];
}

function normalizarPermisos(lista) {
  if (!Array.isArray(lista)) return null;
  return [...new Set(lista.filter((c) => TODOS.includes(c)))];
}

// Techo de acceso por puesto. Aunque un usuario tenga permisos guardados
// amplios (heredados de otro rol o marcados por error), NUNCA puede exceder
// las funciones de su puesto. Es la misma regla para la web y para la APK,
// porque ambas consumen esta API.
const TECHO_POR_ROL = {
  ventas: ['dashboard', 'ventas', 'venta_nueva', 'clientes', 'cobranzas', 'catalogo.ver', 'catalogo.compartir_whatsapp', 'cambios',
    'rutas_venta', 'objetivos', 'bi', 'visitas', 'whatsapp', 'notificaciones', 'reportes', 'geocerca', 'mi_reporte'],
  preventista: ['dashboard', 'ventas', 'venta_nueva', 'clientes', 'cobranzas', 'catalogo.ver', 'catalogo.compartir_whatsapp', 'cambios',
    'rutas_venta', 'distribucion', 'objetivos', 'bi', 'visitas', 'whatsapp', 'notificaciones', 'reportes', 'geocerca', 'mi_reporte'],
  vendedor_camion: ['dashboard', 'ventas', 'venta_nueva', 'clientes', 'cobranzas', 'cobranzas.registrar', 'mi_camion', 'cambios', 'catalogo.ver', 'catalogo.compartir_whatsapp',
    'objetivos', 'bi', 'visitas', 'whatsapp', 'notificaciones', 'geocerca', 'mi_reporte'],
  distribucion: ['dashboard', 'ventas.ver', 'clientes', 'cobranzas', 'cobranzas.registrar', 'distribucion', 'devoluciones', 'cambios', 'catalogo.ver', 'catalogo.compartir_whatsapp', 'visitas',
    'whatsapp', 'notificaciones', 'objetivos', 'bi', 'logistica', 'geocerca', 'mi_reporte'],
  almacen: ['dashboard', 'inventario', 'kardex', 'compras', 'cambios', 'distribucion', 'devoluciones', 'catalogo',
    'notificaciones', 'bi', 'reportes', 'logistica', 'inventario.ver_costos'],
  supervisor: ['dashboard', 'ventas', 'clientes', 'cobranzas', 'distribucion', 'inventario', 'kardex',
    'caja', 'objetivos', 'bi', 'visitas', 'whatsapp', 'notificaciones', 'reportes', 'catalogo',
    'logistica', 'cambios', 'rutas_venta', 'geocerca', 'mi_camion', 'datos.ver_todos'],
  cobranzas: ['dashboard', 'cobranzas', 'clientes', 'ventas.ver', 'caja', 'bi', 'notificaciones',
    'whatsapp', 'reportes', 'objetivos', 'mi_reporte', 'catalogo.ver', 'catalogo.compartir_whatsapp'],
  contador: ['dashboard', 'ventas', 'clientes', 'caja', 'cobranzas', 'gastos', 'ordenes_pago',
    'fiscal', 'reportes', 'contabilidad', 'finanzas.ver_margenes', 'inventario.ver_costos',
    'catalogo.ver', 'catalogo.compartir_whatsapp', 'notificaciones'],
};

function permisosUsuario(usuario, db = null) {
  if (!usuario) return [];
  if (usuario.rol === 'dueno') return [...TODOS];
  // El administrador de una empresa solo recibe los módulos que contrató.
  // Antes recibía el catálogo completo y veía costos, contabilidad y fiscal
  // aunque la empresa tuviera activada únicamente la operación.
  if (usuario.rol === 'admin') {
    const empresasMod = require('./empresas');
    const real = db || (require('./tenant').dbReal && require('./tenant').dbReal()) || null;
    const modulos = empresasMod.modulosDe(real, usuario);
    const permitidos = modulos ? empresasMod.permisosParaModulos(modulos) : null;
    return TODOS.filter((c) => c !== 'dueno' && !c.startsWith('sucursales.')
      && (!permitidos || permitidos.includes(c)));
  }
  const guardados = Array.isArray(usuario.permisos) ? usuario.permisos : permisosPorRol(usuario.rol);
  const techo = TECHO_POR_ROL[usuario.rol];
  if (!techo) return [...new Set(guardados.filter((c) => TODOS.includes(c)))];
  // El techo y la plantilla se mantienen por separado. La plantilla del puesto
  // siempre debe poder ejercerse: si el techo no la mencionaba, el permiso se
  // descartaba en silencio (ej. reportes.ver del distribuidor o caja del
  // vendedor de mostrador). Se permite la unión de ambos, nunca más.
  const plantilla = permisosPorRol(usuario.rol);
  const autorizados = new Set([...techo, ...plantilla]);
  // Soloun código base literal del techo habilita sus subfunciones;
  // "ventas.ver" NO implica "ventas.crear".
  return [...new Set(guardados.filter((c) => TODOS.includes(c)
    && (autorizados.has(c) || (c.includes('.') && techo.includes(c.split('.')[0])))))];
}

const LEGACY = {
  clientes_crear: 'clientes.crear', clientes_editar: 'clientes.editar',
  rutas_crear: 'rutas_venta.crear', rutas_eliminar: 'rutas_venta.eliminar',
  pedidos_editar: 'ventas.editar', pedidos_eliminar: 'ventas.eliminar',
  cobranzas_editar: 'cobranzas.editar', cobranzas_eliminar: 'cobranzas.eliminar',
  reportes_editar: 'reportes.editar', usuarios_gestionar: 'usuarios.gestionar',
  configuracion_editar: 'configuracion.editar', venta_nueva: 'ventas.crear',
};

function tienePermiso(usuario, codigo, db = null) {
  const permisos = permisosUsuario(usuario, db);
  if (permisos.includes(codigo)) return true;
  if (LEGACY[codigo] && permisos.includes(LEGACY[codigo])) return true;
  // NOTA: antes un código de módulo ("ventas", "cobranzas", "clientes")
  // habilitaba TODAS sus subacciones, incluidas "editar" y "eliminar", aunque
  // la plantilla del puesto no las otorgara. Las plantillas ya declaran
  // explícitamente cada subfunción, así que el fallback se eliminó.
  return false;
}

// Agrega las colecciones nuevas y los permisos de los usuarios ya creados.
function asegurarEstructura(db) {
  let cambio = false;
  ['zonas', 'tipos_cliente', 'rutas_venta', 'producto_categorias', 'producto_marcas', 'conteos_inventario', 'qrs_pago', 'notificaciones', 'cajas', 'movimientos_caja', 'lotes', 'kardex', 'notas_fiscales', 'crm_notas', 'documentos_rag', 'api_tokens', 'webhooks', 'webhook_entregas', 'cambios_producto', 'solicitudes_vencimiento'].forEach((clave) => {
    if (!Array.isArray(db[clave])) { db[clave] = []; cambio = true; }
  });
  const ahora = new Date().toISOString();
  if (!db.producto_categorias.length) {
    const nombres = [...new Set((db.productos || []).map((p) => p.categoria).filter(Boolean))];
    nombres.forEach((nombre, i) => {
      db.producto_categorias.push({ id: i + 1, codigo: `PCAT-${String(i + 1).padStart(4, '0')}`, nombre, descripcion: `Categoría de producto ${nombre}`, activa: true, created_at: ahora });
    });
    cambio = true;
  }
  if (!db.producto_marcas.length) {
    ['DADINI', 'Kekito', 'Animalocos'].forEach((nombre, i) => {
      db.producto_marcas.push({ id: i + 1, codigo: `PMAR-${String(i + 1).padStart(4, '0')}`, nombre, descripcion: `Marca ${nombre}`, activa: true, created_at: ahora });
    });
    cambio = true;
  }
  ['cliente_categorias', 'producto_categorias', 'producto_marcas'].forEach((clave) => {
    (db[clave] || []).forEach((item) => {
      if (item.padre_id === undefined) { item.padre_id = null; cambio = true; }
    });
  });
  (db.usuarios || []).forEach((u) => {
    if (u.whatsapp === undefined) { u.whatsapp = u.telefono || null; cambio = true; }
  });
  (db.productos || []).forEach((p) => {
    if (!p.categoria_id && p.categoria) {
      const cat = db.producto_categorias.find((c) => String(c.nombre).toLowerCase() === String(p.categoria).toLowerCase());
      if (cat) { p.categoria_id = cat.id; cambio = true; }
    }
    if (p.marca === undefined) { p.marca = null; cambio = true; }
    if (p.imagen_url === undefined) { p.imagen_url = null; cambio = true; }
  });
  if (!db.configuracion) { db.configuracion = {}; cambio = true; }
  if (!db.configuracion.branding) { db.configuracion.branding = {}; cambio = true; }
  if (!db.configuracion.branding.creado_por) {
    db.configuracion.branding.creado_por = 'Creado por DADINI S STORE';
    cambio = true;
  }
  (db.usuarios || []).forEach((u) => {
    if (!Array.isArray(u.permisos)) { u.permisos = permisosPorRol(u.rol); cambio = true; }
    // Migración suave: los usuarios ya creados no tienen los códigos del
    // módulo nuevo de cambios. Se agregan los que corresponden a su rol.
    const nuevos = permisosPorRol(u.rol).filter((c) => c === 'cambios' || c.startsWith('cambios.'));
    if (['ventas', 'preventista', 'vendedor_camion', 'distribucion', 'cobranzas'].includes(u.rol)) {
      nuevos.push(...PERMISOS_MI_REPORTE);
      // El preventista inicia su ruta para tomar pedidos; el distribuidor
      // SOLO entrega, por eso no conserva permisos de creación de ventas.
      if (u.rol === 'preventista') nuevos.push('distribucion', 'distribucion.crear', 'distribucion.editar');
      if (u.rol === 'vendedor_camion') nuevos.push('cobranzas.registrar');
      if (u.rol === 'cobranzas') u.permisos = u.permisos.filter((c) => !['ventas.crear', 'venta_nueva'].includes(c));
      if (u.rol === 'distribucion') {
        u.permisos = u.permisos.filter((c) => !['ventas.crear', 'venta_nueva'].includes(c));
        if (!u.permisos.includes('devoluciones.ver')) u.permisos.push('devoluciones.ver', 'devoluciones.crear');
        if (!u.permisos.includes('cobranzas.registrar')) u.permisos.push('cobranzas.registrar');
        cambio = true;
      }
      // Catálogo: pueden ver, compartir y descargar, pero NO generar PDF.
      const prohibidos = new Set(['catalogo', 'catalogo.generar_pdf', 'catalogo.crear', 'catalogo.editar', 'catalogo.eliminar']);
      u.permisos = u.permisos.filter((c) => !prohibidos.has(c));
      if (!u.permisos.includes('catalogo.ver')) u.permisos.push('catalogo.ver');
      if (!u.permisos.includes('catalogo.compartir_whatsapp')) u.permisos.push('catalogo.compartir_whatsapp');
      cambio = true;
    }
    // El puesto de post-venta/mostrador antes no tenía plantilla y sus
    // usuarios solo conservaban "dashboard": no podían vender. Se migra
    // solo si no tiene ninguna subfunción de ventas (respeta personalizaciones).
    if (u.rol === 'ventas' && !u.permisos.some((c) => c.startsWith('ventas.'))) {
      nuevos.push(...permisosPorRol('ventas'));
    }
    if (u.rol === 'supervisor') nuevos.push('datos.ver_todos');
    const faltan = nuevos.filter((c) => !u.permisos.includes(c));
    if (faltan.length) { u.permisos = [...u.permisos, ...faltan]; cambio = true; }
    // Usuarios creados con el catálogo antiguo guardaron solo el código base
    // (ej. "reportes") y, al quitarse el fallback, perdieron la subfunción.
    // Se restaura SOLO donde no hay ninguna subfunción activa de ese módulo,
    // para no reintroducir acciones que el puesto tenía prohibidas.
    if (!['admin', 'dueno'].includes(u.rol)) {
      const conSubfuncion = new Set(u.permisos.filter((c) => c.includes('.')).map((c) => c.split('.')[0]));
      const restaurados = permisosPorRol(u.rol).filter((c) => c.includes('.')
        && !conSubfuncion.has(c.split('.')[0]) && !u.permisos.includes(c));
      if (restaurados.length) { u.permisos = [...u.permisos, ...restaurados]; cambio = true; }
    }
    if (!u.usuario) {
      const base = String(u.email || u.nombre || 'usuario').split('@')[0].toLowerCase().replace(/[^a-z0-9]/g, '') || 'usuario';
      let candidato = base;
      let i = 1;
      while (db.usuarios.some((otro) => otro !== u && String(otro.usuario || '').toLowerCase() === candidato.toLowerCase())) {
        candidato = `${base}${i}`;
        i += 1;
      }
      u.usuario = candidato;
      cambio = true;
    }
  });
  return cambio;
}

module.exports = {
  MODULOS, ACCIONES, TODOS, PLANTILLAS, CATALOGO, CRUD, CODIGOS_DETALLADOS, expandir, TECHO_POR_ROL,
  permisosPorRol, permisosPorPlantilla, normalizarPermisos, permisosUsuario, tienePermiso, techoDe: (rol) => TECHO_POR_ROL[rol] || null, asegurarEstructura,
};
