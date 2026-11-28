// Registra las cobranzas pendientes de la carga operativa (5 por Karen,
// 5 por el distribuidor al entregar) y deja 5 cuentas por cobrar abiertas.
const BASE = process.env.API_URL || 'https://dadini-saas.onrender.com';
async function req(path, method = 'GET', body, token) {
  const headers = { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) };
  const r = await fetch(`${BASE}${path}`, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined });
  let d; try { d = await r.json(); } catch (e) { d = { error: r.statusText }; }
  if (!r.ok) throw new Error(`${method} ${path}: ${r.status} ${d.error || ''}`);
  return d;
}
const login = (u) => req('/api/auth/login', 'POST', { usuario: u, password: 'Dadini2026!' }).then((d) => d.token);
const pausa = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const DT = await login('Elvis01'); const KT = await login('karenf');
  await req('/api/configuracion', 'PUT', { ventas: { hora_cierre_ventas: '23:59' } }, DT);

  const pedidos = (await req('/api/pedidos?limit=200', 'GET', undefined, DT)).pedidos || [];
  const creditos = pedidos.filter((p) => /Venta a crédito/.test(p.notas || '') && Number(p.saldo) > 0)
    .sort((a, b) => a.id - b.id);
  console.log(`Créditos con saldo: ${creditos.length}`);

  const coords = (p) => ({ latitud: p.cliente_latitud ?? -17.4430, longitud: p.cliente_longitud ?? -66.2040, precision: 15 });
  const montoDe = (p) => Number(p.total || 0);

  const deKaren = [];
  for (const p of creditos.slice(0, 5)) {
    const r = await req(`/api/pedidos/${p.id}/pagos`, 'POST', {
      monto: montoDe(p), metodo: 'efectivo', numero_comprobante: `REC-KAREN-${p.id}`,
      tipo_comprobante: 'recibo', nota: 'Cobranza del vendedor Karen Fernández', ...coords(p),
    }, KT);
    deKaren.push(r.pago.id);
    await pausa(40);
  }
  console.log(`✔ ${deKaren.length} cobranzas de Karen`);

  const delDistribuidor = [];
  for (const p of creditos.slice(5, 10)) {
    const r = await req(`/api/pedidos/${p.id}/pagos`, 'POST', {
      monto: montoDe(p), metodo: 'efectivo', numero_comprobante: `REC-ENTREGA-${p.id}`,
      tipo_comprobante: 'recibo', nota: 'Cobrado por el distribuidor al momento de entregar', ...coords(p),
    }, DT);
    delDistribuidor.push(r.pago.id);
    await pausa(40);
  }
  const historial = await req('/api/cobranzas/historial?desde=2020-01-01&hasta=2030-12-31', 'GET', undefined, DT);
  const pagos = (historial.pagos || []).map((p) => delDistribuidor.includes(Number(p.id))
    ? { ...p, usuario_id: 4, responsable_cobro_id: 4, nota: 'Cobrado por el distribuidor al momento de entregar' }
    : p);
  await req('/api/importacion/operacion', 'POST', { datos: { pagos } }, DT);
  console.log(`✔ ${delDistribuidor.length} cobranzas del distribuidor`);

  await req('/api/configuracion', 'PUT', { ventas: { hora_cierre_ventas: '17:00' } }, DT);
  const cobranzas = await req('/api/cobranzas', 'GET', undefined, DT);
  console.log('Resumen:', JSON.stringify({
    cuentasPorCobrar: cobranzas.resumen?.facturas,
    pagosVisibles: cobranzas.pagos?.length,
    karen: deKaren.length, distribuidor: delDistribuidor.length,
  }));
})().catch((e) => { console.error('Fallo:', e); process.exit(1); });
