const path = require('path');
const store = require('./store');
const { buildSeed } = require('./seed');
const { asegurarEstructura } = require('./permisos');
const sync = require('./supabase-sync');
const { verificarVencimientos } = require('./qr-alertas');
const tenant = require('./tenant');

let db = null;
let colaGuardado = Promise.resolve();
let guardando = false;
let ultimoErrorGuardado = null;

async function init() {
  const jsonDir = process.env.DADINI_DATA_DIR || path.join(__dirname, '..', 'data');
  await store.init({ jsonDir });
  db = await store.leer();
  if (!db) {
    db = buildSeed();
    await store.guardar(db);
    console.log(`[db] Base inicializada en ${store.base()}`);
  } else {
    // Antes: version distinta => reemplazo total por el seed. Ahora: migración
    // aditiva, los datos operativos se conservan siempre.
    const mig = require('./migraciones');
    if (mig.migrar(db)) console.log(`[db] Base migrada a la versión ${mig.VERSION_ACTUAL}`);
  }
  const sucursalesMigradas = tenant.asegurar(db);
  tenant.registrar(db);
  // Si el contenedor se recreó (nuevo deploy de Render), recuperamos la última
  // instantánea de Supabase antes de dejar operar la app.
  let restaurado = false;
  if (process.env.DADINI_RESTORE !== 'false') {
    try {
      const resultado = await sync.restaurar(db);
      if (resultado.ok && resultado.restaurado) {
        restaurado = true;
        console.log(`[db] Base restaurada desde Supabase (${resultado.actualizado_en})`);
      } else if (!resultado.ok && resultado.error) {
        console.warn('[db] Restauración desde Supabase omitida:', resultado.error);
      }
    } catch (error) {
      console.warn('[db] No se pudo restaurar desde Supabase:', error.message);
    }
  }

  // Avisos de QRs por vencer o vencidos (2 semanas antes).
  const notificacionesAntes = (db.notificaciones || []).length;
  verificarVencimientos(db);

  // Migración suave: agrega rutas/zonas/tipos y los permisos de usuarios
  // existentes sin borrar ningún dato operativo.
  require('./auditoria-chain').asegurar(db);
  if (asegurarEstructura(db) || sucursalesMigradas || restaurado || (db.notificaciones || []).length !== notificacionesAntes) await store.guardar(db);
  return db;
}

function load() {
  if (!db) throw new Error('La base de datos aún no se ha inicializado.');
  const contexto = tenant.actual();
  if (!contexto?.sucursal_id) return db;
  if (!contexto.vista) contexto.vista = tenant.vistaDe(db, contexto.sucursal_id);
  return contexto.vista;
}

function integrarContexto() {
  const contexto = tenant.actual();
  if (contexto?.sucursal_id && contexto.vista) tenant.integrar(contexto.vista, contexto.sucursal_id);
}

// Las rutas mutan el objeto en memoria y llaman a save() de forma síncrona.
// El guardado real se encola para respetar el orden y no bloquear la respuesta.
function save() {
  if (!db) return null;
  integrarContexto();
  // Marca de "cambio local" para que el restoredor sepa si hay escrituras
  // más recientes que la última instantánea de Supabase.
  db.sincronizacion = {
    ...(db.sincronizacion || {}),
    ultimo_cambio_local: new Date().toISOString(),
  };
  // Coalescing: 20 mutaciones en la misma ventana producen UNA escritura,
  // no 20 reescrituras completas de la base.
  if (guardando) return db;
  guardando = true;
  colaGuardado = colaGuardado
    .then(() => new Promise((resolver) => setTimeout(resolver, 400)))
    .then(() => { guardando = false; ultimoErrorGuardado = null; return store.guardar(db); })
    .catch((error) => {
      guardando = false;
      ultimoErrorGuardado = error;
      console.error('[db] Error al guardar:', error.message);
    });
  colaGuardado.catch(() => {});
  return db;
}

async function reset() {
  db = buildSeed();
  require('./store').reiniciarHuella();
  tenant.asegurar(db);
  tenant.registrar(db);
  await store.guardar(db);
  return db;
}

async function flush() {
  await colaGuardado;
}

// Guarda de forma inmediata y propaga el error (save() solo lo loguea).
// Lo usa el botón "Sincronizar" para poder mostrar errores exactos al usuario.
async function guardarAhora() {
  await colaGuardado;
  if (!db) throw new Error('La base de datos aún no se ha inicializado.');
  integrarContexto();
  try {
    await store.guardar(db);
    ultimoErrorGuardado = null;
  } catch (error) {
    ultimoErrorGuardado = error;
    throw error;
  }
  return { base: store.base(), bytes: JSON.stringify(db).length };
}

function estadoGuardado() {
  return { base: store.base(), motor: store.modo, ultimo_error: ultimoErrorGuardado?.message || null };
}

module.exports = {
  init, load, save, reset, flush, guardarAhora, estadoGuardado,
  base: store.base,
  motor: store.modo,
  cerrarStore: store.cerrar,
  DB_FILE: store.base,
  DATA_DIR: process.env.DADINI_DATA_DIR || path.join(__dirname, '..', 'data'),
};
