const express = require('express');
const { load, save } = require('../db');
const { authRequired, allow, requirePermiso } = require('../auth');
const { nextId, audit, num, round2, matches, paginar } = require('../utils');
const { productoResumen, stockEn, stockDe } = require('../services');
const { buildIndices } = require('../indexes');
const { avisarEquipo } = require('../avisos-app');
const kardex = require('../kardex');

const router = express.Router();
router.use(authRequired);

function setStock(db, productoId, almacenId, cantidad) {
  let row = db.stock.find((s) => s.producto_id === productoId && s.almacen_id === almacenId);
  if (!row) {
    row = { id: nextId(db.stock), producto_id: productoId, almacen_id: almacenId, cantidad: 0 };
    db.stock.push(row);
  }
  row.cantidad = Math.max(0, Math.round(cantidad));
  return row;
}

router.get('/', (req, res) => {
  const db = load();
  const indices = buildIndices(db);
  const { search, categoria, bajo_stock, todos, estado } = req.query;
  let productos = db.productos.map((p) => productoResumen(db, p, indices));
  const estadoFiltro = estado || (todos === 'true' ? 'todos' : 'activos');
  if (estadoFiltro === 'activos') productos = productos.filter((p) => p.activo);
  if (estadoFiltro === 'inactivos') productos = productos.filter((p) => !p.activo);
  if (categoria && categoria !== 'todas') productos = productos.filter((p) => p.categoria === categoria);
  if (bajo_stock === 'true') productos = productos.filter((p) => p.bajo_stock);
  if (search) productos = productos.filter((p) => matches(`${p.nombre} ${p.sku} ${p.codigo_barras || ''} ${p.categoria} ${p.marca || ''}`, search));
  const categorias = (db.producto_categorias || []).length
    ? db.producto_categorias.filter((c) => c.activa !== false).map((c) => c.nombre)
    : [...new Set(db.productos.filter((p) => p.activo).map((p) => p.categoria))];
  const marcas = (db.producto_marcas || []).filter((m) => m.activa !== false).map((m) => m.nombre);
  const pagina = paginar(req, productos.sort((a, b) => a.nombre.localeCompare(b.nombre)));
  return res.json({
    productos: pagina.filas,
    pagina: pagina.meta,
    categorias,
    marcas,
    catalogo: {
      categorias: (db.producto_categorias || []).filter((c) => c.activa !== false),
      marcas: (db.producto_marcas || []).filter((m) => m.activa !== false),
    },
    resumen: {
      total: indices.productosActivos.size,
      inactivos: db.productos.filter((p) => p.activo === false).length,
      unidades: round2(db.stock
        .filter((x) => indices.productosActivos.has(Number(x.producto_id)))
        .reduce((s, x) => s + x.cantidad, 0)),
      valor_inventario: round2(db.productos
        .filter((p) => p.activo !== false)
        .reduce((s, p) => s + stockDe(db, p.id, indices) * (p.costo || 0), 0)),
      bajo_stock: db.productos.filter((p) => p.activo !== false && stockDe(db, p.id, indices) <= p.stock_minimo).length,
    },
  });
});

router.get('/movimientos', (req, res) => {
  const db = load();
  const { producto_id, tipo, almacen_id, desde, hasta, limit } = req.query;
  let movimientos = require('../alcance').filtrar(req, db.movimientos, ['usuario_id']).map((m) => {
    const producto = db.productos.find((p) => p.id === m.producto_id);
    const almacen = db.almacenes.find((a) => a.id === m.almacen_id);
    const usuario = db.usuarios.find((u) => u.id === m.usuario_id);
    return {
      ...m,
      producto_nombre: producto?.nombre || '—',
      producto_emoji: producto?.emoji || '📦',
      almacen_nombre: almacen?.nombre || '—',
      usuario_nombre: usuario?.nombre || 'Sistema',
    };
  });
  if (producto_id) movimientos = movimientos.filter((m) => m.producto_id === Number(producto_id));
  if (tipo && tipo !== 'todos') movimientos = movimientos.filter((m) => m.tipo === tipo);
  if (almacen_id) movimientos = movimientos.filter((m) => m.almacen_id === Number(almacen_id));
  if (desde) movimientos = movimientos.filter((m) => m.fecha.slice(0, 10) >= desde);
  if (hasta) movimientos = movimientos.filter((m) => m.fecha.slice(0, 10) <= hasta);
  movimientos.sort((a, b) => new Date(b.fecha) - new Date(a.fecha));
  return res.json({ movimientos: movimientos.slice(0, Number(limit) || 200) });
});

