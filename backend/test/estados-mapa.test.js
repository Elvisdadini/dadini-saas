const test = require('node:test');
const assert = require('node:assert/strict');

test('los pines de venta cambian de color según el resultado declarado', async () => {
  const { colorDePunto } = await import('../../frontend/src/estados-mapa.js');
  assert.equal(colorDePunto({ tipo: 'cliente', estado: 'pedido' }), '#16a34a');
  assert.equal(colorDePunto({ tipo: 'cliente', estado: 'no_pedido', motivo: 'cerrado' }), '#dc2626');
  assert.equal(colorDePunto({ tipo: 'cliente', estado: 'pendiente' }), '#f59e0b');
  assert.equal(colorDePunto({ tipo: 'visita', estado: 'visitado' }), '#16a34a');
  assert.equal(colorDePunto({ tipo: 'visita', estado: 'sin_pedido' }), '#dc2626');
});

test('los pines de distribución cambian de color según lo que declara el repartidor', async () => {
  const { colorDePunto } = await import('../../frontend/src/estados-mapa.js');
  assert.equal(colorDePunto({ tipo: 'distribucion', estado: 'entregada' }), '#16a34a');
  assert.equal(colorDePunto({ tipo: 'distribucion', estado: 'entregado' }), '#16a34a');
  assert.equal(colorDePunto({ tipo: 'distribucion', estado: 'parcial' }), '#f59e0b');
  assert.equal(colorDePunto({ tipo: 'distribucion', estado: 'fallida' }), '#dc2626');
  assert.equal(colorDePunto({ tipo: 'distribucion', estado: 'cerrado' }), '#dc2626');
  assert.equal(colorDePunto({ tipo: 'distribucion', estado: 'en_curso' }), '#2563eb');
  assert.equal(colorDePunto({ tipo: 'distribucion', resultado_entrega: 'parcial', estado: 'entregada' }), '#f59e0b');
});

test('un pin sin estado conserva el color de su tipo', async () => {
  const { colorDePunto } = await import('../../frontend/src/estados-mapa.js');
  assert.equal(colorDePunto({ tipo: 'distribucion' }), '#7c3aed');
  assert.equal(colorDePunto({ tipo: 'cliente' }), '#ff6500');
});
