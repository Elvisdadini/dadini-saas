const express = require('express');
const { load, save } = require('../db');
const { authRequired, allow, requirePermiso } = require('../auth');
const { nextId, nextCode, audit, num, round2, hoy, addDaysISO, paginar } = require('../utils');
const { pedidoResumen, recalcularCliente, buscarPedidos, stockEn } = require('../services');
const { config: configCredito, vencimientoDe, diasCredito, normalizarConfig, interesDe } = require('../credito');
const { esCoordenaValida, validarGeocerca } = require('../geo');
const { subirFoto } = require('../fotos');
const { calcularImpuestos, normativaVigente } = require('../fiscal-normativa');
const cajaModule = require('./caja');
const kardex = require('../kardex');
const webhooks = require('../webhooks');
const { evaluar: evaluarPromociones } = require('../promociones');
const { buildIndices, porId } = require('../indexes');
const { tienePermiso } = require('../permisos');
const { requireActividad } = require('../actividades');
const horario = require('../horario');
const requireHorarioVentas = horario.requireHorarioVentas;

const DOCUMENTOS_ENTREGA = ['factura_siat', 'comprobante_entrega'];

const router = express.Router();
router.use(authRequired);

const CANALES = ['mostrador', 'delivery', 'ruta', 'whatsapp'];
const FORMAS = ['efectivo', 'qr', 'transferencia', 'credito'];

function precioParaCliente(db, producto, cliente) {
  const categoria = db.cliente_categorias?.find((c) => c.id === cliente?.categoria_cliente_id && c.activa);
  if (!categoria) return producto.precio;
  const especial = (categoria.precios || []).find((p) => p.producto_id === producto.id);
  if (especial && Number(especial.precio) > 0) return round2(Number(especial.precio));
  return round2(Math.max(0, producto.precio * (1 - num(categoria.descuento_porcentaje) / 100) - num(categoria.descuento_fijo)));
}

function setStock(db, productoId, almacenId, cantidad) {
  let row = db.stock.find((s) => s.producto_id === productoId && s.almacen_id === almacenId);
  if (!row) {
    row = { id: nextId(db.stock), producto_id: productoId, almacen_id: almacenId, cantidad: 0 };
    db.stock.push(row);
  }
  row.cantidad = Math.max(0, Math.round(cantidad));
}

router.get('/', (req, res) => {
  const db = load();
  const alcance = require('../alcance');
  const pedidos = alcance.filtrar(req, buscarPedidos(db, req.query), ['vendedor_id', 'repartidor_asignado_id', 'usuario_id']);
  const propios = alcance.filtrar(req, db.pedidos, ['vendedor_id', 'repartidor_asignado_id', 'usuario_id']);
  const counts = {
    todos: propios.length,
    pendiente: propios.filter((p) => p.estado === 'pendiente').length,
    preparando: propios.filter((p) => p.estado === 'preparando').length,
    enviado: propios.filter((p) => p.estado === 'enviado').length,
    entregado: propios.filter((p) => p.estado === 'entregado').length,
    cancelado: propios.filter((p) => p.estado === 'cancelado').length,
    por_cobrar: propios.filter((p) => p.saldo > 0 && p.estado !== 'cancelado').length,
  };
  const pagina = paginar(req, pedidos);
  return res.json({ pedidos: pagina.filas, counts, pagina: pagina.meta });
});

router.get('/programados', (req, res) => {
  const db = load();
  const { fecha, ruta_venta, forma_pago, estado, distribuidor_id, cliente_id } = req.query;
  const fechaObjetivo = fecha || addDaysISO(new Date(), 1);
  let pedidos = require('../alcance').filtrar(req,
    db.pedidos.filter((p) => p.es_preventa && p.estado !== 'cancelado' && p.fecha_entrega_programada === fechaObjetivo),
    ['vendedor_id', 'repartidor_asignado_id', 'usuario_id']);
  if (ruta_venta && ruta_venta !== 'todas') pedidos = pedidos.filter((p) => p.ruta_venta === ruta_venta);
  if (forma_pago && forma_pago !== 'todos') pedidos = pedidos.filter((p) => p.forma_pago === forma_pago);
  if (estado && estado !== 'todos') pedidos = pedidos.filter((p) => p.estado === estado);
  if (distribuidor_id) pedidos = pedidos.filter((p) => p.repartidor_asignado_id === Number(distribuidor_id));
  if (cliente_id) pedidos = pedidos.filter((p) => p.cliente_id === Number(cliente_id));
  const resumen = {
    pedidos: pedidos.length,
    unidades: pedidos.reduce((s, p) => s + (p.items || []).reduce((x, i) => x + i.cantidad, 0), 0),
    contado: pedidos.filter((p) => p.forma_pago !== 'credito').length,
    credito: pedidos.filter((p) => p.forma_pago === 'credito').length,
    monto: round2(pedidos.reduce((s, p) => s + p.total, 0)),
  };
  return res.json({
    fecha: fechaObjetivo,
    pedidos: pedidos.map((p) => pedidoResumen(db, p)),
    resumen,
  });
});

router.get('/:id', (req, res) => {
  const db = load();
  const pedido = db.pedidos.find((p) => p.id === Number(req.params.id));
  if (!pedido) return res.status(404).json({ error: 'Pedido no encontrado.' });
  if (!require('../alcance').esMio(pedido, req, ['vendedor_id', 'repartidor_asignado_id', 'usuario_id'])) {
    return res.status(403).json({ error: 'Este pedido pertenece a otro usuario. No tienes acceso.' });
  }
  return res.json({ pedido: pedidoResumen(db, pedido, true), configuracion: db.configuracion.empresa });
});

function requirePreventaAbierta(req, res, next) {
  if (!['ventas', 'preventista', 'vendedor_camion'].includes(req.user?.rol)) return next();
  if (horario.vendedorCerrado(load(), req.user.id, req.user.sucursal_id || 1)) {
    return res.status(403).json({ error: 'Tu día de preventas/ventas ya fue cerrado por almacén. No puedes registrar más pedidos hasta el próximo día.' });
  }
  return next();
}

