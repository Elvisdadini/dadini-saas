const test = require('node:test');
const assert = require('node:assert/strict');
const { rutaDe } = require('../src/notificaciones-rutas');

test('las alertas del asistente llevan al módulo correspondiente', () => {
  assert.equal(rutaDe({ tipo: 'cobranza' }), '/cobranzas');
  assert.equal(rutaDe({ tipo: 'inventario' }), '/inventario');
  assert.equal(rutaDe({ tipo: 'preventa' }), '/ventas/agenda');
  assert.equal(rutaDe({ tipo: 'ventas' }), '/ventas');
});
