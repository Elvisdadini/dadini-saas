const test = require('node:test');
const assert = require('node:assert/strict');
const { datosRuta, pedidosDeRuta, mensajeCliente, detalleVendedor } = require('../src/routes/rutas')._test;

function base() {
  const pedido = {
    id: 31, codigo: 'VTA-1031', cliente_id: 9, cliente_nombre: 'Lidia Vargas',
    vendedor_id: 2, total: 50, estado: 'preparando',
    fecha_entrega_programada: '2026-12-09',
    items: [{ producto_id: 1, nombre: 'Combo KETITOS', cantidad: 2, presentacion: 'caja' }],
  };
  const cancelado = { ...pedido, id: 32, codigo: 'VTA-1032', estado: 'cancelado' };
  const ruta = {
    id: 1, codigo: 'RUT-001', fecha: '2026-12-09', repartidor_id: 5, vehiculo_id: 7,
    paradas: [
      { pedido_id: 32, orden: 2 },
      { pedido_id: 31, orden: 1 },
    ],
  };
  return {
    db: {
      pedidos: [pedido, cancelado],
      clientes: [{ id: 9, nombre: 'Lidia Vargas', whatsapp: '59177954683' }],
      usuarios: [{ id: 2, nombre: 'Karen Fernandez', whatsapp: '59171234567' }],
      repartidores: [{ id: 5, nombre: 'Juan Perez', whatsapp: '59176543210' }],
      vehiculos: [{ id: 7, placa: 'ABC123', marca: 'Toyota', modelo: 'Hilux' }],
    },
    ruta,
    pedido,
  };
}

test('el detalle del distribuidor incluye nombre, celular, placa y modelo', () => {
  const { db, ruta } = base();
  const { distribuidor, transportista } = datosRuta(db, ruta);
  assert.match(distribuidor, /Juan Perez/);
  assert.match(distribuidor, /59176543210/);
  assert.match(distribuidor, /ABC123/);
  assert.match(transportista, /Toyota Hilux/);
});

test('solo se notifican las paradas vigentes, en orden y de la empresa de la ruta', () => {
  const { db, ruta } = base();
  const ajeno = { ...db.pedidos[0], id: 33, codigo: 'VTA-1033', sucursal_id: 2 };
  db.pedidos.push(ajeno);
  ruta.sucursal_id = 1;
  ruta.paradas.push({ pedido_id: 33, orden: 3 });
  const pedidos = pedidosDeRuta(db, ruta);
  assert.deepEqual(pedidos.map((p) => p.codigo), ['VTA-1031']);
});

test('el mensaje al cliente lleva el detalle, total y transportista', () => {
  const { db, ruta, pedido } = base();
  const { transportista } = datosRuta(db, ruta);
  const texto = mensajeCliente(db, pedido, ruta, transportista);
  assert.match(texto, /Lidia Vargas/);
  assert.match(texto, /VTA-1031/);
  assert.match(texto, /Combo KETITOS · 2 caja/);
  assert.match(texto, /Bs 50\.00/);
  assert.match(texto, /Juan Perez/);
  assert.match(texto, /ABC123/);
});

test('cada vendedor recibe solo su cantidad de pedidos, clientes y monto', () => {
  const { db, ruta } = base();
  const { distribuidor } = datosRuta(db, ruta);
  const karen = Array.from({ length: 10 }, (_, i) => ({
    id: 100 + i, codigo: `VTA-${1100 + i}`, cliente_id: 100 + i, total: 250,
  }));
  const juan = Array.from({ length: 5 }, (_, i) => ({
    id: 200 + i, codigo: `VTA-${1200 + i}`, cliente_id: 200 + i, total: 100,
  }));
  const a = detalleVendedor(karen, ruta, distribuidor);
  const b = detalleVendedor(juan, ruta, distribuidor);
  assert.equal(a.pedidos, 10);
  assert.equal(a.clientes, 10);
  assert.equal(a.monto, 2500);
  assert.equal(b.pedidos, 5);
  assert.equal(b.clientes, 5);
  assert.equal(b.monto, 500);
  assert.match(a.texto, /Total Bs 2500\.00/);
  assert.match(b.texto, /Total Bs 500\.00/);
  assert.match(a.texto, /10 pedido\(s\) · 10 cliente\(s\)/);
  assert.match(b.texto, /5 pedido\(s\) · 5 cliente\(s\)/);
  assert.match(a.texto, /Juan Perez/);
  assert.match(a.texto, /ABC123/);
  assert.doesNotMatch(a.texto, /VTA-1200/);
});

test('el detalle cuenta clientes únicos aunque un cliente tenga varios pedidos', () => {
  const { ruta } = base();
  const pedidos = [
    { id: 1, cliente_id: 9, total: 100 },
    { id: 2, cliente_id: 9, total: 200 },
    { id: 3, cliente_id: 10, total: 300 },
  ];
  const resumen = detalleVendedor(pedidos, ruta, 'Juan Perez');
  assert.equal(resumen.pedidos, 3);
  assert.equal(resumen.clientes, 2);
  assert.equal(resumen.monto, 600);
});
