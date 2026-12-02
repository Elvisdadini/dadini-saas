const test = require('node:test');
const assert = require('node:assert/strict');
const tenant = require('../src/tenant');
const { permisosUsuario, tienePermiso } = require('../src/permisos');
const { requirePermiso, protegerRespuesta } = require('../src/auth');

function ejecutar(middleware, user) {
  let estado = null;
  let siguiente = false;
  const res = {
    status: (codigo) => { estado = codigo; return res; },
    json: () => res,
  };
  middleware({ user }, res, () => { siguiente = true; });
  return { estado, siguiente };
}

test('un administrador solo recibe los módulos contratados por su empresa', () => {
  const db = {
    sucursales: [{ id: 1, modulos: ['operacion'] }],
    usuarios: [{ id: 1, rol: 'admin', sucursal_id: 1, permisos: [] }],
  };
  tenant.registrar(db);
  const guardados = db.usuarios[0];
  const permisos = permisosUsuario(guardados, db);
  const usuario = { ...guardados, permisos };
  assert.equal(permisos.includes('ventas.ver'), true);
  assert.equal(permisos.includes('contabilidad.ver'), false);
  assert.equal(tienePermiso(usuario, 'contabilidad.ver', db), false);
  assert.equal(tienePermiso(usuario, 'ventas.ver', db), true);
  tenant.registrar(null);
});

test('requirePermiso aplica el techo de módulos también al administrador', () => {
  const db = {
    sucursales: [{ id: 1, modulos: ['operacion'] }],
    usuarios: [{ id: 1, rol: 'admin', sucursal_id: 1, permisos: [] }],
  };
  tenant.registrar(db);
  const permisos = permisosUsuario(db.usuarios[0], db);
  const usuario = { ...db.usuarios[0], permisos };
  assert.equal(ejecutar(requirePermiso('ventas.ver'), usuario).siguiente, true);
  const denegado = ejecutar(requirePermiso('contabilidad.ver'), usuario);
  assert.equal(denegado.siguiente, false);
  assert.equal(denegado.estado, 403);
  tenant.registrar(null);
});

test('la API pública no puede evadir el filtro financiero', () => {
  let cuerpo = null;
  const res = { json: (valor) => { cuerpo = JSON.parse(JSON.stringify(valor)); } };
  protegerRespuesta({ user: { rol: 'api', permisos: [] } }, res);
  res.json({ total: 100, margen: 25, utilidad: 15, pedidos: 3 });
  assert.equal(cuerpo.total, 100);
  assert.equal(cuerpo.pedidos, 3);
  assert.equal(cuerpo.margen, undefined);
  assert.equal(cuerpo.utilidad, undefined);
});
