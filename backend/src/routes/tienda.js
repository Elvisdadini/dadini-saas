// Tienda virtual pública: pedidos fuera del horario de atención, con
// identificación por celular, geocerca de zonas y entrega del próximo día hábil.
const express = require('express');
const { load, save } = require('../db');
const { nextId, nextCode, round2 } = require('../utils');
const horario = require('../horario');
const { puntoDentroPoligono, esCoordenaValida } = require('../geo');
const { audit } = require('../utils');
const { subirFoto } = require('../fotos');
const { buildIndices } = require('../indexes');

const router = express.Router();

function sucursalDe(req, slug = null) {
  const db = load();
  if (slug) {
    return (db.sucursales || []).find((s) => s.activa !== false
      && String(s.slug || '').toLowerCase() === String(slug).toLowerCase()) || null;
  }
  const id = Number(req.body?.sucursal_id || req.query.sucursal_id || 1);
  return (db.sucursales || []).find((s) => Number(s.id) === id) || { id: 1 };
}

function zonaPorUbicacion(db, punto) {
  const zonas = (db.zonas || []).filter((z) => z.activa !== false);
  for (const zona of zonas) {
    const poligono = zona.poligono || zona.puntos || [];
    if (puntoDentroPoligono(punto, poligono)) return zona;
  }
  return null;
}

function detallePromocion(promo, db) {
  const productoDe = (id) => (db.productos || []).find((p) => Number(p.id) === Number(id));
  const nombreProducto = (id) => productoDe(id)?.nombre || 'producto';
  const unidadDe = (id) => {
    const unidad = String(productoDe(id)?.unidad || productoDe(id)?.presentacion || 'unidad').toLowerCase();
    return unidad === 'caja' ? 'cajas' : unidad === 'paquete' ? 'paquetes' : unidad === 'unidad' ? 'unidades' : `${unidad}s`;
  };
  const reglas = Array.isArray(promo.reglas) ? promo.reglas : [];
  if (promo.tipo === 'bonificacion') {
    const b = promo.bonificacion || {};
    const base = Number(b.requiere_cantidad || 0);
    const regla = reglas.find((r) => Number(r.min || 0) > 0);
    const minimo = regla ? Number(regla.min) : base;
    const origenId = promo.productos_ids?.[0] || b.producto_id;
    return `Por la compra de ${minimo} ${unidadDe(origenId)} de ${nombreProducto(origenId)}, ${Number(b.cantidad || 0)} ${unidadDe(b.producto_id)} de bonificación de ${nombreProducto(b.producto_id)}.`;
  }
  if (promo.tipo === 'volumen') {
    return reglas.map((r) => `Por compras desde Bs ${Number(r.min || 0).toFixed(2)}: ${Number(r.descuento_porcentaje || 0)}% de descuento${Number(r.descuento_fijo || 0) ? ` o Bs ${Number(r.descuento_fijo).toFixed(2)} fijos` : ''}.`).join(' ');
  }
  if (promo.tipo === '2x1') {
    const d = promo.dos_por_uno || {};
    return `Paga ${Number(d.paga || 2)} y lleva ${Number(d.paga || 2) + Number(d.gratis || 1)} unidades.`;
  }
  if (promo.tipo === 'mixto') {
    const m = promo.mixto || {};
    return `Promoción mixta: ${Number(m.descuento_porcentaje || 0)}% de descuento más bonificación según las reglas configuradas.`;
  }
  return promo.descripcion || 'Promoción vigente.';
}