router.post('/', requireActividad('vender'), requireHorarioVentas, requirePreventaAbierta, requirePermiso('ventas.crear'), allow('ventas', 'preventista', 'vendedor_camion'), (req, res) => {
  const db = load();
  kardex.sincronizar(db);
  const indices = buildIndices(db);
  const { cliente_id, items, canal, forma_pago, almacen_id, descuento, descuento_porcentaje, envio, notas, entrega_direccion, vendedor_id, dias_credito: diasSolicitados, latitud, longitud, precision, almacen_movil_id, whatsapp_cliente, documento_entrega } = req.body || {};
  const cliente = indices.clientes.get(Number(cliente_id));
  if (!cliente) return res.status(400).json({ error: 'Selecciona un cliente válido.' });
  if (cliente.bloqueado_por_deuda || !cliente.activo) return res.status(403).json({ error: `Cliente bloqueado: ${cliente.motivo_bloqueo || 'cuenta pendiente con la empresa'}. Regulariza la deuda para venderle.` });
  const geocerca = validarGeocerca(db, req, cliente, req.body || {}, 'registrar la venta');
  if (geocerca.aplica && !geocerca.dentro) return res.status(403).json({ error: geocerca.motivo, geocerca });
  if (!Array.isArray(items) || !items.length) return res.status(400).json({ error: 'Agrega al menos un producto a la venta.' });
  if (!CANALES.includes(canal)) return res.status(400).json({ error: 'Canal de venta inválido.' });
  if (!FORMAS.includes(forma_pago)) return res.status(400).json({ error: 'Forma de pago inválida.' });
  const almacen = indices.almacenes.get(Number(almacen_id));
  if (almacen && !almacen.activo) return res.status(400).json({ error: 'Selecciona un almacén válido.' });
  if (!almacen) return res.status(400).json({ error: 'Selecciona un almacén válido.' });
  const almacenMovil = almacen_movil_id ? db.almacenes_moviles?.find((a) => a.id === Number(almacen_movil_id) && a.estado === 'activo') : null;
  if (almacen_movil_id && !almacenMovil) return res.status(400).json({ error: 'El almacén móvil seleccionado no está activo.' });
  if (almacenMovil && req.user.rol === 'vendedor_camion' && Number(req.user.almacen_movil_id || 0) !== Number(almacenMovil.id)) {
    return res.status(403).json({ error: 'Ese almacén móvil no te fue asignado.' });
  }

  const consolidado = new Map();
  for (const raw of items) {
    const producto = indices.productos.get(Number(raw.producto_id));
    const cantidad = Math.round(num(raw.cantidad));
    if (!producto || !producto.activo || cantidad <= 0) return res.status(400).json({ error: 'Hay un producto o cantidad inválida en el carrito.' });
    const permitido = !producto.categorias_clientes?.length || producto.categorias_clientes.map(Number).includes(Number(cliente.categoria_cliente_id));
    if (!permitido) return res.status(400).json({ error: `El producto ${producto.nombre} no está disponible para la categoría del cliente.` });
    const prev = consolidado.get(producto.id) || { producto, cantidad: 0, precio: null };
    prev.cantidad += cantidad;
    // El precio SIEMPRE lo calcula el servidor: Ignoramos cualquier `precio`
    // enviado por el cliente para evitar manipulación de montos.
    if (!prev.precio) prev.precio = precioParaCliente(db, producto, cliente);
    consolidado.set(producto.id, prev);
  }

  const evaluacion = evaluarPromociones(
    db,
    [...consolidado.values()].map((v) => ({ producto_id: v.producto.id, cantidad: v.cantidad, precio: v.precio || v.producto.precio })),
    almacen.id,
    new Date().toISOString().slice(0, 10),
    cliente.categoria_cliente_id || null,
    () => {
      const hoyStock = new Date().toISOString().slice(0, 10);
      return (productoId) => kardex.lotesDe(db, productoId, almacen.id, almacenMovil?.id || null)
        .filter((l) => Number(l.cantidad) > 0 && (!l.fecha_vencimiento || l.fecha_vencimiento >= hoyStock))
        .reduce((s, l) => s + Number(l.cantidad), 0);
    },
  );
  if (evaluacion.insuficientes.length) {
    const falta = evaluacion.insuficientes[0];
    return res.status(400).json({ error: `Stock insuficiente de ${falta.nombre} en ${almacen.nombre}. Disponible: ${falta.disponible}, requerido: ${falta.requerido} (incluye bonificaciones).` });
  }

  const lineas = evaluacion.lineas.map((l) => ({
    producto_id: l.producto_id,
    nombre: l.nombre,
    emoji: l.emoji,
    cantidad: l.cantidad,
    precio: l.precio,
    costo_unitario: l.costo_unitario,
    descuento: l.descuento,
    subtotal: l.subtotal_final,
  }));
  evaluacion.bonificaciones.forEach((b) => {
    lineas.push({
      producto_id: b.producto_id,
      nombre: b.nombre,
      emoji: b.emoji,
      cantidad: b.cantidad,
      precio: 0,
      costo_unitario: b.costo_unitario,
      descuento: 0,
      subtotal: 0,
      bonificacion: true,
      promocion_id: b.promocion_id,
      promocion_codigo: b.promocion_codigo,
      motivo: b.motivo,
    });
  });

  const subtotal = round2(lineas.reduce((s, l) => s + l.subtotal, 0));
  const pctSolicitado = Math.max(0, num(descuento_porcentaje));
  const bsSolicitado = Math.max(0, num(descuento));
  if ((pctSolicitado > 0 || bsSolicitado > 0) && !tienePermiso(req.user, 'ventas.aplicar_descuento')) {
    return res.status(403).json({ error: 'No tienes autorización para aplicar descuentos.' });
  }
  const tipoDocumento = DOCUMENTOS_ENTREGA.includes(documento_entrega) ? documento_entrega : 'comprobante_entrega';
  if (tipoDocumento === 'factura_siat' && !tienePermiso(req.user, 'fiscal.emitir')) {
    return res.status(403).json({ error: 'No tienes autorización para registrar una factura con registro en el SIN. Elige comprobante de entrega o solicita el permiso a administración.' });
  }
  const maxPct = Number(db.configuracion?.ventas?.descuento_max_pct) || 100;
  const pct = Math.min(maxPct, pctSolicitado);
  const desc = pct > 0 ? Math.min(subtotal, round2(subtotal * pct / 100)) : Math.min(subtotal, round2(bsSolicitado));
  const costoEnvio = envio !== undefined ? round2(num(envio)) : canal === 'delivery' ? num(db.configuracion.empresa.tarifa_envio, 0) : 0;
  const total = round2(subtotal - desc + costoEnvio);

  if (forma_pago === 'credito') {
    if (!cliente.limite_credito) return res.status(400).json({ error: 'El cliente no tiene crédito habilitado.' });
    if (cliente.saldo + total > cliente.limite_credito) {
      return res.status(400).json({ error: `El cliente supera su límite de crédito (Bs ${cliente.limite_credito}). Saldo actual: Bs ${cliente.saldo}.` });
    }
  }

  const ahora = new Date().toISOString();
  const diasCreditoVenta = forma_pago === 'credito'
    ? Math.max(1, Math.round(num(diasSolicitados) || diasCredito(db, {})))
    : null;
  // Un vendedor común no puede imputar la venta a otro usuario: solo roles
  // directivos pueden elegir vendedor explícitamente.
  const puedeAsignarVendedor = ['admin', 'dueno'].includes(req.user.rol);
  let vendedorAsignado = req.user.id;
  if (vendedor_id && Number(vendedor_id) !== vendedorAsignado) {
    if (!puedeAsignarVendedor) return res.status(403).json({ error: 'No tienes permiso para asignar la venta a otro vendedor.' });
    const destino = indices.usuarios.get(Number(vendedor_id));
    if (!destino || !destino.activo) return res.status(400).json({ error: 'El vendedor seleccionado no es válido.' });
    vendedorAsignado = destino.id;
  }

  const vendedor = indices.usuarios.get(Number(vendedorAsignado));
  // Preventa = toma de pedido en ruta: no descuenta stock ni cobra al momento.
  // La preventa la define el PUESTO, no un flag que cualquier rol puede enviar
  // por API para evitar descuentos de stock y cobros.
  const esPreventa = vendedor?.rol === 'preventista';
  const pedido = {
    id: nextId(db.pedidos),
    codigo: nextCode(db.pedidos, 'codigo', 'VTA', 1001),
    cliente_id: cliente.id,
    whatsapp_cliente: String(whatsapp_cliente || '').replace(/\D/g, '') || cliente.whatsapp || cliente.telefono || null,
    vendedor_id: vendedorAsignado,
    canal,
    estado: 'pendiente',
    estado_pago: (forma_pago === 'credito' || esPreventa) ? 'pendiente' : 'pagado',
    forma_pago,
    dias_credito: diasCreditoVenta,
    interes_pagado: 0,
    almacen_id: almacen.id,
    almacen_movil_id: almacenMovil?.id || null,
    es_venta_directa: Boolean(almacenMovil),
    categoria_cliente_id: cliente.categoria_cliente_id || null,
    subtotal,
    descuento: desc,
    descuento_porcentaje: pct || null,
    descuento_promociones: evaluacion.descuento_total,
    promociones_aplicadas: evaluacion.aplicadas,
    bonificaciones: evaluacion.bonificaciones,
    envio: costoEnvio,
    total,
    documento_entrega: tipoDocumento,
    pagado: (forma_pago === 'credito' || esPreventa) ? 0 : total,
    saldo: (forma_pago === 'credito' || esPreventa) ? total : 0,
    items: lineas,
    notas: notas || '',
    entrega_direccion: entrega_direccion || cliente.direccion,
    created_at: ahora,
    updated_at: ahora,
    ruta_id: null,
  };
  if (diasCreditoVenta) pedido.fecha_vencimiento = vencimientoDe(db, pedido);
  // Transacción en memoria: si falla el stock se revierte TODO lo anterior,
  // no solo el pedido (movimientos, lotes, ruta preventa y dosificación fiscal).
  const CLAVES_ROLLBACK = ['pedidos', 'rutas', 'movimientos', 'lotes', 'stock', 'pagos'];
  const copiaRollback = Object.fromEntries(CLAVES_ROLLBACK.map((clave) => [clave, JSON.stringify(db[clave] || [])]));
  const dosificacionAnterior = JSON.parse(JSON.stringify(db.configuracion?.fiscal?.dosificacion || null));
  const whatsappAnterior = cliente.whatsapp;
  const revertirVenta = () => {
    CLAVES_ROLLBACK.forEach((clave) => {
      const filas = JSON.parse(copiaRollback[clave]);
      const destino = db[clave];
      if (Array.isArray(destino)) { destino.length = 0; filas.forEach((f) => destino.push(f)); }
      else db[clave] = filas;
    });
    if (db.configuracion?.fiscal) db.configuracion.fiscal.dosificacion = dosificacionAnterior;
    cliente.whatsapp = whatsappAnterior;
  };
  if (esPreventa) {
    pedido.es_preventa = true;
    pedido.ruta_venta = vendedor?.ruta_venta || null;
    pedido.repartidor_asignado_id = vendedor?.repartidor_id || cliente?.distribuidor_id || null;
    pedido.fecha_entrega_programada = addDaysISO(new Date(), 1);
    pedido.estado = 'preparando';
    if (pedido.repartidor_asignado_id) {
      let ruta = db.rutas.find((r) => r.fecha === pedido.fecha_entrega_programada && r.repartidor_id === pedido.repartidor_asignado_id && r.estado !== 'cancelada');
      if (!ruta) {
        ruta = {
          id: nextId(db.rutas),
          codigo: nextCode(db.rutas, 'codigo', 'RUT', 1),
          fecha: pedido.fecha_entrega_programada,
          repartidor_id: pedido.repartidor_asignado_id,
          vehiculo_id: vendedor?.vehiculo_id || null,
          estado: 'programada',
          notas: `Programación automática de preventa ${pedido.ruta_venta || ''}`,
          paradas: [],
          created_at: ahora,
        };
        db.rutas.push(ruta);
      }
      ruta.paradas.push({ pedido_id: pedido.id, orden: ruta.paradas.length + 1, estado: 'pendiente', hora_estimada: '09:00', notas: '' });
      pedido.ruta_id = ruta.id;
    }
  }
  if (whatsapp_cliente) {
    const telefono = String(whatsapp_cliente).replace(/\D/g, '');
    if (telefono) cliente.whatsapp = telefono;
  }
  // Factura conforme al régimen fiscal vigente a la fecha de la venta.
  const fiscal = db.configuracion.fiscal || {};
  if (fiscal.facturacion_activa !== false && !esPreventa) {
    const reglas = fiscal.normativa?.reglas || [];
    const hoyFactura = ahora.slice(0, 10);
    const vigentes = normativaVigente(reglas, hoyFactura);
    const impuestos = calcularImpuestos(reglas, total, hoyFactura);
    const dosificacion = fiscal.dosificacion || {};
    const correlativo = Math.max(Number(dosificacion.ultimo_numero) || 0, Number(dosificacion.numero_inicial) || 1) + 1;
    dosificacion.ultimo_numero = correlativo;
    fiscal.dosificacion = dosificacion;
    const clienteFactura = db.clientes.find((c) => c.id === cliente.id);
    const requiereDatos = vigentes.some((r) => r.id === 'rnd-102100000011-comprador-1000') && total > 1000;
    pedido.factura = {
      numero: `${String(fiscal.sucursal || 'MATRIZ').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9-_]+/g, '-') || 'matriz'}-${fiscal.punto_venta || '0'}-${String(correlativo).padStart(6, '0')}`,
      correlativo,
      fecha: hoyFactura,
      nit: fiscal.nit || '',
      razon_social: fiscal.razon_social || db.configuracion?.empresa?.nombre || 'DADINI',
      actividad: fiscal.actividad || '',
      modalidad: fiscal.modalidad || 'computarizada_sfv',
      autorizacion: fiscal.autorizacion || '',
      codigo_control: fiscal.codigo_control || '',
      comprador: (requiereDatos || tipoDocumento === 'factura_siat')
        ? {
          nombre: clienteFactura?.razon_social || cliente.nombre,
          nombre_cliente: cliente.nombre,
          nit: clienteFactura?.nit || clienteFactura?.ci || clienteFactura?.telefono || '0',
          ci: clienteFactura?.ci || null,
        }
        : { nombre: 'S/N', nit: '0' },
      items: lineas.map((l) => ({ nombre: l.nombre, cantidad: l.cantidad, precio: l.precio, subtotal: l.subtotal })),
      subtotal: impuestos.neto,
      iva: impuestos.iva,
      iva_porcentaje: impuestos.iva_porcentaje,
      metodo_iva: impuestos.metodo,
      it: impuestos.it,
      it_porcentaje: impuestos.it_porcentaje,
      total: impuestos.total,
      normativa_version: fiscal.normativa?.version || null,
      normas_aplicadas: vigentes.filter((r) => ['iva', 'it', 'requisito_factura'].includes(r.tipo)).map((r) => r.id),
      estado: 'vigente',
      pdf_url: null,
    };
  }
  db.pedidos.push(pedido);

  let errorStock = null;
  (esPreventa ? [] : lineas).forEach((l) => {
    if (errorStock) return;
    try {
      const consumo = kardex.consumir(db, {
        producto_id: l.producto_id, almacen_id: almacen.id,
        almacen_movil_id: almacenMovil?.id || null,
        cantidad: l.cantidad,
        motivo: almacenMovil ? 'Venta directa almacén móvil' : 'Venta',
        referencia: pedido.codigo, usuario_id: req.user.id, fecha: ahora,
        almacen_nombre: almacenMovil?.nombre || almacen.nombre,
      });
      l.lotes = consumo.lotes;
      if (almacenMovil) almacenMovil.updated_at = ahora;
    } catch (error) {
      errorStock = error.message;
      return;
    }
    db.movimientos.unshift({
      id: nextId(db.movimientos),
      producto_id: l.producto_id,
      almacen_id: almacenMovil ? null : almacen.id,
      tipo: 'salida',
      cantidad: l.cantidad,
      motivo: almacenMovil ? 'Venta directa almacén móvil' : 'Venta',
      referencia: pedido.codigo,
      usuario_id: req.user.id,
      fecha: ahora,
    });
  });

  if (errorStock) {
    revertirVenta();
    return res.status(400).json({ error: errorStock });
  }

  if (forma_pago !== 'credito' && !esPreventa) {
    db.pagos.unshift({
      id: nextId(db.pagos),
      codigo: nextCode(db.pagos, 'codigo', 'REC', 5001),
      pedido_id: pedido.id,
      cliente_id: cliente.id,
      monto: total,
      metodo: forma_pago,
      fecha: ahora,
      usuario_id: req.user.id,
      validado: false, validado_por: null, validado_en: null,
      nota: 'Pago registrado al crear la venta',
    });
    try {
      const caja = cajaModule.asegurarCaja(db, req);
      cajaModule.registrarMovimiento(db, req, {
        caja, tipo: 'ingreso', monto: total, motivo: `Venta ${pedido.codigo} · ${forma_pago}`,
        referencia: pedido.codigo, pedido_id: pedido.id,
      });
    } catch (error) { console.error('[caja] no se pudo registrar la venta:', error.message); }
  }

  if (esCoordenaValida(latitud, longitud)) {
    db.visitas.unshift({
      id: nextId(db.visitas),
      cliente_id: cliente.id,
      tipo: 'venta',
      modulo: 'Ventas',
      latitud: Number(latitud),
      longitud: Number(longitud),
      precision: Number(precision) || null,
      estado: 'completada',
      pedido_id: pedido.id,
      ruta_id: null,
      usuario_id: req.user.id,
      notas: `Visita al registrar la venta ${pedido.codigo}`,
      fecha: ahora,
      created_at: ahora,
    });
  }
  recalcularCliente(db, cliente.id);
  audit(db, req, 'Venta registrada', 'Ventas', `${pedido.codigo} · ${cliente.nombre} · Bs ${total.toFixed(2)}${evaluacion.aplicadas.length ? ` · Promos: ${evaluacion.aplicadas.map((p) => p.codigo).join(', ')}` : ''}`);
  save();
  webhooks.emitir('pedido.creado', {
    pedido: pedidoResumen(db, pedido, false, indices),
    cliente: { id: cliente.id, nombre: cliente.nombre, nit: cliente.nit, zona: cliente.zona },
  });
  if (pedido.factura) webhooks.emitir('factura.emitida', pedido.factura);
  return res.status(201).json({ pedido: pedidoResumen(db, pedido, true, indices) });
});

