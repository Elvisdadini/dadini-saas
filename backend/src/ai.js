// Agente AI de DADINI SaaS. La llave de OpenAI vive SOLO en el backend.
// Las acciones que escriben se proponen y se ejecutan únicamente después de
// una confirmación explícita del usuario con permisos suficientes.
const config = require('./config');
const { load, save } = require('./db');
const { audit, round2, num } = require('./utils');
const { dashboard } = require('./services');
const { tienePermiso } = require('./permisos');
const { asignarCliente } = require('./asignacion');
const rag = require('./rag');
const kardex = require('./kardex');
const { nextCode } = require('./utils');
const { recalcularCliente } = require('./services');
const alcance = require('./alcance');

const MODEL = process.env.AI_MODEL || 'gpt-4o-mini';
const BASE_URL = (process.env.AI_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, '');
const API_KEY = process.env.OPENAI_API_KEY || '';
const MAX_TURNOS = 3;

function estaConfigurado() {
  return Boolean(API_KEY);
}

const HERRAMIENTAS = [
  {
    name: 'resumen_ventas',
    description: 'Ventas del período: total, pedidos, ticket promedio, margen y variación. periodo puede ser 7d, 30d o 90d.',
    parameters: {
      type: 'object',
      properties: { periodo: { type: 'string', enum: ['7d', '30d', '90d'], description: 'Período a consultar' } },
      required: [],
    },
    permiso: 'reportes.ver',
    escritura: false,
  },
  {
    name: 'cobranzas_vencidas',
    description: 'Cuentas vencidas: cantidad, monto total y los clientes con mayor saldo.',
    parameters: { type: 'object', properties: { limite: { type: 'number' } }, required: [] },
    permiso: 'cobranzas.ver',
    escritura: false,
  },
  {
    name: 'stock_bajo',
    description: 'Productos activos con stock por debajo del mínimo.',
    parameters: { type: 'object', properties: { limite: { type: 'number' } }, required: [] },
    permiso: 'inventario.ver',
    escritura: false,
  },
  {
    name: 'clientes_por_zona_dia',
    description: 'Clientes activos por zona y día de visita. Útil para la agenda de preventa.',
    parameters: {
      type: 'object',
      properties: {
        dia: { type: 'number', description: '1=lunes … 7=domingo' },
        zona: { type: 'string' },
        vendedor_id: { type: 'number' },
      },
      required: [],
    },
    permiso: 'clientes.ver',
    escritura: false,
  },
  {
    name: 'top_productos',
    description: 'Productos más vendidos del período con unidades y total.',
    parameters: { type: 'object', properties: { periodo: { type: 'string', enum: ['7d', '30d', '90d'] } }, required: [] },
    permiso: 'reportes.ver',
    escritura: false,
  },
  {
    name: 'crear_cliente',
    description: 'Registra un cliente nuevo con nombre, tipo, zona y vendedor opcional.',
    parameters: {
      type: 'object',
      properties: {
        nombre: { type: 'string' }, tipo: { type: 'string' }, zona: { type: 'string' },
        telefono: { type: 'string' }, vendedor_id: { type: 'number' }, dia_visita: { type: 'number' },
      },
      required: ['nombre'],
    },
    permiso: 'clientes.crear',
    escritura: true,
  },
  {
    name: 'actualizar_precio',
    description: 'Cambia el precio de venta de un producto existente por su SKU.',
    parameters: {
      type: 'object',
      properties: { sku: { type: 'string' }, precio: { type: 'number' }, costo: { type: 'number' } },
      required: ['sku', 'precio'],
    },
    permiso: 'inventario.editar',
    escritura: true,
  },
  {
    name: 'registrar_visita',
    description: 'Registra una visita de preventa para un cliente con resultado y notas.',
    parameters: {
      type: 'object',
      properties: {
        cliente_id: { type: 'number' },
        resultado: { type: 'string', enum: ['pedido', 'no_pedido', 'contacto'] },
        notas: { type: 'string' },
      },
      required: ['cliente_id', 'resultado'],
    },
    permiso: 'visitas.crear',
    escritura: true,
  },
  {
    name: 'buscar_documentos',
    description: 'Busca en la memoria interna: productos, políticas de crédito y cobranza, normativa SIAT y notas del equipo.',
    parameters: {
      type: 'object',
      properties: { consulta: { type: 'string' }, tipo: { type: 'string' }, limite: { type: 'number' } },
      required: ['consulta'],
    },
    permiso: null,
    escritura: false,
  },
  {
    name: 'crear_pedido',
    description: 'Registra un pedido por voz o chat. Requiere cliente_id, items [{producto_id,cantidad}], canal y forma_pago. Precio lo calcula el servidor; evalúa stock FEFO y crédito.',
    parameters: {
      type: 'object',
      properties: {
        cliente_id: { type: 'number' },
        items: { type: 'array', items: { type: 'object', properties: { producto_id: { type: 'number' }, cantidad: { type: 'number' } }, required: ['producto_id', 'cantidad'] } },
        canal: { type: 'string', enum: ['mostrador', 'delivery', 'ruta', 'whatsapp'] },
        forma_pago: { type: 'string', enum: ['efectivo', 'qr', 'transferencia', 'credito'] },
        almacen_id: { type: 'number' },
        notas: { type: 'string' },
      },
      required: ['cliente_id', 'items', 'canal', 'forma_pago'],
    },
    permiso: 'ventas.crear',
    escritura: true,
  },
];

