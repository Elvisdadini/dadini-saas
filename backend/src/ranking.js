// Rankings y clasificación A/B/C de clientes según movimientos reales.
// Todo respeta el alcance del usuario: nadie ve datos de otra empresa.
const { porId } = require('./indexes');
const { rangoFechas, fechaCorta } = require('./services');
const { round2 } = require('./utils');
const alcance = require('./alcance');

function nombre(mapa, id, defecto = 'Sin asignar') {
  return mapa.get(Number(id))?.nombre || defecto;
}

function clasificar(cliente, pedidos, pagos, entregas, hoy) {
  const total = round2(pedidos.reduce((s, p) => s + Number(p.total || 0), 0));
  const creditos = pedidos.filter((p) => p.forma_pago === 'credito');
  const puntuales = creditos.filter((p) => {
    const vence = p.fecha_vencimiento ? fechaCorta(p.fecha_vencimiento) : null;
    if (!vence) return false;
    const pago = pagos.find((x) => x.pedido_id === p.id);
    return pago && fechaCorta(pago.fecha) <= vence;
  });
  const puntualidad = creditos.length ? puntuales.length / creditos.length : 1;
  const contado = pedidos.length ? pedidos.filter((p) => p.forma_pago !== 'credito').length / pedidos.length : 0;
  const entregaRatio = pedidos.length ? Math.min(1, entregas / pedidos.length) : 0;
  const ultima = pedidos.map((p) => fechaCorta(p.created_at)).filter(Boolean).sort().pop();
  const dias = ultima ? Math.round((Date.parse(hoy) - Date.parse(ultima)) / 86400000) : 999;
  const recencia = Math.max(0, 1 - dias / 180);
  // Puntaje 0-100: monto, puntualidad de crédito, pago al contado,
  // entregas recibidas y recencia.
  const score = Math.round(25 * Math.min(1, total / 5000) + 25 * puntualidad + 20 * contado + 20 * entregaRatio + 10 * recencia);
  const clase = score >= 70 ? 'A' : score >= 40 ? 'B' : 'C';
  return {
    cliente_id: cliente.id, cliente: cliente.nombre, codigo: cliente.codigo || null,
    zona: cliente.zona || '', pedidos: pedidos.length, total,
    contado: Math.round(contado * 100), puntualidad: Math.round(puntualidad * 100),
    entregas, score, clase,
    motivos: [
      `Compra Bs ${total}`,
      `Puntualidad de crédito ${Math.round(puntualidad * 100)}%`,
      `Contado ${Math.round(contado * 100)}%`,
      `Entregas ${entregas}/${pedidos.length}`,
    ],
  };
}

