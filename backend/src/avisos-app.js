// Avisos interactivos internos: cada aviso lleva una ruta donde se resuelve.
const { nextId } = require('./utils');

const EQUIPO = ['admin', 'dueno', 'supervisor', 'ventas', 'preventista', 'vendedor_camion', 'almacen', 'distribucion', 'cobranzas'];

function avisar(db, opciones = {}) {
  const { titulo, detalle = '', tipo = 'sistema', ruta = '/dashboard', usuario_id = null, sucursal_id = 1, extra = null } = opciones;
  if (!Array.isArray(db.notificaciones)) db.notificaciones = [];
  const nota = {
    id: nextId(db.notificaciones), tipo, titulo, detalle, ruta,
    leida: false, fecha: new Date().toISOString(), usuario_id, sucursal_id,
    ...(extra && typeof extra === 'object' ? extra : {}),
  };
  db.notificaciones.unshift(nota);
  return nota;
}

// Aviso a todo el equipo de una empresa (dueño incluido cuando aplica).
function avisarEquipo(db, sucursalId, titulo, detalle, ruta, roles = EQUIPO) {
  const usuarios = (db.usuarios || []).filter((u) => u.activo
    && Number(u.sucursal_id || 1) === Number(sucursalId || 1) && roles.includes(u.rol));
  usuarios.forEach((u) => avisar(db, {
    titulo, detalle, ruta, usuario_id: u.id, sucursal_id: sucursalId || 1,
  }));
  return usuarios.length;
}

function avisarDuenos(db, titulo, detalle, ruta) {
  const duenos = (db.usuarios || []).filter((u) => u.activo && u.rol === 'dueno');
  duenos.forEach((u) => avisar(db, { titulo, detalle, ruta, usuario_id: u.id, sucursal_id: u.sucursal_id || 1 }));
  return duenos.length;
}

module.exports = { avisar, avisarEquipo, avisarDuenos, EQUIPO };