function herramientaPorNombre(nombre) {
  return HERRAMIENTAS.find((h) => h.name === nombre);
}

function puedeUsar(user, herramienta) {
  if (!herramienta.permiso) return true;
  const real = require('./tenant').dbReal && require('./tenant').dbReal();
  return tienePermiso(user, herramienta.permiso, real);
}

// Las herramientas de lectura trabajan sobre una vista con el alcance del
// usuario: un vendedor no puede pedirle a la IA la cartera de su compañero.
function dbPara(req, db) {
  if (!req || alcance.verTodo(req)) return db;
  return {
    ...db,
    pedidos: alcance.filtrar(req, db.pedidos || [], ['vendedor_id', 'usuario_id', 'repartidor_id', 'repartidor_asignado_id', 'responsable_cobro_id']),
    clientes: alcance.filtrar(req, db.clientes || [], ['usuario_id', 'vendedor_id', 'creado_por']),
    visitas: alcance.filtrar(req, db.visitas || [], ['usuario_id', 'vendedor_id', 'distribuidor_id']),
    pagos: alcance.filtrar(req, db.pagos || [], ['usuario_id', 'vendedor_id', 'responsable_cobro_id']),
  };
}

function resumenVentas(db, args = {}, req) {
  const data = dashboard(dbPara(req, db), args.periodo || '30d');
  return {
    periodo: args.periodo || '30d',
    ventas: data.kpis.ventas_periodo,
    pedidos: data.kpis.pedidos_hoy,
    ticket_promedio: data.kpis.ticket_promedio,
    margen: data.kpis.margen_periodo,
    variacion_porcentaje: data.kpis.variacion_periodo,
    por_cobrar: data.kpis.por_cobrar,
  };
}

function cobranzasVencidas(db, args = {}, req) {
  const scoped = dbPara(req, db);
  const hoy = new Date().toISOString().slice(0, 10);
  const vencidas = scoped.pedidos
    .filter((p) => p.saldo > 0 && p.estado !== 'cancelado' && String(p.fecha_vencimiento || '').slice(0, 10) < hoy)
    .sort((a, b) => b.saldo - a.saldo);
  const clientes = new Map((scoped.clientes || []).map((c) => [c.id, c.nombre]));
  const limite = Math.max(1, Number(args.limite) || 5);
  return {
    cantidad: vencidas.length,
    monto_total: round2(vencidas.reduce((s, p) => s + p.saldo, 0)),
    detalle: vencidas.slice(0, limite).map((p) => ({
      cliente: clientes.get(p.cliente_id) || '—', saldo: p.saldo, vencimiento: p.fecha_vencimiento,
    })),
  };
}

function stockBajo(db, args = {}) {
  const { buildIndices } = require('./indexes');
  const indices = buildIndices(db);
  const limite = Math.max(1, Number(args.limite) || 10);
  const filas = db.productos
    .filter((p) => p.activo !== false && stockDe(db, p.id, indices) <= (p.stock_minimo || 0))
    .map((p) => ({ sku: p.sku, nombre: p.nombre, stock: stockDe(db, p.id, indices), minimo: p.stock_minimo }));
  function stockDe(db2, id, ind) { return ind.stockPorProducto.get(Number(id)) || 0; }
  return { cantidad: filas.length, productos: filas.slice(0, limite) };
}

function clientesPorZonaDia(db, args = {}, req) {
  const dia = Number(args.dia) || null;
  const zona = String(args.zona || '').trim().toLowerCase();
  const vendedorId = Number(args.vendedor_id) || null;
  const clientes = dbPara(req, db).clientes.filter((c) => c.activo !== false
    && (!dia || Number(c.dia_visita) === dia)
    && (!zona || String(c.zona || '').toLowerCase() === zona)
    && (!vendedorId || Number(c.vendedor_id) === vendedorId));
  return {
    cantidad: clientes.length,
    clientes: clientes.slice(0, 20).map((c) => ({ nombre: c.nombre, zona: c.zona, dia: c.dia_visita, telefono: c.telefono })),
  };
}

function topProductos(db, args = {}, req) {
  const data = dashboard(dbPara(req, db), args.periodo || '30d');
  return { productos: data.top_productos };
}

