// Datos públicos de la landing. NO requiere sesión: solo expone planes y
// promociones activos, más el texto/banners que configura el dueño.
const express = require('express');
const { load } = require('../db');

const DEFAULT = {
  titulo: 'Todo tu negocio, en un solo lugar.',
  subtitulo: 'Ventas, rutas, entregas, cobranzas, inventario y contabilidad conectados en tiempo real. Web y app móvil con la misma información y permisos por rol.',
  cta_texto: 'Empezar 15 días gratis',
  cta_url: 'https://wa.me/59177954683?text=Quiero%20la%20prueba%20gratuita%20de%20DADINI%20SaaS',
  video_url: '/landing/demo.webm',
  banners: [
    { titulo: 'Ventas', url: '/landing/banner-ventas.svg' },
    { titulo: 'Distribución', url: '/landing/banner-distribucion.svg' },
    { titulo: 'Reportes', url: '/landing/banner-reportes.svg' },
  ],
};

const router = express.Router();

function publicar(db) {
  const cfg = (db && db.configuracion) || {};
  const marketing = { ...DEFAULT, ...(cfg.landing || {}) };
  if (!Array.isArray(marketing.banners) || !marketing.banners.length) marketing.banners = DEFAULT.banners;
  const planes = (cfg.planes || [])
    .filter((p) => p.activo !== false)
    .map((p) => ({
      ...p,
      caracteristicas: Array.isArray(p.caracteristicas)
        ? p.caracteristicas
        : String(p.caracteristicas || '').split(',').map((x) => x.trim()).filter(Boolean),
    }));
  const promociones = (cfg.descuentos_globales || []).filter((d) => d.activo !== false);
  return { marketing, planes, promociones, actualizado_en: cfg.landing?.actualizado_en || null };
}

router.get('/', (req, res) => res.json(publicar(load())));

module.exports = router;
module.exports.DEFAULT = DEFAULT;
module.exports.publicar = publicar;
