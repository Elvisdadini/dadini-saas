const test = require('node:test');
const assert = require('node:assert/strict');
const store = require('../src/store');

const dbBase = () => ({
  version: 20,
  pedidos: [{ id: 1, codigo: 'VTA-1001', total: 10 }],
  clientes: [{ id: 1, nombre: 'Cliente' }],
  configuracion: { empresa: { nombre: 'DADINI' } },
  sincronizacion: {},
});

test('la primera escritura marca todas las entidades', () => {
  store.reiniciarHuella();
  const cambio = store.cambiosDesde(dbBase());
  assert.equal(cambio.meta, true);
  assert.equal(cambio.entidades.includes('pedidos'), true);
  assert.equal(cambio.entidades.includes('clientes'), true);
});

test('solo se marcan las entidades modificadas', () => {
  store.reiniciarHuella();
  const db = dbBase();
  const primera = store.cambiosDesde(db);
  // Simular la huella que quedaría tras guardar.
  const primeraHuella = primera.actual;
  assert.equal(primeraHuella.pedidos, JSON.stringify(db.pedidos));
  db.pedidos.push({ id: 2, codigo: 'VTA-1002', total: 20 });
  const segunda = store.cambiosDesde(db, primeraHuella);
  assert.equal(segunda.entidades.includes('pedidos'), true);
  assert.equal(segunda.entidades.includes('clientes'), false);
});

test('sin cambios no hay nada que escribir', () => {
  store.reiniciarHuella();
  const db = dbBase();
  const primera = store.cambiosDesde(db);
  assert.ok(primera.entidades.length > 0);
  assert.deepEqual(store.cambiosDesde(db, primera.actual).entidades, []);
  assert.equal(store.cambiosDesde(db, primera.actual).meta, false);
});