function datosDeTienda(db, sucursal) {
  const indices = buildIndices(db);
  const productos = (db.productos || [])
    .filter((p) => p.activo !== false && Number(p.sucursal_id || 1) === Number(sucursal.id))
    .map(({ costo, ...p }) => ({
      ...p,
      stock_total: indices.stockPorProducto.get(Number(p.id)) || 0,
      presentacion: p.presentacion || p.unidad || 'unidad',
      vender_por: Array.isArray(p.vender_por) && p.vender_por.length ? p.vender_por : ['unidad'],
    }))
    .filter((p) => p.stock_total > 0);
  const hoy = horario.fechaBolivia();
  const promociones = (db.promociones || [])
    .filter((p) => Number(p.sucursal_id || 1) === Number(sucursal.id))
    .filter((p) => p.activo !== false && p.mostrar_tienda === true
      && (!p.fecha_inicio || String(p.fecha_inicio).slice(0, 10) <= hoy)
      && (!p.fecha_fin || String(p.fecha_fin).slice(0, 10) >= hoy))
    .map(({ imagenes, ...p }) => ({ ...p, imagenes: imagenes || [], detalle: detallePromocion(p, db) }));
  const descuentos = (Array.isArray(sucursal.descuentos) ? sucursal.descuentos : (db.configuracion?.descuentos_globales || []))
    .filter((d) => d.activo !== false);
  const empresa = db.configuracion?.empresa || {};
  const fiscal = db.configuracion?.fiscal || {};
  const marca = sucursal.tienda || {};
  const qrs = (db.qrs_pago || [])
    .filter((q) => q.activo !== false && (Number(q.sucursal_id || 1) === Number(sucursal.id) || !q.sucursal_id))
    .map(({ QR, qr, ...q }) => ({ ...q, imagen: QR || qr || q.url || q.imagen_url || null }));
  return {
    sucursal: {
      id: sucursal.id, slug: sucursal.slug || `empresa-${sucursal.id}`,
      nombre: sucursal.nombre || 'DADINI', empresa: sucursal.empresa || '',
    },
    marca: {
      titulo: marca.titulo || sucursal.nombre || 'Tienda virtual',
      color_primario: marca.color_primario || '#061c33',
      color_secundario: marca.color_secundario || '#0d3b66',
      color_acento: marca.color_acento || '#ff6500',
      color_fondo: marca.color_fondo || '#f4f7fb',
      logo_url: marca.logo_url || null,
      qr_url: marca.qr_url || null,
    },
    horario: horario.estadoVentas(sucursal.id),
    tienda_activa: db.configuracion?.horarios?.tienda_virtual !== false,
    productos, promociones, descuentos, qrs,
    datos_pago: {
      empresa: sucursal.empresa || empresa.nombre || 'DADINI', nit: fiscal.nit || empresa.nit || '',
      banco: empresa.banco || '', cuenta: empresa.cuenta || '', ci: empresa.ci || '',
    },
  };
}

router.get('/productos', (req, res) => {
  const db = load();
  res.json(datosDeTienda(db, sucursalDe(req) || { id: 1 }));
});

router.get('/slug/:slug', (req, res) => {
  const db = load();
  const sucursal = sucursalDe(req, req.params.slug);
  if (!sucursal) return res.status(404).json({ error: 'Tienda no encontrada.' });
  res.json(datosDeTienda(db, sucursal));
});

router.post('/cliente', (req, res) => {
  const db = load();
  const sucursal = sucursalDe(req, req.body?.slug || req.query?.slug) || { id: 1 };
  const telefono = String(req.body?.telefono || '').replace(/\D/g, '');
  if (telefono.length < 7) return res.status(400).json({ error: 'Ingresa un número de celular válido.' });
  const cliente = (db.clientes || []).find((c) => Number(c.sucursal_id || 1) === Number(sucursal.id)
    && String(c.whatsapp || c.telefono || '').replace(/\D/g, '') === telefono);
  if (!cliente) return res.json({ encontrado: false, telefono });
  res.json({
    encontrado: true,
    cliente: {
      id: cliente.id, nombre: cliente.nombre, codigo: cliente.codigo,
      direccion: cliente.direccion || '', latitud: cliente.latitud, longitud: cliente.longitud,
      zona: cliente.zona || null, whatsapp: cliente.whatsapp || cliente.telefono,
    },
  });
});

