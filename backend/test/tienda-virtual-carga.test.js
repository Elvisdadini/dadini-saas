const test = require('node:test');
const assert = require('node:assert/strict');
const migraciones = require('../src/migraciones');
const { pedidoResumen } = require('../src/services');
const { pedidosElegibles, asignarVendedoresVT } = require('../src/routes/cargas')._test;

function base() {
  return {
    version: 24,
    configuracion: {},
    usuarios: [
      { id: 2, nombre: 'Ana', rol: 'ventas', activo: true, repartidor_id: 5, ruta_venta: 'R1' },
      { id: 3, nombre: 'Luis', rol: 'preventista', activo: true },
    ],
    clientes: [{ id: 9, nombre: 'Lidia Vargas', activo: true }],
    pedidos: [{
      id: 31, codigo: 'VTA-1031', cliente_id: 9, canal: 'tienda_virtual', origen: 'tienda_virtual',
      estado: 'preparando', created_at: '2026-12-08T18:12:10.031Z',
      fecha_entrega_programada: '2026-12-09', items: [], subtotal: 50, total: 50, saldo: 50,
    }],
    almacenes: [], rutas: [], cargas: [], pagos: [],
  };
}

test('la migración asigna vendedor y detalle Venta VT a pedidos anteriores de la tienda', () => {
  const db = base();
  assert.equal(migraciones.migrar(db), true);
  assert.equal(db.version, 26);
  assert.equal(db.pedidos[0].vendedor_id, 2);
  assert.equal(db.pedidos[0].detalle_venta, 'Venta VT');
  assert.equal(db.clientes[0].vendedor_id, 2);
  assert.equal(db.clientes[0].distribuidor_id, 5);
  assert.equal(migraciones.migrar(db), false);
});

test('un pedido de tienda se prepara por su fecha de entrega, aunque se creó el día anterior', () => {
  const db = base();
  const elegibles = pedidosElegibles(db, '2026-12-09', null, null);
  assert.equal(elegibles.some((p) => p.id === 31), true);
  assert.equal(pedidosElegibles(db, '2026-12-08', null, null).some((p) => p.id === 31), true);
  assert.equal(pedidosElegibles(db, '2026-12-09', 2, null).length, 0);
});

test('al preparar, los pedidos sin vendedor se asignan al vendedor elegido', () => {
  const db = base();
  const pedido = db.pedidos[0];
  assert.equal(asignarVendedoresVT(db, [pedido], 3), 1);
  assert.equal(pedido.vendedor_id, 3);
  assert.equal(pedido.usuario_id, 3);
  assert.equal(pedido.detalle_venta, 'Venta VT');
  assert.equal(pedidosElegibles(db, '2026-12-09', 3, null).some((p) => p.id === 31), true);
});

test('la asignación automática no toma vendedores de otra empresa', () => {
  const db = base();
  db.usuarios.push({ id: 8, nombre: 'Externa', rol: 'ventas', activo: true, sucursal_id: 2, repartidor_id: 9 });
  const pedido = db.pedidos[0];
  pedido.sucursal_id = 1;
  pedido.vendedor_id = null;
  db.clientes[0].sucursal_id = 1;
  db.clientes[0].vendedor_id = null;
  assert.equal(asignarVendedoresVT(db, [pedido], 8), 1);
  assert.equal(pedido.vendedor_id, 2);
  assert.equal(pedido.detalle_venta, 'Venta VT');
  assert.equal(asignarVendedoresVT(db, [pedido], null), 0);
});

test('el resumen de venta muestra el detalle Venta VT', () => {
  const db = base();
  const resumen = pedidoResumen(db, db.pedidos[0]);
  assert.equal(resumen.detalle_venta, 'Venta VT');
  assert.equal(resumen.cliente_nombre, 'Lidia Vargas');
});

test('la migración corrige un vendedor VT asignado de otra empresa', () => {
  const db = base();
  db.version = 25;
  db.usuarios[0].sucursal_id = 2;
  db.usuarios.push({ id: 3, nombre: 'Luis', rol: 'preventista', activo: true, sucursal_id: 1, repartidor_id: 5 });
  db.pedidos[0].sucursal_id = 1;
  db.clientes[0].sucursal_id = 1;
  db.pedidos[0].vendedor_id = 2;
  db.clientes[0].vendedor_id = 2;
  assert.equal(migraciones.migrar(db), true);
  assert.equal(db.pedidos[0].vendedor_id, 3);
  assert.equal(db.clientes[0].vendedor_id, 3);
});

test('el cierre de preventas antiguo se convierte a un mapa por empresa', () => {
  const db = base();
  db.version = 25;
  db.configuracion.ventas = { cierre_preventas: { fecha: '2026-12-09', todos: true, vendedor_ids: [], cerrado_en: '2026-12-09T01:00:00.000Z' } };
  assert.equal(migraciones.migrar(db), true);
  assert.equal(db.configuracion.ventas.cierre_preventas['1'].todos, true);
  assert.equal(db.configuracion.ventas.cierre_preventas.fecha, undefined);
});