router.post('/', requirePermiso('inventario.crear'), allow('almacen'), (req, res) => {
  const db = load();
  const { nombre, categoria, categoria_id, marca, marca_id, precio, costo, emoji, color, unidad, unidades_por_caja, unidades_por_paquete, presentacion, vender_por, stock_minimo, stock_inicial, sku, codigo_barras, categorias_clientes, peso_kg, imagen_url } = req.body || {};
  const categoriaCatalogo = categoria_id ? (db.producto_categorias || []).find((c) => c.id === Number(categoria_id)) : null;
  const marcaCatalogo = marca_id ? (db.producto_marcas || []).find((m) => m.id === Number(marca_id)) : null;
  const categoriaFinal = categoriaCatalogo?.nombre || categoria;
  if (!nombre || !precio || !categoriaFinal) return res.status(400).json({ error: 'Nombre, categoría y precio son obligatorios.' });
  const codigo = sku || `DAD-${String(nextId(db.productos)).padStart(3, '0')}`;
  if (db.productos.some((p) => p.sku === codigo)) return res.status(400).json({ error: 'El SKU ya existe.' });
  const codigoBarras = String(codigo_barras || '').trim() || null;
  if (codigoBarras && db.productos.some((p) => p.codigo_barras === codigoBarras)) return res.status(400).json({ error: 'Ese código de barras ya existe.' });
  const producto = {
    id: nextId(db.productos),
    sku: codigo,
    codigo_barras: codigoBarras,
    nombre: String(nombre).toUpperCase().trim(),
    categoria: categoriaFinal,
    categoria_id: categoriaCatalogo?.id || null,
    marca: marcaCatalogo?.nombre || marca || null,
    marca_id: marcaCatalogo?.id || null,
    imagen_url: imagen_url || null,
    precio: round2(num(precio)),
    costo: round2(num(costo)),
    emoji: emoji || '📦',
    color: color || '#FF6500',
    unidad: unidad || 'unidad',
    unidades_por_caja: Math.max(1, Math.round(num(unidades_por_caja, unidad === 'caja' ? 1 : 24))),
    unidades_por_paquete: Math.max(1, Math.round(num(unidades_por_paquete, 12))),
    presentacion: presentacion || unidad || 'unidad',
    vender_por: Array.isArray(vender_por) ? vender_por : ['unidad', 'caja', 'paquete'],
    categorias_clientes: Array.isArray(categorias_clientes) ? categorias_clientes.map(Number) : [],
    peso_kg: num(peso_kg, 0.25),
    stock_minimo: num(stock_minimo, 10),
    activo: true,
    created_at: new Date().toISOString(),
  };
  db.productos.push(producto);
  const inicial = num(stock_inicial, 0);
  if (inicial > 0) {
    kardex.registrarEntrada(db, {
      producto_id: producto.id, almacen_id: 1, cantidad: inicial,
      lote: req.body?.lote, fecha_vencimiento: req.body?.fecha_vencimiento,
      motivo: 'Stock inicial', referencia: 'ALTA', usuario_id: req.user.id,
    });
    db.movimientos.unshift({
      id: nextId(db.movimientos),
      producto_id: producto.id,
      almacen_id: 1,
      tipo: 'entrada',
      cantidad: inicial,
      motivo: 'Stock inicial',
      referencia: 'ALTA',
      usuario_id: req.user.id,
      fecha: new Date().toISOString(),
    });
  }
  audit(db, req, 'Producto creado', 'Inventario', `${producto.nombre} (${producto.sku})`);
  avisarEquipo(db, req.user.sucursal_id || 1, 'Nuevo producto o presentación',
    `${producto.nombre} (${producto.sku}) ya está disponible. Reinicia la app para actualizar el catálogo.`,
    '/inventario');
  save();
  return res.status(201).json({ producto: productoResumen(db, producto) });
});

