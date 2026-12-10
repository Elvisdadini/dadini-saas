const express = require('express');
const fs = require('fs');
const path = require('path');
const multer = require('multer');
const config = require('../config');
const { load, save } = require('../db');
const { authRequired, allow, requirePermiso, soloDueno } = require('../auth');
const { audit, num, round2 } = require('../utils');
const { normalizarConfig, config: configCredito } = require('../credito');
const { asegurarApkPorDefecto } = require('../apk');

const directorioApk = path.join(config.uploadDir, 'apk');
fs.mkdirSync(directorioApk, { recursive: true });
const { randomUUID } = require('crypto');
const almacenamientoApk = multer.diskStorage({
  destination: directorioApk,
  // UUID evita colisiones entre cargas simultáneas y no expone la hora exacta.
  filename: (req, archivo, callback) => callback(null, `dadini-${randomUUID()}.apk`),
});
const subirApk = multer({
  storage: almacenamientoApk,
  limits: { fileSize: 50 * 1024 * 1024 },
  fileFilter: (req, archivo, callback) => {
    if (path.extname(archivo.originalname).toLowerCase() !== '.apk') return callback(new Error('Solo se permiten archivos .apk'));
    return callback(null, true);
  },
});

const router = express.Router();
router.use(authRequired);

// La configuración incluye credenciales cifradas de SIAT y parámetros
// globales de facturación. Nunca se entregan en claro a un usuario normal:
// solo se informa si cada secreto está cargado.
function configuracionPublica(db, req) {
  const cfg = JSON.parse(JSON.stringify(db.configuracion || {}));
  if (cfg.fiscal?.siat) {
    const s = cfg.fiscal.siat;
    const tiene = (campo) => Boolean(s[campo]);
    cfg.fiscal.siat = {
      habilitado: s.habilitado === true,
      ambiente: s.ambiente || 'piloto',
      url: s.url || '',
      modalidad: s.modalidad || cfg.fiscal.modalidad || '',
      nit: s.nit || cfg.fiscal.nit || '',
      actividad: s.actividad || cfg.fiscal.actividad || '',
      secretos: {
        token: tiene('token'), certificado: tiene('certificado'), clave_privada: tiene('clave_privada'),
        usuario: tiene('usuario'), contrasena: tiene('contrasena'),
      },
      listo_para_enviar: Boolean(s.habilitado && s.url && (s.token || s.usuario)),
      ultimo_envio: s.ultimo_envio || null,
      ultimo_resultado: s.ultimo_resultado || null,
      intentos: s.intentos || 0,
    };
  }
  if (req.user.rol !== 'dueno') {
    delete cfg.planes;
    delete cfg.descuentos_globales;
    delete cfg.cobranza;
  }
  return cfg;
}

router.get('/', (req, res) => {
  const db = load();
  asegurarApkPorDefecto(db, req);
  const plan = db.configuracion.plan;
  const uso = {
    usuarios: db.usuarios.filter((u) => u.activo).length,
    almacenes: db.almacenes.filter((a) => a.activo).length,
    productos: db.productos.filter((p) => p.activo).length,
    pedidos_mes: db.pedidos.filter((p) => p.created_at.slice(0, 7) === new Date().toISOString().slice(0, 7)).length,
  };
  return res.json({
    configuracion: configuracionPublica(db, req),
    credito: configCredito(db),
    uso,
    plan: {
      ...plan,
      uso_usuarios: uso.usuarios,
      uso_almacenes: uso.almacenes,
      porcentaje_usuarios: plan.usuarios_incluidos ? Math.round((uso.usuarios / plan.usuarios_incluidos) * 100) : 0,
      porcentaje_almacenes: plan.almacenes_incluidos ? Math.round((uso.almacenes / plan.almacenes_incluidos) * 100) : 0,
    },
  });
});