// Pedido registrado desde el asistente (voz/chat). Usa precios del servidor y
// stock FEFO. No aplica promociones, factura SIAT ni caja: queda marcado con
// origen_ia para que el equipo los complete en el flujo habitual si hace falta.
function crearPedidoPorIA(db, args, req) {
  if (!['admin', 'dueno', 'ventas', 'preventista', 'vendedor_camion'].includes(req.user?.rol)) {
    return { error: 'Tu rol no puede registrar pedidos.' };
  }
  const cliente = (db.clientes || []).find((c) => c.id === Number(args.cliente_id));
  if (!cliente || cliente.activo === false) return { error: 'Selecciona un cliente válido.' };
  if (cliente.bloqueado_por_deuda) return { error: `El cliente está bloqueado: ${cliente.motivo_bloqueo || 'deuda pendiente'}.` };
  const productos = Array.isArray(args.items) ? args.items : [];
  if (!productos.length) return { error: 'Indica al menos un producto con cantidad.' };
  const canal = String(args.canal || 'mostrador');
  const formaPago = String(args.forma_pago || 'efectivo');
  if (!['mostrador', 'delivery', 'ruta', 'whatsapp'].includes(canal)) return { error: 'Canal inválido.' };
  if (!['efectivo', 'qr', 'transferencia', 'credito'].includes(formaPago)) return { error: 'Forma de pago inválida.' };
  const almacenId = Number(args.almacen_id) || (db.almacenes || [])[0]?.id || 1;
  if (!(db.almacenes || []).some((a) => a.id === almacenId)) return { error: 'Almacén inválido.' };

  const ahora = new Date().toISOString();
  const lineas = [];
  const consumos = [];
  for (const item of productos) {
    const producto = (db.productos || []).find((p) => p.id === Number(item.producto_id) && p.activo !== false);
    const cantidad = Math.max(0, Math.round(Number(item.cantidad) || 0));
    if (!producto || !cantidad) return { error: 'Producto o cantidad inválida.' };
    try {
      const consumo = kardex.consumir(db, {
        producto_id: producto.id, almacen_id: almacenId, cantidad,
        motivo: 'Venta por asistente AI', referencia: 'IA', usuario_id: req.user.id, fecha: ahora,
      });
      consumos.push({ producto, cantidad, lotes: consumo.lotes });
      lineas.push({
        producto_id: producto.id, nombre: producto.nombre, emoji: producto.emoji,
        cantidad, precio: round2(producto.precio || 0), costo_unitario: round2(producto.costo || 0),
        subtotal: round2(cantidad * Number(producto.precio || 0)), lotes: consumo.lotes,
      });
    } catch (error) {
      consumos.forEach((c) => c.lotes.forEach((l) => kardex.registrarEntrada(db, {
        producto_id: c.producto.id, almacen_id: almacenId, cantidad: l.cantidad,
        lote: l.lote, fecha_vencimiento: l.fecha_vencimiento,
        motivo: 'Reversa por pedido IA rechazado', referencia: 'IA', usuario_id: req.user.id,
      })));
      return { error: error.message };
    }
  }

  const total = round2(lineas.reduce((s, l) => s + l.subtotal, 0));
  if (formaPago === 'credito' && (!cliente.limite_credito || Number(cliente.saldo || 0) + total > Number(cliente.limite_credito))) {
    consumos.forEach((c) => c.lotes.forEach((l) => kardex.registrarEntrada(db, {
      producto_id: c.producto.id, almacen_id: almacenId, cantidad: l.cantidad,
      lote: l.lote, fecha_vencimiento: l.fecha_vencimiento,
      motivo: 'Reversa por límite de crédito (IA)', referencia: 'IA', usuario_id: req.user.id,
    })));
    return { error: `El cliente superaría su límite de crédito (Bs ${cliente.limite_credito || 0}).` };
  }

  const pedido = {
    id: require('./utils').nextId(db.pedidos),
    codigo: nextCode(db.pedidos, 'codigo', 'VTA', 1001),
    cliente_id: cliente.id, vendedor_id: req.user.id, canal,
    estado: 'pendiente', estado_pago: formaPago === 'credito' ? 'pendiente' : 'pagado',
    forma_pago: formaPago, almacen_id: almacenId,
    subtotal: total, descuento: 0, envio: 0, total,
    pagado: formaPago === 'credito' ? 0 : total, saldo: formaPago === 'credito' ? total : 0,
    items: lineas, notas: String(args.notas || '').trim() || 'Pedido registrado por asistente AI',
    origen_ia: true, created_at: ahora, updated_at: ahora, ruta_id: null,
  };
  db.pedidos.push(pedido);
  recalcularCliente(db, cliente.id);
  audit(db, req, 'Pedido creado por asistente AI', 'Ventas', `${pedido.codigo} · Bs ${total}`);
  save();
  return { ok: true, pedido: { id: pedido.id, codigo: pedido.codigo, total, saldo: pedido.saldo, estado: pedido.estado } };
}