router.post('/importar', allow('almacen', 'admin'), (req, res) => {
  const db = load();
  const filas = Array.isArray(req.body?.productos) ? req.body.productos : [];
  if (!filas.length) return res.status(400).json({ error: 'El archivo no contiene filas para importar.' });
  const creados = [];
  const errores = [];
  filas.forEach((fila, index) => {
    try {
    const nombre = String(fila.nombre || fila.Nombre || fila.NOMBRE || '').trim().toUpperCase();
    const categoria = String(fila.categoria || fila.Categoria || fila.CATEGORIA || 'General').trim();
    const sku = String(fila.sku || fila.SKU || fila.codigo || '').trim();
    const precio = num(fila.precio ?? fila.Precio ?? fila.PRECIO);
    if (!nombre || !precio) {
      errores.push({ fila: index + 2, error: 'Nombre y precio son obligatorios.' });
      return;
    }
    const codigo = sku || `DAD-${String(nextId(db.productos) + creados.length).padStart(3, '0')}`;
    if (db.productos.some((p) => p.sku === codigo) || creados.some((p) => p.sku === codigo)) {
      errores.push({ fila: index + 2, error: `El SKU ${codigo} ya existe.` });
      return;
    }
    const unidad = String(fila.unidad || fila.Unidad || (categoria === 'Surtidos' ? 'caja' : 'unidad'));
    const producto = {
      id: nextId(db.productos) + creados.length,
      sku: codigo,
      nombre,
      categoria,
      precio: round2(precio),
      costo: round2(num(fila.costo ?? fila.Costo ?? fila.COSTO)),
      emoji: String(fila.emoji || '📦').slice(0, 4),
      color: String(fila.color || '#FF6500'),
      unidad,
      unidades_por_caja: Math.max(1, Math.round(num(fila.unidades_por_caja ?? fila.unidadesPorCaja, 24))),
      categorias_clientes: Array.isArray(fila.categorias_clientes) ? fila.categorias_clientes.map(Number)
        : String(fila.categorias_clientes || '').split(',').map((x) => Number(x.trim())).filter(Boolean),
      peso_kg: num(fila.peso_kg ?? fila.pesoKg, 0.25),
      unidades_por_paquete: Math.max(1, Math.round(num(fila.unidades_por_paquete ?? fila.unidadesPorPaquete, 12))),
      presentacion: fila.presentacion || unidad || 'unidad',
      vender_por: Array.isArray(fila.vender_por) ? fila.vender_por : String(fila.vender_por || '').split(',').map((x) => x.trim()).filter(Boolean),
      stock_minimo: num(fila.stock_minimo ?? fila.stockMinimo, 10),
      activo: fila.activo === undefined ? true : Boolean(fila.activo),
      created_at: new Date().toISOString(),
    };
    creados.push(producto);
    } catch (error) {
      errores.push({ fila: index + 2, error: error.message || 'Error al procesar la fila.' });
    }
  });
  creados.forEach((producto) => {
    db.productos.push(producto);
    const inicial = num(filaStock(producto, filas));
    if (inicial > 0) {
      const filaOrigen = filas.find((f) => String(f.sku || f.SKU || '').trim() === producto.sku
        || String(f.nombre || f.Nombre || '').trim().toUpperCase() === producto.nombre);
      kardex.registrarEntrada(db, {
        producto_id: producto.id, almacen_id: 1, cantidad: inicial,
        lote: filaOrigen?.lote, fecha_vencimiento: filaOrigen?.fecha_vencimiento,
        motivo: 'Importación Excel', referencia: producto.sku, usuario_id: req.user.id,
      });
      db.movimientos.unshift({
        id: nextId(db.movimientos), producto_id: producto.id, almacen_id: 1,
        tipo: 'entrada', cantidad: inicial, motivo: 'Importación Excel',
        referencia: producto.sku, usuario_id: req.user.id, fecha: new Date().toISOString(),
      });
    }
  });
  audit(db, req, 'Productos importados', 'Inventario', `${creados.length} productos · ${errores.length} errores`);
  save();
  return res.status(201).json({ creados: creados.length, errores, total: filas.length, productos: creados.map((p) => ({ id: p.id, sku: p.sku, nombre: p.nombre })) });
});

