const test = require('node:test');
const assert = require('node:assert/strict');
const { cerrarPreventas, vendedorCerrado, fechaBolivia } = require('../src/horario');
const { avisar, avisarEquipo, avisarDuenos } = require('../src/avisos-app');

function base() {
  return {
    configuracion: {},
    notificaciones: [],
    usuarios: [
      { id: 1, nombre: 'Almacén', rol: 'almacen', sucursal_id: 1, activo: true },
      { id: 2, nombre: 'Vendedora', rol: 'preventista', sucursal_id: 1, activo: true },
      { id: 3, nombre: 'Otra empresa', rol: 'preventista', sucursal_id: 2, activo: true },
      { id: 4, nombre: 'Dueño', rol: 'dueno', sucursal_id: 1, activo: true },
    ],
  };
}

test('cerrar preventas por vendedor deja a los demás vendedores activos', () => {
  const db = base();
  cerrarPreventas(db, 1, [2]);
  assert.equal(vendedorCerrado(db, 2, 1), true);
  assert.equal(vendedorCerrado(db, 3, 1), false);
  assert.equal(vendedorCerrado(db, 2, 2), false);
  assert.equal(db.configuracion.ventas.cierre_preventas['1'].todos, false);
});

test('cerrar preventas sin vendedores cierra a todos', () => {
  const db = base();
  cerrarPreventas(db, 1, null);
  assert.equal(vendedorCerrado(db, 2, 1), true);
  assert.equal(vendedorCerrado(db, 3, 1), true);
  assert.equal(vendedorCerrado(db, 2, 2), false);
  assert.equal(db.configuracion.ventas.cierre_preventas['1'].todos, true);
});

test('el cierre de preventas expira al cambiar de día', () => {
  const db = base();
  cerrarPreventas(db, 1, [2]);
  db.configuracion.ventas.cierre_preventas['1'].fecha = '2000-01-01';
  assert.equal(vendedorCerrado(db, 2, 1), false);
  assert.equal(fechaBolivia(), fechaBolivia());
});

test('los avisos internos llegan solo al equipo de la empresa', () => {
  const db = base();
  const n = avisarEquipo(db, 1, 'Preventas cerradas', 'Revisa tus pedidos', '/distribucion/programados');
  assert.equal(n, 3);
  assert.ok(db.notificaciones.every((x) => Number(x.sucursal_id) === 1));
  assert.ok(db.notificaciones.every((x) => x.ruta === '/distribucion/programados'));
  assert.ok(db.notificaciones.every((x) => x.leida === false));
  assert.equal(avisarDuenos(db, 'Promoción pendiente', 'Autorízala', '/inventario/promociones'), 1);
});

test('la notificación interna guarda el detalle propio de cada vendedor', () => {
  const db = base();
  const nota = avisar(db, {
    titulo: 'Tus pedidos los lleva Juan',
    detalle: '10 pedidos · 8 clientes · Total Bs 2500.00',
    ruta: '/rutas/8',
    usuario_id: 2,
    sucursal_id: 1,
    tipo: 'ruta',
    extra: { pedidos: 10, clientes: 8, monto: 2500, distribuidor_nombre: 'Juan Perez' },
  });
  assert.equal(nota.usuario_id, 2);
  assert.equal(nota.sucursal_id, 1);
  assert.equal(nota.pedidos, 10);
  assert.equal(nota.clientes, 8);
  assert.equal(nota.monto, 2500);
  assert.equal(nota.distribuidor_nombre, 'Juan Perez');
});
