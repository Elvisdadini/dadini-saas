// Avisos precisos para el usuario: convierte cualquier fallo en título,
// causa, solución concreta y destino. Espejo del catálogo del backend.

const POR_ESTADO = {
  400: { codigo: 'DATOS_INVALIDOS', titulo: 'Datos incompletos', solucion: 'Revisa los campos marcados y vuelve a intentar.' },
  401: { codigo: 'SESION_VENCIDA', titulo: 'Sesión vencida', solucion: 'Inicia sesión de nuevo con tu usuario y contraseña.', ruta: '/login' },
  403: { codigo: 'SIN_PERMISO', titulo: 'Acceso no autorizado', solucion: 'Pide al dueño activar esta función en Roles y permisos, o revisa la vigencia de la empresa.', ruta: '/administracion/permisos' },
  404: { codigo: 'NO_ENCONTRADO', titulo: 'Registro no encontrado', solucion: 'Actualiza la lista y vuelve a buscar: el registro pudo ser eliminado.' },
  409: { codigo: 'CONFLICTO', titulo: 'Registro duplicado', solucion: 'Cambia el código, CI/NIT o nombre; ya existe un registro igual.' },
  429: { codigo: 'DEMASIADAS_CONSULTAS', titulo: 'Demasiadas consultas', solucion: 'Espera un minuto antes de repetir la acción.' },
  503: { codigo: 'SERVICIO_NO_DISPONIBLE', titulo: 'Servidor ocupado', solucion: 'Render está despertando o restaurando datos. Espera unos segundos y reintenta.' },
};

const POR_TEXTO = [
  [/sin conexión|failed to fetch|network/i, 'SIN_CONEXION', 'Sin conexión', 'Revisa tu internet o datos móviles. Los cambios quedan guardados y se envían solos al volver la red.'],
  [/permiso|no tienes|restrict/i, 'SIN_PERMISO', 'Acceso no autorizado', 'Pide al dueño activar la función en Roles y permisos.', '/administracion/permisos'],
  [/contraseña|password/i, 'CLAVE', 'Problema con la contraseña', 'Usa al menos 8 caracteres y confirma que la contraseña actual sea correcta.', '/login'],
  [/stock|inventario|existencia/i, 'STOCK', 'Stock insuficiente', 'Revisa el almacén elegido, cambia la cantidad o repón el producto.', '/inventario'],
  [/crédito|mora|vencid|cobranzas/i, 'CREDITO', 'Cuenta vencida', 'Las ventas vencidas pasan a Cobranzas (>60 días). Revisa la cartera antes de cobrar.', '/cobranzas'],
  [/cámara|camera/i, 'CAMARA', 'Cámara no disponible', 'Activa el permiso de cámara en el teléfono o escribe el código manualmente.'],
  [/ubicación|gps|geolocaliz/i, 'UBICACION', 'Ubicación no disponible', 'Activa el GPS y el permiso de ubicación; vuelve a pulsar “Actualizar ubicación”.'],
  [/ya existe|duplicad/i, 'DUPLICADO', 'Registro duplicado', 'Cambia el código o el nombre; no se permiten dos registros iguales.'],
  [/código|codigo/i, 'CODIGO', 'Código no reconocido', 'Verifica el SKU o código de barras en Inventario y vuelve a escanear.', '/inventario'],
];

export function detallarAviso(status, mensaje) {
  const texto = String(mensaje || '');
  const base = POR_ESTADO[Number(status)] || {
    codigo: 'ERROR', titulo: 'No se pudo completar', solucion: 'Reintenta. Si persiste, informa al administrador.',
  };
  let { codigo, titulo, solucion, ruta } = base;
  for (const [expresion, cod, tit, sol, destino] of POR_TEXTO) {
    if (expresion.test(texto)) {
      codigo = cod; titulo = tit; solucion = sol; ruta = destino || ruta;
      break;
    }
  }
  const causa = texto && texto !== titulo ? texto : 'La operación no pudo terminar.';
  return { codigo, titulo, causa, solucion, ruta: ruta || null };
}

export function avisoDeError(error) {
  if (!error) return detallarAviso(0, 'Error desconocido');
  if (error.aviso) return error.aviso;
  return detallarAviso(error.status, error.message);
}

export function avisoExito(titulo, detalle, accion = null) {
  return { tipo: 'exito', titulo, causa: detalle || '', solucion: '', accion };
}

export function avisoPendiente(titulo, detalle, accion = null) {
  return { tipo: 'pendiente', titulo, causa: detalle || '', solucion: 'Se enviará automáticamente al volver la red.', accion };
}
