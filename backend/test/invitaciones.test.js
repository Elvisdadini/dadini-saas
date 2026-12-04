const test = require('node:test');
const assert = require('node:assert/strict');
const { textoInvitacion, urlWhatsApp, urlCorreo } = require('../src/invitaciones');

test('la invitación incluye credenciales y acceso', () => {
  const texto = textoInvitacion({
    nombre: 'Ana', usuario: 'ana.admin', password: 'Dadini-abc123',
    email: 'ana@empresa.bo', telefono: '71234567', empresa: 'Empresa PRUEBA', url: 'https://dadini-saas.onrender.com',
  });
  assert.match(texto, /ana\.admin/);
  assert.match(texto, /Dadini-abc123/);
  assert.match(texto, /Empresa PRUEBA/);
  assert.match(texto, /https:\/\/dadini-saas\.onrender\.com/);
});

test('los enlaces de entrega se generan solo con datos válidos', () => {
  assert.match(urlWhatsApp('712 345 67', 'hola'), /^https:\/\/wa\.me\/71234567\?text=/);
  assert.equal(urlWhatsApp('', 'hola'), null);
  assert.match(urlCorreo('ana@empresa.bo', 'hola'), /^mailto:ana%40empresa\.bo/);
  assert.equal(urlCorreo('', 'hola'), null);
});
