const test = require('node:test');
const assert = require('node:assert/strict');
const { detallar } = require('../src/avisos');

test('un 403 indica la causa y la ruta de permisos', () => {
  const aviso = detallar(403, 'No tienes permiso para esta acción');
  assert.equal(aviso.codigo, 'SIN_PERMISO');
  assert.equal(aviso.titulo, 'Acceso no autorizado');
  assert.match(aviso.solucion, /Roles y permisos/);
  assert.equal(aviso.ruta, '/administracion/permisos');
});

test('un error de stock da una solución accionable', () => {
  const aviso = detallar(400, 'Stock insuficiente en el almacén');
  assert.equal(aviso.codigo, 'STOCK');
  assert.match(aviso.solucion, /almacén|producto/i);
  assert.equal(aviso.ruta, '/inventario');
});

test('un 503 informa que Render está despertando', () => {
  const aviso = detallar(503, 'Service Unavailable');
  assert.equal(aviso.codigo, 'SERVICIO_NO_DISPONIBLE');
  assert.match(aviso.solucion, /despertando|restaurando/i);
});

test('un error desconocido no queda sin solución', () => {
  const aviso = detallar(500, 'boom');
  assert.ok(aviso.solucion.length > 10);
  assert.equal(aviso.codigo, 'ERROR');
});
