import { Component, useEffect, useMemo, useState } from 'react';
import { MapContainer, Marker, Polyline, Popup, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Crosshair, Loader2, RefreshCcw } from 'lucide-react';
import { esCoordenaValida, formatoCoords, obtenerUbicacion } from '../geo';
import CapaMapa from './CapaMapa';

const COLORES = {
  cliente: '#ff6500',
  visita: '#2563eb',
  cobranza: '#16a34a',
  distribucion: '#7c3aed',
  venta: '#ff6500',
  alta_cliente: '#0ea5e9',
};

const COLORES_ESTADO = {
  pendiente: '#f59e0b', visitado: '#16a34a', pedido: '#16a34a', entregado: '#16a34a',
  pagado: '#16a34a', completada: '#16a34a', sin_pedido: '#dc2626', no_pedido: '#dc2626',
  cerrado: '#dc2626', vencido: '#dc2626', cancelada: '#dc2626', fallida: '#dc2626',
  parcial: '#f59e0b', en_camino: '#f59e0b', preparando: '#f59e0b', enviado: '#2563eb',
  credito: '#7c3aed', sin_compra_mes: '#6b7280',
};

function icono(punto) {
  const tipo = punto?.tipo || 'cliente';
  const clave = punto?.estado || punto?.resultado || punto?.estado_pago || tipo;
  const color = COLORES_ESTADO[clave] || COLORES[tipo] || COLORES.cliente;
  return L.divIcon({
    className: 'map-marker-wrap',
    html: `<span class="map-marker" style="--marker:${color}"></span>${punto?.acciones?.length ? '<span class="map-pin-boton">＋</span>' : ''}`,
    iconSize: [22, 22],
    iconAnchor: [11, 11],
    popupAnchor: [0, -12],
  });
}

const ICONO_YO = L.divIcon({
  className: 'map-marker-wrap',
  html: '<span class="map-marker map-marker-yo"></span>',
  iconSize: [18, 18], iconAnchor: [9, 9],
});

// Fallback: si Leaflet falla por cualquier motivo, se ve un aviso y un botón
// de reintento en vez de una pantalla en blanco.
class MapaSeguro extends Component {
  constructor(props) { super(props); this.state = { error: false }; }
  static getDerivedStateFromError() { return { error: true }; }
  componentDidCatch(error) { console.error('[Mapa] No se pudo dibujar:', error); }
  render() {
    if (this.state.error) return (
      <div className="mapa-error">
        <p>El mapa no pudo dibujarse en este dispositivo.</p>
        <button className="btn btn-outline btn-sm" onClick={() => this.setState({ error: false })}><RefreshCcw size={13} /> Reintentar</button>
        <small>Los datos siguen guardados. Puedes seguir usando el módulo.</small>
      </div>
    );
    return this.props.children;
  }
}

function AjustarVista({ puntos, firma }) {
  const mapa = useMap();
  useEffect(() => {
    if (!puntos.length) return undefined;
    const temporizador = setTimeout(() => {
      try {
        if (puntos.length === 1) mapa.setView([puntos[0].latitud, puntos[0].longitud], 15, { animate: false });
        else mapa.fitBounds(puntos.map((p) => [p.latitud, p.longitud]), { padding: [38, 38], maxZoom: 16, animate: false });
      } catch (error) { console.error('[Mapa] ajustar vista:', error); }
    }, 60);
    return () => clearTimeout(temporizador);
    // La firma evita recalcular en cada render aunque el padre cree un array nuevo.
  }, [mapa, firma]);
  return null;
}

function CentrarEn({ punto }) {
  const mapa = useMap();
  const clave = punto ? `${punto.latitud},${punto.longitud}` : '';
  useEffect(() => {
    if (!clave) return undefined;
    const temporizador = setTimeout(() => {
      try {
        const [latitud, longitud] = clave.split(',').map(Number);
        mapa.setView([latitud, longitud], 17, { animate: false });
        mapa.invalidateSize();
      } catch (error) { console.error('[Mapa] centrar:', error); }
    }, 80);
    return () => clearTimeout(temporizador);
  }, [mapa, clave]);
  return null;
}

