// Migraciones versionadas: antes, cualquier diferencia de `version` hacía que
// db.init() reemplazara TODA la base por el seed (pérdida de datos operativos).
// Ahora cada versión aplica solo cambios aditivos y conserva pedidos/clientes.

const VERSION_ACTUAL = 21;

const MIGRACIONES = {
  // v20: campos introducidos por el_control de módulos contratados y la cola
  // de sincronización. No borra ni reescribe registros existentes.
  // v21: PIN de acceso corporativo para las sucursales ya creadas.
  21: (db) => {
    let cambio = false;
    (db.sucursales || []).forEach((s) => {
      if (!s.pin || !/^\d{4,8}$/.test(String(s.pin))) { s.pin = '1234'; cambio = true; }
    });
    return cambio;
  },
  20: (db) => {
    let cambio = false;
    if (!db.configuracion || typeof db.configuracion !== 'object') {
      db.configuracion = {};
      cambio = true;
    }
    if (db.configuracion.apk_desactivada === undefined) {
      db.configuracion.apk_desactivada = false;
      cambio = true;
    }
    if (!db.sincronizacion || typeof db.sincronizacion !== 'object') {
      db.sincronizacion = {};
      cambio = true;
    }
    (db.usuarios || []).forEach((u) => {
      if (u.permisos && !Array.isArray(u.permisos)) { u.permisos = []; cambio = true; }
    });
    return cambio;
  },
};

function migrar(db) {
  if (!db || typeof db !== 'object') return false;
  const actual = Number(db.version) || 0;
  if (actual === VERSION_ACTUAL) return false;
  if (actual > VERSION_ACTUAL) return false; // base de una versión posterior: no degradar
  let cambio = false;
  for (let destino = actual + 1; destino <= VERSION_ACTUAL; destino += 1) {
    const fn = MIGRACIONES[destino];
    if (fn && fn(db)) cambio = true;
  }
  db.version = VERSION_ACTUAL;
  return cambio || actual !== VERSION_ACTUAL;
}

module.exports = { VERSION_ACTUAL, migrar };
