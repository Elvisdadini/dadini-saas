import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Clock3, MapPin, Minus, Plus, ShoppingBag, Smartphone } from 'lucide-react';
import { api } from '../api';
import { Badge, EmptyState, PageHeader, SkeletonRows, useToast } from '../ui';

export default function Tienda() {
  const toast = useToast();
  const [productos, setProductos] = useState([]);
  const [horario, setHorario] = useState(null);
  const [cargando, setCargando] = useState(true);
  const [telefono, setTelefono] = useState('');
  const [cliente, setCliente] = useState(null);
  const [buscando, setBuscando] = useState(false);
  const [carrito, setCarrito] = useState({});
  const [entrega, setEntrega] = useState({ direccion: '', latitud: '', longitud: '', cambiar_ubicacion: false });
  const [formaPago, setFormaPago] = useState('contra_entrega');
  const [enviando, setEnviando] = useState(false);
  const [confirmado, setConfirmado] = useState(null);

  const cargar = useCallback(async () => {
    setCargando(true);
    try {
      const r = await api.get('/tienda/productos');
      setProductos(r.productos || []);
      setHorario(r.horario || null);
      if (r.tienda_virtual === false) toast('La tienda virtual está desactivada temporalmente.', 'error');
    } catch (error) { toast(error.message, 'error'); } finally { setCargando(false); }
  }, [toast]);

  useEffect(() => { cargar(); }, [cargar]);

  const buscarCliente = async () => {
    setBuscando(true);
    try {
      const r = await api.post('/tienda/cliente', { telefono });
      if (r.encontrado) {
        setCliente(r.cliente);
        setEntrega((e) => ({ ...e, direccion: r.cliente.direccion || e.direccion }));
        toast.exito(`Hola, ${r.cliente.nombre}`, 'Encontramos tus datos y tu ubicación registrada.');
      } else {
        setCliente(null);
        toast('No encontramos ese número. Puedes registrarte al confirmar el pedido.', 'info');
      }
    } catch (error) { toast(error.message, 'error'); } finally { setBuscando(false); }
  };

  const ubicar = () => {
    if (!navigator.geolocation) return toast('Tu dispositivo no soporta ubicación.', 'error');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setEntrega((e) => ({
          ...e, cambiar_ubicacion: true,
          latitud: pos.coords.latitude, longitud: pos.coords.longitude,
        }));
        toast.exito('Ubicación capturada', 'Al confirmar, la geocerca asignará tu zona y la entrega más cercana.');
      },
      () => toast('Activa el GPS y vuelve a intentar.', 'error'),
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  const cambiar = (id, delta) => setCarrito((c) => {
    const actual = (c[id] || 0) + delta;
    const siguiente = { ...c };
    if (actual <= 0) delete siguiente[id];
    else siguiente[id] = actual;
    return siguiente;
  });

  const items = Object.entries(carrito).map(([id, cantidad]) => {
    const producto = productos.find((p) => p.id === Number(id));
    return producto ? { producto_id: producto.id, cantidad, nombre: producto.nombre, precio: producto.precio } : null;
  }).filter(Boolean);
  const total = items.reduce((s, i) => s + i.precio * i.cantidad, 0);

  const confirmar = async () => {
    if (!items.length) return toast('Agrega productos a tu pedido.', 'error');
    setEnviando(true);
    try {
      const r = await api.post('/tienda/pedido', {
        telefono, nombre: cliente?.nombre, items: items.map(({ producto_id, cantidad }) => ({ producto_id, cantidad })),
        direccion: entrega.direccion, latitud: entrega.latitud, longitud: entrega.longitud,
        cambiar_ubicacion: entrega.cambiar_ubicacion, forma_pago: formaPago,
      });
      setConfirmado(r);
      setCarrito({});
      toast.exito(`Pedido ${r.pedido.codigo} registrado`, `Entrega programada para el ${r.pedido.entrega}.`);
    } catch (error) { toast(error.message, 'error'); } finally { setEnviando(false); }
  };

  if (confirmado) {
    return (
      <div className="login-form-wrap">
        <div className="login-form" style={{ maxWidth: 560 }}>
          <CheckCircle2 size={42} color="var(--green)" />
          <h2>¡Pedido confirmado!</h2>
          <p>Tu pedido <strong>{confirmado.pedido.codigo}</strong> fue registrado.</p>
          <div className="summary-box mt-16">
            <p><strong>Total:</strong> Bs {Number(confirmado.pedido.total).toFixed(2)}</p>
            <p><strong>Entrega:</strong> {confirmado.pedido.entrega} {confirmado.cliente?.zona ? `· Zona ${confirmado.cliente.zona}` : ''}</p>
            <p><strong>Dirección:</strong> {confirmado.cliente?.direccion || 'La registrada en tu ficha'}</p>
          </div>
          <p className="small muted mt-16">Te esperamos. Si necesitas cambiar la entrega, llámanos al WhatsApp.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="movil-app" style={{ minHeight: '100vh', paddingBottom: 30 }}>
      <div style={{ padding: '18px 16px', background: '#061c33', color: '#fff' }}>
        <strong style={{ fontSize: 22 }}>DADINI · Tienda virtual</strong>
        <p style={{ margin: '4px 0 0', color: '#9fc6e8', fontSize: 12 }}>Haz tu pedido ahora, lo entregamos el próximo día laboral.</p>
      </div>
      <PageHeader eyebrow="Tienda virtual" title="Pide desde donde estés"
        subtitle="Ingresa tu celular, elige productos y programa tu entrega." />

      <div className="movil-main" style={{ padding: '0 16px' }}>
        <div className="panel mb-16">
          <div className="panel-head"><div><h3>1 · Identifícate</h3><p>Con tu celular encontramos tus datos y tu ubicación.</p></div><Smartphone size={18} /></div>
          <div className="panel-body">
            <div className="inline">
              <input className="input" inputMode="tel" placeholder="Ej. 77954683" value={telefono} onChange={(e) => setTelefono(e.target.value)} />
              <button className="btn btn-primary btn-sm" onClick={buscarCliente} disabled={buscando || telefono.length < 7}>{buscando ? 'Buscando…' : 'Buscar'}</button>
            </div>
            {cliente && (
              <div className="notice notice-success mt-8"><CheckCircle2 size={14} /> {cliente.nombre} · {cliente.direccion || 'Sin dirección'} {cliente.zona ? `· Zona ${cliente.zona}` : ''}</div>
            )}
          </div>
        </div>

        <div className="panel mb-16">
          <div className="panel-head"><div><h3>2 · Elige tus productos</h3><p>Precios finales, sin sorpresas.</p></div><ShoppingBag size={18} /></div>
          <div className="panel-body">
            {cargando ? <SkeletonRows rows={4} /> : !productos.length ? <EmptyState title="Sin productos" message="La tienda aún no tiene productos publicados." /> : (
              <div className="pos-products">
                {productos.map((p) => (
                  <div className="pos-product" key={p.id}>
                    <span className="pp-emoji">{p.emoji || '📦'}</span>
                    <strong>{p.nombre}</strong>
                    <span className="small muted">Bs {Number(p.precio || 0).toFixed(2)}</span>
                    <div className="inline">
                      <button className="icon-btn" onClick={() => cambiar(p.id, -1)} aria-label="Quitar"><Minus size={13} /></button>
                      <strong>{carrito[p.id] || 0}</strong>
                      <button className="icon-btn" onClick={() => cambiar(p.id, 1)} aria-label="Agregar"><Plus size={13} /></button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="panel mb-16">
          <div className="panel-head"><div><h3>3 · Entrega</h3><p>{horario?.proximo_dia_laboral ? `Próximo día laboral: ${horario.proximo_dia_laboral}` : 'Programaremos el siguiente día hábil.'}</p></div><MapPin size={18} /></div>
          <div className="panel-body form-stack">
            <div className="field"><label>Dirección de entrega</label><input className="input" value={entrega.direccion} onChange={(e) => setEntrega({ ...entrega, direccion: e.target.value, cambiar_ubicacion: true })} placeholder="Calle, número, referencia" /></div>
            <label className="check"><input type="checkbox" checked={entrega.cambiar_ubicacion} onChange={(e) => setEntrega({ ...entrega, cambiar_ubicacion: e.target.checked })} /> Usar una ubicación diferente a la registrada</label>
            <button className="btn btn-outline btn-sm" onClick={ubicar}><MapPin size={13} /> Capturar mi ubicación actual</button>
            {(entrega.latitud || entrega.longitud) && <Badge tone="green">Ubicación lista · la geocerca asignará tu zona</Badge>}
            <div className="field"><label>Forma de pago</label>
              <select className="select" value={formaPago} onChange={(e) => setFormaPago(e.target.value)}>
                <option value="contra_entrega">Contra entrega</option><option value="efectivo">Efectivo al entregar</option><option value="qr">QR / transferencia</option>
              </select>
            </div>
          </div>
        </div>

        <div className="panel mb-16">
          <div className="panel-head"><div><h3>Resumen</h3><p>{items.length} producto(s) · total Bs {total.toFixed(2)}</p></div><Clock3 size={18} /></div>
          <div className="panel-body">
            <button className="btn btn-primary btn-block" onClick={confirmar} disabled={enviando || !items.length}>
              {enviando ? 'Enviando pedido…' : `Confirmar pedido · Bs ${total.toFixed(2)}`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