router.patch('/:id/estado', allow('ventas', 'preventista', 'distribucion'), async (req, res) => {
  const db = load();
  const pedido = db.pedidos.find((p) => p.id === Number(req.params.id));
  if (!pedido) return res.status(404).json({ error: 'Pedido no encontrado.' });
  const miPedido = ['admin', 'dueno', 'supervisor'].includes(req.user.rol)
    || Number(pedido.vendedor_id || pedido.usuario_id) === Number(req.user.id)
    || (req.user.rol === 'distribucion'
      && Number(pedido.repartidor_asignado_id || 0) === Number(req.user.repartidor_id || req.user.distribuidor_id || 0));
  if (!miPedido) return res.status(403).json({ error: 'Este pedido no te corresponde.' });
  const { estado, firma, foto } = req.body || {};
  const transiciones = {
    pendiente: ['preparando', 'cancelado'],
    preparando: ['enviado', 'cancelado'],
    enviado: ['entregado', 'cancelado'],
    entregado: [],
    cancelado: [],
  };
  // Validar antes de subir archivos: dos peticiones concurrentes podían
  // guardar fotos de una transición que después se rechazaba.
  if (!transiciones[pedido.estado]?.includes(estado)) {
    return res.status(400).json({ error: `No se puede pasar de "${pedido.estado}" a "${estado}".` });
  }
  if (estado === 'cancelado') {
    const esVendedor = horario.VENDEDORES.includes(req.user.rol);
    if (esVendedor) {
      const estadoHorario = horario.estadoVentas();
      if (!estadoHorario.permitido) return res.status(403).json({ error: estadoHorario.motivo, horario: estadoHorario });
      if (!horario.esPedidoDeHoy(pedido)) return res.status(403).json({ error: 'Solo puedes anular pedidos registrados hoy. Los pedidos de otros días los gestiona almacén o supervisión.' });
      if (Number(pedido.vendedor_id || pedido.usuario_id) !== req.user.id) return res.status(403).json({ error: 'Este pedido pertenece a otro vendedor.' });
    } else if (!tienePermiso(req.user, 'pedidos_editar', require('../tenant').dbReal())) {
      return res.status(403).json({ error: 'Solo supervisión o administración puede cancelar pedidos.' });
    }
  }
  let firmaUrl = null;
  let fotoUrl = null;
  if (typeof firma === 'string' && firma.startsWith('data:image/')) {
    try { firmaUrl = (await subirFoto(firma, 'firma')).url; }
    catch (error) { return res.status(400).json({ error: error.message }); }
  }
  if (typeof foto === 'string' && foto.startsWith('data:image/')) {
    try { fotoUrl = (await subirFoto(foto, 'entrega')).url; }
    catch (error) { return res.status(400).json({ error: error.message }); }
  }
  if (estado === 'cancelado') {
    pedido.items.forEach((l) => {
      const movil = pedido.almacen_movil_id ? db.almacenes_moviles?.find((a) => a.id === pedido.almacen_movil_id) : null;
      const lotesGuardados = Array.isArray(l.lotes) && l.lotes.length ? l.lotes : [null];
      lotesGuardados.forEach((lote) => {
        kardex.registrarEntrada(db, {
          producto_id: l.producto_id, almacen_id: pedido.almacen_id,
          almacen_movil_id: movil?.id || null,
          cantidad: lote ? lote.cantidad : l.cantidad,
          lote: lote?.lote, fecha_vencimiento: lote?.fecha_vencimiento,
          motivo: movil ? 'Anulación venta directa' : 'Anulación de venta',
          referencia: pedido.codigo, usuario_id: req.user.id,
        });
      });
      db.movimientos.unshift({
        id: nextId(db.movimientos),
        producto_id: l.producto_id,
        almacen_id: movil ? null : pedido.almacen_id,
        tipo: 'entrada',
        cantidad: l.cantidad,
        motivo: movil ? 'Anulación venta directa' : 'Anulación de venta',
        referencia: pedido.codigo,
        usuario_id: req.user.id,
        fecha: new Date().toISOString(),
      });
    });
    pedido.saldo = 0;
    pedido.estado_pago = 'anulado';
    const ruta = db.rutas.find((r) => r.id === pedido.ruta_id);
    if (ruta) ruta.paradas = ruta.paradas.filter((p) => p.pedido_id !== pedido.id);
    pedido.ruta_id = null;
  }
  pedido.estado = estado;
  pedido.updated_at = new Date().toISOString();
  if (estado === 'entregado') {
    const ruta = db.rutas.find((r) => r.id === pedido.ruta_id);
    const parada = ruta?.paradas.find((p) => p.pedido_id === pedido.id);
    if (parada) {
      parada.estado = 'entregada';
      parada.hora_entrega = new Date().toISOString();
      if (firmaUrl) parada.firma_url = firmaUrl;
      if (fotoUrl) parada.foto_url = fotoUrl;
    }
    pedido.fecha_entrega = new Date().toISOString();
    pedido.entregado_por = req.user.id;
    if (firmaUrl) pedido.firma_url = firmaUrl;
    if (fotoUrl) pedido.foto_url = fotoUrl;
  }
  recalcularCliente(db, pedido.cliente_id);
  audit(db, req, 'Estado de pedido actualizado', 'Ventas', `${pedido.codigo} → ${estado}`);
  save();
  return res.json({ pedido: pedidoResumen(db, pedido, true) });
});

