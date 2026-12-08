const test = require('node:test');
const assert = require('node:assert/strict');
const { calcular } = require('../src/ranking');

function base() {
  return {
    sucursales: [{ id: 1, nombre: 'Casa Matriz' }],
    usuarios: [{ id: 2, nombre: 'Ana', rol: 'ventas', sucursal_id: 1 }],
    repartidores: [{ id: 3, nombre: 'Luis', sucursal_id: 1 }],
    clientes: [
      { id: 10, nombre: 'Cliente A', sucursal_id: 1, zona: 'Centro' },
      { id: 11, nombre: 'Cliente B', sucursal_id: 1, zona: 'Centro' },
    ],
    productos: [{ id: 20, nombre: 'Producto X', precio: 10, activo: true, sucursal_id: 1 }],
    pedidos: [
      { id: 100, cliente_id: 10, vendedor_id: 2, repartidor_asignado_id: 3, total: 500, saldo: 0, forma_pago: 'efectivo', estado: 'entregado', created_at: '2026-12-01T10:00:00Z', sucursal_id: 1, items: [{ producto_id: 20, nombre: 'Producto X', cantidad: 50, subtotal: 500 }] },
      { id: 101, cliente_id: 11, vendedor_id: 2, total: 30, saldo: 30, forma_pago: 'credito', estado: 'pendiente', created_at: '2026-12-02T10:00:00Z', fecha_vencimiento: '2026-11-01', sucursal_id: 1, items: [{ producto_id: 20, nombre: 'Producto X', cantidad: 3, subtotal: 30 }] },
    ],
    pagos: [], visitas: [{ id: 1, tipo: 'distribucion', pedido_id: 100, sucursal_id: 1 }],
    configuracion: {},
  };
}

const req = { user: { id: 1, rol: 'dueno', sucursal_id: 1 } };

test('el ranking agrupa vendedores, distribuidores y productos', () => {
  const r = calcular(base(), req, { desde: '2026-11-01', hasta: '2026-12-31' });
  assert.equal(r.vendedores[0].nombre, 'Ana');
  assert.equal(r.vendedores[0].pedidos, 2);
  assert.equal(r.distribuidores[0].nombre, 'Luis');
  assert.equal(r.productos[0].unidades, 53);
});

test('la clase A se asigna por compra, contado y entregas; la C por mora', () => {
  const r = calcular(base(), req, { desde: '2026-11-01', hasta: '2026-12-31' });
  const a = r.clientes.find((c) => c.cliente_id === 10);
  const c = r.clientes.find((c) => c.cliente_id === 11);
  assert.equal(a.clase, 'A');
  assert.ok(a.entregas >= 1);
  assert.equal(c.clase, 'C');
  assert.equal(c.puntualidad, 0);
});

test('el filtro con/sin factura y clase se aplica', () => {
  const db = base();
  db.pedidos[0].factura = { numero: 'F-1' };
  const con = calcular(db, req, { desde: '2026-11-01', hasta: '2026-12-31', factura: 'con' });
  assert.equal(con.vendedores[0].pedidos, 1);
  const soloA = calcular(db, req, { desde: '2026-11-01', hasta: '2026-12-31', clase: 'C' });
  assert.ok(soloA.clientes.every((c) => c.clase === 'C'));
});