router.post('/registrar-cliente', (req, res) => {
  const db = load();
  const sucursal = sucursalDe(req, req.body?.slug || req.query?.slug) || { id: 1 };
  const telefono = String(req.body?.telefono || '').replace(/\D/g, '');
  if (telefono.length < 7) return res.status(400).json({ error: 'Ingresa un número de celular válido.' });
  if (!String(req.body?.nombre || '').trim()) return res.status(400).json({ error: 'Ingresa tu nombre.' });
  const existente = (db.clientes || []).find((c) => Number(c.sucursal_id || 1) === Number(sucursal.id)
    && String(c.whatsapp || c.telefono || '').replace(/\D/g, '') === telefono);
  if (existente) return res.json({ encontrado: true, cliente: existente });
  const cliente = {
    id: nextId(db.clientes), codigo: `CLI-${String(nextId(db.clientes)).padStart(3, '0')}`,
    nombre: String(req.body.nombre).trim(),
    razon_social: String(req.body?.razon_social || '').trim() || null,
    nit: String(req.body?.nit || '').trim() || null,
    ci: String(req.body?.ci || '').trim() || null,
    email: String(req.body?.email || '').trim() || '',
    tipo: String(req.body?.tipo || 'minorista'),
    zona: String(req.body?.zona || ''),
    direccion: String(req.body?.direccion || ''),
    telefono, whatsapp: telefono,
    latitud: req.body?.latitud || null, longitud: req.body?.longitud || null,
    saldo: 0, activo: true, sucursal_id: sucursal.id, origen: 'tienda_virtual',
    created_at: new Date().toISOString(),
  };
  db.clientes.push(cliente);
  audit(db, { user: { id: null, nombre: cliente.nombre, rol: 'cliente', sucursal_id: sucursal.id } },
    'Cliente registrado desde tienda virtual', 'Clientes', `${cliente.codigo} · ${cliente.nombre}`);
  save();
  return res.status(201).json({
    encontrado: true,
    cliente: {
      id: cliente.id, nombre: cliente.nombre, codigo: cliente.codigo,
      direccion: cliente.direccion, latitud: cliente.latitud, longitud: cliente.longitud,
      zona: cliente.zona, whatsapp: cliente.whatsapp,
    },
  });
});

