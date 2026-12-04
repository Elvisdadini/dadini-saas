import { detallarAviso } from './avisos';

const BASE = import.meta.env.VITE_API_URL || '/api';
const TOKEN_KEY = 'dadini_token';
const COLA_KEY = 'dadini_cola_offline';

// Rutas que nunca se encolan: credenciales, archivos grandes y Firmas/APK.
const NO_ENCOLAR = [
  '/auth/login', '/auth/pin', '/auth/perfil', '/auth/password', '/auth/2fa', '/telemetria', '/ia',
  '/configuracion/apk', '/catalogo-pdf/guardar', '/productos-imagenes', '/promociones/evaluar',
];

export function getToken() {
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

export function qs(params = {}) {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '' && value !== 'todos') search.set(key, value);
  });
  const text = search.toString();
  return text ? `?${text}` : '';
}

function leerCola() {
  try { return JSON.parse(localStorage.getItem(COLA_KEY) || '[]'); }
  catch { return []; }
}

function guardarCola(items) {
  localStorage.setItem(COLA_KEY, JSON.stringify(items));
  window.dispatchEvent(new CustomEvent('dadini:cola', { detail: { count: items.length } }));
}

export function contarCola() {
  return leerCola().length;
}

export function listarCola() {
  return leerCola().map(({ id, method, path, createdAt, intentos }) => ({
    id, method, path, createdAt, intentos: intentos || 0,
  }));
}

export function descartarColaItem(id) {
  guardarCola(leerCola().filter((item) => item.id !== id));
}

function fallo(status, mensaje, datos = {}, tipo = 'error') {
  const error = new Error(mensaje);
  error.status = status;
  error.aviso = datos.codigo
    ? {
      codigo: datos.codigo, titulo: datos.titulo || detallarAviso(status, mensaje).titulo,
      causa: datos.causa || mensaje, solucion: datos.solucion || detallarAviso(status, mensaje).solucion,
      ruta: datos.ruta || null, tipo,
    }
    : { ...detallarAviso(status, mensaje), tipo };
  return error;
}

function sinConexion() {
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}

function puedeEncolar(path, method) {
  if (method === 'GET') return false;
  return !NO_ENCOLAR.some((ruta) => path.startsWith(ruta));
}

function encolar(path, options) {
  const items = leerCola();
  items.push({
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    method: options.method,
    path,
    body: options.body,
    token: getToken(),
    createdAt: new Date().toISOString(),
    intentos: 0,
  });
  guardarCola(items);
}

let reenviando = false;

export async function reenviarCola() {
  if (reenviando || sinConexion()) return { enviadas: 0, pendientes: contarCola() };
  reenviando = true;
  const items = leerCola();
  let enviadas = 0;
  const errores = [];
  try {
    for (let i = 0; i < items.length; i += 1) {
      const item = items[i];
      window.dispatchEvent(new CustomEvent('dadini:sincronizando', { detail: { actual: i + 1, total: items.length } }));
      const headers = {};
      // Si el usuario volvió a iniciar sesión, se usa el token vigente en vez
      // del guardado cuando se encoló la operación.
      const tokenActual = getToken() || item.token;
      if (tokenActual) headers.Authorization = `Bearer ${tokenActual}`;
      if (item.body !== undefined) headers['Content-Type'] = 'application/json';
      try {
        const respuesta = await fetch(`${BASE}${item.path}`, {
          method: item.method,
          headers,
          body: item.body !== undefined ? JSON.stringify(item.body) : undefined,
        });
        if (respuesta.ok || respuesta.status === 204) {
          item._ok = true;
          enviadas += 1;
          continue;
        }
        if (respuesta.status === 401) {
          // No descartar la venta/cobro encolado: puede faltar solo la sesión.
          item.intentos = (item.intentos || 0) + 1;
          errores.push({ path: item.path, error: 'Sesión vencida: se reenviará al volver a ingresar.' });
          window.dispatchEvent(new CustomEvent('dadini:unauthorized'));
          break;
        }
        item.intentos = (item.intentos || 0) + 1;
        if (respuesta.status >= 400 && respuesta.status < 500) {
          errores.push({ path: item.path, error: `HTTP ${respuesta.status}` });
          continue;
        }
        if (respuesta.status >= 500) {
          errores.push({ path: item.path, error: `HTTP ${respuesta.status}` });
          window.dispatchEvent(new CustomEvent('dadini:sincronizando', { detail: { actual: i + 1, total: items.length, error: true } }));
          break;
        }
      } catch {
        item.intentos = (item.intentos || 0) + 1;
        errores.push({ path: item.path, error: 'Sin conexión' });
        break;
      }
    }
    // Tope de intentos para no reenviar eternamente un registro inválido;
    // el error se informa al usuario en lugar de perderse en silencio.
    items.forEach((item) => {
      if (!item._ok && (item.intentos || 0) >= 10) {
        item._descartar = true;
        errores.push({ path: item.path, error: 'Se agotaron los intentos; revisa el registro.' });
      }
    });
    // _ok: enviado correctamente. Red/5xx/4xx se conservan con su contador.
    const restantes = items.filter((x) => !x._ok && !x._descartar);
    guardarCola(restantes);
    window.dispatchEvent(new CustomEvent('dadini:sincronizado', { detail: { enviadas, pendientes: restantes.length, errores } }));
    return { enviadas, pendientes: restantes.length, errores };
  } finally {
    reenviando = false;
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => { reenviarCola(); });
  window.addEventListener('offline', () => {
    window.dispatchEvent(new CustomEvent('dadini:cola', { detail: { count: contarCola() } }));
  });
  window.setTimeout(() => {
    // No reenviar antes del login: antes se usaba el token viejo, llegaba 401
    // y la cola se descartaba sin avisar.
    if (getToken() && contarCola()) reenviarCola();
  }, 1500);
}

