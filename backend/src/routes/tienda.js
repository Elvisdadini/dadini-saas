// Tienda virtual pública: pedidos fuera del horario de atención, con
// identificación por celular, geocerca de zonas y entrega del próximo día hábil.
const express = require('express');
const { load, save } = require('../db');
const { nextId, nextCode, round2 } = require('../utils');
const horario = require('../horario');
const { puntoDentroPoligono, esCoordenaValida } = require('../geo');
const { audit } = require('../utils');

const router = express.Router();

function sucursalDe(req) {
  const db = load();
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

router.get('/productos', (req, res) => {
  const db = load();
  const sucursal = sucursalDe(req);
  const productos = (db.productos || [])
    .filter((p) => p.activo !== false && Number(p.sucursal_id || 1) === Number(sucursal.id))
    .map(({ costo, ...p }) => ({ ...p }));
  res.json({
    sucursal: { id: sucursal.id, nombre: sucursal.nombre || 'DADINI' },
    horario: horario.estadoVentas(),
    tienda_activa: db.configuracion?.horarios?.tienda_virtual !== false,
    productos,
  });
});

router.post('/cliente', (req, res) => {
  const db = load();
  const sucursal = sucursalDe(req);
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

router.post('/pedido', (req, res) => {
  const db = load();
  const sucursal = sucursalDe(req);
  const cfg = db.configuracion?.horarios || {};
  if (cfg.tienda_virtual === false) return res.status(403).json({ error: 'La tienda virtual está desactivada.', codigo: 'TIENDA_CERRADA' });
  const telefono = String(req.body?.telefono || '').replace(/\D/g, '');
  const items = Array.isArray(req.body?.items) ? req.body.items.map((i) => ({ producto_id: Number(i.producto_id), cantidad: Math.max(1, Math.round(Number(i.cantidad) || 0)) })).filter((i) => i.producto_id && i.cantidad) : [];
  if (telefono.length < 7 || !items.length) return res.status(400).json({ error: 'Falta el celular o los productos del pedido.' });

  let cliente = (db.clientes || []).find((c) => Number(c.sucursal_id || 1) === Number(sucursal.id)
    && String(c.whatsapp || c.telefono || '').replace(/\D/g, '') === telefono);
  if (!cliente) {
    cliente = {
      id: nextId(db.clientes), codigo: `CLI-${String(nextId(db.clientes)).padStart(3, '0')}`,
      nombre: String(req.body?.nombre || `Cliente ${telefono}`).trim(), tipo: 'minorista',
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
    const precio = Number(producto.precio || 0);
    lineas.push({ producto_id: producto.id, nombre: producto.nombre, cantidad: item.cantidad, precio, subtotal: round2(precio * item.cantidad) });
    total = round2(total + precio * item.cantidad);
  });
  if (!lineas.length) return res.status(400).json({ error: 'Ningún producto está disponible.' });

  const entrega = horario.proximoDiaLaboral(horario.fechaBolivia());
  const pedido = {
    id: nextId(db.pedidos), codigo: nextCode(db.pedidos, 'codigo', 'VTA', 1001),
    cliente_id: cliente.id, cliente_nombre: cliente.nombre, whatsapp_cliente: telefono,
    vendedor_id: null, usuario_id: null, canal: 'tienda_virtual', estado: 'preparando',
    estado_pago: 'pendiente', forma_pago: req.body?.forma_pago || 'contra_entrega',
    items: lineas, subtotal: total, total, saldo: total, es_preventa: false,
    entrega_direccion: req.body?.direccion || cliente.direccion || '',
    latitud: punto?.latitud || null, longitud: punto?.longitud || null,
    zona: cliente.zona || null, ruta_venta: cliente.ruta_venta || null,
    fecha_entrega_programada: entrega, origen: 'tienda_virtual', sucursal_id: sucursal.id,
    created_at: new Date().toISOString(), updated_at: new Date().toISOString(),
  };
  db.pedidos.push(pedido);
  audit(db, { user: { id: null, nombre: cliente.nombre, rol: 'cliente', sucursal_id: sucursal.id } },
    'Pedido desde tienda virtual', 'Ventas', `${pedido.codigo} · ${cliente.nombre}`);
  save();
  res.status(201).json({
    ok: true, pedido: { id: pedido.id, codigo: pedido.codigo, total: pedido.total, entrega },
    cliente: { nombre: cliente.nombre, direccion: pedido.entrega_direccion, zona: cliente.zona },
  });
});

module.exports = router;
