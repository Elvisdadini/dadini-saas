const test = require('node:test');
const assert = require('node:assert/strict');
const { TECHO_POR_ROL, permisosUsuario } = require('../src/permisos');

test('distribuidor solo entrega: no puede crear ventas', () => {
  assert.equal(TECHO_POR_ROL.distribucion.includes('ventas.crear'), false);
  assert.equal(TECHO_POR_ROL.distribucion.includes('venta_nueva'), false);
  const p = permisosUsuario({ rol: 'distribucion', permisos: [...require('../src/permisos').TODOS] });
  assert.equal(p.includes('ventas.crear'), false);
  assert.equal(p.includes('devoluciones'), true);
  assert.equal(p.includes('cobranzas.registrar'), true);
});

test('preventista inicia ruta y toma pedidos; post-venta y venta directa también venden', () => {
  assert.equal(TECHO_POR_ROL.preventista.includes('distribucion'), true);
  assert.equal(TECHO_POR_ROL.preventista.includes('ventas.crear'), true);
  assert.equal(TECHO_POR_ROL.ventas.includes('venta_nueva'), true);
  assert.equal(TECHO_POR_ROL.vendedor_camion.includes('venta_nueva'), true);
});
