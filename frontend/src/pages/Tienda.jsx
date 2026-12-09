import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  BadgePercent, CheckCircle2, Clock3, CreditCard, MapPin, Minus, Plus, QrCode,
  Smartphone, ShoppingBag, Trash2,
} from 'lucide-react';
import { api } from '../api';
import { optimizarImagen } from '../imagen';
import { Badge, EmptyState, Modal, PageHeader, SkeletonRows, useToast } from '../ui';

const VACIO_CLIENTE = { nombre: '', razon_social: '', nit: '', ci: '', email: '', direccion: '' };

export default function Tienda({ slug = null }) {
  const toast = useToast();
  const navigate = useNavigate();
  const [empresas, setEmpresas] = useState([]);
  const [pinEmpresa, setPinEmpresa] = useState(null);
  const [pin, setPin] = useState('');
  const [pinError, setPinError] = useState('');
  const [paso, setPaso] = useState(1);
  const [tienda, setTienda] = useState(null);
  const [cargando, setCargando] = useState(true);
  const [telefono, setTelefono] = useState('');
  const [buscando, setBuscando] = useState(false);
  const [registro, setRegistro] = useState(VACIO_CLIENTE);
  const [cliente, setCliente] = useState(null);
  const [carrito, setCarrito] = useState({});
  const [presentaciones, setPresentaciones] = useState({});
  const [entrega, setEntrega] = useState({ direccion: '', latitud: '', longitud: '', cambiar_ubicacion: false });
  const [pagoMetodo, setPagoMetodo] = useState('contra_entrega');
  const [qrId, setQrId] = useState('');
  const [comprobante, setComprobante] = useState(null);
  const [enviando, setEnviando] = useState(false);
  const [pedido, setPedido] = useState(null);
  const [estadoPago, setEstadoPago] = useState(null);

  const cargar = useCallback(async () => {
    setCargando(true);
    try {
      const r = await api.get(slug ? `/tienda/slug/${encodeURIComponent(slug)}` : '/tienda/productos');
      setTienda(r);
      if (r.tienda_virtual === false) toast('La tienda virtual está desactivada temporalmente.', 'error');
    } catch (error) { toast(error.message, 'error'); } finally { setCargando(false); }
  }, [toast, slug]);

  useEffect(() => { cargar(); }, [cargar]);

  useEffect(() => {
    api.get('/empresas-publicas')
      .then((r) => setEmpresas(r.empresas || []))
      .catch(() => setEmpresas([]));
  }, []);

  const verificarPin = async () => {
    setPinError('');
    try {
      const r = await api.post('/empresas-publicas/verificar-pin', { sucursal_id: pinEmpresa.id, pin });
      sessionStorage.setItem('dadini_acceso_corporativo', r.acceso);
      navigate(`/login?sucursal=${pinEmpresa.id}`);
    } catch (error) { setPinError(error.message); }
  };

  useEffect(() => {
    if (!pedido?.codigo) return undefined;
    let vivo = true;
    const consultar = async () => {
      try {
        const r = await api.get(`/tienda/pedido/${pedido.codigo}`);
        if (vivo) setEstadoPago(r);
      } catch (error) { /* silencio */ }
    };
    consultar();
    const timer = window.setInterval(consultar, 6000);
    return () => { vivo = false; window.clearInterval(timer); };
  }, [pedido?.codigo]);

  const buscarCliente = async () => {
    setBuscando(true);
    try {
      const r = await api.post('/tienda/cliente', { telefono, slug });
      if (r.encontrado) {
        setCliente(r.cliente);
        setRegistro((x) => ({ ...x, nombre: r.cliente.nombre, direccion: r.cliente.direccion || '' }));
        setEntrega((e) => ({ ...e, direccion: r.cliente.direccion || '' }));
        setPaso(2);
        toast.exito(`Hola, ${r.cliente.nombre}`, 'Encontramos tus datos. Elige tus productos.');
      } else {
        setCliente(null);
        toast('No encontramos ese número. Regístrate para la entrega.', 'info');
      }
    } catch (error) { toast(error.message, 'error'); } finally { setBuscando(false); }
  };

  const registrarCliente = async () => {
    if (!registro.nombre.trim() || !registro.direccion.trim()) return toast('Nombre y dirección son obligatorios.', 'error');
    setBuscando(true);
    try {
      const r = await api.post('/tienda/registrar-cliente', { ...registro, telefono, slug });
      setCliente(r.cliente);
      setEntrega((e) => ({ ...e, direccion: registro.direccion }));
      setPaso(2);
      toast.exito('Registro completado', 'Ahora elige tus productos y promociones.');
    } catch (error) { toast(error.message, 'error'); } finally { setBuscando(false); }
  };

  const ubicar = () => {
    if (!navigator.geolocation) return toast('Tu dispositivo no soporta ubicación.', 'error');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setEntrega((e) => ({ ...e, cambiar_ubicacion: true, latitud: pos.coords.latitude, longitud: pos.coords.longitude }));
        toast.exito('Ubicación capturada', 'La geocerca asignará tu zona al confirmar.');
      },
      () => toast('Activa el GPS y vuelve a intentar.', 'error'),
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  const cambiar = (id, delta) => setCarrito((c) => {
    const producto = (tienda?.productos || []).find((p) => p.id === id);
    const factor = Math.max(1, factorDe(producto || {}, presentacionDe(producto || {})));
    const maximo = Math.floor((producto?.stock_total || 0) / factor);
    const actual = Math.min(maximo, (c[id] || 0) + delta);
    const siguiente = { ...c };
    if (actual <= 0) delete siguiente[id];
    else siguiente[id] = actual;
    return siguiente;
  });

  const imagenDe = (p) => p?.imagen_url || p?.imagenes?.[0] || null;
  const factorDe = (p, presentacion) => presentacion === 'caja' ? Number(p?.unidades_por_caja || 1)
    : presentacion === 'paquete' ? Number(p?.unidades_por_paquete || 1) : 1;
  const precioDe = (p, presentacion) => Number(p?.precio || 0) * Math.max(1, factorDe(p, presentacion));
  const presentacionDe = (p) => presentaciones[p.id] || (p.vender_por || ['unidad'])[0] || 'unidad';
  const agregarPromocion = (promo) => {
    const ids = (promo.productos_ids || []).map(Number).filter(Boolean);
    const destino = ids.length ? ids : (tienda?.productos || []).map((p) => p.id);
    if (!destino.length) return toast('Esta promoción no tiene productos asignados.', 'error');
    setCarrito((c) => {
      const siguiente = { ...c };
      destino.forEach((id) => { siguiente[id] = (siguiente[id] || 0) + 1; });
      return siguiente;
    });
    toast.exito(`Promoción ${promo.nombre} agregada`, `${destino.length} producto(s) sumados al carrito.`);
  };

  const items = Object.entries(carrito).map(([id, cantidad]) => {
    const p = (tienda?.productos || []).find((x) => x.id === Number(id));
    const presentacion = presentacionDe(p || {});
    return p ? { producto_id: p.id, cantidad, nombre: p.nombre, presentacion, precio: precioDe(p, presentacion) } : null;
  }).filter(Boolean);
  const total = items.reduce((s, i) => s + i.precio * i.cantidad, 0);

  const confirmarPedido = async () => {
    if (!items.length) return toast('Agrega productos a tu pedido.', 'error');
    setEnviando(true);
    try {
      const r = await api.post('/tienda/pedido', {
        slug, telefono, nombre: cliente?.nombre || registro.nombre,
        razon_social: registro.razon_social, nit: registro.nit, ci: registro.ci,
        factura_nombre: registro.razon_social || registro.nombre || cliente?.nombre,
        factura_nit: registro.nit || registro.ci || '',
        factura_tipo: registro.nit || registro.ci ? 'factura' : 'nota_entrega',
        items: items.map(({ producto_id, cantidad, presentacion }) => ({ producto_id, cantidad, presentacion })),
        direccion: entrega.direccion, latitud: entrega.latitud, longitud: entrega.longitud,
        cambiar_ubicacion: entrega.cambiar_ubicacion,
        pago_metodo: pagoMetodo, qr_id: qrId ? Number(qrId) : null,
      });
      setPedido(r);
      setEstadoPago(null);
      setPaso(4);
      toast.exito(`Pedido ${r.pedido.codigo} registrado`, pagoMetodo === 'contra_entrega'
        ? `Entrega prevista para el ${r.pedido.entrega}.`
        : 'Adjunta tu comprobante de pago para validarlo.');
    } catch (error) { toast(error.message, 'error'); } finally { setEnviando(false); }
  };

  const enviarComprobantePago = async (evento) => {
    const archivo = evento.target.files?.[0];
    if (!archivo) return;
    setEnviando(true);
    try {
      const imagen = await optimizarImagen(archivo, 900, 0.75);
      const r = await api.post(`/tienda/pedido/${pedido.pedido.codigo}/comprobante`, { imagen });
      setEstadoPago({ ...(estadoPago || {}), pago_estado: r.pago_estado, comprobante_pago: r.comprobante });
      toast.exito('Comprobante enviado', 'El distribuidor validará tu pago durante la entrega.');
    } catch (error) { toast(error.message, 'error'); } finally { setEnviando(false); }
  };

  const pagos = tienda?.datos_pago || {};
  const qrActivo = (tienda?.qrs || []).find((q) => Number(q.id) === Number(qrId)) || (tienda?.qrs || [])[0];

  return (
    <div className="movil-app tienda-virtual" style={{
      minHeight: '100vh', paddingBottom: 30,
      '--tienda-primario': tienda?.marca?.color_primario || '#061c33',
      '--tienda-secundario': tienda?.marca?.color_secundario || '#0d3b66',
      '--tienda-acento': tienda?.marca?.color_acento || '#ff6500',
      '--tienda-fondo': tienda?.marca?.color_fondo || '#f4f7fb',
      background: tienda?.marca?.color_fondo || 'var(--bg)',
    }}>
      <div style={{ padding: '18px 16px', background: `linear-gradient(135deg, ${tienda?.marca?.color_primario || '#061c33'}, ${tienda?.marca?.color_secundario || '#0d3b66'})`, color: '#fff', display: 'flex', alignItems: 'center', gap: 12 }}>
        {tienda?.marca?.logo_url && <img src={tienda.marca.logo_url} alt="Logo" style={{ width: 46, height: 46, objectFit: 'contain', background: '#fff', borderRadius: 8, padding: 4 }} />}
        <div>
          <strong style={{ fontSize: 22 }}>{tienda?.marca?.titulo || 'DADINI · Tienda virtual'}</strong>
          <p style={{ margin: '4px 0 0', color: '#cfe3f5', fontSize: 12 }}>Pedidos online, entrega el próximo día laboral.</p>
        </div>
      </div>
      <PageHeader eyebrow={tienda?.sucursal?.empresa || 'Tienda virtual'} title="Pide desde donde estés"
        subtitle="Identifícate, elige productos y programa tu entrega." />

      <div className="movil-main" style={{ padding: '0 16px' }}>
        {paso === 2 && (
          <div className="panel mb-16">
            <div className="panel-head"><div><h3>2 · Identifícate</h3><p>Con tu celular encontramos tus datos y tu ubicación registrada.</p></div><Smartphone size={18} /></div>
            <div className="panel-body form-stack">
              <div className="inline">
                <input className="input" inputMode="tel" placeholder="Ej. 77954683" value={telefono} onChange={(e) => setTelefono(e.target.value)} />
                <button className="btn btn-primary btn-sm" onClick={buscarCliente} disabled={buscando || telefono.length < 7}>{buscando ? 'Buscando…' : 'Buscar'}</button>
              </div>
              {!cliente && (
                <>
                  <div className="divider" />
                  <strong className="small">¿No estás registrado? Completa tus datos de entrega y factura</strong>
                  <div className="field-row">
                    <div className="field"><label>Nombre completo</label><input className="input" value={registro.nombre} onChange={(e) => setRegistro({ ...registro, nombre: e.target.value })} /></div>
                    <div className="field"><label>Razón social (opcional)</label><input className="input" value={registro.razon_social} onChange={(e) => setRegistro({ ...registro, razon_social: e.target.value })} /></div>
                  </div>
                  <div className="field-row">
                    <div className="field"><label>CI</label><input className="input" value={registro.ci} onChange={(e) => setRegistro({ ...registro, ci: e.target.value })} /></div>
                    <div className="field"><label>NIT</label><input className="input" value={registro.nit} onChange={(e) => setRegistro({ ...registro, nit: e.target.value })} /></div>
                  </div>
                  <div className="field"><label>Correo (opcional)</label><input className="input" type="email" value={registro.email} onChange={(e) => setRegistro({ ...registro, email: e.target.value })} /></div>
                  <div className="field"><label>Dirección de entrega</label><input className="input" value={registro.direccion} onChange={(e) => setRegistro({ ...registro, direccion: e.target.value })} /></div>
                  <button className="btn btn-primary btn-block" onClick={registrarCliente} disabled={buscando}>Registrarme y continuar</button>
                </>
              )}
            </div>
          </div>
        )}

        {paso === 1 && (
          <>
            {(tienda?.promociones || []).length > 0 && (
              <div className="panel mb-16">
                <div className="panel-head"><div><h3>Promociones vigentes</h3><p>Se aplican automáticamente al confirmar.</p></div><BadgePercent size={18} /></div>
                <div className="panel-body">
                  <div className="pos-products">
                    {tienda.promociones.map((p) => (
                      <button type="button" className="pos-product" key={p.id} onClick={() => agregarPromocion(p)} title={`Agregar promoción ${p.nombre}`}>
                        {imagenDe(p)
                          ? <img src={imagenDe(p)} alt={p.nombre} style={{ width: '100%', height: 90, objectFit: 'cover', borderRadius: 8 }} />
                          : <span className="pp-emoji">🏷️</span>}
                        <strong>{p.nombre}</strong>
                        <span className="small" style={{ lineHeight: 1.4 }}>{p.detalle || p.descripcion || p.tipo}</span>
                        <Badge tone="orange">Toca para agregar</Badge>
                      </button>
                    ))}
                    {(tienda.descuentos || []).map((d) => (
                      <div className="pos-product" key={d.id}>
                        <span className="pp-emoji">💸</span>
                        <strong>{d.nombre}</strong>
                        <Badge tone="green">{d.porcentaje}% de descuento</Badge>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
            <div className="panel mb-16">
              <div className="panel-head"><div><h3>1 · Productos y promociones</h3><p>Elige la presentación y toca la imagen para agregar.</p></div><ShoppingBag size={18} /></div>
              <div className="panel-body">
                {cargando ? <SkeletonRows rows={4} /> : !(tienda?.productos || []).length ? <EmptyState title="Sin productos" message="La tienda aún no tiene productos publicados." /> : (
                  <div className="pos-products">
                    {(tienda.productos || []).map((p) => (
                      <div className="pos-product" key={p.id}>
                        <button type="button" className="pos-product-img" onClick={() => cambiar(p.id, 1)} title={`Agregar ${p.nombre}`}>
                          {imagenDe(p)
                            ? <img src={imagenDe(p)} alt={p.nombre} />
                            : <span className="pp-emoji">{p.emoji || '📦'}</span>}
                          {carrito[p.id] > 0 && <span className="movil-card-badge">{carrito[p.id]}</span>}
                        </button>
                        <strong>{p.nombre}</strong>
                        <select className="select input-sm" value={presentacionDe(p)} onChange={(e) => setPresentaciones((x) => ({ ...x, [p.id]: e.target.value }))} onClick={(e) => e.stopPropagation()}>
                          {(p.vender_por || ['unidad']).map((pres) => <option key={pres} value={pres}>{pres}</option>)}
                        </select>
                        <span className="small muted">Bs {precioDe(p, presentacionDe(p)).toFixed(2)} · stock {Math.floor((p.stock_total || 0) / factorDe(p, presentacionDe(p)))} {presentacionDe(p)}</span>
                        <div className="inline">
                          <button className="icon-btn" onClick={() => cambiar(p.id, -1)} aria-label="Quitar uno"><Minus size={13} /></button>
                          <strong>{carrito[p.id] || 0}</strong>
                          <button className="icon-btn" onClick={() => cambiar(p.id, 1)} aria-label="Agregar uno"><Plus size={13} /></button>
                          <button className="icon-btn" onClick={() => setCarrito((c) => { const n = { ...c }; delete n[p.id]; return n; })} aria-label="Borrar del carrito" disabled={!carrito[p.id]}><Trash2 size={13} color="var(--red)" /></button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
            <div className="panel mb-16">
              <div className="panel-head"><div><h3>Tu carrito</h3><p>{items.length} producto(s) · Bs {total.toFixed(2)}</p></div><ShoppingBag size={18} /></div>
              <div className="panel-body form-stack">
                {!items.length && <p className="small muted">Aún no agregas productos. Toca una imagen o el botón +.</p>}
                {items.map((i) => {
                  const p = (tienda?.productos || []).find((x) => x.id === i.producto_id);
                  return (
                    <div className="cart-item" key={i.producto_id}>
                      <div className="ci-copy">
                        {imagenDe(p) && <img src={imagenDe(p)} alt={i.nombre} style={{ width: 34, height: 34, objectFit: 'cover', borderRadius: 6 }} />}
                        <div><strong>{i.nombre}</strong><span className="cell-sub">Bs {Number(i.precio).toFixed(2)} c/u</span></div>
                      </div>
                      <div className="inline">
                        <button className="icon-btn" onClick={() => cambiar(i.producto_id, -1)} aria-label="Quitar uno"><Minus size={13} /></button>
                        <strong>{i.cantidad}</strong>
                        <button className="icon-btn" onClick={() => cambiar(i.producto_id, 1)} aria-label="Agregar uno"><Plus size={13} /></button>
                        <button className="icon-btn" onClick={() => setCarrito((c) => { const n = { ...c }; delete n[i.producto_id]; return n; })} aria-label="Borrar producto"><Trash2 size={13} color="var(--red)" /></button>
                        <strong>Bs {(i.precio * i.cantidad).toFixed(2)}</strong>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
            <button className="btn btn-primary btn-block mb-16" disabled={!items.length} onClick={() => setPaso(2)}>
              Continuar con mis datos · {items.length} producto(s) · Bs {total.toFixed(2)}
            </button>
          </>
        )}

        {paso === 2 && (
          <div className="panel mb-16">
            <div className="panel-head"><div><h3>Entrega y forma de pago</h3><p>{tienda?.horario?.proximo_dia_laboral ? `Entrega prevista: ${tienda.horario.proximo_dia_laboral}` : 'Programaremos el siguiente día laboral.'}</p></div><MapPin size={18} /></div>
            <div className="panel-body form-stack">
              <div className="field"><label>Dirección de entrega</label><input className="input" value={entrega.direccion} onChange={(e) => setEntrega({ ...entrega, direccion: e.target.value, cambiar_ubicacion: true })} /></div>
              <label className="check"><input type="checkbox" checked={entrega.cambiar_ubicacion} onChange={(e) => setEntrega({ ...entrega, cambiar_ubicacion: e.target.checked })} /> Usar otra ubicación</label>
              <button className="btn btn-outline btn-sm" onClick={ubicar}><MapPin size={13} /> Capturar mi ubicación actual</button>
              {(entrega.latitud || entrega.longitud) && <Badge tone="green">Ubicación lista · se asignará la zona por geocerca</Badge>}
              <div className="divider" />
              <strong className="small">Forma de pago</strong>
              <label className="check"><input type="radio" name="pago" checked={pagoMetodo === 'contra_entrega'} onChange={() => setPagoMetodo('contra_entrega')} /> Contra entrega</label>
              <label className="check"><input type="radio" name="pago" checked={pagoMetodo === 'qr'} onChange={() => setPagoMetodo('qr')} /> Pagar con QR</label>
              <label className="check"><input type="radio" name="pago" checked={pagoMetodo === 'transferencia'} onChange={() => setPagoMetodo('transferencia')} /> Transferencia bancaria</label>
              {pagoMetodo === 'qr' && (
                <div className="preview-box">
                  {(tienda?.marca?.qr_url || qrActivo?.imagen)
  ? <img src={tienda?.marca?.qr_url || qrActivo.imagen} alt="QR de pago" style={{ maxWidth: 180 }} />
  : <QrCode size={48} />}
                  <p><strong>Total a pagar: Bs {total.toFixed(2)}</strong></p>
                  <select className="select" value={qrId} onChange={(e) => setQrId(e.target.value)}>
                    <option value="">QR principal</option>
                    {(tienda?.qrs || []).map((q) => <option key={q.id} value={q.id}>{q.nombre || `QR ${q.id}`}</option>)}
                  </select>
                </div>
              )}
              {pagoMetodo === 'transferencia' && (
                <div className="preview-box">
                  <p><strong>{pagos.empresa}</strong> · NIT {pagos.nit}</p>
                  {pagos.banco && <p>Banco: {pagos.banco}</p>}
                  {pagos.cuenta && <p>Cuenta: {pagos.cuenta}</p>}
                  <p><strong>Total a transferir: Bs {total.toFixed(2)}</strong></p>
                  <small className="muted">Referencia: tu número de pedido.</small>
                </div>
              )}
              <button className="btn btn-primary btn-block" onClick={confirmarPedido} disabled={enviando}>
                {enviando ? 'Enviando pedido…' : `Confirmar pedido · Bs ${total.toFixed(2)}`}
              </button>
              <button className="btn btn-ghost btn-block" onClick={() => setPaso(1)}>Volver a productos</button>
            </div>
          </div>
        )}

        {paso === 4 && pedido && (
          <div className="panel mb-16">
            <div className="panel-head"><div><h3>{pedido.pedido.codigo}</h3><p>Guarda este código: lo usará el distribuidor para confirmar tu entrega.</p></div><CheckCircle2 size={20} color="var(--green)" /></div>
            <div className="panel-body form-stack">
              <div className="notice notice-success"><CheckCircle2 size={14} /> Pedido registrado · entrega prevista {pedido.pedido.entrega}</div>
              <p><strong>Total:</strong> Bs {Number(pedido.pedido.total).toFixed(2)}</p>
              {pagoMetodo !== 'contra_entrega' && (
                <>
                  <div className="divider" />
                  <strong className="small">{pagoMetodo === 'qr' ? 'Escanea el QR y paga' : 'Transfiere a la cuenta mostrada'}</strong>
                  {pagoMetodo === 'qr' && (tienda?.marca?.qr_url || qrActivo?.imagen) && <img src={tienda.marca.qr_url || qrActivo.imagen} alt="QR" style={{ maxWidth: 180 }} />}
                  <p><strong>Monto:</strong> Bs {Number(pedido.pedido.total).toFixed(2)} · <strong>Referencia:</strong> {pedido.pedido.codigo}</p>
                  <div className="field"><label>Adjuntar comprobante de pago</label><input type="file" accept="image/*" className="input" onChange={enviarComprobantePago} disabled={enviando || estadoPago?.pago_estado === 'validado'} /></div>
                  <Badge tone={estadoPago?.pago_estado === 'validado' ? 'green' : estadoPago?.pago_estado === 'en_revision' ? 'amber' : 'gray'}>
                    {estadoPago?.pago_estado === 'validado' ? 'Pago validado' : estadoPago?.pago_estado === 'en_revision' ? 'Comprobante en revisión' : 'Esperando comprobante'}
                  </Badge>
                </>
              )}
              {estadoPago?.pago_estado === 'validado' && (
                <div className="notice notice-success">
                  <CheckCircle2 size={14} /> Pago confirmado. Tu comprobante/factura está listo para la entrega.
                </div>
              )}
              <div className="preview-box">
                <strong>Código de pedido</strong>
                <div style={{ fontSize: 26, letterSpacing: 2 }}>{pedido.pedido.codigo}</div>
                <small className="muted">Muéstralo al distribuidor al recibir tu pedido.</small>
              </div>
            </div>
          </div>
        )}
      </div>

      <section style={{ padding: '36px 16px 60px', background: 'var(--bg)' }}>
        <h2 style={{ marginTop: 0 }}>{slug ? 'Acceso corporativo' : 'Empresas DADINI'}</h2>
        <p className="small muted">{slug
          ? 'Esta tienda pertenece a una sola empresa. Ingresa con su PIN para abrir el panel corporativo.'
          : 'Cada empresa opera con datos aislados. Elige tu empresa e ingresa con el PIN que te entregó tu administrador.'}</p>
        <div className="grid grid-3" style={{ gap: 12 }}>
          {(slug ? empresas.filter((e) => e.slug === slug) : empresas).map((e) => (
            <div className="card card-pad" key={e.id} style={{ borderTop: `4px solid ${e.colores?.primario || '#061c33'}` }}>
              <div className="inline" style={{ gap: 8 }}>
                {e.logo_url && <img src={e.logo_url} alt="Logo" style={{ width: 34, height: 34, objectFit: 'contain' }} />}
                <strong>{e.nombre}</strong>
              </div>
              <p className="small muted">{e.empresa} {e.ciudad ? `· ${e.ciudad}` : ''}</p>
              <p className="small muted">{(e.modulos || []).join(' · ') || 'Operación general'}</p>
              <div className="inline" style={{ gap: 6, flexWrap: 'wrap' }}>
                <a className="btn btn-primary btn-sm" href={`/${e.slug}`}>Ver tienda</a>
                <button className="btn btn-outline btn-sm" onClick={() => { setPinEmpresa(e); setPin(''); setPinError(''); }}>
                  Acceso corporativo
                </button>
              </div>
            </div>
          ))}
          {!(slug ? empresas.filter((e) => e.slug === slug) : empresas).length && <p className="small muted">{slug ? 'No hay acceso corporativo para esta tienda.' : 'No hay empresas activas publicadas.'}</p>}
        </div>
      </section>

      <Modal open={Boolean(pinEmpresa)} onClose={() => setPinEmpresa(null)}
        title={`Acceso a ${pinEmpresa?.nombre || 'la empresa'}`}
        subtitle="Ingresa el PIN de 4 dígitos. Después te pediremos tu usuario y contraseña."
        size="sm"
        footer={<>
          <button className="btn btn-ghost" onClick={() => setPinEmpresa(null)}>Cancelar</button>
          <button className="btn btn-primary" onClick={verificarPin} disabled={pin.length < 4}>Ingresar</button>
        </>}>
        <div className="form-stack">
          {pinError && <div className="notice notice-danger">{pinError}</div>}
          <div className="field"><label>PIN corporativo</label>
            <input className="input" inputMode="numeric" maxLength={8} autoFocus value={pin} onChange={(e) => setPin(e.target.value)} placeholder="Ej. 1234" />
          </div>
        </div>
      </Modal>
    </div>
  );
}
