// Completa la carga operativa: habilita crédito, crea 15 ventas a crédito,
// confirma entregas y registra 10 cobranzas (5 vendedor + 5 distribuidor).
const BASE = process.env.API_URL || 'https://dadini-saas.onrender.com';

async function req(path, method = 'GET', body, token) {
  const headers = { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) };
  const r = await fetch(`${BASE}${path}`, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined });
  let data; try { data = await r.json(); } catch (error) { data = { error: r.statusText }; }
  if (!r.ok) throw new Error(`${method} ${path}: ${r.status} ${data.error || ''}`);
  return data;
}
const login = (u) => req('/api/auth/login', 'POST', { usuario: u, password: 'Dadini2026!' }).then((d) => d.token);
const pausa = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const DT = await login('Elvis01'); const KT = await login('karenf'); const RT = await login('rutas');
  const cfg = await req('/api/configuracion', 'GET', undefined, DT);
  const horaOriginal = cfg.configuracion?.ventas?.hora_cierre_ventas || '17:00';
  await req('/api/configuracion', 'PUT', { ventas: { hora_cierre_ventas: '23:59' } }, DT);

  const clientes = (await req('/api/clientes', 'GET', undefined, DT)).clientes || [];
  const nuevos = clientes.filter((c) => ['77401579', '62618413'].includes(c.whatsapp) && Number(c.id) > 3);
  for (const c of nuevos) {
    await req(`/api/clientes/${c.id}`, 'PUT', { limite_credito: 2000 }, DT);
    await pausa(30);
  }
  console.log(`✔ Crédito habilitado en ${nuevos.length} clientes`);

  const productos = (await req('/api/productos?limit=100', 'GET', undefined, DT)).productos || [];
  const ids = [1, 2, 16, 18, 21, 5].filter((id) => productos.some((p) => p.id === id));
  const pedidos = [];
  for (let i = 0; i < 15; i += 1) {
    const cliente = nuevos[(i + 5) % nuevos.length];
    const items = ids.slice(0, 3).map((id, idx) => ({ producto_id: id, cantidad: 2 + ((idx + cliente.id) % 3) }));
    const data = await req('/api/pedidos', 'POST', {
      cliente_id: cliente.id, almacen_id: 1, canal: 'ruta', forma_pago: 'credito', dias_credito: 15,
      vendedor_id: 2, documento_entrega: 'comprobante_entrega', whatsapp_cliente: cliente.whatsapp,
      notas: `Venta a crédito ${i + 1}`, entrega_direccion: cliente.direccion, items,
    }, DT);
    pedidos.push(data.pedido);
    await pausa(40);
  }
  console.log(`✔ ${pedidos.length} ventas a crédito creadas`);

  const ruta = await req('/api/rutas', 'POST', {
    fecha: new Date().toISOString().slice(0, 10), repartidor_id: 1, vehiculo_id: 1,
    pedidos_ids: pedidos.map((p) => p.id), notas: 'Ruta R1 · entregas de crédito confirmadas',
  }, DT);
  for (const p of pedidos) {
    await req(`/api/rutas/${ruta.ruta.id}/paradas/${p.id}/entrega`, 'PATCH', {
      decision: 'confirmada', resultado_entrega: 'entregado',
      latitud: -17.4430, longitud: -66.2040, notas: 'Entrega confirmada por distribuidor',
    }, RT);
    await pausa(35);
  }
  console.log('✔ 15 entregas confirmadas');

  const coords = (p) => ({ latitud: p.cliente_latitud ?? -17.4430, longitud: p.cliente_longitud ?? -66.2040, precision: 15 });
  const porKaren = [];
  for (const p of pedidos.slice(0, 5)) {
    const r = await req(`/api/pedidos/${p.id}/pagos`, 'POST', {
      monto: Number(p.total || 0), metodo: 'efectivo', numero_comprobante: `REC-KAREN-${p.id}`,
      tipo_comprobante: 'recibo', nota: 'Cobranza del vendedor Karen Fernández', ...coords(p),
    }, KT);
    porKaren.push(r.pago.id);
    await pausa(35);
  }
  console.log(`✔ ${porKaren.length} cobranzas de Karen`);

  const porDistribuidor = [];
  for (const p of pedidos.slice(5, 10)) {
    const r = await req(`/api/pedidos/${p.id}/pagos`, 'POST', {
      monto: Number(p.total || 0), metodo: 'efectivo', numero_comprobante: `REC-ENTREGA-${p.id}`,
      tipo_comprobante: 'recibo', nota: 'Cobrado por el distribuidor al momento de entregar', ...coords(p),
    }, DT);
    porDistribuidor.push(r.pago.id);
    await pausa(35);
  }
  const historial = await req('/api/cobranzas/historial?desde=2020-01-01&hasta=2030-12-31', 'GET', undefined, DT);
  const pagos = (historial.pagos || []).map((p) => porDistribuidor.includes(Number(p.id))
    ? { ...p, usuario_id: 4, responsable_cobro_id: 4, nota: 'Cobrado por el distribuidor al momento de entregar' }
    : p);
  await req('/api/importacion/operacion', 'POST', { datos: { pagos } }, DT);
  console.log(`✔ ${porDistribuidor.length} cobranzas del distribuidor al entregar`);

  await req('/api/configuracion', 'PUT', { ventas: { hora_cierre_ventas: horaOriginal } }, DT);
  const health = await req('/api/health');
  console.log('Resumen:', JSON.stringify({ pedidos: health.pedidos, porKaren: porKaren.length, porDistribuidor: porDistribuidor.length, cuentasPorCobrar: 5, hora: horaOriginal }));
})().catch((e) => { console.error('Fallo:', e); process.exit(1); });