export default function Mapa({ puntos = [], linea = false, altura = 320, centro, zoom = 13, onSelect, titulo, onUbicacion }) {
  const [ubicacion, setUbicacion] = useState(null);
  const [buscando, setBuscando] = useState(false);
  const [estado, setEstado] = useState('');

  // Firma estable: aunque el padre pase un array nuevo en cada render, los
  // efectos solo se ejecutan cuando cambian las coordenadas.
  const firma = (puntos || []).map((p) => `${p?.latitud},${p?.longitud}`).join('|');
  // La firma anterior solo miraba coordenadas: cobrar una factura ya pagada
  // desde el popup era posible porque el estado y las acciones quedaban
  // congelados. Ahora cada actualización de datos refresca marcadores.
  const firmaDatos = (puntos || []).map((p) => [
    p?.id, p?.estado, p?.resultado, p?.estado_pago, p?.nombre, p?.cliente_nombre,
    p?.descripcion, p?.direccion, (p?.acciones || []).map((a) => a?.label).join(','),
  ].join('~')).join('|');
  const validos = useMemo(() => (puntos || [])
    .filter((p) => esCoordenaValida(p?.latitud, p?.longitud))
    .map((p) => ({ ...p, latitud: Number(p.latitud), longitud: Number(p.longitud), _icon: icono(p) })), [firma, firmaDatos]);

  // Leaflet requiere [lat, lng]; nunca un objeto {latitud, longitud}.
  const posicionCentro = useMemo(() => {
    if (ubicacion && esCoordenaValida(ubicacion.latitud, ubicacion.longitud)) return [Number(ubicacion.latitud), Number(ubicacion.longitud)];
    if (centro && esCoordenaValida(centro.latitud, centro.longitud)) return [Number(centro.latitud), Number(centro.longitud)];
    if (validos.length) return [validos[0].latitud, validos[0].longitud];
    return [-17.3938, -66.1571];
  }, [ubicacion?.latitud, ubicacion?.longitud, centro?.latitud, centro?.longitud, firma]);

  const actualizarUbicacion = async () => {
    setBuscando(true);
    setEstado('Buscando tu ubicación real…');
    try {
      const punto = await obtenerUbicacion();
      setUbicacion(punto);
      onUbicacion?.(punto);
      setEstado(`Ubicación actualizada · precisión ±${punto.precision || 0} m`);
    } catch (error) {
      setEstado(error.message || 'No se pudo obtener la ubicación.');
    } finally { setBuscando(false); }
  };

  return (
    <div className="mapa-box" style={{ height: altura }}>
      {titulo && <div className="mapa-titulo">{titulo}</div>}
      <button className="mapa-ubicacion" onClick={actualizarUbicacion} disabled={buscando} title="Obtener mi ubicación real">
        {buscando ? <Loader2 size={14} className="spin" /> : <Crosshair size={14} />}
        {buscando ? 'Ubicando…' : 'Actualizar ubicación'}
      </button>
      {estado && <div className="mapa-estado">{estado}</div>}
      {!validos.length && !ubicacion ? (
        <div className="mapa-vacio">Sin coordenadas para mostrar. Pulsa “Actualizar ubicación” para ubicarte.</div>
      ) : (
        <MapaSeguro>
          <MapContainer center={posicionCentro} zoom={zoom} scrollWheelZoom={false} style={{ height: '100%', width: '100%' }}>
            <CapaMapa />
            {linea && validos.length > 1 && (
              <Polyline positions={validos.map((p) => [p.latitud, p.longitud])} pathOptions={{ color: '#ff6500', weight: 3, dashArray: '8 8' }} />
            )}
            {ubicacion && <Marker position={[Number(ubicacion.latitud), Number(ubicacion.longitud)]} icon={ICONO_YO}>
              <Popup><strong>Tu ubicación actual</strong><br /><small>{formatoCoords(ubicacion.latitud, ubicacion.longitud)} · ±{ubicacion.precision || 0} m</small></Popup>
            </Marker>}
            {validos.map((p, i) => (
              <Marker
                key={p.id || `${p.latitud}-${p.longitud}-${i}`}
                position={[p.latitud, p.longitud]}
                icon={p._icon}
                eventHandlers={onSelect ? { click: () => onSelect(p) } : undefined}
              >
                <Popup>
                  <strong>{p.nombre || p.cliente_nombre || 'Punto'}</strong><br />
                  <span>{p.descripcion || p.direccion || ''}</span><br />
                  {(p.estado || p.resultado || p.estado_pago) && <><strong>{String(p.estado || p.resultado || p.estado_pago).replaceAll('_', ' ')}</strong><br /></>}
                  <small>{formatoCoords(p.latitud, p.longitud)}</small>
                  {p.acciones?.length > 0 && (
                    <div className="map-popup-actions">
                      {p.acciones.map((accion, idx) => (
                        <button key={`${accion.label}-${idx}`} className={`map-popup-action ${accion.tone || ''}`} onClick={() => accion.onClick(p)}>{accion.label}</button>
                      ))}
                    </div>
                  )}
                </Popup>
              </Marker>
            ))}
            <AjustarVista puntos={validos.map((p) => ({ latitud: p.latitud, longitud: p.longitud }))} firma={firma} />
            <CentrarEn punto={ubicacion} />
          </MapContainer>
        </MapaSeguro>
      )}
    </div>
  );
}
