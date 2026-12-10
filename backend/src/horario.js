// Ventana de trabajo del vendedor y cierre del día para almacén.
//Todo se calcula en hora de Bolivia (America/La_Paz), no en UTC del servidor.
const { load } = require('./db');

const ZONA = 'America/La_PAZ';

function partes(fecha = new Date()) {
  const objeto = fecha instanceof Date ? fecha : new Date(fecha);
  const valores = new Intl.DateTimeFormat('es-BO', {
    timeZone: ZONA, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(objeto).reduce((acc, p) => ({ ...acc, [p.type]: p.value }), {});
  return {
    fecha: `${valores.year}-${valores.month}-${valores.day}`,
    hora: `${valores.hour}:${valores.minuto || valores.minute}`,
  };
}

function fechaBolivia(fecha) { return partes(fecha).fecha; }
function horaBolivia() { return partes().hora; }

function configuracionVentas() {
  const db = load();
  if (!db.configuracion.ventas) db.configuracion.ventas = {};
  const cfg = db.configuracion.ventas;
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(cfg.hora_cierre_ventas || '')) cfg.hora_cierre_ventas = '17:00';
  return { cfg, db };
}

function configuracionHorarios(sucursalId = null) {
  const { db } = configuracionVentas();
  if (sucursalId) {
    const sucursal = (db.sucursales || []).find((s) => Number(s.id) === Number(sucursalId));
    if (sucursal?.horarios && typeof sucursal.horarios === 'object') return sucursal.horarios;
  }
  if (!db.configuracion.horarios) {
    db.configuracion.horarios = {
      dias_laborables: [1, 2, 3, 4, 5, 6],
      hora_apertura: '08:00', hora_cierre: '18:00',
      tienda_virtual: true, app_activa: true, meses: {},
    };
  }
  return db.configuracion.horarios;
}

function diaSemanaBolivia(fecha) {
  return new Date(`${String(fecha).slice(0, 10)}T12:00:00-04:00`).getDay();
}

function horarioDelMes(fecha, sucursalId = null) {
  const cfg = configuracionHorarios(sucursalId);
  const mes = String(fecha).slice(0, 7);
  return { ...cfg, ...(cfg.meses?.[mes] || {}) };
}

function proximoDiaLaboral(fecha = fechaBolivia(), sucursalId = null) {
  let dia = new Date(`${String(fecha).slice(0, 10)}T12:00:00-04:00`);
  const permitidos = new Set(horarioDelMes(fecha, sucursalId).dias_laborables || [1, 2, 3, 4, 5, 6]);
  for (let i = 0; i < 15; i += 1) {
    dia = new Date(dia.getTime() + 86400000);
    if (permitidos.has(dia.getDay())) return dia.toISOString().slice(0, 10);
  }
  return null;
}

function estadoVentas(sucursalId = null) {
  const { cfg } = configuracionVentas();
  const horarios = horarioDelMes(fechaBolivia(), sucursalId);
  const fecha = fechaBolivia();
  const hora = horaBolivia();
  const cerrado = cfg.fecha_cierre === fecha;
  const diaHabil = (horarios.dias_laborables || [1, 2, 3, 4, 5, 6]).includes(diaSemanaBolivia(fecha));
  const enHorario = hora >= (horarios.hora_apertura || '00:00') && hora <= (horarios.hora_cierre || '23:59');
  return {
    fecha, hora, hora_limite: horarios.hora_cierre || cfg.hora_cierre_ventas,
    apertura: horarios.hora_apertura, cerrado, dia_habil: diaHabil, en_horario: enHorario,
    permitido: !cerrado && diaHabil && enHorario,
    proximo_dia_laboral: proximoDiaLaboral(fecha, sucursalId),
    motivo: cerrado
      ? `El día ${fecha} ya fue cerrado por almacén. Los pedidos se preparan para el día siguiente.`
      : !diaHabil
        ? `Hoy no es día laboral. Puedes registrar pedidos en la tienda virtual para el ${proximoDiaLaboral(fecha, sucursalId)}.`
        : `Fuera del horario de atención (${horarios.hora_apertura}–${horarios.hora_cierre}). La tienda virtual sigue abierta.`,
  };
}

const VENDEDORES = ['ventas', 'preventista', 'vendedor_camion'];

function requireHorarioVentas(req, res, next) {
  if (!VENDEDORES.includes(req.user?.rol)) return next();
  const estado = estadoVentas(req.user?.sucursal_id || null);
  if (estado.permitido) return next();
  return res.status(403).json({ error: estado.motivo, horario: estado });
}

function esPedidoDeHoy(pedido) {
  return Boolean(pedido?.created_at) && fechaBolivia(pedido.created_at) === fechaBolivia();
}

// Cierre de preventas por vendedor: si no se entregan IDs se cierra a todos.
// Los vendedores no incluidos pueden seguir tomando pedidos.
function cerrarPreventas(db, sucursalId = 1, vendedorIds = null) {
  if (!db.configuracion.ventas) db.configuracion.ventas = {};
  const cfg = db.configuracion.ventas;
  if (!cfg.cierre_preventas || typeof cfg.cierre_preventas !== 'object' || cfg.cierre_preventas.fecha) {
    cfg.cierre_preventas = {};
  }
  const propio = {
    sucursal_id: Number(sucursalId || 1),
    fecha: fechaBolivia(),
    todos: vendedorIds === null,
    vendedor_ids: Array.isArray(vendedorIds) ? vendedorIds.map(Number) : [],
    cerrado_en: new Date().toISOString(),
  };
  cfg.cierre_preventas[String(propio.sucursal_id)] = propio;
  return propio;
}

function vendedorCerrado(db, vendedorId, sucursalId = 1) {
  const cierre = db.configuracion?.ventas?.cierre_preventas?.[String(sucursalId || 1)];
  if (!cierre || cierre.fecha !== fechaBolivia()) return false;
  return cierre.todos || (cierre.vendedor_ids || []).includes(Number(vendedorId));
}

function cerrarDia(req) {
  const { cfg, db } = configuracionVentas();
  cfg.fecha_cierre = fechaBolivia();
  cfg.cerrado_en = new Date().toISOString();
  cfg.cerrado_por = req.user?.id || null;
  return db;
}

function abrirDia(req) {
  const { cfg, db } = configuracionVentas();
  cfg.fecha_cierre = null;
  cfg.cerrado_en = null;
  cfg.cerrado_por = null;
  return db;
}

module.exports = {
  ZONA, partes, fechaBolivia, horaBolivia, configuracionVentas, configuracionHorarios,
  horarioDelMes, proximoDiaLaboral, estadoVentas, cerrarPreventas, vendedorCerrado,
  requireHorarioVentas, esPedidoDeHoy, cerrarDia, abrirDia, VENDEDORES,
};
