const test = require('node:test');
const assert = require('node:assert/strict');
const landing = require('../src/routes/landing');

test('la landing publica solo planes y promociones activos', () => {
  const db = {
    configuracion: {
      planes: [
        { id: 1, nombre: 'Activo', precio: 100, activo: true, caracteristicas: 'Ventas, Clientes' },
        { id: 2, nombre: 'Oculto', precio: 200, activo: false, caracteristicas: [] },
      ],
      descuentos_globales: [
        { id: 1, nombre: 'Promo', porcentaje: 15, activo: true },
        { id: 2, nombre: 'Vieja', porcentaje: 30, activo: false },
      ],
    },
  };
  const datos = landing.publicar(db);
  assert.equal(datos.planes.length, 1);
  assert.equal(datos.planes[0].nombre, 'Activo');
  assert.deepEqual(datos.planes[0].caracteristicas, ['Ventas', 'Clientes']);
  assert.equal(datos.promociones.length, 1);
  assert.equal(datos.promociones[0].nombre, 'Promo');
});

test('el dueño puede cambiar título, CTA y banners de la landing', () => {
  const db = {
    configuracion: {
      landing: {
        titulo: 'Nuevo título', cta_texto: 'Escríbenos',
        cta_url: 'https://wa.me/59177954683',
        banners: [{ titulo: 'A', url: '/landing/a.svg' }],
        actualizado_en: '2026-12-04T00:00:00.000Z',
      },
    },
  };
  const datos = landing.publicar(db);
  assert.equal(datos.marketing.titulo, 'Nuevo título');
  assert.equal(datos.marketing.cta_texto, 'Escríbenos');
  assert.equal(datos.marketing.banners.length, 1);
  assert.equal(datos.actualizado_en, '2026-12-04T00:00:00.000Z');
});

test('sin configuración se usan los valores por defecto', () => {
  const datos = landing.publicar({ configuracion: {} });
  assert.equal(datos.marketing.titulo, landing.DEFAULT.titulo);
  assert.equal(datos.marketing.banners.length, 3);
  assert.deepEqual(datos.planes, []);
});