// Panel del dueño: planes, descuentos globales y reglas de cobranza.
// Ni un administrador de empresa puede entrar aquí.
router.get('/panel-dueno', soloDueno, (req, res) => {
  const db = load();
  return res.json({
    configuracion: {
      plan: db.configuracion.plan, planes: db.configuracion.planes || [],
      descuentos_globales: db.configuracion.descuentos_globales || [],
      cobranza: db.configuracion.cobranza || {},
      horarios: require('../horario').configuracionHorarios(),
      landing: db.configuracion.landing || require('./landing').DEFAULT,
      empresas: db.empresas || [],
    },
  });
});

router.put('/panel-dueno', soloDueno, (req, res) => {
  const db = load();
  const { planes, descuentos_globales, cobranza, plan, landing, horarios } = req.body || {};
  if (planes) db.configuracion.planes = planes;
  if (descuentos_globales) db.configuracion.descuentos_globales = descuentos_globales;
  if (cobranza) db.configuracion.cobranza = { ...(db.configuracion.cobranza || {}), ...cobranza };
  if (horarios && typeof horarios === 'object') {
    const actual = require('../horario').configuracionHorarios();
    const dias = Array.isArray(horarios.dias_laborables)
      ? horarios.dias_laborables.map(Number).filter((d) => d >= 0 && d <= 6) : actual.dias_laborables;
    const hora = (valor, defecto) => (/^([01]\d|2[0-3]):[0-5]\d$/.test(valor || '') ? valor : defecto);
    db.configuracion.horarios = {
      ...actual,
      dias_laborables: dias,
      hora_apertura: hora(horarios.hora_apertura, actual.hora_apertura),
      hora_cierre: hora(horarios.hora_cierre, actual.hora_cierre),
      tienda_virtual: horarios.tienda_virtual !== false,
      app_activa: horarios.app_activa !== false,
      meses: horarios.meses && typeof horarios.meses === 'object' ? horarios.meses : actual.meses,
    };
  }
  if (landing && typeof landing === 'object') {
    const actual = db.configuracion.landing || require('./landing').DEFAULT;
    const texto = (valor, max) => String(valor == null ? '' : valor).slice(0, max);
    db.configuracion.landing = {
      ...actual,
      titulo: landing.titulo !== undefined ? texto(landing.titulo, 200) : actual.titulo,
      subtitulo: landing.subtitulo !== undefined ? texto(landing.subtitulo, 600) : actual.subtitulo,
      cta_texto: landing.cta_texto !== undefined ? texto(landing.cta_texto, 80) : actual.cta_texto,
      cta_url: landing.cta_url !== undefined ? texto(landing.cta_url, 500) : actual.cta_url,
      video_url: landing.video_url !== undefined ? texto(landing.video_url, 500) : actual.video_url,
      banners: Array.isArray(landing.banners)
        ? landing.banners.slice(0, 6).map((b) => ({
          titulo: texto(b?.titulo, 80), url: texto(b?.url, 500),
        })).filter((b) => b.url)
        : actual.banners,
      actualizado_en: new Date().toISOString(),
    };
  }
  if (plan) {
    ['nombre', 'precio', 'ciclo', 'vence', 'estado'].forEach((c) => { if (plan[c] !== undefined) db.configuracion.plan[c] = plan[c]; });
    ['usuarios_incluidos', 'almacenes_incluidos'].forEach((c) => { if (plan[c] !== undefined) db.configuracion.plan[c] = num(plan[c]); });
  }
  if (descuentos_globales) {
    require('../avisos-app').avisarEquipo(db, req.user.sucursal_id || 1, 'Descuentos actualizados',
      'Los descuentos globales cambiaron. Reinicia la app para ver los nuevos valores.',
      '/configuracion/panel-dueno');
  }
  audit(db, req, 'Panel del dueño actualizado', 'Sistema', 'Planes, descuentos, cobranza y landing');
  save();
  return res.json({ ok: true, configuracion: db.configuracion });
});

router.get('/sucursal-pin', (req, res) => {
  const db = load();
  const destino = req.user.rol === 'dueno' && req.query.sucursal_id
    ? Number(req.query.sucursal_id) : Number(req.user.sucursal_id || 1);
  const sucursal = (db.sucursales || []).find((s) => Number(s.id) === destino);
  return res.json({ sucursal_id: destino, pin: sucursal?.pin || '1234' });
});