// Ejecuta una herramienta. Si es de escritura y no viene confirmada, solo
// devuelve la propuesta para que el frontend pida aprobación.
function ejecutarHerramienta(db, herramienta, args, req, confirmada = false) {
  if (!herramienta) return { error: 'Herramienta no reconocida.' };
  if (!puedeUsar(req.user, herramienta)) return { error: 'Tu usuario no tiene permiso para esta acción.' };
  const scoped = dbPara(req, db);
  if (herramienta.escritura && !confirmada) {
    return { requiere_confirmacion: true, herramienta: herramienta.name, args, resumen: resumenAccion(herramienta.name, args) };
  }

  switch (herramienta.name) {
    case 'resumen_ventas': return resumenVentas(scoped, args, req);
    case 'cobranzas_vencidas': return cobranzasVencidas(scoped, args, req);
    case 'stock_bajo': return stockBajo(scoped, args);
    case 'clientes_por_zona_dia': return clientesPorZonaDia(scoped, args, req);
    case 'top_productos': return topProductos(scoped, args, req);
    case 'buscar_documentos': {
      const resultados = rag.buscar(scoped, String(args.consulta || ''), { tipo: args.tipo, limite: Number(args.limite) || 5 });
      return { ok: true, resultados };
    }
    case 'crear_pedido': return crearPedidoPorIA(db, args, req);

    case 'crear_cliente': {
      const nombre = String(args.nombre || '').trim();
      if (!nombre) return { error: 'El nombre del cliente es obligatorio.' };
      const cliente = {
        id: require('./utils').nextId(db.clientes),
        codigo: `CLI-${String(require('./utils').nextId(db.clientes)).padStart(3, '0')}`,
        nombre,
        tipo: 'minorista',
        zona: String(args.zona || 'Centro'),
        direccion: '', telefono: String(args.telefono || ''),
        whatsapp: String(args.telefono || ''), email: '', limite_credito: 0,
        saldo: 0, contacto: '', notas: 'Creado por asistente AI', activo: true,
        created_at: new Date().toISOString(),
      };
      const vendedor = args.vendedor_id
        ? (db.usuarios || []).find((u) => u.id === Number(args.vendedor_id))
        : (db.usuarios || []).find((u) => u.id === req.user.id);
      asignarCliente(db, cliente, vendedor, { ...args, zona: cliente.zona });
      db.clientes.push(cliente);
      audit(db, req, 'Cliente creado por asistente AI', 'Clientes', cliente.nombre);
      save();
      return { ok: true, cliente: { id: cliente.id, nombre: cliente.nombre, zona: cliente.zona, ruta: cliente.ruta_venta, dia: cliente.dia_visita } };
    }

    case 'actualizar_precio': {
      const sku = String(args.sku || '').trim().toUpperCase();
      const producto = (db.productos || []).find((p) => String(p.sku || '').trim().toUpperCase() === sku);
      if (!producto) return { error: `No existe un producto con SKU ${sku}.` };
      const precio = num(args.precio);
      if (!(precio > 0)) return { error: 'El precio debe ser mayor a cero.' };
      const anterior = producto.precio;
      producto.precio = round2(precio);
      if (args.costo !== undefined && num(args.costo) >= 0) producto.costo = round2(num(args.costo));
      producto.updated_at = new Date().toISOString();
      audit(db, req, 'Precio actualizado por asistente AI', 'Inventario', `${sku}: ${anterior} → ${producto.precio}`);
      save();
      return { ok: true, sku, precio_anterior: anterior, precio_nuevo: producto.precio };
    }

    case 'registrar_visita': {
      const cliente = (db.clientes || []).find((c) => c.id === Number(args.cliente_id));
      if (!cliente) return { error: 'Cliente no encontrado.' };
      const visita = {
        id: require('./utils').nextId(db.visitas),
        cliente_id: cliente.id, tipo: 'preventa', modulo: 'Ventas', estado: 'completada',
        resultado: String(args.resultado || 'contacto'), notas: String(args.notas || ''),
        usuario_id: req.user.id, ruta_venta: req.user.ruta_venta || cliente.ruta_venta || null,
        fecha: new Date().toISOString(), created_at: new Date().toISOString(),
      };
      db.visitas.unshift(visita);
      audit(db, req, 'Visita registrada por asistente AI', 'Ventas', cliente.nombre);
      save();
      return { ok: true, visita: { id: visita.id, cliente: cliente.nombre, resultado: visita.resultado } };
    }

    default: return { error: 'Herramienta no implementada.' };
  }
}

function resumenAccion(nombre, args) {
  if (nombre === 'crear_cliente') return `Crear cliente "${args.nombre}"${args.zona ? ` en zona ${args.zona}` : ''}.`;
  if (nombre === 'actualizar_precio') return `Cambiar el precio de ${args.sku} a Bs ${args.precio}.`;
  if (nombre === 'registrar_visita') return `Registrar visita al cliente #${args.cliente_id} con resultado "${args.resultado}".`;
  if (nombre === 'crear_pedido') return `Registrar pedido para el cliente #${args.cliente_id} con ${(args.items || []).length} producto(s). El precio y el stock se validarán en el servidor.`;
  return 'Ejecutar acción.';
}

function systemPrompt(req, pagina, contextoRag = '') {
  const db = load();
  const rol = req.user?.rol || 'usuario';
  const permisos = (req.user?.permisos || []).slice(0, 25).join(', ') || 'según su rol';
  const memoria = contextoRag ? `\nConocimiento interno relevante (úsalo SOLO para productos, políticas y normas;\nno lo inventes; si no responde, dilo y sugiere confirmar con administración):\n${contextoRag}\n` : '';
  return `Eres DADINI Assistant, el agente AI interno del SaaS DADINI (ventas, distribución, inventario y cobranzas en Bolivia).
Responde SIEMPRE en español, de forma breve, concreta y accionable. Usa Bs para montos.
El usuario tiene rol ${rol} y permisos: ${permisos}. Está en la página ${pagina || 'Dashboard'}.
Fecha actual: ${new Date().toISOString().slice(0, 10)}. Empresa: ${db.configuracion?.empresa?.nombre || 'DADINI'}.${memoria}
Reglas:
- Usa las herramientas disponibles para obtener datos reales; NUNCA inventes cifras.
- Para acciones que escriben, primero propón la acción y espera confirmación del usuario.
- Si una herramienta devuelve un error, explícalo con claridad y sugiere el siguiente paso.
- Da recomendaciones prácticas (cobrar a tal cliente, reponer tal producto, visitar tal zona).`;
}

async function llamarOpenAI(mensajes) {
  if (!estaConfigurado()) throw new Error('OPENAI_API_KEY no está configurada en el servidor.');
  const respuesta = await fetch(`${BASE_URL}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${API_KEY}` },
    body: JSON.stringify({
      model: MODEL,
      messages: mensajes,
      tools: HERRAMIENTAS.map((h) => ({
        type: 'function',
        function: { name: h.name, description: h.description, parameters: h.parameters },
      })),
      tool_choice: 'auto',
      temperature: 0.2,
      max_tokens: 700,
    }),
  });
  const texto = await respuesta.text();
  let data;
  try { data = JSON.parse(texto); }
  catch { throw new Error(`OpenAI devolvió una respuesta inválida (${respuesta.status}): ${texto.slice(0, 200)}`); }
  if (!respuesta.ok) {
    throw new Error(data.error?.message || `OpenAI respondió ${respuesta.status}.`);
  }
  return data.choices?.[0]?.message || null;
}

