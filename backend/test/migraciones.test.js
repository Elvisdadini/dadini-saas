const test = require('node:test');
const assert = require('node:assert/strict');
const { migrar, VERSION_ACTUAL } = require('../src/migraciones');

test('una base antigua migra sin borrar pedidos ni clientes', () => {
  const db = {
    version: 19,
    pedidos: [{ id: 1, codigo: 'VTA-1001', total: 100, cliente_id: 7 }],
    clientes: [{ id: 7, nombre: 'Cliente real' }],
    usuarios: [{ id: 1, rol: 'admin', permisos: ['dashboard'] }],
  };
  const cambio = migrar(db);
  assert.equal(cambio, true);
  assert.equal(db.version, VERSION_ACTUAL);
  assert.equal(db.pedidos.length, 1);
  assert.equal(db.pedidos[0].codigo, 'VTA-1001');
  assert.equal(db.clientes[0].nombre, 'Cliente real');
  assert.equal(db.configuracion.apk_desactivada, false);
  assert.deepEqual(db.sincronizacion, {});
});

test('la migración es idempotente', () => {
  const db = { version: VERSION_ACTUAL, pedidos: [{ id: 1 }] };
  assert.equal(migrar(db), false);
  assert.equal(db.pedidos.length, 1);
});

test('una base de versión posterior no se degrada', () => {
  const db = { version: VERSION_ACTUAL + 5, pedidos: [{ id: 1 }] };
  assert.equal(migrar(db), false);
  assert.equal(db.version, VERSION_ACTUAL + 5);
});
