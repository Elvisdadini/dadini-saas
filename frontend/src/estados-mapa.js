// Colores únicos para los pines del mapa. Un mismo resultado puede llamarse
// distinto en preventa, ventas o distribución; aquí se normaliza todo a un
// color para que el pin siempre refleje lo que el usuario declaró.

export const BASE = {
  cliente: '#ff6500',
  visita: '#2563eb',
  cobranza: '#16a34a',
  distribucion: '#7c3aed',
  venta: '#ff6500',
  alta_cliente: '#0ea5e9',
};

const VERDE = '#16a34a';
const ROJO = '#dc2626';
const AMARILLO = '#f59e0b';
const AZUL = '#2563eb';
const GRIS = '#6b7280';
const MORADO = '#7c3aed';

export const POR_ESTADO = {
  // Ventas / preventa
  pedido: VERDE, con_pedido: VERDE, visitado: VERDE, completada: VERDE, pagado: VERDE,
  sin_pedido: ROJO, no_pedido: ROJO, sin_dinero: ROJO, rechazo: ROJO, ausente: ROJO,
  cerrado: ROJO, vencido: ROJO, cancelada: ROJO, no_pago: ROJO, otro: ROJO,
  pendiente: AMARILLO, parcial: AMARILLO, con_stock: AMARILLO,
  sin_compra_mes: GRIS,

  // Distribución
  entregado: VERDE, entregada: VERDE, exitosa: VERDE,
  fallida: ROJO, fallido: ROJO, cancelado: ROJO, devuelto: ROJO,
  no_entregado: ROJO, sin_entrega: ROJO,
  en_curso: AZUL, enviado: AZUL, en_ruta: AZUL, ruta: MORADO, credito: MORADO,

  // Estados de carga / ruta
  preparando: AMARILLO, en_camino: AMARILLO,
  programada: AMARILLO, descargada: VERDE,
};

// Normaliza alias y textos libres a una clave conocida.
export function claveDeEstado(punto = {}) {
  const valor = punto.resultado_entrega ?? punto.resultado ?? punto.estado ?? punto.estado_pago ?? '';
  const texto = String(valor || '').trim().toLowerCase().replace(/[\s-]+/g, '_');
  const alias = {
    entregadx: 'entregado',
    entregada: 'entregado',
    delivery: 'entregado',
    fail: 'fallida',
    failed: 'fallida',
    closed: 'cerrado',
    payment: 'pagado',
    pending: 'pendiente',
    partial: 'parcial',
  };
  return alias[texto] || texto;
}

export function colorDePunto(punto = {}) {
  const clave = claveDeEstado(punto);
  return POR_ESTADO[clave] || BASE[punto.tipo] || BASE.cliente;
}

export function estadoDePunto(punto = {}) {
  return punto.resultado_entrega ?? punto.resultado ?? punto.estado ?? punto.estado_pago ?? null;
}