// Almacén cierra el día de preventas (todos o vendedores elegidos) y avisa
// a cada cliente con pedido, con el detalle de productos y total.
router.post('/cerrar-preventas', allow('admin', 'dueno', 'almacen', 'supervisor'), (req, res) => {
  const db = load();
  const ids = Array.isArray(req.body?.vendedor_ids) && req.body.vendedor_ids.length
    ? req.body.vendedor_ids.map(Number) : null;
  const sucursalId = Number(req.user.sucursal_id || 1);
  const cierre = require('../horario').cerrarPreventas(db, sucursalId, ids);
  const pedidos = (db.pedidos || []).filter((p) => p.estado !== 'cancelado'
    && Number(p.sucursal_id || 1) === sucursalId
    && require('../horario').esPedidoDeHoy(p)
    && (!ids || ids.includes(Number(p.vendedor_id || p.usuario_id))));
  const porCliente = new Map();
  pedidos.forEach((p) => {
    if (!porCliente.has(p.cliente_id)) porCliente.set(p.cliente_id, []);
    porCliente.get(p.cliente_id).push(p);
  });
  const avisos = require('../avisos-app');
  const links = require('../whatsapp-links');
  const { nextId } = require('../utils');
  let enviados = 0;
  porCliente.forEach((lista, clienteId) => {
    const cliente = (db.clientes || []).find((c) => c.id === Number(clienteId));
    if (!cliente) return;
    const telefono = String(lista[0]?.whatsapp_cliente || cliente.whatsapp || cliente.telefono || '');
    if (!telefono) return;
    const detalle = lista.flatMap((p) => (p.items || []).map((i) =>
      `• ${i.nombre || 'Producto'} · ${i.cantidad} ${p.presentacion || i.unidad || 'unidad'}`)).join('\n');
    const total = lista.reduce((s, p) => s + Number(p.total || 0), 0);
    const mensaje = [
      `Hola ${cliente.nombre}, tu pedido fue confirmado para entrega mañana.`,
      detalle,
      `Total: Bs ${total.toFixed(2)}`,
      'Te avisaremos cuando el distribuidor esté en camino.',
    ].join('\n');
    db.mensajes_whatsapp.unshift({
      id: nextId(db.mensajes_whatsapp), tipo: 'pedido', cliente_id: cliente.id,
      pedido_id: lista[0]?.id || null, telefono: links.soloDigitos(telefono), mensaje,
      referencia: `Cierre de preventas · ${require('../horario').fechaBolivia()}`, monto: Number(total.toFixed(2)),
      estado: 'generado', latitud: null, longitud: null, usuario_id: req.user.id,
      fecha: new Date().toISOString(), created_at: new Date().toISOString(),
      url: links.urlDe(telefono, mensaje),
    });
    enviados += 1;
  });
  avisos.avisarEquipo(db, sucursalId, 'Preventas cerradas', `${enviados} cliente(s) avisados por WhatsApp · ${ids ? `${ids.length} vendedor(es)` : 'todos los vendedores'}.`, '/distribucion/programados');
  audit(db, req, 'Día de preventas cerrado', 'Ventas', `${enviados} avisos`);
  save();
  return res.json({ ok: true, cierre, avisos: enviados, pedidos: pedidos.length });
});

router.get('/sucursal-horarios', (req, res) => {
  const db = load();
  const destino = req.user.rol === 'dueno' && req.query.sucursal_id
    ? Number(req.query.sucursal_id) : Number(req.user.sucursal_id || 1);
  const sucursal = (db.sucursales || []).find((s) => Number(s.id) === destino);
  return res.json({ sucursal_id: destino, horarios: require('../horario').configuracionHorarios(destino) });
});