function calcular(db, req, filtros = {}) {
  const [desde, hasta] = rangoFechas(filtros.desde, filtros.hasta);
  const indices = {
    usuarios: porId(db.usuarios), clientes: porId(db.clientes),
    repartidores: porId(db.repartidores), productos: porId(db.productos),
  };
  const pedidos = alcance.filtrar(req, db.pedidos || [], ['vendedor_id', 'usuario_id', 'repartidor_asignado_id'])
    .filter((p) => p.estado !== 'cancelado')
    .filter((p) => { const f = fechaCorta(p.created_at); return f >= desde && f <= hasta; })
    .filter((p) => !filtros.vendedor_id || Number(p.vendedor_id) === Number(filtros.vendedor_id))
    .filter((p) => !filtros.distribuidor_id || Number(p.repartidor_asignado_id) === Number(filtros.distribuidor_id))
    .filter((p) => !filtros.producto_id || (p.items || []).some((i) => Number(i.producto_id) === Number(filtros.producto_id)))
    .filter((p) => filtros.factura !== 'con' || Boolean(p.factura))
    .filter((p) => filtros.factura !== 'sin' || !p.factura);
  const ids = new Set(pedidos.map((p) => p.id));
  const pagos = (db.pagos || []).filter((x) => ids.has(Number(x.pedido_id)));
  const entregasPorPedido = new Map();
  (db.visitas || []).filter((v) => v.tipo === 'distribucion' && ids.has(Number(v.pedido_id)))
    .forEach((v) => entregasPorPedido.set(Number(v.pedido_id), (entregasPorPedido.get(Number(v.pedido_id)) || 0) + 1));

  const agrupar = (clave, nombreDe) => {
    const mapa = new Map();
    pedidos.forEach((p) => {
      const id = clave(p);
      const actual = mapa.get(id) || { id, nombre: nombreDe(p, id), pedidos: 0, total: 0 };
      actual.pedidos += 1;
      actual.total = round2(actual.total + Number(p.total || 0));
      mapa.set(id, actual);
    });
    return [...mapa.values()].sort((a, b) => b.total - a.total);
  };

  const vendedores = agrupar((p) => Number(p.vendedor_id || p.usuario_id || 0),
    (p, id) => nombre(indices.usuarios, id));
  const distribuidores = agrupar((p) => Number(p.repartidor_asignado_id || 0),
    (p, id) => nombre(indices.repartidores, id, 'Sin repartidor'));

  const productosMap = new Map();
  pedidos.forEach((p) => (p.items || []).forEach((i) => {
    const id = Number(i.producto_id);
    const actual = productosMap.get(id) || { id, nombre: i.nombre || nombre(indices.productos, id, 'Producto'), unidades: 0, total: 0 };
    actual.unidades += Number(i.cantidad || 0);
    actual.total = round2(actual.total + Number(i.subtotal || i.precio * i.cantidad || 0));
    productosMap.set(id, actual);
  }));

  const facturacion = [
    { tipo: 'con factura', pedidos: pedidos.filter((p) => p.factura).length, total: round2(pedidos.filter((p) => p.factura).reduce((s, p) => s + Number(p.total || 0), 0)) },
    { tipo: 'sin factura', pedidos: pedidos.filter((p) => !p.factura).length, total: round2(pedidos.filter((p) => !p.factura).reduce((s, p) => s + Number(p.total || 0), 0)) },
  ];

  const porCliente = new Map();
  pedidos.forEach((p) => {
    const id = Number(p.cliente_id);
    if (!porCliente.has(id)) porCliente.set(id, []);
    porCliente.get(id).push(p);
  });
  const hoy = new Date().toISOString().slice(0, 10);
  const clientes = [...porCliente.entries()].map(([id, lista]) => {
    const cliente = indices.clientes.get(id) || { id, nombre: 'Cliente eliminado' };
    const entregas = lista.reduce((s, p) => s + (entregasPorPedido.get(p.id) || 0), 0);
    const clase = clasificar(cliente, lista, pagos, entregas, hoy);
    if (filtros.clase && filtros.clase !== 'todas' && clase.clase !== filtros.clase) return null;
    return clase;
  }).filter(Boolean).sort((a, b) => b.score - a.score);

  const clientesPorCompras = [...clientes].sort((a, b) => b.total - a.total || b.pedidos - a.pedidos);
  const clientesPuntuales = [...clientes].filter((c) => c.puntualidad >= 80).sort((a, b) => b.puntualidad - a.puntualidad || b.total - a.total);

  const mes = String(new Date().toISOString()).slice(0, 7);
  const vendedoresObjetivos = (db.objetivos_mensuales || [])
    .filter((o) => o.activo !== false && String(o.mes || '').slice(0, 7) === mes)
    .map((o) => {
      const id = Number(o.vendedor_id);
      const logrado = round2(pedidos.filter((p) => Number(p.vendedor_id || p.usuario_id || 0) === id)
        .reduce((s, p) => s + Number(p.total || 0), 0));
      const meta = Number(o.meta_monto || 0);
      return {
        id, vendedor: nombre(indices.usuarios, id), meta, logrado,
        cumplimiento: meta ? Math.round((logrado / meta) * 100) : 0,
        cumplido: meta > 0 && logrado >= meta,
      };
    }).sort((a, b) => b.cumplimiento - a.cumplimiento);

  const hoyMs = Date.parse(new Date().toISOString().slice(0, 10));
  const vencimientosMap = new Map();
  (db.lotes || []).forEach((l) => {
    const vence = l.fecha_vencimiento ? fechaCorta(l.fecha_vencimiento) : null;
    if (!vence) return;
    const dias = Math.round((Date.parse(vence) - hoyMs) / 86400000);
    if (dias > 60) return;
    const id = Number(l.producto_id);
    const actual = vencimientosMap.get(id) || {
      producto_id: id, producto: nombre(indices.productos, id, l.producto || 'Producto'),
      lotes: 0, unidades: 0, primera_fecha: vence, dias,
    };
    actual.lotes += 1;
    actual.unidades += Number(l.cantidad || 0);
    if (vence < actual.primera_fecha) { actual.primera_fecha = vence; actual.dias = dias; }
    vencimientosMap.set(id, actual);
  });
  const productosCortaFecha = [...vencimientosMap.values()].sort((a, b) => a.dias - b.dias);

  const promocionesMap = new Map();
  pedidos.forEach((p) => (p.promociones_aplicadas || []).forEach((a) => {
    const id = Number(a.promocion_id || a.id);
    if (!id) return;
    const actual = promocionesMap.get(id) || {
      id, nombre: a.nombre || a.etiqueta || nombre(porId(db.promociones || []), id, 'Promoción'),
      pedidos: 0, unidades: 0, descuento: 0,
    };
    actual.pedidos += 1;
    actual.unidades += Number(a.cantidad || 0);
    actual.descuento = round2(actual.descuento + Number(a.descuento || a.monto || 0));
    promocionesMap.set(id, actual);
  }));
  const promocionesVendidas = [...promocionesMap.values()].sort((a, b) => b.pedidos - a.pedidos);

  const cobranzas = vendedores.map((v) => {
    const propios = pedidos.filter((p) => Number(p.vendedor_id || p.usuario_id || 0) === v.id);
    const cobrado = round2(pagos.filter((x) => propios.some((p) => p.id === Number(x.pedido_id))).reduce((s, x) => s + Number(x.monto || 0), 0));
    const mora = round2(propios.filter((p) => p.en_mora || Number(p.dias_vencido || 0) >= 60).reduce((s, p) => s + Number(p.saldo || 0), 0));
    return { id: v.id, nombre: v.nombre, cobrado, mora, puntualidad: cobrado + mora > 0 ? Math.round((cobrado / (cobrado + mora)) * 100) : 100 };
  }).sort((a, b) => b.cobrado - a.cobrado);

  return {
    desde, hasta,
    vendedores, distribuidores,
    productos: [...productosMap.values()].sort((a, b) => b.unidades - a.unidades),
    facturacion, clientes, cobranzas,
    clientesPorCompras: clientesPorCompras.slice(0, 15),
    clientesPuntuales: clientesPuntuales.slice(0, 15),
    vendedoresObjetivos,
    productosCortaFecha,
    promocionesVendidas,
    clases: {
      A: clientes.filter((c) => c.clase === 'A').length,
      B: clientes.filter((c) => c.clase === 'B').length,
      C: clientes.filter((c) => c.clase === 'C').length,
    },
  };
}

module.exports = { calcular, clasificar };