// Actualización masiva de precios: recibe un array de { id | sku, precio, costo? }.
// Nunca crea productos; solo modifica los que existen y devuelve un informe
// fila por fila para que se sepa exactamente qué falló.
router.post('/precios-masivos', allow('almacen', 'admin', 'dueno'), (req, res) => {
  const db = load();
  const filas = Array.isArray(req.body?.productos) ? req.body.productos : [];
  if (!filas.length) return res.status(400).json({ error: 'No hay cambios para aplicar.' });

  const actualizados = [];
  const errores = [];
  const omitidos = [];

  filas.forEach((fila, index) => {
    const numeroFila = index + 2;
    try {
      const id = fila?.id !== undefined && fila?.id !== '' ? Number(fila.id) : null;
      const sku = String(fila?.sku || '').trim().toUpperCase();
      const producto = (id && db.productos.find((p) => p.id === id))
        || (sku && db.productos.find((p) => String(p.sku || '').trim().toUpperCase() === sku));
      if (!producto) {
        errores.push({ fila: numeroFila, sku, error: 'Producto no encontrado por id o SKU.' });
        return;
      }
      const precioNuevo = fila?.precio === undefined || fila?.precio === '' ? null : num(fila.precio);
      const costoNuevo = fila?.costo === undefined || fila?.costo === '' ? null : num(fila.costo);
      if (precioNuevo === null && costoNuevo === null) {
        omitidos.push({ fila: numeroFila, sku, motivo: 'Sin precio ni costo nuevo.' });
        return;
      }
      if (precioNuevo !== null && !(precioNuevo > 0)) {
        errores.push({ fila: numeroFila, sku, error: 'El precio debe ser mayor a cero.' });
        return;
      }
      if (costoNuevo !== null && costoNuevo < 0) {
        errores.push({ fila: numeroFila, sku, error: 'El costo no puede ser negativo.' });
        return;
      }
      const anterior = { precio: producto.precio, costo: producto.costo };
      if (precioNuevo !== null) producto.precio = round2(precioNuevo);
      if (costoNuevo !== null) producto.costo = round2(costoNuevo);
      producto.updated_at = new Date().toISOString();
      actualizados.push({
        fila: numeroFila,
        id: producto.id,
        sku: producto.sku,
        nombre: producto.nombre,
        precio_anterior: anterior.precio,
        precio_nuevo: producto.precio,
        costo_anterior: anterior.costo,
        costo_nuevo: producto.costo,
      });
    } catch (error) {
      errores.push({ fila: numeroFila, error: error.message || 'Error al procesar la fila.' });
    }
  });

  if (actualizados.length) {
    audit(db, req, 'Precios actualizados masivamente', 'Inventario',
      `${actualizados.length} productos · ${errores.length} errores`);
    avisarEquipo(db, req.user.sucursal_id || 1, 'Ajuste de precios aplicado',
      `${actualizados.length} producto(s) con precios nuevos. Reinicia la app para ver los cambios.`,
      '/inventario/precios');
    save();
  }
  return res.status(200).json({
    ok: errores.length === 0,
    actualizados: actualizados.length,
    errores,
    omitidos,
    total: filas.length,
    detalles: actualizados,
  });
});

function filaStock(producto, filas) {
  const fila = filas.find((f) => String(f.sku || f.SKU || f.codigo || '').trim() === producto.sku
    || String(f.nombre || f.Nombre || f.NOMBRE || '').trim().toUpperCase() === producto.nombre);
  return fila ? (fila.stock_inicial ?? fila.stockInicial ?? fila.stock ?? fila.Stock ?? 0) : 0;
}