async function request(path, { method = 'GET', body, raw = false, signal } = {}) {
  const headers = {};
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  const sucursal = localStorage.getItem('dadini_sucursal');
  if (sucursal) headers['X-Sucursal-Id'] = sucursal;
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  if (puedeEncolar(path, method) && sinConexion()) {
    encolar(path, { method, body });
    throw new Error('Sin conexión: el cambio quedó guardado y se enviará automáticamente al volver la red.');
  }

  let response;
  try {
    response = await fetch(`${BASE}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal,
    });
  } catch (error) {
    if (puedeEncolar(path, method)) {
      encolar(path, { method, body });
      throw fallo(0, 'Sin conexión: el cambio quedó guardado y se enviará automáticamente al volver la red.', {}, 'pendiente');
    }
    throw fallo(0, 'No se pudo conectar con el servidor. Verifica que la API esté encendida.');
  }
  const errorGuardado = response.headers.get('x-dadini-db-error');
  if (errorGuardado) {
    window.dispatchEvent(new CustomEvent('dadini:db-error', {
      detail: { mensaje: decodeURIComponent(errorGuardado) },
    }));
  }
  // Render puede responder 503 mientras despierta: equivale a estar sin red.
  if (response.status >= 503 && puedeEncolar(path, method)) {
    encolar(path, { method, body });
    throw fallo(response.status, 'El servidor está despertando. El cambio quedó guardado y se enviará automáticamente.', {}, 'pendiente');
  }
  if (response.status === 401) {
    setToken(null);
    window.dispatchEvent(new CustomEvent('dadini:unauthorized'));
  }
  if (!response.ok) {
    let message = `Error ${response.status}`;
    let datos = {};
    try {
      datos = await response.json();
      message = datos.error || message;
    } catch (error) {
      message = response.statusText || message;
    }
    throw fallo(response.status, message, datos);
  }
  if (raw) return response;
  if (response.status === 204) return null;
  return response.json();
}

export const api = {
  get: (path, options = {}) => request(path, options),
  post: (path, body, options = {}) => request(path, { method: 'POST', body, ...options }),
  put: (path, body) => request(path, { method: 'PUT', body }),
  patch: (path, body) => request(path, { method: 'PATCH', body }),
  del: (path) => request(path, { method: 'DELETE' }),
};

export async function downloadCSV(path, filename) {
  const token = getToken();
  const headers = token ? { Authorization: `Bearer ${token}` } : {};
  const sucursal = localStorage.getItem('dadini_sucursal');
  if (sucursal) headers['X-Sucursal-Id'] = sucursal;
  const response = await fetch(`${BASE}${path}`, { headers });
  if (!response.ok) throw new Error('No se pudo generar el archivo.');
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
