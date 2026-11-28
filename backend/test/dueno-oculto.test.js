const test = require('node:test');
const assert = require('node:assert/strict');
const usuarios = require('../src/routes/usuarios');

test('el dueño se oculta del listado para cualquier otro rol', () => {
  const lista = [
    { id: 7, nombre: 'Elvis01', rol: 'dueno' },
    { id: 1, nombre: 'Valeria', rol: 'admin' },
    { id: 2, nombre: 'Karen', rol: 'preventista' },
  ];
  assert.deepEqual(usuarios.sinDueno({ user: { rol: 'admin' } }, lista).map((u) => u.id), [1, 2]);
  assert.deepEqual(usuarios.sinDueno({ user: { rol: 'dueno' } }, lista).map((u) => u.id), [7, 1, 2]);
});

test('solo el dueño puede crear o asignar el rol de dueño', () => {
  assert.equal(usuarios.esDueno({ user: { rol: 'dueno' } }), true);
  for (const rol of ['admin', 'supervisor', 'preventista', 'cobranzas', 'contador']) {
    assert.equal(usuarios.esDueno({ user: { rol } }), false);
  }
});