router.post('/:id/pagos', requireActividad('cobrar'), requirePermiso('cobranzas.registrar', 'ventas.registrar_cobranza'), allow('ventas', 'preventista', 'cobranzas', 'distribucion', 'vendedor_camion'), (req, res) => {
  const db = load();
  const pedido = db.pedidos.find((p) => p.id === Number(req.params.id));
  if (!pedido) return res.status(404).json({ error: 'Pedido no encontrado.' });
  if (pedido.estado === 'cancelado') return res.status(400).json({ error: 'No se puede cobrar un pedido anulado.' });
  const cobroInfo = pedidoResumen(db, pedido);
  if (req.user.rol === 'cobranzas' && Number(cobroInfo.dias_vencido || 0) < 60) {
    return res.status(403).json({ error: 'Cobranzas solo gestiona cuentas con más de 60 días de mora.' });
  }
  if (req.user.rol === 'distribucion') {
    if (pedido.forma_pago === 'credito') return res.status(403).json({ error: 'El distribuidor solo cobra pedidos al contado al momento de entregar.' });
    if (pedido.estado !== 'entregado') return res.status(403).json({ error: 'Solo puedes cobrar pedidos ya entregados.' });
    const miRepartidor = Number(req.user.repartidor_id || req.user.distribuidor_id);
    if (Number(pedido.repartidor_asignado_id) !== miRepartidor) {
      return res.status(403).json({ error: 'Este pedido no fue asignado a tu ruta.' });
    }
  }
  if (['ventas', 'preventista', 'vendedor_camion'].includes(req.user.rol) && (pedido.vendedor_id !== req.user.id || cobroInfo.en_mora)) {
    return res.status(403).json({ error: 'Esta cuenta ya pasó a Cobranzas o no te corresponde. Solo cobras tus créditos al día.' });
  }
  const credito = interesDe(db, pedido);
  if (pedido.saldo <= 0 && credito.pendiente <= 0) return res.status(400).json({ error: 'Este pedido ya está pagado.' });
  const monto = round2(num(req.body?.monto));
  if (monto <= 0) return res.status(400).json({ error: 'Ingresa un monto mayor a cero.' });
  const maximo = round2(pedido.saldo + credito.pendiente);
  if (monto > maximo + 0.01) return res.status(400).json({ error: `El monto supera lo pendiente (Bs ${maximo.toFixed(2)}, incluye Bs ${credito.pendiente.toFixed(2)} de intereses).` });

  const aInteres = round2(Math.min(monto, credito.pendiente));
  const aCapital = round2(Math.max(0, monto - aInteres));
  const restanteInteres = round2(Math.max(0, credito.pendiente - aInteres));
  const metodo = req.body?.metodo || 'efectivo';
  const clienteCobro = db.clientes.find((c) => c.id === pedido.cliente_id);
  const geocercaCobro = validarGeocerca(db, req, clienteCobro, req.body || {}, 'registrar la cobranza');
  if (geocercaCobro.aplica && !geocercaCobro.dentro) {
    return res.status(403).json({ error: geocercaCobro.motivo, geocerca: geocercaCobro });
  }
  const conCuenta = Boolean(clienteCobro?.saldo > 0 || clienteCobro?.bloqueado_por_deuda || clienteCobro?.limite_credito > 0);
  const numeroComprobante = String(req.body?.numero_comprobante || '').trim();
  if ((metodo !== 'efectivo' || conCuenta) && !numeroComprobante) {
    return res.status(400).json({ error: 'Este pago requiere número de comprobante o factura.' });
  }
  const ahora = new Date().toISOString();
  const detalle = aInteres > 0 ? ` · Interés Bs ${aInteres.toFixed(2)} · Capital Bs ${aCapital.toFixed(2)}` : '';
  const pago = {
    id: nextId(db.pagos),
    codigo: nextCode(db.pagos, 'codigo', 'REC', 5001),
    pedido_id: pedido.id,
    cliente_id: pedido.cliente_id,
    monto,
    interes: aInteres,
    capital: aCapital,
    metodo,
    fecha: ahora,
    usuario_id: req.user.id,
    numero_comprobante: numeroComprobante || null,
    tipo_comprobante: ['factura', 'boleta', 'recibo', 'transferencia'].includes(req.body?.tipo_comprobante) ? req.body.tipo_comprobante : 'recibo',
    validado: false, validado_por: null, validado_en: null,
    nota: `${req.body?.nota || 'Cobro registrado'}${detalle}`,
  };
  db.pagos.unshift(pago);
  try {
    const caja = cajaModule.asegurarCaja(db, req);
    cajaModule.registrarMovimiento(db, req, {
      caja, tipo: 'ingreso', monto, motivo: `Cobro ${pedido.codigo} · ${metodo}`,
      referencia: pago.codigo, pedido_id: pedido.id,
    });
  } catch (error) { console.error('[caja] no se pudo registrar el cobro:', error.message); }
  pedido.interes_pagado = round2((pedido.interes_pagado || 0) + aInteres);
  pedido.pagado = round2(pedido.pagado + aCapital);
  pedido.saldo = round2(Math.max(0, pedido.total - pedido.pagado));
  pedido.estado_pago = pedido.saldo <= 0 && restanteInteres <= 0 ? 'pagado' : 'parcial';
  pedido.updated_at = ahora;

  if (esCoordenaValida(req.body?.latitud, req.body?.longitud)) {
    db.visitas.unshift({
      id: nextId(db.visitas),
      cliente_id: pedido.cliente_id,
      tipo: 'cobranza',
      modulo: 'Cobranzas',
      latitud: Number(req.body.latitud),
      longitud: Number(req.body.longitud),
      precision: Number(req.body.precision) || null,
      estado: 'completada',
      pedido_id: pedido.id,
      ruta_id: pedido.ruta_id || null,
      usuario_id: req.user.id,
      notas: `Cobro de Bs ${monto.toFixed(2)} en ${pedido.codigo}`,
      fecha: ahora,
      created_at: ahora,
    });
  }

  recalcularCliente(db, pedido.cliente_id);
  const cliente = db.clientes.find((c) => c.id === pedido.cliente_id);
  audit(db, req, 'Pago registrado', 'Cobranzas', `${pedido.codigo} · Bs ${monto.toFixed(2)} · ${cliente?.nombre || ''}${detalle}`);
  save();
  webhooks.emitir('cobro.registrado', {
    pago, pedido: { id: pedido.id, codigo: pedido.codigo, saldo: pedido.saldo, estado_pago: pedido.estado_pago, total: pedido.total },
    cliente: { id: cliente?.id, nombre: cliente?.nombre },
  });
  return res.json({ pedido: pedidoResumen(db, pedido, true), pago });
});

