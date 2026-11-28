export function esCoordenaValida(lat, lon) {
  if (lat === null || lat === undefined || lat === '' || lon === null || lon === undefined || lon === '') return false;
  const a = Number(lat);
  const b = Number(lon);
  return Number.isFinite(a) && Number.isFinite(b) && a >= -90 && a <= 90 && b >= -180 && b <= 180;
}

export function distanciaMetros(a, b) {
  if (!a || !b || !esCoordenaValida(a.latitud, a.longitud) || !esCoordenaValida(b.latitud, b.longitud)) return null;
  const R = 6371000;
  const dLat = ((Number(b.latitud) - Number(a.latitud)) * Math.PI) / 180;
  const dLon = ((Number(b.longitud) - Number(a.longitud)) * Math.PI) / 180;
  const la1 = (Number(a.latitud) * Math.PI) / 180;
  const la2 = (Number(b.latitud) * Math.PI) / 180;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin(dLon / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(h)));
}

// En la APK se usa primero el proveedor nativo: en equipos como Infinix el
// navigator.geolocation del WebView falla aunque el permiso esté concedido.
function ubicacionNativa() {
  const puente = typeof window !== 'undefined' ? window.DadiniBridge : null;
  if (!puente?.ubicacion) return null;
  try {
    const texto = puente.ubicacion();
    if (!texto) return null;
    const datos = JSON.parse(texto);
    return esCoordenaValida(datos.latitud, datos.longitud) ? datos : null;
  } catch (error) { return null; }
}

export function obtenerUbicacion(opciones = {}) {
  const nativa = ubicacionNativa();
  if (nativa) return Promise.resolve(nativa);
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      reject(new Error('Tu dispositivo no permite geolocalización. Ingresa las coordenadas manualmente.'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (posicion) => resolve({
        latitud: Math.round(posicion.coords.latitude * 1e6) / 1e6,
        longitud: Math.round(posicion.coords.longitude * 1e6) / 1e6,
        precision: Math.round(posicion.coords.accuracy || 0),
      }),
      (error) => {
        const mensaje = error.code === 1
          ? 'Permiso de ubicación denegado. Puedes escribir las coordenadas manualmente.'
          : 'No se pudo obtener tu ubicación. Verifica el GPS o ingresa las coordenadas manualmente.';
        reject(new Error(mensaje));
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0, ...opciones },
    );
  });
}

export function puntoDentroPoligono(punto, poligono) {
  if (!esCoordenaValida(punto?.latitud, punto?.longitud)) return false;
  if (!Array.isArray(poligono) || poligono.length < 3) return false;
  const x = Number(punto.longitud);
  const y = Number(punto.latitud);
  let dentro = false;
  for (let i = 0, j = poligono.length - 1; i < poligono.length; j = i++) {
    const xi = Number(poligono[i]?.longitud);
    const yi = Number(poligono[i]?.latitud);
    const xj = Number(poligono[j]?.longitud);
    const yj = Number(poligono[j]?.latitud);
    if (![xi, yi, xj, yj].every(Number.isFinite)) return false;
    const intersecta = ((yi > y) !== (yj > y)) && (x < ((xj - xi) * (y - yi)) / (yj - yi) + xi);
    if (intersecta) dentro = !dentro;
  }
  return dentro;
}

export function abrirEnMapas(latitud, longitud) {
  if (!esCoordenaValida(latitud, longitud)) return;
  window.open(`https://www.google.com/maps?q=${latitud},${longitud}`, '_blank', 'noopener,noreferrer');
}

export function distanciaKm(a, b) {
  if (!a || !b || !esCoordenaValida(a.latitud, a.longitud) || !esCoordenaValida(b.latitud, b.longitud)) return 0;
  const R = 6371;
  const dLat = ((b.latitud - a.latitud) * Math.PI) / 180;
  const dLon = ((b.longitud - a.longitud) * Math.PI) / 180;
  const la1 = (a.latitud * Math.PI) / 180;
  const la2 = (b.latitud * Math.PI) / 180;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin(dLon / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(h)) * 100) / 100;
}

export function formatoCoords(latitud, longitud) {
  if (!esCoordenaValida(latitud, longitud)) return 'Sin coordenadas';
  return `${Number(latitud).toFixed(5)}, ${Number(longitud).toFixed(5)}`;
}