router.put('/:id', requirePermiso('inventario.editar'), allow('almacen'), (req, res) => {
  const db = load();
  const producto = db.productos.find((p) => p.id === Number(req.params.id));
  if (!producto) return res.status(404).json({ error: 'Producto no encontrado.' });
  const { nombre, categoria, categoria_id, marca, marca_id, precio, costo, emoji, color, unidad, unidades_por_caja, unidades_por_paquete, presentacion, vender_por, stock_minimo, activo, categorias_clientes, peso_kg, imagen_url, codigo_barras } = req.body || {};
  if (nombre) producto.nombre = String(nombre).toUpperCase().trim();
  if (codigo_barras !== undefined) producto.codigo_barras = String(codigo_barras || '').trim() || null;
  if (categoria_id) {
    const cat = (db.producto_categorias || []).find((c) => c.id === Number(categoria_id));
    if (cat) { producto.categoria = cat.nombre; producto.categoria_id = cat.id; }
  } else if (categoria) producto.categoria = categoria;
  if (marca_id) {
    const mar = (db.producto_marcas || []).find((m) => m.id === Number(marca_id));
    if (mar) { producto.marca = mar.nombre; producto.marca_id = mar.id; }
  } else if (marca !== undefined) producto.marca = marca;
  if (imagen_url !== undefined) producto.imagen_url = imagen_url || null;
  if (precio !== undefined) producto.precio = round2(num(precio));
  if (costo !== undefined) producto.costo = round2(num(costo));
  if (emoji) producto.emoji = emoji;
  if (color) producto.color = color;
  if (unidad) producto.unidad = unidad;
  if (unidades_por_caja !== undefined) producto.unidades_por_caja = Math.max(1, Math.round(num(unidades_por_caja, 1)));
  if (unidades_por_paquete !== undefined) producto.unidades_por_paquete = Math.max(1, Math.round(num(unidades_por_paquete, 1)));
  if (presentacion !== undefined) producto.presentacion = presentacion;
  if (vender_por !== undefined) producto.vender_por = Array.isArray(vender_por) ? vender_por : ['unidad'];
  if (categorias_clientes !== undefined) producto.categorias_clientes = Array.isArray(categorias_clientes) ? categorias_clientes.map(Number) : [];
  if (peso_kg !== undefined) producto.peso_kg = num(peso_kg, 0.25);
  if (stock_minimo !== undefined) producto.stock_minimo = num(stock_minimo);
  if (activo !== undefined) producto.activo = Boolean(activo);
  audit(db, req, 'Producto actualizado', 'Inventario', `${producto.nombre}`);
  save();
  return res.json({ producto: productoResumen(db, producto) });
});

router.delete('/:id', requirePermiso('inventario.eliminar'), allow(), (req, res) => {
  const db = load();
  const producto = db.productos.find((p) => p.id === Number(req.params.id));
  if (!producto) return res.status(404).json({ error: 'Producto no encontrado.' });
  const permanente = req.query.permanente === 'true';

  if (permanente) {
    const enPedidos = db.pedidos.some((p) => (p.items || []).some((i) => Number(i.producto_id) === producto.id));
    if (enPedidos) return res.status(400).json({ error: 'No se puede eliminar: el producto aparece en ventas registradas. Desactívalo en su lugar.' });
    db.productos = db.productos.filter((p) => p.id !== producto.id);
    db.stock = (db.stock || []).filter((s) => Number(s.producto_id) !== producto.id);
    db.movimientos = (db.movimientos || []).filter((m) => Number(m.producto_id) !== producto.id);
    db.lotes = (db.lotes || []).filter((l) => Number(l.producto_id) !== producto.id);
    db.kardex = (db.kardex || []).filter((l) => Number(l.producto_id) !== producto.id);
    (db.promociones || []).forEach((promo) => {
      promo.productos_ids = (promo.productos_ids || []).filter((id) => Number(id) !== producto.id);
    });
    (db.cliente_categorias || []).forEach((cat) => {
      cat.precios = (cat.precios || []).filter((p) => Number(p.producto_id) !== producto.id);
    });
    (db.almacenes_moviles || []).forEach((almacen) => {
      almacen.lineas = (almacen.lineas || []).filter((l) => Number(l.producto_id) !== producto.id);
    });
    audit(db, req, 'Producto eliminado permanentemente', 'Inventario', producto.nombre);
    save();
    return res.json({ ok: true, eliminado: 'permanente' });
  }

  producto.activo = false;
  audit(db, req, 'Producto desactivado', 'Inventario', producto.nombre);
  save();
  return res.json({ ok: true, eliminado: 'logico' });
});

