// Carga operativa de demostración en el entorno configurado por API_URL.
// Uso: node scripts/semilla-operativa.js
const BASE = process.env.API_URL || 'https://dadini-saas.onrender.com';

async function req(path, method = 'GET', body, token) {
  const headers = { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) };
  const r = await fetch(`${BASE}${path}`, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined });
  let data;
  try { data = await r.json(); } catch (error) { data = { error: r.statusText }; }
  if (!r.ok) throw new Error(`${method} ${path}: ${r.status} ${data.error || ''}`);
  return data;
}

const login = (usuario, password = 'Dadini2026!') => req('/api/auth/login', 'POST', { usuario, password });
const pausa = (ms) => new Promise((res) => setTimeout(res, ms));
const REDONDEAR = (n) => Math.round(n * 100) / 100;

(async () => {
  const resumen = { clientes: 0, ventasConfirmadas: 0, pedidosPendientes: 0, cuentasPorCobrar: 0, cobrosKaren: 0, cobrosDistribuidor: 0, cambios: 0, solicitudesRecibidas: 0, solicitudesPendientes: 0, ordenesPagadas: 0, ordenesPendientesPago: 0, gastos: 0 };
  const errores = [];
  const paso = (nombre, fn) => fn().then((r) => console.log(`✔ ${nombre}`)).catch((e) => { errores.push(`${nombre}: ${e.message}`); console.error(`✖ ${nombre}: ${e.message}`); });

  const DT = (await login('Elvis01')).token;
  const KT = (await login('karenf')).token;
  const RT = (await login('rutas')).token;

  // Horario amplio temporalmente para registrar las ventas del día.
  const cfg = await req('/api/configuracion', 'GET', undefined, DT);
  const horaOriginal = cfg.configuracion?.ventas?.hora_cierre_ventas || '17:00';
  await req('/api/configuracion', 'PUT', { ventas: { hora_cierre_ventas: '23:59' } }, DT);

  const productos = (await req('/api/productos?limit=100', 'GET', undefined, DT)).productos || [];
  const almacenId = 1;
  const proveedorId = (await req('/api/proveedores', 'GET', undefined, DT)).proveedores?.[0]?.id || 1;
  const idsRepo = [1, 2, 16, 18, 21, 5].filter((id) => productos.some((p) => p.id === id));
  const precioDe = (id) => Number(productos.find((p) => p.id === id)?.costo || 10);

  // ---------------------------------------------------------------- compras
  await paso('Solicitudes de compra (5 recibidas + 3 por confirmar)', async () => {
    const lista = [];
    for (let i = 0; i < 8; i += 1) {
      const items = idsRepo.map((id) => ({ producto_id: id, cantidad: 100, precio_estimado: precioDe(id) }));
      const s = await req('/api/solicitudes-compra', 'POST', { almacen_id: almacenId, proveedor_id: proveedorId, items, notas: `Reposición operativa lote ${i + 1}` }, DT);
      lista.push(s.solicitud);
      await pausa(40);
    }
    const recibidas = lista.slice(0, 5);
    for (const s of lista.slice(0, 7)) {
      await req(`/api/solicitudes-compra/${s.id}/aprobar`, 'PUT', { proveedor_id: proveedorId, items: s.items.map((i) => ({ producto_id: i.producto_id, cantidad: i.cantidad })) }, DT);
      await pausa(40);
      if (recibidas.some((r) => r.id === s.id)) {
        await req(`/api/solicitudes-compra/${s.id}/recibir`, 'POST', {}, DT);
        await pausa(40);
        resumen.solicitudesRecibidas += 1;
      }
    }
    resumen.solicitudesPendientes = lista.length - 7;
  });

  await paso('Órdenes de compra: 2 pagadas y 5 pendientes', async () => {
    const todas = (await req('/api/ordenes-compra', 'GET', undefined, DT)).ordenes || [];
    for (let i = 0; i < Math.min(7, todas.length); i += 1) {
      const orden = todas[i];
      if (i < 2) {
        await req(`/api/ordenes-compra/${orden.id}/pagar`, 'POST', {
          monto: orden.total, numero_comprobante: `FAC-PROV-${String(i + 1).padStart(4, '0')}`,
          metodo: 'transferencia', tipo_comprobante: 'factura', notas: 'Pago realizado a proveedor',
        }, DT);
        resumen.ordenesPagadas += 1;
      } else resumen.ordenesPendientesPago += 1;
      await pausa(40);
    }
  });

  await paso('Gastos de combustible y material de oficina', async () => {
    const tipos = (await req('/api/tipos-gasto', 'GET', undefined, DT)).tipos || [];
    let oficina = tipos.find((t) => /oficina/i.test(t.nombre));
    if (!oficina) oficina = (await req('/api/tipos-gasto', 'POST', { nombre: 'Material de oficina', categoria: 'Operación', requiere_comprobante: true }, DT)).tipo;
    const combustible = tipos.find((t) => /combustible/i.test(t.nombre));
    const filas = [
      ...Array.from({ length: 6 }, (_, i) => ({ tipo_gasto_id: combustible.id, monto: 80 + i * 15, comprobante: `COMB-${i + 1}`, notas: `Combustible ruta R1 ${i + 1}` })),
      ...Array.from({ length: 4 }, (_, i) => ({ tipo_gasto_id: oficina.id, monto: 35 + i * 20, comprobante: `OFIC-${i + 1}`, notas: `Material de oficina ${i + 1}` })),
    ];
    for (const gasto of filas) {
      await req('/api/gastos', 'POST', { ...gasto, fecha: new Date().toISOString(), metodo: 'efectivo', proveedor_id: proveedorId }, DT);
      await pausa(40);
      resumen.gastos += 1;
    }
  });

  // --------------------------------------------------------------- clientes
  const clientes = [];
  await paso('15 clientes mayoristas zona Cancha · R1 · Karen', async () => {
    const nombres = [
      'María Rojas', 'Comercial El Carmen', 'Julia Mamani', 'Distribuidora La Cancha', 'Rosa Quispe',
      'Pedro Flores', 'Ana Huanca', 'Comercial Nueva Esperanza', 'Lidia Vargas', 'Carlos Pardo',
      'Yolanda Cruz', 'Surtidos del Sur', 'Nora Aguirre', 'Comercial 14 de Septiembre', 'Félix Rojas',
    ];
    for (let i = 0; i < nombres.length; i += 1) {
      const whatsapp = i < 8 ? '77401579' : '62618413';
      const body = {
        nombre: nombres[i], razon_social: nombres[i],
        ci: String(7000000 + i * 137), nit: String(3000000 + i * 211),
        tipo: 'mayorista', zona: 'cancha', ruta_venta: 'R1', dia_visita: (i % 5) + 1,
        telefono: whatsapp, whatsapp, direccion: `Puesto ${i + 1} · La Cancha`,
        latitud: REDONDEAR(-17.4430 - (i % 5) * 0.0007), longitud: REDONDEAR(-66.2040 - Math.floor(i / 5) * 0.0008),
        categoria_cliente_id: 1, vendedor_id: 2, limite_credito: 2000,
      };
      const c = await req('/api/clientes', 'POST', body, KT);
      clientes.push(c.cliente);
      resumen.clientes += 1;
      await pausa(40);
    }
  });

  const coords = (p) => ({ latitud: p.cliente_latitud ?? -17.4430, longitud: p.cliente_longitud ?? -66.2040, precision: 15 });
  const pedidos = [];
  const crearPedido = async (cliente, formaPago, nota) => {
    const items = idsRepo.slice(0, 3).map((id, idx) => ({ producto_id: id, cantidad: 2 + ((idx + cliente.id) % 3) }));
    const data = await req('/api/pedidos', 'POST', {
      cliente_id: cliente.id, almacen_id: almacenId, canal: 'ruta', forma_pago: formaPago,
      dias_credito: 15, vendedor_id: 2, documento_entrega: 'comprobante_entrega',
      whatsapp_cliente: cliente.whatsapp, notas: nota,
      entrega_direccion: cliente.direccion, items,
    }, DT);
    pedidos.push(data.pedido);
    await pausa(45);
    return data.pedido;
  };

  await paso('10 ventas confirmadas con entrega confirmada', async () => {
    for (let i = 0; i < 10; i += 1) await crearPedido(clientes[i % clientes.length], 'efectivo', `Venta confirmada ${i + 1}`);
    resumen.ventasConfirmadas = 10;
  });

  await paso('5 pedidos pendientes con entrega pendiente de confirmar', async () => {
    for (let i = 0; i < 5; i += 1) await crearPedido(clientes[(i + 10) % clientes.length], 'efectivo', `Pedido pendiente de entrega ${i + 1}`);
    resumen.pedidosPendientes = 5;
  });

  await paso('15 ventas a crédito (5 por cobrar, 5 cobradas por Karen, 5 al entregar)', async () => {
    for (let i = 0; i < 15; i += 1) await crearPedido(clientes[(i + 5) % clientes.length], 'credito', `Venta a crédito ${i + 1}`);
    resumen.cuentasPorCobrar = 5;
  });

  await paso('Rutas y entregas confirmadas de 25 pedidos', async () => {
    const confirmar = pedidos.slice(0, 10).concat(pedidos.slice(15));
    const pendientes = pedidos.slice(10, 15);
    for (const [fecha, ids, nota] of [
      [new Date().toISOString().slice(0, 10), confirmar.map((p) => p.id), 'Ruta R1 · entregas de demostración'],
      [new Date().toISOString().slice(0, 10), pendientes.map((p) => p.id), 'Ruta R1 · entregas por confirmar'],
    ]) {
      const r = await req('/api/rutas', 'POST', { fecha, repartidor_id: 1, vehiculo_id: 1, pedidos_ids: ids, notas: nota }, DT);
      await pausa(60);
      if (nota.includes('por confirmar')) continue;
      for (const id of ids) {
        const pedido = pedidos.find((p) => p.id === id);
        await req(`/api/rutas/${r.ruta.id}/paradas/${id}/entrega`, 'PATCH', {
          decision: 'confirmada', resultado_entrega: 'entregado',
          ...coords(pedido),
          notas: 'Entrega confirmada por distribuidor',
        }, RT);
        await pausa(40);
      }
    }
  });

  await paso('5 cobranzas registradas por Karen Fernández', async () => {
    for (const pedido of pedidos.slice(20, 25)) {
      await req(`/api/pedidos/${pedido.id}/pagos`, 'POST', {
        monto: Number(pedido.total || 0), metodo: 'efectivo', numero_comprobante: `REC-KAREN-${pedido.id}`,
        tipo_comprobante: 'recibo', nota: 'Cobranza del vendedor Karen Fernández', ...coords(pedido),
      }, KT);
      await pausa(45);
      resumen.cobrosKaren += 1;
    }
  });

  await paso('5 cobranzas del distribuidor al momento de entregar', async () => {
    const pagosCreados = [];
    for (const pedido of pedidos.slice(25, 30)) {
      const r = await req(`/api/pedidos/${pedido.id}/pagos`, 'POST', {
        monto: Number(pedido.total || 0), metodo: 'efectivo', numero_comprobante: `REC-ENTREGA-${pedido.id}`,
        tipo_comprobante: 'recibo', nota: 'Cobrado por el distribuidor al momento de entregar', ...coords(pedido),
      }, DT);
      pagosCreados.push(r.pago.id);
      await pausa(45);
    }
    const historial = await req('/api/cobranzas/historial?desde=2020-01-01&hasta=2030-12-31', 'GET', undefined, DT);
    const pagos = (historial.pagos || []).map((p) => {
      if (!pagosCreados.includes(Number(p.id))) return p;
      return {
        ...p, usuario_id: 4, responsable_cobro_id: 4,
        nota: 'Cobrado por el distribuidor al momento de entregar',
        tipo_comprobante: 'recibo', numero_comprobante: p.numero_comprobante,
      };
    });
    const r = await req('/api/importacion/operacion', 'POST', { datos: { pagos } }, DT);
    if (!r.ok) throw new Error(r.error || 'No se pudo asignar el cobro al distribuidor');
    resumen.cobrosDistribuidor = pagosCreados.length;
  });

  await paso('Cambio de producto por mal envasado (sin foto)', async () => {
    await req('/api/cambios', 'POST', {
      cliente_id: clientes[0].id, producto_id: 5, reemplazo_id: 5, cantidad: 2,
      motivo: 'defecto', razon: 'Producto mal envasado', almacen_id: almacenId,
    }, KT);
    resumen.cambios = 1;
  });

  await req('/api/configuracion', 'PUT', { ventas: { hora_cierre_ventas: horaOriginal } }, DT);

  console.log('\n===== RESUMEN =====');
  console.log(JSON.stringify(resumen, null, 2));
  console.log('Errores:', errores.length ? errores : 'ninguno');
  const health = await req('/api/health');
  console.log('Health:', JSON.stringify({ pedidos: health.pedidos, motor: health.motor }));
})().catch((error) => { console.error('Fallo general:', error); process.exit(1); });