router.put('/sucursal-horarios', (req, res) => {
  const db = load();
  const destino = req.user.rol === 'dueno' && req.body?.sucursal_id
    ? Number(req.body.sucursal_id) : Number(req.user.sucursal_id || 1);
  const sucursal = (db.sucursales || []).find((s) => Number(s.id) === destino);
  if (!sucursal) return res.status(404).json({ error: 'Sucursal no encontrada.' });
  const actual = require('../horario').configuracionHorarios(destino);
  const dias = Array.isArray(req.body?.dias_laborables)
    ? req.body.dias_laborables.map(Number).filter((d) => d >= 0 && d <= 6) : actual.dias_laborables;
  const hora = (valor, defecto) => (/^([01]\d|2[0-3]):[0-5]\d$/.test(valor || '') ? valor : defecto);
  sucursal.horarios = {
    ...actual,
    dias_laborables: dias,
    hora_apertura: hora(req.body?.hora_apertura, actual.hora_apertura),
    hora_cierre: hora(req.body?.hora_cierre, actual.hora_cierre),
    tienda_virtual: req.body?.tienda_virtual !== false,
    app_activa: req.body?.app_activa !== false,
    meses: req.body?.meses && typeof req.body.meses === 'object' ? req.body.meses : actual.meses || {},
  };
  audit(db, req, 'Horarios de atención actualizados', 'Sucursales', sucursal.nombre);
  save();
  return res.json({ ok: true, horarios: sucursal.horarios });
});

router.get('/sucursal-branding', (req, res) => {
  const db = load();
  const destino = req.user.rol === 'dueno' && req.query.sucursal_id
    ? Number(req.query.sucursal_id) : Number(req.user.sucursal_id || 1);
  const sucursal = (db.sucursales || []).find((s) => Number(s.id) === destino);
  return res.json({ sucursal_id: destino, slug: sucursal?.slug || '', tienda: sucursal?.tienda || null });
});

