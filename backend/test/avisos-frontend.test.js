const test = require('node:test');
const assert = require('node:assert/strict');

test('el catálogo frontend convierte fallos comunes en avisos accionables', async () => {
  const { detallarAviso } = await import('../../frontend/src/avisos.js');
  const sesion = detallarAviso(401, 'Sesión requerida. Inicia sesión para continuar.');
  assert.equal(sesion.codigo, 'SESION_VENCIDA');
  assert.equal(sesion.ruta, '/login');
  assert.match(sesion.solucion, /Inicia sesión/);

  const permiso = detallarAviso(403, 'No tienes permiso para esta acción.');
  assert.equal(permiso.codigo, 'SIN_PERMISO');
  assert.match(permiso.solucion, /Roles y permisos/);

  const stock = detallarAviso(400, 'Stock insuficiente en el almacén');
  assert.equal(stock.codigo, 'STOCK');
  assert.match(stock.solucion, /almacén/i);
});
