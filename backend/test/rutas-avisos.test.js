const test = require('node:test');
const assert = require('node:assert/strict');
const { datosRuta, pedidosDeRuta, mensajeCliente, mensajeVendedor } = require('../src/routes/rutas')._test;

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

test('el aviso incluye el distribuidor, placa y modelo', () => {
  const { db, ruta } = base();
  const { transportista } = datosRuta(db, ruta);
  assert.match(transportista, /Juan Perez/);
  assert.match(transportista, /59176543210/);
  assert.match(transportista, /ABC123/);
  assert.match(transportista, /Toyota Hilux/);
});

test('solo se avisan las paradas vigentes, en orden', () => {
  const { db, ruta } = base();
  const pedidos = pedidosDeRuta(db, ruta);
  assert.equal(pedidos.length, 1);
  assert.equal(pedidos[0].codigo, 'VTA-1031');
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

test('los avisos de ruta ignoran pedidos y vendedores de otra empresa', () => {
  const { db, ruta } = base();
  const ajeno = { ...db.pedidos[0], id: 33, codigo: 'VTA-1033', sucursal_id: 2, vendedor_id: 8 };
  db.pedidos.push(ajeno);
  db.usuarios.push({ id: 8, nombre: 'Vendedor ajeno', rol: 'ventas', activo: true, sucursal_id: 2, whatsapp: '59170000000' });
  ruta.sucursal_id = 1;
  ruta.paradas.push({ pedido_id: 33, orden: 3 });
  assert.deepEqual(pedidosDeRuta(db, ruta).map((p) => p.codigo), ['VTA-1031']);
  const { transportista } = datosRuta(db, ruta);
  const texto = mensajeVendedor(db.usuarios[0], [db.pedidos[0]], ruta, transportista);
  assert.doesNotMatch(texto, /Vendedor ajeno/);
});

test('el mensaje al vendedor lista sus pedidos y el distribuidor', () => {
  const { db, ruta, pedido } = base();
  const { transportista } = datosRuta(db, ruta);
  const texto = mensajeVendedor(db.usuarios[0], [pedido], ruta, transportista);
  assert.match(texto, /Karen Fernandez/);
  assert.match(texto, /RUT-001/);
  assert.match(texto, /VTA-1031 · Lidia Vargas/);
  assert.match(texto, /Juan Perez/);
  assert.match(texto, /ABC123/);
});