async function chatear({ mensaje, pagina, historial = [] }, req) {
  if (!estaConfigurado()) {
    return { ok: false, error: 'El asistente AI aún no está configurado. Define OPENAI_API_KEY en Render.' };
  }
  const db = load();
  const contextoRag = rag.contexto(db, String(mensaje || ''));
  const mensajes = [
    { role: 'system', content: systemPrompt(req, pagina, contextoRag) },
    ...historial.slice(-8).map((m) => ({ role: m.rol === 'ia' ? 'assistant' : 'user', content: String(m.texto || '').slice(0, 2000) })),
    { role: 'user', content: String(mensaje || '').slice(0, 4000) },
  ];
  const propuestas = [];
  let respuestaFinal = '';

  for (let turno = 0; turno < MAX_TURNOS; turno += 1) {
    const mensajeIA = await llamarOpenAI(mensajes);
    if (!mensajeIA) break;
    mensajes.push(mensajeIA);
    if (!mensajeIA.tool_calls?.length) {
      respuestaFinal = mensajeIA.content || '';
      break;
    }
    for (const toolCall of mensajeIA.tool_calls) {
      let args = {};
      try { args = JSON.parse(toolCall.function.arguments || '{}'); }
      catch { args = {}; }
      const herramienta = herramientaPorNombre(toolCall.function.name);
      const resultado = ejecutarHerramienta(db, herramienta, args, req, false);
      if (resultado.requiere_confirmacion) propuestas.push(resultado);
      mensajes.push({
        role: 'tool',
        tool_call_id: toolCall.id,
        content: JSON.stringify(resultado).slice(0, 4000),
      });
    }
  }

  if (!respuestaFinal && propuestas.length) {
    respuestaFinal = 'He preparado las siguientes acciones. Confirma las que desees ejecutar.';
  }
  return {
    ok: true,
    respuesta: respuestaFinal || 'No pude generar una respuesta. Intenta de nuevo.',
    propuestas,
    modelo: MODEL,
  };
}

function ejecutarAccion({ herramienta, args }, req) {
  const definicion = herramientaPorNombre(herramienta);
  if (!definicion?.escritura) return { ok: false, error: 'Esa acción no se puede ejecutar desde aquí.' };
  if (!puedeUsar(req.user, definicion)) return { ok: false, error: 'Tu usuario no tiene permiso para esta acción.' };
  const db = load();
  const resultado = ejecutarHerramienta(db, definicion, args || {}, req, true);
  audit(db, req, 'Acción AI ejecutada', 'Sistema', definicion.name);
  return { ok: !resultado.error, ...resultado };
}

// Alertas proactivas calculadas en el servidor, sin llamar a la IA (gratis y
// siempre disponibles, incluso si no hay API key).
function alertas(req) {
  const db = dbPara(req, load());
  const hoy = new Date().toISOString().slice(0, 10);
  const resultado = [];

  const morosos = db.pedidos.filter((p) => p.saldo > 0 && p.estado !== 'cancelado' && String(p.fecha_vencimiento || '').slice(0, 10) < hoy);
  if (morosos.length) {
    resultado.push({
      tipo: 'cobranza', severidad: 'alta',
      titulo: `${morosos.length} cuentas vencidas`,
      detalle: `Total Bs ${round2(morosos.reduce((s, p) => s + p.saldo, 0)).toFixed(2)}. Sugiero contactar a los clientes con mayor saldo.`,
      accion: 'cobranzas_vencidas',
    });
  }

  const { buildIndices } = require('./indexes');
  const indices = buildIndices(db);
  const stockBajo = (db.productos || []).filter((p) => p.activo !== false
    && (indices.stockPorProducto.get(p.id) || 0) <= (p.stock_minimo || 0));
  if (stockBajo.length) {
    resultado.push({
      tipo: 'inventario', severidad: 'media',
      titulo: `${stockBajo.length} productos con stock bajo`,
      detalle: `Reponer primero: ${stockBajo.slice(0, 3).map((p) => p.nombre).join(', ')}.`,
      accion: 'stock_bajo',
    });
  }

  const hoyDia = new Date().getDay() || 7;
  const dia = hoyDia > 5 ? 1 : hoyDia;
  const clientesDia = (db.clientes || []).filter((c) => c.activo !== false && Number(c.dia_visita) === dia);
  const visitadas = new Set((db.visitas || []).filter((v) => String(v.fecha).slice(0, 10) === hoy).map((v) => v.cliente_id));
  const pendientes = clientesDia.filter((c) => !visitadas.has(c.id));
  if (pendientes.length) {
    resultado.push({
      tipo: 'preventa', severidad: 'media',
      titulo: `${pendientes.length} visitas pendientes hoy`,
      detalle: `Zonas: ${[...new Set(pendientes.map((c) => c.zona))].slice(0, 4).join(', ')}.`,
      accion: 'clientes_por_zona_dia',
    });
  }

  const data = dashboard(db, '7d');
  if (data.kpis.variacion_periodo < -10) {
    resultado.push({
      tipo: 'ventas', severidad: 'alta',
      titulo: `Ventas ${Math.abs(data.kpis.variacion_periodo)}% por debajo del período anterior`,
      detalle: 'Revisa preventa, catálogo y clientes en mora.',
      accion: 'resumen_ventas',
    });
  }

  // Cada alerta lleva un destino clickeable para web y APK.
  const { rutaDe } = require('./notificaciones-rutas');
  const enriquecidas = resultado.map((a) => ({ ...a, ruta: rutaDe(a), etiqueta: `Ir a ${rutaDe(a)}` }));
  return { alertas: enriquecidas, generado_en: new Date().toISOString() };
}

