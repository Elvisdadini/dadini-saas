// Migraciones versionadas: antes, cualquier diferencia de `version` hacía que
// db.init() reemplazara TODA la base por el seed (pérdida de datos operativos).
// Ahora cada versión aplica solo cambios aditivos y conserva pedidos/clientes.

const VERSION_ACTUAL = 26;

const MIGRACIONES = {
  // v26: refuerza el aislamiento. El cierre de preventas pasa a guardarse por
  // empresa y se corrige cualquier vendedor VT asignado de otra empresa.
  26: (db) => {
    let cambio = false;
    const cfg = db.configuracion?.ventas;
    if (cfg?.cierre_preventas && cfg.cierre_preventas.fecha) {
      const viejo = cfg.cierre_preventas;
      const sucursal = Number(viejo.sucursal_id || 1);
      cfg.cierre_preventas = { [String(sucursal)]: { ...viejo, sucursal_id: sucursal } };
      cambio = true;
    }
    (db.pedidos || []).forEach((p) => {
      if (p.canal !== 'tienda_virtual' && p.origen !== 'tienda_virtual') return;
      if (!p.vendedor_id) return;
      const sucursalId = Number(p.sucursal_id || 1);
      const actual = (db.usuarios || []).find((u) => u.id === p.vendedor_id);
      if (actual && Number(actual.sucursal_id || 1) === sucursalId) return;
      const candidatos = (db.usuarios || [])
        .filter((u) => u.activo !== false && ['ventas', 'preventista', 'vendedor_camion'].includes(u.rol)
          && Number(u.sucursal_id || 1) === sucursalId)
        .sort((a, b) => a.id - b.id);
      const elegido = candidatos.find((u) => u.repartidor_id) || candidatos[0];
      if (!elegido) return;
      const anterior = p.vendedor_id;
      p.vendedor_id = elegido.id;
      p.usuario_id = elegido.id;
      cambio = true;
      const cliente = (db.clientes || []).find((c) => c.id === p.cliente_id
        && Number(c.sucursal_id || 1) === sucursalId);
      if (cliente && Number(cliente.vendedor_id || 0) === Number(anterior)) {
        cliente.vendedor_id = elegido.id;
        if (!cliente.distribuidor_id && elegido.repartidor_id) cliente.distribuidor_id = elegido.repartidor_id;
      }
    });
    return cambio;
  },
  // v25: los pedidos de la tienda virtual deben aparecer en la preparación de
  // carga con vendedor asignado y con el detalle "Venta VT".
  25: (db) => {
    let cambio = false;
    (db.pedidos || []).forEach((p, indice) => {
      if (p.canal !== 'tienda_virtual' && p.origen !== 'tienda_virtual') return;
      const sucursalId = Number(p.sucursal_id || 1);
      const vendedores = (db.usuarios || [])
        .filter((u) => u.activo !== false && ['ventas', 'preventista', 'vendedor_camion'].includes(u.rol)
          && Number(u.sucursal_id || 1) === sucursalId)
        .sort((a, b) => a.id - b.id);
      if (p.detalle_venta !== 'Venta VT') { p.detalle_venta = 'Venta VT'; cambio = true; }
      if (p.vendedor_id) return;
      const cliente = (db.clientes || []).find((c) => c.id === p.cliente_id
        && Number(c.sucursal_id || 1) === sucursalId);
      const propio = cliente?.vendedor_id ? vendedores.find((u) => u.id === cliente.vendedor_id) : null;
      const elegido = propio || vendedores.find((u) => u.repartidor_id)
        || vendedores[indice % Math.max(1, vendedores.length)];
      if (!elegido) return;
      p.vendedor_id = elegido.id;
      p.usuario_id = elegido.id;
      cambio = true;
      if (cliente && !cliente.vendedor_id) {
        cliente.vendedor_id = elegido.id;
        cliente.ruta_venta = cliente.ruta_venta || elegido.ruta_venta || null;
        cliente.zona = cliente.zona || elegido.zona_venta || '';
        if (!cliente.distribuidor_id && elegido.repartidor_id) cliente.distribuidor_id = elegido.repartidor_id;
        cambio = true;
      }
    });
    return cambio;
  },
  // v20: campos introducidos por el_control de módulos contratados y la cola
  // de sincronización. No borra ni reescribe registros existentes.
  // v24: distingue promociones del sistema (dueño) de las solicitadas por admin.
  24: (db) => {
    let cambio = false;
    (db.promociones || []).forEach((p) => {
      if (!p.estado_autorizacion) { p.estado_autorizacion = 'aprobada'; cambio = true; }
    });
    return cambio;
  },
  // v23: las promociones vigentes pasan a mostrarse en la tienda virtual.
  23: (db) => {
    let cambio = false;
    (db.promociones || []).forEach((p) => {
      if (p.mostrar_tienda === undefined && p.activa !== false) { p.mostrar_tienda = true; cambio = true; }
    });
    return cambio;
  },
  // v22: tienda virtual por empresa con URL propia y branding aislado.
  22: (db) => {
    let cambio = false;
    const usados = new Set((db.sucursales || []).map((s) => String(s.slug || '').toLowerCase()).filter(Boolean));
    (db.sucursales || []).forEach((s) => {
      if (!s.slug) {
        const nombre = String(s.empresa || s.nombre || 'tienda').toLowerCase()
          .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
          .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
        const nombreCompleto = `${s.empresa || ''} ${s.nombre || ''}`.toLowerCase();
        const fijos = { inpasa: 'inpasa', victoria: 'victoria', dadini: 'dadinis' };
        const slugFijo = Object.entries(fijos).find(([clave]) => nombreCompleto.includes(clave))?.[1];
        let base = slugFijo || nombre || `empresa-${s.id}`;
        let slug = base;
        let i = 2;
        while (usados.has(slug)) { slug = `${base}-${i}`; i += 1; }
        usados.add(slug);
        s.slug = slug;
        cambio = true;
      }
      if (!s.tienda) {
        const nombre = String(s.empresa || s.nombre || '').toLowerCase();
        const paletas = {
          inpasa: { primario: '#0b3d91', secundario: '#d32f2f', acento: '#ff6500', fondo: '#ffffff' },
          victoria: { primario: '#6f4e37', secundario: '#ff8c00', acento: '#6b7280', fondo: '#f8f5f0' },
        };
        const p = Object.entries(paletas).find(([clave]) => nombre.includes(clave))?.[1]
          || { primario: '#061c33', secundario: '#0d3b66', acento: '#ff6500', fondo: '#f4f7fb' };
        s.tienda = {
          color_primario: p.primario, color_secundario: p.secundario,
          color_acento: p.acento, color_fondo: p.fondo,
          logo_url: null, qr_url: null, titulo: s.nombre || s.empresa || 'Tienda virtual',
        };
        cambio = true;
      }
    });
    return cambio;
  },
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
  // Idempotente: aunque la versión ya esté al día, completamos los campos
  // nuevos que pudieron quedar vacíos en bases migradas anteriormente.
  if (actual === VERSION_ACTUAL) return MIGRACIONES[VERSION_ACTUAL]?.(db) || false;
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