router.post('/pedido', async (req, res) => {
  const db = load();
  const sucursal = sucursalDe(req, req.body?.slug || req.query?.slug) || { id: 1 };
  const cfg = db.configuracion?.horarios || {};
  if (cfg.tienda_virtual === false) return res.status(403).json({ error: 'La tienda virtual está desactivada.', codigo: 'TIENDA_CERRADA' });
  const telefono = String(req.body?.telefono || '').replace(/\D/g, '');
  const items = Array.isArray(req.body?.items) ? req.body.items.map((i) => ({
    producto_id: Number(i.producto_id), cantidad: Math.max(1, Math.round(Number(i.cantidad) || 0)),
    presentacion: ['unidad', 'caja', 'paquete'].includes(i.presentacion) ? i.presentacion : 'unidad',
  })).filter((i) => i.producto_id && i.cantidad) : [];
  if (telefono.length < 7 || !items.length) return res.status(400).json({ error: 'Falta el celular o los productos del pedido.' });
  const indices = buildIndices(db);
  const porProducto = new Map((db.productos || []).map((p) => [Number(p.id), p]));
  for (const item of items) {
    const producto = porProducto.get(item.producto_id);
    if (!producto || producto.activo === false) return res.status(400).json({ error: 'Uno de los productos ya no está disponible.' });
    const permitidas = Array.isArray(producto.vender_por) && producto.vender_por.length ? producto.vender_por : ['unidad'];
    if (!permitidas.includes(item.presentacion)) return res.status(400).json({ error: `${producto.nombre} no se vende por ${item.presentacion}.` });
    const factor = item.presentacion === 'caja' ? Number(producto.unidades_por_caja || 1)
      : item.presentacion === 'paquete' ? Number(producto.unidades_por_paquete || 1) : 1;
    const unidades = item.cantidad * Math.max(1, factor);
    const stock = indices.stockPorProducto.get(item.producto_id) || 0;
    if (unidades > stock) {
      return res.status(400).json({ error: `Stock insuficiente de ${producto.nombre}: hay ${stock} unidades y el pedido requiere ${unidades}.` });
    }
  }

  let cliente = (db.clientes || []).find((c) => Number(c.sucursal_id || 1) === Number(sucursal.id)
    && String(c.whatsapp || c.telefono || '').replace(/\D/g, '') === telefono);
  if (!cliente) {
    cliente = {
      id: nextId(db.clientes), codigo: `CLI-${String(nextId(db.clientes)).padStart(3, '0')}`,
      nombre: String(req.body?.nombre || `Cliente ${telefono}`).trim(),
      razon_social: String(req.body?.razon_social || '').trim() || null,
      nit: String(req.body?.nit || '').trim() || null,
      ci: String(req.body?.ci || '').trim() || null,
      email: String(req.body?.email || '').trim() || '',
      tipo: 'minorista',
      zona: '', direccion: String(req.body?.direccion || ''), telefono, whatsapp: telefono,
      latitud: req.body?.latitud || null, longitud: req.body?.longitud || null,
      saldo: 0, activo: true, sucursal_id: sucursal.id, origen: 'tienda_virtual',
      created_at: new Date().toISOString(),
    };
    db.clientes.push(cliente);
  } else if (req.body?.cambiar_ubicacion) {
    cliente.direccion = String(req.body?.direccion || cliente.direccion);
    cliente.latitud = req.body?.latitud ?? cliente.latitud;
    cliente.longitud = req.body?.longitud ?? cliente.longitud;
  }

  const punto = esCoordenaValida(req.body?.latitud, req.body?.longitud)
    ? { latitud: Number(req.body.latitud), longitud: Number(req.body.longitud) }
    : esCoordenaValida(cliente.latitud, cliente.longitud)
      ? { latitud: Number(cliente.latitud), longitud: Number(cliente.longitud) } : null;
  const zona = punto ? zonaPorUbicacion(db, punto) : null;
  if (zona) { cliente.zona = zona.nombre; cliente.zona_id = zona.id; }

  const lineas = [];
  let total = 0;
  items.forEach((item) => {
    const producto = (db.productos || []).find((p) => p.id === item.producto_id && p.activo !== false);
    if (!producto) return;
    const factor = item.presentacion === 'caja' ? Number(producto.unidades_por_caja || 1)
      : item.presentacion === 'paquete' ? Number(producto.unidades_por_paquete || 1) : 1;
    const precio = Number(producto.precio || 0) * Math.max(1, factor);
    lineas.push({
      producto_id: producto.id, nombre: producto.nombre, cantidad: item.cantidad,
      presentacion: item.presentacion, unidades: item.cantidad * factor,
      precio, subtotal: round2(precio * item.cantidad),
    });
    total = round2(total + precio * item.cantidad);
  });
  if (!lineas.length) return res.status(400).json({ error: 'Ningún producto está disponible.' });

  const entrega = horario.proximoDiaLaboral(horario.fechaBolivia(), sucursal.id);
  const pagoMetodo = ['contra_entrega', 'qr', 'transferencia'].includes(req.body?.pago_metodo)
    ? req.body.pago_metodo : 'contra_entrega';
  // Todo pedido de la tienda nace atribuido al vendedor del cliente. Si el
  // cliente no tiene uno, se elige un vendedor activo (de preferencia con
  // repartidor) para que aparezca en la preparación de carga sin pasos extra.
  const almacen = (db.almacenes || []).find((a) => Number(a.sucursal_id || 1) === Number(sucursal.id) && a.activo !== false) || (db.almacenes || [])[0];
  const vendedores = (db.usuarios || [])
    .filter((u) => u.activo !== false && ['ventas', 'preventista', 'vendedor_camion'].includes(u.rol)
      && Number(u.sucursal_id || 1) === Number(sucursal.id))
    .sort((a, b) => a.id - b.id);
  const propio = cliente.vendedor_id ? vendedores.find((u) => u.id === cliente.vendedor_id) : null;
  const vendedorVT = propio || vendedores.find((u) => u.repartidor_id)
    || vendedores[(db.pedidos || []).filter((p) => p.canal === 'tienda_virtual').length % Math.max(1, vendedores.length)];
  if (vendedorVT && !cliente.vendedor_id) {
    cliente.vendedor_id = vendedorVT.id;
    cliente.ruta_venta = cliente.ruta_venta || vendedorVT.ruta_venta || null;
    cliente.zona = cliente.zona || vendedorVT.zona_venta || '';
    if (!cliente.distribuidor_id && vendedorVT.repartidor_id) cliente.distribuidor_id = vendedorVT.repartidor_id;
  }
  const pedido = {
    id: nextId(db.pedidos), codigo: nextCode(db.pedidos, 'codigo', 'VTA', 1001),
    cliente_id: cliente.id, cliente_nombre: cliente.nombre, whatsapp_cliente: telefono,
    vendedor_id: vendedorVT?.id || null, usuario_id: vendedorVT?.id || null,
    canal: 'tienda_virtual', detalle_venta: 'Venta VT', estado: 'preparando',
    almacen_id: almacen?.id || null,
    estado_pago: pagoMetodo === 'contra_entrega' ? 'por_cobrar' : 'pendiente_validacion',
    pago_metodo: pagoMetodo, pago_estado: pagoMetodo === 'contra_entrega' ? 'por_cobrar' : 'pendiente',
    qr_id: req.body?.qr_id ? Number(req.body.qr_id) : null,
    datos_factura: {
      nombre: req.body?.factura_nombre || cliente.razon_social || cliente.nombre,
      nit: req.body?.factura_nit || cliente.nit || cliente.ci || '',
      ci: req.body?.factura_ci || cliente.ci || null,
      tipo: req.body?.factura_tipo || 'nota_entrega',
    },
    items: lineas, subtotal: total, total, saldo: total, es_preventa: false,
    entrega_direccion: req.body?.direccion || cliente.direccion || '',
    latitud: punto?.latitud || null, longitud: punto?.longitud || null,
    zona: cliente.zona || null, ruta_venta: cliente.ruta_venta || null,
    fecha_entrega_programada: entrega, origen: 'tienda_virtual', sucursal_id: sucursal.id,
    created_at: new Date().toISOString(), updated_at: new Date().toISOString(),
  };
  // Descuenta el stock real del almacén de la empresa, como una venta normal.
  if (almacen) {
    const kardex = require('../kardex');
    lineas.forEach((l) => {
      try {
        kardex.consumir(db, {
          producto_id: l.producto_id, almacen_id: almacen.id, cantidad: l.unidades,
          motivo: 'Venta tienda virtual', referencia: pedido.codigo, usuario_id: null,
          fecha: new Date().toISOString(), almacen_nombre: almacen.nombre,
        });
      } catch (error) { /* el stock ya fue validado antes */ }
    });
  }
  db.pedidos.push(pedido);
  audit(db, { user: { id: null, nombre: cliente.nombre, rol: 'cliente', sucursal_id: sucursal.id } },
    'Pedido desde tienda virtual', 'Ventas', `${pedido.codigo} · ${cliente.nombre}`);
  save();
  res.status(201).json({
    ok: true, pedido: { id: pedido.id, codigo: pedido.codigo, total: pedido.total, entrega },
    cliente: { nombre: cliente.nombre, direccion: pedido.entrega_direccion, zona: cliente.zona },
  });
});