// OCR de facturas de proveedores con visión del mismo modelo (sin SDK).
async function extraerFactura(imagen) {
  if (!estaConfigurado()) return { ok: false, error: 'OPENAI_API_KEY no está configurada en el servidor.' };
  const dato = String(imagen || '');
  if (!/^data:image\/(jpeg|png|webp);base64,/i.test(dato)) {
    return { ok: false, error: 'La factura debe ser una imagen JPEG, PNG o WebP.' };
  }
  if (dato.length > 8 * 1024 * 1024) return { ok: false, error: 'La imagen es demasiado grande (máx. 6 MB aprox.).' };
  const respuesta = await fetch(`${BASE_URL}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${API_KEY}` },
    body: JSON.stringify({
      model: MODEL,
      temperature: 0,
      max_tokens: 1500,
      response_format: { type: 'json_object' },
      messages: [
        {
          role: 'system',
          content: 'Extrae los datos de esta factura de proveedor. Responde SOLO JSON válido con la forma {"proveedor":"","nit":"","fecha":"YYYY-MM-DD","items":[{"sku":"","nombre":"","cantidad":0,"precio":0}],"total":0}. No inventes datos; usa null si no puedes leerlos. Los números sin comillas.',
        },
        {
          role: 'user',
          content: [
            { type: 'text', text: 'Lee la factura adjunta y devuelve el JSON solicitado.' },
            { type: 'image_url', image_url: { url: dato, detail: 'high' } },
          ],
        },
      ],
    }),
  });
  const texto = await respuesta.text();
  let datos;
  try { datos = JSON.parse(texto); }
  catch { throw new Error(`OpenAI devolvió una respuesta inválida (${respuesta.status}): ${texto.slice(0, 200)}`); }
  if (!respuesta.ok) throw new Error(datos.error?.message || `OpenAI respondió ${respuesta.status}.`);
  const contenido = datos.choices?.[0]?.message?.content;
  let factura;
  try { factura = JSON.parse(contenido || '{}'); }
  catch { return { ok: false, error: 'No se pudo interpretar la factura. Intenta con una imagen más nítida.' }; }
  const items = Array.isArray(factura.items) ? factura.items.map((i) => ({
    sku: String(i.sku || '').trim(),
    nombre: String(i.nombre || '').trim(),
    cantidad: Math.max(0, Number(i.cantidad) || 0),
    precio: Math.max(0, Number(i.precio) || 0),
  })).filter((i) => i.cantidad > 0) : [];
  return {
    ok: true,
    factura: {
      proveedor: String(factura.proveedor || '').trim(),
      nit: String(factura.nit || '').trim(),
      fecha: String(factura.fecha || '').slice(0, 10) || null,
      items,
      total: Math.max(0, Number(factura.total) || 0),
    },
  };
}