// Branding de la tienda virtual por sucursal (colores, logo y QR aislados).
router.put('/sucursal-branding', (req, res) => {
  const db = load();
  const destino = req.user.rol === 'dueno' && req.body?.sucursal_id
    ? Number(req.body.sucursal_id) : Number(req.user.sucursal_id || 1);
  const sucursal = (db.sucursales || []).find((s) => Number(s.id) === destino);
  if (!sucursal) return res.status(404).json({ error: 'Sucursal no encontrada.' });
  const body = req.body || {};
  const color = (valor, defecto) => (/^#[0-9a-f]{6}$/i.test(valor || '') ? valor : defecto);
  const actual = sucursal.tienda || {};
  if (body.slug) {
    const slug = String(body.slug).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    if (!slug) return res.status(400).json({ error: 'La URL de la tienda no es válida.' });
    if ((db.sucursales || []).some((s) => Number(s.id) !== destino && String(s.slug || '').toLowerCase() === slug)) {
      return res.status(400).json({ error: 'Esa URL de tienda ya está en uso.' });
    }
    sucursal.slug = slug;
  }
  sucursal.tienda = {
    ...actual,
    color_primario: color(body.color_primario, actual.color_primario || '#061c33'),
    color_secundario: color(body.color_secundario, actual.color_secundario || '#0d3b66'),
    color_acento: color(body.color_acento, actual.color_acento || '#ff6500'),
    color_fondo: color(body.color_fondo, actual.color_fondo || '#f4f7fb'),
    logo_url: body.logo_url !== undefined ? String(body.logo_url || '').slice(0, 500) || null : actual.logo_url || null,
    qr_url: body.qr_url !== undefined ? String(body.qr_url || '').slice(0, 500) || null : actual.qr_url || null,
    titulo: body.titulo !== undefined ? String(body.titulo || '').slice(0, 120) : actual.titulo || sucursal.nombre,
  };
  audit(db, req, 'Tienda virtual personalizada', 'Sucursales', sucursal.nombre);
  save();
  return res.json({ ok: true, slug: sucursal.slug, tienda: sucursal.tienda });
});

// PIN de acceso corporativo: el dueño edita cualquier empresa y un admin solo
// el de su propia sucursal.
router.put('/sucursal-pin', (req, res) => {
  const db = load();
  const destino = req.user.rol === 'dueno' && req.body?.sucursal_id
    ? Number(req.body.sucursal_id) : Number(req.user.sucursal_id || 1);
  const sucursal = (db.sucursales || []).find((s) => Number(s.id) === destino);
  if (!sucursal) return res.status(404).json({ error: 'Sucursal no encontrada.' });
  const pin = String(req.body?.pin || '').trim();
  if (!/^\d{4,8}$/.test(pin)) return res.status(400).json({ error: 'El PIN debe tener entre 4 y 8 dígitos.' });
  sucursal.pin = pin;
  audit(db, req, 'PIN de acceso corporativo actualizado', 'Sucursales', sucursal.nombre);
  save();
  return res.json({ ok: true, sucursal_id: destino, pin });
});

router.put('/', requirePermiso('configuracion.editar'), allow(), (req, res) => {
  const db = load();
  const { empresa, plan, credito, planes, descuentos_globales, cobranza, branding, reposicion, rutas: cfgRutas, apk, ventas: cfgVentas } = req.body || {};
  // Los parámetros globales de planes, descuentos y cobranza son del dueño.
  const globales = { plan, planes, descuentos_globales, cobranza };
  if (req.user.rol !== 'dueno' && Object.values(globales).some((v) => v !== undefined)) {
    return res.status(403).json({ error: 'Solo el dueño del sistema puede modificar planes, descuentos o cobranza global.' });
  }
  if (empresa) {
    const campos = ['nombre', 'slogan', 'nit', 'direccion', 'telefono', 'email', 'ciudad', 'pais', 'moneda', 'horario'];
    campos.forEach((c) => { if (empresa[c] !== undefined) db.configuracion.empresa[c] = empresa[c]; });
    ['tarifa_envio', 'stock_minimo', 'dias_credito'].forEach((c) => { if (empresa[c] !== undefined) db.configuracion.empresa[c] = num(empresa[c]); });
  }
  if (plan) {
    ['nombre', 'precio', 'ciclo', 'vence', 'estado'].forEach((c) => { if (plan[c] !== undefined) db.configuracion.plan[c] = plan[c]; });
    ['usuarios_incluidos', 'almacenes_incluidos'].forEach((c) => { if (plan[c] !== undefined) db.configuracion.plan[c] = num(plan[c]); });
  }
  if (credito) {
    db.configuracion.credito = { ...configCredito(db), ...normalizarConfig(credito) };
  }
  if (planes) db.configuracion.planes = planes;
  if (descuentos_globales) db.configuracion.descuentos_globales = descuentos_globales;
  if (cobranza) db.configuracion.cobranza = { ...(db.configuracion.cobranza || {}), ...cobranza };
  if (cfgRutas) {
    db.configuracion.rutas = { ...(db.configuracion.rutas || {}), ...cfgRutas };
    ['velocidad_kmh', 'minutos_por_parada'].forEach((c) => {
      if (db.configuracion.rutas[c] !== undefined) db.configuracion.rutas[c] = num(db.configuracion.rutas[c]);
    });
  }
  if (reposicion) {
    db.configuracion.reposicion = { ...(db.configuracion.reposicion || {}), ...reposicion };
    ['dias_historial', 'lead_time_dias', 'stock_seguridad_dias'].forEach((c) => {
      if (db.configuracion.reposicion[c] !== undefined) db.configuracion.reposicion[c] = num(db.configuracion.reposicion[c]);
    });
  }
  if (cfgVentas) {
    const actual = { ...(db.configuracion.ventas || {}), ...cfgVentas };
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(actual.hora_cierre_ventas || '')) actual.hora_cierre_ventas = '17:00';
    db.configuracion.ventas = actual;
  }
  if (apk) db.configuracion.apk = { ...(db.configuracion.apk || {}), ...apk };
  if (branding) {
    db.configuracion.branding = {
      ...(db.configuracion.branding || {}),
      ...branding,
      radio: num(branding.radio, 14),
    };
  }
  audit(db, req, 'Configuración actualizada', 'Sistema', 'Se actualizaron parámetros de empresa, crédito, planes y cobranza');
  save();
  return res.json({ configuracion: db.configuracion });
});