// Permite asignar un distribuidor a ventas de oficina o pedidos cuyo cliente
// no tiene vendedor (y por lo tanto no tenía repartidor derivado).
router.patch('/:id/asignar-distribuidor', allow('admin', 'dueno', 'supervisor', 'ventas', 'distribucion'), (req, res) => {
  const db = load();
  const pedido = db.pedidos.find((p) => p.id === Number(req.params.id));
  if (!pedido) return res.status(404).json({ error: 'Pedido no encontrado.' });
  if (!['admin', 'dueno', 'supervisor'].includes(req.user.rol)
    && Number(pedido.vendedor_id || pedido.usuario_id || 0) !== Number(req.user.id || 0)) {
    return res.status(403).json({ error: 'Este pedido no te corresponde.' });
  }
  const repartidor = (db.repartidores || []).find((r) => r.id === Number(req.body?.distribuidor_id) && r.activo !== false);
  if (!repartidor) return res.status(400).json({ error: 'Selecciona un distribuidor activo.' });
  pedido.repartidor_asignado_id = repartidor.id;
  const cliente = db.clientes.find((c) => c.id === pedido.cliente_id);
  if (cliente && !cliente.vendedor_id) cliente.distribuidor_id = repartidor.id;
  // Aviso al cliente con quién se entregará su pedido de tienda virtual.
  if (pedido.origen === 'tienda_virtual' && cliente) {
    const links = require('../whatsapp-links');
    const telefonoCliente = String(pedido.whatsapp_cliente || cliente.whatsapp || cliente.telefono || '');
    const distribuidorUsuario = (db.usuarios || []).find((u) => u.activo && Number(u.repartidor_id) === Number(repartidor.id));
    const vehiculoId = distribuidorUsuario?.vehiculo_id || repartidor.vehiculo_id || null;
    const vehiculo = (db.vehiculos || []).find((v) => Number(v.id) === Number(vehiculoId));
    const mensaje = [
      `Hola ${cliente.nombre}, tu pedido ${pedido.codigo} está alistándose para ser entregado.`,
      `Entrega prevista: ${pedido.fecha_entrega_programada || 'por confirmar'}.`,
      `Quien te lo entregará: ${distribuidorUsuario?.nombre || repartidor.nombre}.`,
      `Celular: ${String(distribuidorUsuario?.whatsapp || distribuidorUsuario?.telefono || repartidor.telefono || '').trim() || '—'}.`,
      vehiculo ? `Vehículo: ${vehiculo.placa || 'sin placa'} · ${vehiculo.marca || ''} ${vehiculo.modelo || ''}.` : '',
      `Total del pedido: Bs ${Number(pedido.total || 0).toFixed(2)}.`,
    ].filter(Boolean).join('\n');
    const url = links.urlDe(telefonoCliente, mensaje);
    db.mensajes_whatsapp.unshift({
      id: require('../utils').nextId(db.mensajes_whatsapp), tipo: 'entrega',
      cliente_id: cliente.id, pedido_id: pedido.id, telefono: require('../whatsapp-links').soloDigitos(telefonoCliente),
      mensaje, referencia: `Asignación de distribuidor · ${pedido.codigo}`, monto: Number(pedido.total || 0),
      estado: 'generado', latitud: null, longitud: null, usuario_id: req.user.id,
      fecha: new Date().toISOString(), created_at: new Date().toISOString(), url,
    });
  }
  audit(db, req, 'Distribuidor asignado', 'Ventas', `${pedido.codigo} · ${repartidor.nombre}`);
  save();
  return res.json({ pedido: pedidoResumen(db, pedido, true) });
});

