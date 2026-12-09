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

test('la migración v21 asigna PIN 1234 a sucursales existentes', () => {
  const db = {
    version: 20,
    sucursales: [{ id: 1, nombre: 'Casa Matriz' }, { id: 2, nombre: 'INPASA', pin: '7777' }],
  };
  migrar(db);
  assert.equal(db.version, require('../src/migraciones').VERSION_ACTUAL);
  assert.equal(db.sucursales[0].pin, '1234');
  assert.equal(db.sucursales[1].pin, '7777');
});

test('la migración v22 crea tienda y colores por empresa', () => {
  const db = {
    version: 21,
    sucursales: [
      { id: 1, nombre: 'Store DADINIs', empresa: 'DADINI' },
      { id: 2, nombre: 'COMERCIAL INPASA', empresa: 'Comercial INPASA' },
      { id: 3, nombre: 'Victoria', empresa: 'Comercial Victoria' },
    ],
  };
  migrar(db);
  assert.equal(db.sucursales[1].slug, 'inpasa');
  assert.equal(db.sucursales[2].slug, 'victoria');
  assert.equal(db.sucursales[1].tienda.color_secundario, '#d32f2f');
  assert.equal(db.sucursales[2].tienda.color_primario, '#6f4e37');
  assert.equal(db.sucursales[0].tienda.color_acento, '#ff6500');
});

test('una base de versión posterior no se degrada', () => {
  const db = { version: VERSION_ACTUAL + 5, pedidos: [{ id: 1 }] };
  assert.equal(migrar(db), false);
  assert.equal(db.version, VERSION_ACTUAL + 5);
});