// Cierre del día: bloquea ventas de vendedores mientras almacén prepara las
// hojas de ruta y carga del día siguiente. Se reabre automáticamente al día
// siguiente porque la fecha guardada deja de coincidir.
router.post('/cerrar-dia', allow('admin', 'dueno', 'supervisor', 'almacen'), (req, res) => {
  const horario = require('../horario');
  const db = horario.cerrarDia(req);
  audit(db, req, 'Día cerrado para ventas', 'Sistema', horario.fechaBolivia());
  save();
  return res.json({ ok: true, estado: horario.estadoVentas() });
});

router.post('/abrir-dia', allow('admin', 'dueno', 'supervisor'), (req, res) => {
  const horario = require('../horario');
  const db = horario.abrirDia(req);
  audit(db, req, 'Día reabierto para ventas', 'Sistema', horario.fechaBolivia());
  save();
  return res.json({ ok: true, estado: horario.estadoVentas() });
});

router.get('/estado-ventas', (req, res) => res.json(require('../horario').estadoVentas()));

// Verificación de la cadena de hashes: detecta edición o borrado de registros.
router.get('/auditoria/verificar', allow('admin', 'dueno', 'supervisor'), (req, res) => {
  const db = load();
  return res.json(require('../auditoria-chain').verificar(db));
});

router.get('/auditoria', allow(), (req, res) => {
  const db = load();
  const { search, accion, limit } = req.query;
  let registros = [...db.auditoria];
  // El dueño ve la auditoría completa; cualquier otro usuario solo las
  // acciones realizadas dentro de su propia empresa.
  if (req.user.rol !== 'dueno') {
    const propia = Number(req.user.sucursal_id || 1);
    registros = registros.filter((r) => Number(r.sucursal_id || 1) === propia);
  }
  if (search) registros = registros.filter((r) => `${r.usuario} ${r.accion} ${r.entidad} ${r.detalle}`.toLowerCase().includes(String(search).toLowerCase()));
  if (accion && accion !== 'todas') registros = registros.filter((r) => r.accion === accion);
  const acciones = [...new Set(registros.map((r) => r.accion))].sort();
  return res.json({ registros: registros.slice(0, Number(limit) || 100), acciones });
});

router.post('/apk', allow('admin', 'dueno'), subirApk.single('apk'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Selecciona un archivo .apk.' });
  const db = load();
  const protocolo = (req.get('x-forwarded-proto') || req.protocol).split(',')[0].trim();
  const urlBase = `${protocolo}://${req.get('host')}`;
  db.configuracion.apk_desactivada = false;
  db.configuracion.apk = {
    nombre: req.file.originalname,
    archivo: req.file.filename,
    url: `${urlBase}/uploads/apk/${req.file.filename}`,
    tamano_bytes: req.file.size,
    version: req.body.version || '1.0.0',
    notas: req.body.notas || '',
    subido_por: req.user.id,
    subido_en: new Date().toISOString(),
  };
  audit(db, req, 'APK actualizada', 'Sistema', `${req.file.originalname} (${req.file.size} bytes)`);
  save();
  return res.status(201).json({ apk: db.configuracion.apk });
});

router.delete('/apk', allow('admin', 'dueno'), (req, res) => {
  const db = load();
  const apk = db.configuracion.apk;
  if (apk?.archivo) {
    const ruta = path.join(directorioApk, apk.archivo);
    if (fs.existsSync(ruta)) fs.unlinkSync(ruta);
  }
  db.configuracion.apk = null;
  db.configuracion.apk_desactivada = true;
  audit(db, req, 'APK eliminada', 'Sistema', apk?.nombre || 'APK');
  save();
  return res.json({ ok: true });
});

module.exports = router;
