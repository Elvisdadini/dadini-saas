// Datos públicos de empresas para la tienda virtual. El PIN solo abre la
// pantalla de login; el acceso real sigue exigiendo usuario y contraseña.
const express = require('express');
const jwt = require('jsonwebtoken');
const { load } = require('../db');
const config = require('../config');

const router = express.Router();

router.get('/', (req, res) => {
  const db = load();
  const sucursales = (db.sucursales || [])
    .filter((s) => s.activa !== false)
    .map((s) => ({
      id: s.id, nombre: s.nombre || s.empresa || 'DADINI',
      empresa: s.empresa || '', codigo: s.codigo || '', ciudad: s.ciudad || '',
      slug: s.slug || `empresa-${s.id}`,
      logo_url: s.tienda?.logo_url || null,
      colores: {
        primario: s.tienda?.color_primario || '#061c33',
        secundario: s.tienda?.color_secundario || '#0d3b66',
        acento: s.tienda?.color_acento || '#ff6500',
        fondo: s.tienda?.color_fondo || '#f4f7fb',
      },
      modulos: s.modulos || [],
    }));
  res.json({ empresas: sucursales });
});

router.post('/verificar-pin', (req, res) => {
  const db = load();
  const id = Number(req.body?.sucursal_id);
  const sucursal = (db.sucursales || []).find((s) => Number(s.id) === id && s.activa !== false);
  if (!sucursal) return res.status(404).json({ error: 'Empresa no encontrada.' });
  const pin = String(req.body?.pin || '').trim();
  if (pin !== String(sucursal.pin || '1234')) {
    return res.status(401).json({ error: 'PIN incorrecto. Solicítalo a tu administrador.' });
  }
  const acceso = jwt.sign({ sucursal_id: id, proposito: 'acceso_corporativo' }, config.jwtSecret, { expiresIn: '15m' });
  return res.json({
    ok: true, acceso, sucursal: { id, nombre: sucursal.nombre, empresa: sucursal.empresa },
  });
});

module.exports = router;
