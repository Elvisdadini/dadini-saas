const test = require('node:test');
const assert = require('node:assert/strict');
const { paginar } = require('../src/utils');

const filas = Array.from({ length: 12 }, (_, i) => ({ id: i + 1 }));

test('sin page/limit conserva el comportamiento historico', () => {
  const r = paginar({ query: {} }, filas);
  assert.equal(r.filas.length, 12);
  assert.equal(r.meta.paginado, false);
  assert.equal(r.meta.total, 12);
});

test('page y limit acotan el payload e informan totales', () => {
  const r = paginar({ query: { page: '2', limit: '5' } }, filas);
  assert.deepEqual(r.filas.map((f) => f.id), [6, 7, 8, 9, 10]);
  assert.equal(r.meta.page, 2);
  assert.equal(r.meta.total, 12);
  assert.equal(r.meta.paginas, 3);
  assert.equal(r.meta.paginado, true);
});

test('limit se topa en 500 y page se normaliza', () => {
  const r = paginar({ query: { page: '-3', limit: '9000' } }, filas);
  assert.equal(r.meta.page, 1);
  assert.equal(r.meta.limit, 500);
  assert.equal(r.filas.length, 12);
});
