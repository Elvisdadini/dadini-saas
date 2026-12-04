const test = require('node:test');
const assert = require('node:assert/strict');
const { migrarDatos, filasImportables } = require('../src/routes/sucursales');

function base() {
  return {
    sucursales: [{ id: 1, nombre: 'Origen' }, { id: 2, nombre: 'Destino' }],
    zonas: [{ id: 1, sucursal_id: 1, nombre: 'Centro', geocerca_activa: true }],
    rutas_venta: [{ id: 1, sucursal_id: 1, codigo: 'R1', zona_id: 1 }],
    cliente_categorias: [{ id: 1, sucursal_id: 1, nombre: 'Mayorista', precios: [{ producto_id: 5, precio: 10 }] }],
    clientes: [{ id: 1, sucursal_id: 1, nombre: 'Cliente A', zona_id: 1, ruta_venta_id: 1, categoria_cliente_id: 1 }],
    productos: [{ id: 5, sucursal_id: 1, nombre: 'Producto A', imagen_url: '/img/a.jpg' }],
  };
}

test('migra solo lo seleccionado con IDs nuevos y sin tocar el origen', () => {
  const db = base();
  const resultado = migrarDatos(db, 1, 2, ['clientes', 'zonas', 'rutas_venta']);
  assert.equal(resultado.clientes, 1);
  assert.equal(db.clientes.length, 2);
  const copia = db.clientes.find((c) => c.sucursal_id === 2);
  assert.notEqual(copia.id, 1);
  assert.equal(copia.nombre, 'Cliente A');
  assert.equal(db.clientes.find((c) => c.id === 1).sucursal_id, 1);
  // Las referencias se reescriben a los IDs recién creados en el destino.
  const zonaCopia = db.zonas.find((z) => z.sucursal_id === 2);
  const rutaCopia = db.rutas_venta.find((r) => r.sucursal_id === 2);
  assert.equal(copia.zona_id, zonaCopia.id);
  assert.equal(copia.ruta_venta_id, rutaCopia.id);
  assert.equal(rutaCopia.zona_id, zonaCopia.id);
});

test('los atajos incluyen sus dependencias automáticamente', () => {
  const db = base();
  const resultado = migrarDatos(db, 1, 2, ['listas_precios', 'productos_imagenes']);
  assert.equal(resultado.cliente_categorias, 1);
  assert.equal(resultado.productos, 1);
  const categoria = db.cliente_categorias.find((c) => c.sucursal_id === 2);
  assert.notEqual(categoria.id, 1);
  assert.equal(categoria.precios[0].producto_id, db.productos.find((p) => p.sucursal_id === 2).id);
  assert.equal(filasImportables(db, 'productos_imagenes', 2).length, 1);
});

test('no migra nada de otra sucursal cuando no hay filas', () => {
  const db = base();
  const resultado = migrarDatos(db, 2, 1, ['clientes', 'zonas']);
  assert.equal(resultado.clientes, 0);
  assert.equal(db.clientes.length, 1);
});