function pedidoPorCodigo(db, codigo) {
  return (db.pedidos || []).find((p) => p.codigo === String(codigo).trim().toUpperCase()
    || Number(p.id) === Number(codigo));
}

// Estado público del pedido: el cliente ve si su pago fue validado y cuándo
// se entrega. El código también lo usa el distribuidor en la app.
router.get('/pedido/:codigo', (req, res) => {
  const db = load();
  const pedido = pedidoPorCodigo(db, req.params.codigo);
  if (!pedido) return res.status(404).json({ error: 'Pedido no encontrado.' });
  res.json({
    codigo: pedido.codigo, estado: pedido.estado, total: pedido.total,
    pago_metodo: pedido.pago_metodo, pago_estado: pedido.pago_estado,
    comprobante_pago: pedido.comprobante_pago_url || null,
    entrega: pedido.fecha_entrega_programada || null,
    direccion: pedido.entrega_direccion || '',
    datos_factura: pedido.datos_factura || null,
    items: pedido.items || [],
    factura: pedido.factura || null,
  });
});

// El cliente adjunta el comprobante de QR o transferencia.
router.post('/pedido/:codigo/comprobante', async (req, res) => {
  const db = load();
  const pedido = pedidoPorCodigo(db, req.params.codigo);
  if (!pedido) return res.status(404).json({ error: 'Pedido no encontrado.' });
  if (pedido.pago_estado === 'validado') return res.status(400).json({ error: 'El pago ya fue validado.' });
  try {
    const foto = await subirFoto(req.body?.imagen, `pago-${pedido.codigo}`);
    pedido.comprobante_pago_url = foto.url;
    pedido.pago_estado = 'en_revision';
    pedido.updated_at = new Date().toISOString();
    audit(db, { user: { id: null, nombre: pedido.cliente_nombre, rol: 'cliente', sucursal_id: pedido.sucursal_id } },
      'Comprobante de pago enviado', 'Ventas', `${pedido.codigo} · ${pedido.pago_metodo}`);
    save();
    return res.json({ ok: true, pago_estado: pedido.pago_estado, comprobante: foto.url });
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
});

module.exports = router;
