const test = require('node:test');
const assert = require('node:assert/strict');

test('la firma visual distingue productos con el mismo color promedio', async () => {
  const { compararFirmas } = await import('../../frontend/src/imagen.js');
  const base = '0'.repeat(1024);
  const otro = '1'.repeat(512) + '0'.repeat(512);
  const a = { bits: base, lum: 120 };
  const b = { bits: otro, lum: 121 };
  const cmp = compararFirmas(a, b);
  assert.equal(cmp.coincide, false);
  assert.equal(cmp.hamming, 512);
});

test('una misma foto con ruido leve coincide', async () => {
  const { compararFirmas } = await import('../../frontend/src/imagen.js');
  const original = '0'.repeat(1024);
  const ruidosa = '0'.repeat(1016) + '1'.repeat(8);
  const cmp = compararFirmas({ bits: original, lum: 100 }, { bits: ruidosa, lum: 108 });
  assert.equal(cmp.hamming, 8);
  assert.equal(cmp.coincide, true);
});

test('un cambio de luminancia fuerte se rechaza', async () => {
  const { compararFirmas } = await import('../../frontend/src/imagen.js');
  const bits = '1'.repeat(1024);
  const cmp = compararFirmas({ bits, lum: 40 }, { bits, lum: 180 });
  assert.equal(cmp.hamming, 0);
  assert.equal(cmp.coincide, false);
});