// Sugerencias para cumplir objetivos. Se calculan con reglas locales (sin
// costo ni dependencia de créditos); si se pide `mejorar`, el modelo solo
// reescribe el texto de las sugerencias ya calculadas, nunca inventa datos.
async function sugerencias(req, { mejorar = false } = {}) {
  const db = load();
  const hoy = new Date().toISOString().slice(0, 10);
  const mes = hoy.slice(0, 7);
  const finMes = new Date(Number(hoy.slice(0, 4)), Number(hoy.slice(5, 7)), 0).getDate();
  const diasRestantes = Math.max(1, finMes - Number(hoy.slice(8, 10)) + 1);
  const lista = [];

  const misPedidos = alcance.filtrar(req, (db.pedidos || []).filter((p) => p.estado !== 'cancelado'), ['vendedor_id', 'usuario_id', 'repartidor_asignado_id']);
  const misVisitas = alcance.filtrar(req, db.visitas || [], ['usuario_id', 'distribuidor_id', 'vendedor_id']);
  const esGlobal = alcance.verTodo(req);
  const objetivos = (db.objetivos_mensuales || []).filter((o) => o.activo !== false && o.mes === mes
    && (esGlobal || !o.vendedor_id || Number(o.vendedor_id) === Number(req?.user?.id)));

  // 1) Objetivos de monto: ritmo diario necesario vs. ventas del mes.
  objetivos.filter((o) => o.tipo === 'monto' && Number(o.meta_monto) > 0).forEach((o) => {
    const pedidosMes = misPedidos.filter((p) => String(p.created_at).slice(0, 7) === mes
      && (!o.vendedor_id || Number(p.vendedor_id) === Number(o.vendedor_id)
        || (o.ruta_venta && p.ruta_venta === o.ruta_venta)));
    const logrado = round2(o.ruta_venta
      ? pedidosMes.filter((p) => p.ruta_venta === o.ruta_venta).reduce((s, p) => s + Number(p.total || 0), 0)
      : pedidosMes.reduce((s, p) => s + Number(p.total || 0), 0));
    const falta = round2(Math.max(0, Number(o.meta_monto) - logrado));
    const porDia = round2(falta / diasRestantes);
    const avance = Math.round(100 * logrado / Number(o.meta_monto));
    lista.push({
      id: `objetivo-${o.id}`, tipo: 'objetivo', categoria: 'Cumplimiento',
      prioridad: avance < 50 ? 'alta' : avance < 80 ? 'media' : 'baja',
      titulo: `Objetivo ${mes}: ${avance}% cumplido`,
      detalle: `Faltan Bs ${falta.toFixed(2)} en ${diasRestantes} días restantes (≈ Bs ${porDia.toFixed(2)}/día).`,
      impacto: `Meta Bs ${Number(o.meta_monto).toFixed(2)} · logrado Bs ${logrado.toFixed(2)}`,
      accion: { herramienta: 'resumen_ventas', args: { periodo: '30d' }, etiqueta: 'Ver resumen de ventas', ruta: '/bi' },
    });
  });

  // 2) Objetivos por producto/unidades.
  objetivos.filter((o) => o.tipo === 'producto' && Number(o.meta_unidades) > 0 && o.producto_id).forEach((o) => {
    const unidades = misPedidos.filter((p) => String(p.created_at).slice(0, 7) === mes).reduce((s, p) =>
      s + (p.items || []).filter((i) => Number(i.producto_id) === Number(o.producto_id)).reduce((t, i) => t + Number(i.cantidad || 0), 0), 0);
    const falta = Math.max(0, Number(o.meta_unidades) - unidades);
    if (!falta) return;
    const producto = (db.productos || []).find((p) => p.id === Number(o.producto_id));
    lista.push({
      id: `objetivo-prod-${o.id}`, tipo: 'objetivo', categoria: 'Cumplimiento',
      prioridad: unidades < Number(o.meta_unidades) * 0.5 ? 'alta' : 'media',
      titulo: `Faltan ${falta} unidades de ${producto?.nombre || `#${o.producto_id}`}`,
      detalle: `Se vendieron ${unidades} de ${o.meta_unidades}. ≈ ${Math.ceil(falta / diasRestantes)} unidades/día para alcanzar la meta.`,
      impacto: `Meta ${o.meta_unidades} uds · logrado ${unidades} uds`,
      accion: { herramienta: 'top_productos', args: { periodo: '30d' }, etiqueta: 'Ver productos', ruta: '/bi' },
    });
  });

  // 3) Stock bajo.
  const { buildIndices } = require('./indexes');
  const indices = buildIndices(db);
  const stockBajo = (db.productos || []).filter((p) => p.activo !== false
    && (indices.stockPorProducto.get(p.id) || 0) <= (p.stock_minimo || 0));
  if (stockBajo.length) {
    lista.push({
      id: 'stock-bajo', tipo: 'inventario', categoria: 'Reposición',
      prioridad: stockBajo.length > 5 ? 'alta' : 'media',
      titulo: `${stockBajo.length} productos con stock bajo`,
      detalle: `Reponer primero: ${stockBajo.slice(0, 4).map((p) => p.nombre).join(', ')}. Sin stock no se puede cumplir el objetivo de ventas.`,
      impacto: `${stockBajo.length} SKU por debajo del mínimo`,
      accion: { herramienta: 'stock_bajo', args: { limite: 10 }, etiqueta: 'Ver stock bajo', ruta: '/compras/demanda' },
    });
  }

  // 4) Lotes próximos a vencer: mover primero por FEFO.
  const proximos = (db.lotes || []).filter((l) => Number(l.cantidad) > 0 && l.fecha_vencimiento
    && (Date.parse(l.fecha_vencimiento) - Date.parse(hoy)) / 86400000 <= 15)
    .sort((a, b) => a.fecha_vencimiento.localeCompare(b.fecha_vencimiento)).slice(0, 5);
  if (proximos.length) {
    const nombres = proximos.map((l) => {
      const p = (db.productos || []).find((x) => x.id === Number(l.producto_id));
      const dias = Math.round((Date.parse(l.fecha_vencimiento) - Date.parse(hoy)) / 86400000);
      return `${p?.nombre || `#${l.producto_id}`} (${l.lote}, ${dias} d)`;
    });
    lista.push({
      id: 'vencimientos', tipo: 'inventario', categoria: 'Rotación FEFO',
      prioridad: 'alta',
      titulo: `${proximos.length} lotes vencen en ≤ 15 días`,
      detalle: `Mover primero por bonificación o promoción: ${nombres.join('; ')}.`,
      impacto: `${proximos.reduce((s, l) => s + Number(l.cantidad || 0), 0)} unidades en riesgo`,
      accion: { etiqueta: 'Crear bonificación', ruta: '/inventario/promociones' },
    });
  }

  // 5) Morosidad.
  const morosos = misPedidos.filter((p) => Number(p.saldo) > 0 && String(p.fecha_vencimiento || '').slice(0, 10) < hoy);
  if (morosos.length) {
    lista.push({
      id: 'mora', tipo: 'cobranza', categoria: 'Cartera',
      prioridad: 'alta',
      titulo: `${morosos.length} cuentas vencidas`,
      detalle: `Cobrar Bs ${round2(morosos.reduce((s, p) => s + Number(p.saldo || 0), 0)).toFixed(2)}. Prioriza los mayores saldos para recuperar capital.`,
      impacto: `Bs ${round2(morosos.reduce((s, p) => s + Number(p.saldo || 0), 0)).toFixed(2)} pendientes`,
      accion: { herramienta: 'cobranzas_vencidas', args: { limite: 10 }, etiqueta: 'Ver vencidas', ruta: '/cobranzas' },
    });
  }

  // 6) Conversión de visitas: asignadas, visitadas, compraron, no compraron.
  const asignadas = misVisitas.length;
  const completadas = misVisitas.filter((v) => v.estado === 'completada' || v.resultado || v.pedido_id).length;
  const compraron = misVisitas.filter((v) => v.resultado === 'pedido' || v.pedido_id).length;
  const noCompraron = Math.max(0, completadas - compraron);
  if (asignadas >= 5) {
    const tasa = completadas ? Math.round(100 * compraron / completadas) : 0;
    lista.push({
      id: 'conversion-visitas', tipo: 'preventa', categoria: 'Conversión',
      prioridad: tasa < 40 ? 'alta' : tasa < 60 ? 'media' : 'baja',
      titulo: `Conversión de visitas ${tasa}%`,
      detalle: `${asignadas} asignadas · ${completadas} visitadas · ${compraron} compraron · ${noCompraron} no compraron. ${noCompraron ? 'Hacer seguimiento a quienes no compraron con una oferta autorizada.' : 'Mantener la agenda y ampliar la ruta.'}`,
      impacto: `${compraron}/${completadas} visitas con pedido`,
      accion: { herramienta: 'clientes_por_zona_dia', args: {}, etiqueta: 'Ver agenda', ruta: '/ventas/agenda' },
    });
  }

  // 7) Descuentos: control de margen.
  const conDescuento = misPedidos.filter((p) => Number(p.descuento) > 0);
  const totalDesc = round2(conDescuento.reduce((s, p) => s + Number(p.descuento || 0), 0));
  const totalVentas = round2(misPedidos.reduce((s, p) => s + Number(p.total || 0), 0));
  if (conDescuento.length && totalVentas > 0 && totalDesc / totalVentas > 0.08) {
    lista.push({
      id: 'descuentos', tipo: 'rentabilidad', categoria: 'Margen',
      prioridad: 'media',
      titulo: `Descuentos equivalen al ${Math.round(100 * totalDesc / totalVentas)}% de las ventas`,
      detalle: `Bs ${totalDesc.toFixed(2)} en ${conDescuento.length} pedidos. Revisa que cada descuento esté autorizado y dirigido a rotar stock o cerrar ventas grandes.`,
      impacto: `Margen susceptible de mejora: Bs ${totalDesc.toFixed(2)}`,
      accion: { etiqueta: 'Ver descuentos', ruta: '/bi' },
    });
  }

  const orden = { alta: 0, media: 1, baja: 2 };
  lista.sort((a, b) => orden[a.prioridad] - orden[b.prioridad]);
  const respuesta = {
    sugerencias: lista,
    resumen: {
      objetivos: objetivos.length,
      ventas_mes: round2(misPedidos.filter((p) => String(p.created_at).slice(0, 7) === mes).reduce((s, p) => s + Number(p.total || 0), 0)),
      visitas: { asignadas, completadas, compraron, no_compraron: noCompraron },
      dias_restantes: diasRestantes,
    },
    origen: 'reglas',
    generado_en: new Date().toISOString(),
    aviso: estaConfigurado()
      ? null : 'El asistente con IA requiere créditos de OpenAI. Estas sugerencias se calculan localmente y siempre están disponibles.',
  };

  if (mejorar && estaConfigurado() && lista.length) {
    try {
      const cuerpo = JSON.stringify(lista.map((s) => ({ titulo: s.titulo, detalle: s.detalle, impacto: s.impacto })));
      const r = await fetch(`${BASE_URL}/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${API_KEY}` },
        body: JSON.stringify({
          model: MODEL, temperature: 0.2, max_tokens: 1200, response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: 'Reescribe en español, de forma breve y accionable, el título y detalle de cada sugerencia. Respeta los números y el orden. Devuelve JSON: {"items":[{"titulo":"","detalle":""}]}.' },
            { role: 'user', content: cuerpo },
          ],
        }),
      });
      if (r.ok) {
        const datos = await r.json();
        const items = JSON.parse(datos.choices?.[0]?.message?.content || '{}').items;
        if (Array.isArray(items) && items.length === lista.length) {
          lista.forEach((s, i) => {
            if (items[i]?.titulo) s.titulo = String(items[i].titulo).slice(0, 120);
            if (items[i]?.detalle) s.detalle = String(items[i].detalle).slice(0, 400);
          });
          respuesta.origen = 'openai';
        }
      } else {
        respuesta.aviso = `OpenAI respondió ${r.status}. Se muestran las sugerencias calculadas localmente.`;
      }
    } catch (error) {
      respuesta.aviso = `No se pudo mejorar el texto con IA (${error.message}). Se muestran las sugerencias locales.`;
    }
  }
  return respuesta;
}

module.exports = {
  sugerencias, estaConfigurado, chatear, ejecutarAccion, alertas, extraerFactura, crearPedido: crearPedidoPorIA,
  resumenVentas, cobranzasVencidas, stockBajo, clientesPorZonaDia, topProductos,
  HERRAMIENTAS: HERRAMIENTAS.map(({ name, description }) => ({ name, description, escritura: herramientaPorNombre(name).escritura })),
  modelo: MODEL,
};