router.post('/:id/ajuste', allow('almacen'), (req, res) => {
  const db = load();
  const producto = db.productos.find((p) => p.id === Number(req.params.id));
  if (!producto) return res.status(404).json({ error: 'Producto no encontrado.' });
  const { almacen_id, cantidad, motivo, tipo } = req.body || {};
  const almacenId = Number(almacen_id);
  if (!db.almacenes.some((a) => a.id === almacenId)) return res.status(400).json({ error: 'Almacén inválido.' });
  const delta = Math.round(num(cantidad));
  if (!delta) return res.status(400).json({ error: 'Indica una cantidad distinta de cero.' });
  try {
    if (delta > 0) {
      kardex.registrarEntrada(db, {
        producto_id: producto.id, almacen_id: almacenId, cantidad: delta,
        lote: req.body?.lote, fecha_vencimiento: req.body?.fecha_vencimiento,
        motivo: motivo || 'Ajuste manual', referencia: 'AJUSTE', usuario_id: req.user.id,
      });
    } else {
      kardex.consumir(db, {
        producto_id: producto.id, almacen_id: almacenId, cantidad: -delta,
        motivo: motivo || 'Ajuste manual', referencia: 'AJUSTE', usuario_id: req.user.id,
      });
    }
  } catch (error) { return res.status(400).json({ error: error.message }); }
  db.movimientos.unshift({
    id: nextId(db.movimientos),
    producto_id: producto.id,
    almacen_id: almacenId,
    tipo: tipo || (delta > 0 ? 'entrada' : 'salida'),
    cantidad: Math.abs(delta),
    motivo: motivo || 'Ajuste manual',
    referencia: 'AJUSTE',
    usuario_id: req.user.id,
    fecha: new Date().toISOString(),
  });
  audit(db, req, 'Ajuste de inventario', 'Inventario', `${producto.nombre}: ${delta > 0 ? '+' : ''}${delta} en almacén ${almacenId}`);
  save();
  return res.json({ producto: productoResumen(db, producto) });
});

router.post('/transferencia', allow('almacen'), (req, res) => {
  const db = load();
  const { producto_id, origen_id, destino_id, cantidad } = req.body || {};
  const producto = db.productos.find((p) => p.id === Number(producto_id));
  if (!producto) return res.status(404).json({ error: 'Producto no encontrado.' });
  if (Number(origen_id) === Number(destino_id)) return res.status(400).json({ error: 'El origen y destino deben ser distintos.' });
  const qty = Math.round(num(cantidad));
  if (qty <= 0) return res.status(400).json({ error: 'La cantidad debe ser mayor a cero.' });
  try {
    kardex.transferir(db, {
      producto_id: producto.id, origen_id: Number(origen_id), destino_id: Number(destino_id),
      cantidad: qty, motivo: 'Transferencia entre almacenes',
      referencia: `ALM-${destino_id}`, usuario_id: req.user.id,
    });
  } catch (error) { return res.status(400).json({ error: error.message }); }
  db.movimientos.unshift(
    { id: nextId(db.movimientos), producto_id: producto.id, almacen_id: Number(origen_id), tipo: 'transferencia_salida', cantidad: qty, motivo: 'Transferencia entre almacenes', referencia: `ALM-${destino_id}`, usuario_id: req.user.id, fecha: new Date().toISOString() },
    { id: nextId(db.movimientos) + 1, producto_id: producto.id, almacen_id: Number(destino_id), tipo: 'transferencia_entrada', cantidad: qty, motivo: 'Transferencia entre almacenes', referencia: `ALM-${origen_id}`, usuario_id: req.user.id, fecha: new Date().toISOString() },
  );
  audit(db, req, 'Transferencia de inventario', 'Inventario', `${producto.nombre}: ${qty} unidades (${origen_id} → ${destino_id})`);
  save();
  return res.json({ producto: productoResumen(db, producto) });
});

module.exports = router;
