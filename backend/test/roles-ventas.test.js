const test = require('node:test');
const assert = require('node:assert/strict');
const { TECHO_POR_ROL, permisosUsuario } = require('../src/permisos');

test('distribuidor solo entrega: no puede crear ventas', () => {
  const TODOS = require('../src/permisos').TODOS;
  const p = permisosUsuario({ rol: 'distribucion', permisos: [...TODOS] });
  assert.equal(p.includes('ventas.crear'), false);
  assert.equal(p.includes('venta_nueva'), false);
  assert.equal(p.includes('ventas.ver'), true);
  assert.equal(p.includes('devoluciones.ver'), true);
  assert.equal(p.includes('cobranzas.registrar'), true);
});

test('preventista inicia ruta y toma pedidos; post-venta y venta directa también venden', () => {
  const TODOS = require('../src/permisos').TODOS;
  assert.equal(TECHO_POR_ROL.preventista.includes('distribucion'), true);
  const preventista = permisosUsuario({ rol: 'preventista', permisos: [...TODOS] });
  assert.equal(preventista.includes('ventas.crear'), true);
  assert.equal(preventista.includes('distribucion.crear'), true);
  assert.equal(TECHO_POR_ROL.ventas.includes('venta_nueva'), true);
  const camion = permisosUsuario({ rol: 'vendedor_camion', permisos: [...TODOS] });
  assert.equal(camion.includes('venta_nueva'), true);
  assert.equal(camion.includes('cobranzas.registrar'), true);
  const cobrador = permisosUsuario({ rol: 'cobranzas', permisos: [...TODOS] });
  assert.equal(cobrador.includes('ventas.crear'), false);
});