router.patch('/:id/asignar-ruta', allow('distribucion', 'ventas'), (req, res) => {
  const db = load();
  const pedido = db.pedidos.find((p) => p.id === Number(req.params.id));
  if (!pedido) return res.status(404).json({ error: 'Pedido no encontrado.' });
  if (req.user.rol === 'ventas' && Number(pedido.vendedor_id || pedido.usuario_id || 0) !== Number(req.user.id || 0)) {
    return res.status(403).json({ error: 'Este pedido no te corresponde.' });
  }
  const rutaId = req.body?.ruta_id ? Number(req.body.ruta_id) : null;
  db.rutas.forEach((r) => {
    const tenia = r.paradas.some((p) => p.pedido_id === pedido.id);
    if (r.id !== rutaId && tenia) r.paradas = r.paradas.filter((p) => p.pedido_id !== pedido.id);
  });
  if (rutaId) {
    const ruta = db.rutas.find((r) => r.id === rutaId);
    if (!ruta) return res.status(404).json({ error: 'Ruta no encontrada.' });
    if (!ruta.paradas.some((p) => p.pedido_id === pedido.id)) {
      ruta.paradas.push({ pedido_id: pedido.id, orden: ruta.paradas.length + 1, estado: 'pendiente', hora_estimada: '—', notas: '' });
    }
    if (pedido.estado === 'pendiente') pedido.estado = 'preparando';
  }
  pedido.ruta_id = rutaId;
  pedido.updated_at = new Date().toISOString();
  audit(db, req, 'Pedido asignado a ruta', 'Distribución', `${pedido.codigo} → ${rutaId ? `ruta #${rutaId}` : 'sin ruta'}`);
  save();
  return res.json({ pedido: pedidoResumen(db, pedido, true) });
});

function listaAjustes(valor) {
  if (!Array.isArray(valor)) return [];
  return valor.map((x) => ({ producto_id: Number(x?.producto_id), cantidad: Math.round(num(x?.cantidad)) }))
    .filter((x) => x.producto_id > 0 && x.cantidad > 0);
}

// Agregar o quitar productos de un pedido: solo el día de hoy, dentro del
// horario y únicamente del propio vendedor. El stock se ajusta por FEFO.
router.patch('/:id/items', requireActividad('vender'), horario.requireHorarioVentas,
  allow('ventas', 'preventista', 'vendedor_camion'), (req, res) => {
    const db = load();
    kardex.sincronizar(db);
    const pedido = db.pedidos.find((p) => p.id === Number(req.params.id));
    if (!pedido) return res.status(404).json({ error: 'Pedido no encontrado.' });
    if (!['pendiente', 'preparando'].includes(pedido.estado)) {
      return res.status(400).json({ error: 'Solo puedes ajustar pedidos pendientes o en preparación.' });
    }
    if (!horario.esPedidoDeHoy(pedido)) return res.status(403).json({ error: 'Solo puedes ajustar pedidos registrados hoy.' });
    if (Number(pedido.vendedor_id || pedido.usuario_id) !== req.user.id) {
      return res.status(403).json({ error: 'Este pedido pertenece a otro vendedor.' });
    }
    const cliente = (db.clientes || []).find((c) => c.id === Number(pedido.cliente_id));
    const agregar = listaAjustes(req.body?.agregar);
    const disminuir = listaAjustes(req.body?.disminuir);
    if (!agregar.length && !disminuir.length) return res.status(400).json({ error: 'Indica productos para agregar o quitar.' });

    const porProducto = new Map();
    (pedido.items || []).forEach((l) => {
      porProducto.set(Number(l.producto_id), (porProducto.get(Number(l.producto_id)) || 0) + Number(l.cantidad || 0));
    });
    for (const item of disminuir) {
      if ((porProducto.get(item.producto_id) || 0) < item.cantidad) {
        return res.status(400).json({ error: `No puedes quitar ${item.cantidad} unidades de un producto que no está en el pedido.` });
      }
    }
    const delta = new Map();
    agregar.forEach((i) => delta.set(i.producto_id, (delta.get(i.producto_id) || 0) + i.cantidad));
    disminuir.forEach((i) => delta.set(i.producto_id, (delta.get(i.producto_id) || 0) - i.cantidad));
    const indices = buildIndices(db);
    for (const [id, cantidad] of delta) {
      if (cantidad <= 0) continue;
      const producto = indices.productos.get(id);
      if (!producto || producto.activo === false) return res.status(400).json({ error: `El producto #${id} no está activo.` });
      const permitido = !producto.categorias_clientes?.length || producto.categorias_clientes.map(Number).includes(Number(cliente?.categoria_cliente_id));
      if (!permitido) return res.status(400).json({ error: `${producto.nombre} no está disponible para la categoría del cliente.` });
      const hoyStock = horario.fechaBolivia();
      const disponible = kardex.lotesDe(db, id, pedido.almacen_id, pedido.almacen_movil_id || null)
        .filter((l) => Number(l.cantidad) > 0 && (!l.fecha_vencimiento || l.fecha_vencimiento >= hoyStock))
        .reduce((s, l) => s + Number(l.cantidad), 0);
      if (disponible < cantidad) return res.status(400).json({ error: `Stock insuficiente de ${producto.nombre}. Disponible: ${disponible}.` });
    }

    const ahora = new Date().toISOString();
    disminuir.forEach((item) => {
      let restante = item.cantidad;
      for (const linea of pedido.items) {
        if (restante <= 0) break;
        if (Number(linea.producto_id) !== item.producto_id || Number(linea.cantidad) <= 0) continue;
        const quitar = Math.min(restante, Number(linea.cantidad));
        (Array.isArray(linea.lotes) ? linea.lotes : []).forEach((lote) => {
          const devuelto = Math.min(Number(lote.cantidad) || 0, Math.round((Number(lote.cantidad) || 0) * quitar / Number(linea.cantidad)));
          if (devuelto <= 0) return;
          try {
            kardex.registrarEntrada(db, {
              producto_id: item.producto_id, almacen_id: pedido.almacen_id,
              almacen_movil_id: pedido.almacen_movil_id || null, cantidad: devuelto,
              lote: lote.lote, fecha_vencimiento: lote.fecha_vencimiento,
              tipo: 'ajuste_pedido', motivo: `Ajuste de pedido ${pedido.codigo}`,
              referencia: pedido.codigo, usuario_id: req.user.id,
            });
          } catch (error) { console.error('[pedidos] devolución de lote:', error.message); }
        });
        db.movimientos.unshift({
          id: nextId(db.movimientos), producto_id: item.producto_id,
          almacen_id: pedido.almacen_movil_id ? null : pedido.almacen_id, tipo: 'entrada',
          cantidad: quitar, motivo: `Ajuste de pedido ${pedido.codigo}`, referencia: pedido.codigo,
          usuario_id: req.user.id, fecha: ahora,
        });
        linea.cantidad -= quitar;
        linea.subtotal = round2(Math.max(0, Number(linea.precio || 0) * linea.cantidad - Number(linea.descuento || 0)));
        restante -= quitar;
      }
      pedido.items = pedido.items.filter((l) => Number(l.cantidad) > 0 || l.bonificacion);
    });

    agregar.forEach((item) => {
      const producto = indices.productos.get(item.producto_id);
      const precio = precioParaCliente(db, producto, cliente);
      const consumo = kardex.consumir(db, {
        producto_id: producto.id, almacen_id: pedido.almacen_id,
        almacen_movil_id: pedido.almacen_movil_id || null, cantidad: item.cantidad,
        motivo: `Ajuste de pedido ${pedido.codigo}`, referencia: pedido.codigo,
        usuario_id: req.user.id, fecha: ahora, almacen_nombre: `almacén ${pedido.almacen_id}`,
      });
      let linea = pedido.items.find((l) => Number(l.producto_id) === producto.id && !l.bonificacion);
      if (linea) {
        linea.cantidad += item.cantidad;
        linea.subtotal = round2(Math.max(0, Number(linea.precio || 0) * linea.cantidad - Number(linea.descuento || 0)));
        linea.lotes = [...(Array.isArray(linea.lotes) ? linea.lotes : []), ...consumo.lotes];
      } else {
        pedido.items.push({
          producto_id: producto.id, nombre: producto.nombre, emoji: producto.emoji,
          cantidad: item.cantidad, precio, costo_unitario: num(producto.costo), descuento: 0,
          subtotal: round2(precio * item.cantidad), lotes: consumo.lotes,
        });
      }
      db.movimientos.unshift({
        id: nextId(db.movimientos), producto_id: producto.id,
        almacen_id: pedido.almacen_movil_id ? null : pedido.almacen_id, tipo: 'salida',
        cantidad: item.cantidad, motivo: `Ajuste de pedido ${pedido.codigo}`, referencia: pedido.codigo,
        usuario_id: req.user.id, fecha: ahora,
      });
    });

    const subtotal = round2((pedido.items || []).reduce((s, l) => s + Number(l.subtotal || 0), 0));
    const pctAjuste = Number(pedido.descuento_porcentaje || 0);
    const descAjuste = pctAjuste > 0 ? Math.min(subtotal, round2(subtotal * pctAjuste / 100)) : Math.min(subtotal, round2(num(pedido.descuento)));
    const totalAnterior = Number(pedido.total || 0);
    const totalAjustado = round2(subtotal - descAjuste + num(pedido.envio));
    pedido.subtotal = subtotal;
    pedido.descuento = descAjuste;
    pedido.total = totalAjustado;
    pedido.saldo = round2(Math.max(0, totalAjustado - Number(pedido.pagado || 0)));
    pedido.estado_pago = pedido.saldo <= 0 ? 'pagado' : 'parcial';
    pedido.updated_at = ahora;

    const pago = (db.pagos || []).find((p) => Number(p.pedido_id) === Number(pedido.id));
    if (pago && pedido.forma_pago !== 'credito') {
      const diferencia = round2(totalAjustado - totalAnterior);
      pago.monto = totalAjustado;
      if (Math.abs(diferencia) > 0.005) {
        try {
          const caja = cajaModule.asegurarCaja(db, req);
          cajaModule.registrarMovimiento(db, req, {
            caja, tipo: diferencia > 0 ? 'ingreso' : 'egreso', monto: Math.abs(diferencia),
            motivo: `Ajuste pedido ${pedido.codigo}`, referencia: pedido.codigo, pedido_id: pedido.id,
          });
        } catch (error) { console.error('[pedidos] caja ajuste:', error.message); }
      }
    }
    recalcularCliente(db, pedido.cliente_id);
    audit(db, req, 'Pedido ajustado por vendedor', 'Ventas', `${pedido.codigo} · +${agregar.length} / -${disminuir.length}`);
    save();
    return res.json({ pedido: pedidoResumen(db, pedido, true) });
  });

router.put('/:id', requireActividad('vender'), horario.requireHorarioVentas, requirePermiso('pedidos_editar'), allow('ventas', 'supervisor'), (req, res) => {
  const db = load();
  const pedido = db.pedidos.find((p) => p.id === Number(req.params.id));
  if (!pedido) return res.status(404).json({ error: 'Pedido no encontrado.' });
  if (!['pendiente', 'preparando'].includes(pedido.estado)) return res.status(400).json({ error: 'Solo puedes editar pedidos pendientes o en preparación.' });
  if (!horario.esPedidoDeHoy(pedido)) return res.status(403).json({ error: 'Solo puedes editar pedidos registrados hoy.' });
  if (Number(pedido.vendedor_id || pedido.usuario_id) !== req.user.id && !['admin', 'dueno', 'supervisor'].includes(req.user.rol)) {
    return res.status(403).json({ error: 'Este pedido pertenece a otro vendedor.' });
  }
  const { notas, entrega_direccion, documento_entrega: docEdit } = req.body || {};
  if (notas !== undefined) pedido.notas = notas;
  if (entrega_direccion !== undefined) pedido.entrega_direccion = entrega_direccion;
  if (docEdit !== undefined) {
    if (!DOCUMENTOS_ENTREGA.includes(docEdit)) return res.status(400).json({ error: 'Tipo de documento a entregar no válido.' });
    if (docEdit === 'factura_siat' && !tienePermiso(req.user, 'fiscal.emitir')) {
      return res.status(403).json({ error: 'No tienes autorización para facturar en el SIN.' });
    }
    pedido.documento_entrega = docEdit;
  }
  pedido.updated_at = new Date().toISOString();
  audit(db, req, 'Pedido actualizado', 'Ventas', pedido.codigo);
  save();
  return res.json({ pedido: pedidoResumen(db, pedido, true) });
});

// El distribuidor (o administración) valida el pago de un pedido de la tienda
// virtual. Hasta entonces el cliente ve el estado "en revisión".
router.post('/:id/validar-pago-tienda', requireActividad('cobrar'), allow('admin', 'dueno', 'distribucion', 'cobranzas'), (req, res) => {
  const db = load();
  const pedido = db.pedidos.find((p) => p.id === Number(req.params.id));
  if (!pedido) return res.status(404).json({ error: 'Pedido no encontrado.' });
  if (pedido.origen !== 'tienda_virtual') return res.status(400).json({ error: 'No es un pedido de la tienda virtual.' });
  if (req.user.rol === 'distribucion' && Number(pedido.repartidor_asignado_id || 0) !== Number(req.user.repartidor_id || 0)) {
    return res.status(403).json({ error: 'Este pedido no está en tu ruta.' });
  }
  pedido.pago_estado = 'validado';
  pedido.estado_pago = 'pagado';
  pedido.pago_validado_por = req.user.id;
  pedido.pago_validado_en = new Date().toISOString();
  pedido.pago_estado_detalle = String(req.body?.nota || '').trim() || null;
  pedido.updated_at = new Date().toISOString();
  audit(db, req, 'Pago de tienda virtual validado', 'Ventas', `${pedido.codigo} · Bs ${pedido.total}`);
  save();
  return res.json({ ok: true, pedido: pedidoResumen(db, pedido, true) });
});

module.exports = router;
