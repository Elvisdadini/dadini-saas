import { createContext, useCallback, useContext, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { puede, useAuth } from './auth';
import { api } from './api';
import { AlertTriangle, Check, Clock3, Info, Loader2, X } from 'lucide-react';
import { avisoDeError, detallarAviso } from './avisos';

const ToastContext = createContext(null);

export function ToastProvider({ children }) {
  const [items, setItems] = useState([]);
  const navigate = useNavigate();

  const dismiss = useCallback((id) => setItems((prev) => prev.filter((t) => t.id !== id)), []);

  const toast = useCallback((mensaje, tono = 'success') => {
    let aviso;
    if (mensaje instanceof Error) {
      aviso = { ...avisoDeError(mensaje), tipo: mensaje.aviso?.tipo || 'error' };
    } else if (mensaje && typeof mensaje === 'object') {
      aviso = {
        tipo: mensaje.tipo || 'info', titulo: mensaje.titulo || 'Aviso',
        causa: mensaje.causa || '', solucion: mensaje.solucion || '', accion: mensaje.accion || null,
      };
    } else {
      const texto = String(mensaje || '');
      const detalle = tono === 'error' ? detallarAviso(0, texto) : null;
      aviso = detalle && detalle.codigo !== 'ERROR'
        ? { ...detalle, tipo: 'error' }
        : { tipo: tono, titulo: texto, causa: '', solucion: '', accion: null };
    }
    const id = `${Date.now()}-${Math.random()}`;
    setItems((prev) => [...prev, { id, aviso }]);
    window.setTimeout(() => dismiss(id), aviso.tipo === 'pendiente' ? 7000 : 5200);
  }, [dismiss]);

  toast.error = (error) => toast(error);
  toast.exito = (titulo, detalle, accion) => toast({ tipo: 'exito', titulo, causa: detalle || '', accion });
  toast.pendiente = (titulo, detalle, accion) => toast({
    tipo: 'pendiente', titulo, causa: detalle || '', solucion: 'Se enviará automáticamente al volver la red.', accion,
  });

  return (
    <ToastContext.Provider value={toast}>
      {children}
      <div className="toast-stack" aria-live="polite" aria-atomic="false">
        {items.map(({ id, aviso }) => (
          <div key={id} className={`toast toast-${aviso.tipo}`} role="status">
            <span className="toast-icon">
              {aviso.tipo === 'error' ? <AlertTriangle size={17} />
                : aviso.tipo === 'pendiente' ? <Clock3 size={17} />
                  : aviso.tipo === 'info' ? <Info size={17} /> : <Check size={17} />}
            </span>
            <div className="toast-cuerpo">
              <strong>{aviso.titulo}</strong>
              {aviso.causa && aviso.causa !== aviso.titulo && <p>{aviso.causa}</p>}
              {aviso.solucion && <small className="toast-solucion">Solución: {aviso.solucion}</small>}
              {aviso.accion?.ruta && (
                <button className="btn btn-sm btn-soft mt-8" onClick={() => {
                  navigate(aviso.accion.ruta); dismiss(id);
                }}>{aviso.accion.label || 'Ir al módulo'}</button>
              )}
            </div>
            <button onClick={() => dismiss(id)} aria-label="Cerrar"><X size={14} /></button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext);
}

export function Modal({ open, onClose, title, subtitle, children, footer, size = 'md' }) {
  const dialogo = useRef(null);
  const tituloId = useId();
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useEffect(() => {
    if (!open) return undefined;
    const anterior = document.activeElement;
    const onKey = (e) => {
      if (e.key === 'Escape') onCloseRef.current?.();
      // Trampa de foco mínima: Tab no sale del diálogo mientras está abierto.
      if (e.key === 'Tab' && dialogo.current) {
        const focusables = [...dialogo.current.querySelectorAll('button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [href], [tabindex]:not([tabindex="-1"])')]
          .filter((el) => el.offsetParent !== null);
        if (!focusables.length) return;
        const primero = focusables[0];
        const ultimo = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === primero) { e.preventDefault(); ultimo.focus(); }
        else if (!e.shiftKey && document.activeElement === ultimo) { e.preventDefault(); primero.focus(); }
      }
    };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    const foco = dialogo.current?.querySelector('input:not([disabled]), select:not([disabled]), textarea:not([disabled])') || dialogo.current;
    foco?.focus?.();
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
      if (anterior && document.contains(anterior)) anterior.focus?.();
    };
  }, [open]);

  if (!open) return null;
  return createPortal(
    <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose?.(); }}>
      <div ref={dialogo} className={`modal modal-${size}`} role="dialog" aria-modal="true" aria-labelledby={tituloId} tabIndex={-1}>
        <div className="modal-head">
          <div>
            <h3 id={tituloId}>{title}</h3>
            {subtitle && <p>{subtitle}</p>}
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="Cerrar"><X size={18} /></button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

export function Spinner({ label = 'Cargando información…' }) {
  return (
    <div className="loading-block">
      <Loader2 size={22} className="spin" />
      <span>{label}</span>
    </div>
  );
}

export function SkeletonRows({ rows = 5 }) {
  return (
    <div className="skeleton-list">
      {Array.from({ length: rows }).map((_, i) => <div key={i} className="skeleton-row" />)}
    </div>
  );
}

export function EmptyState({ icon: Icon = Info, title, message, action }) {
  return (
    <div className="empty-state">
      <span className="empty-icon"><Icon size={24} /></span>
      <h4>{title}</h4>
      {message && <p>{message}</p>}
      {action}
    </div>
  );
}

export function PageHeader({ eyebrow, title, subtitle, actions }) {
  return (
    <div className="page-head">
      <div>
        {eyebrow && <span className="eyebrow">{eyebrow}</span>}
        <h1>{title}</h1>
        {subtitle && <p>{subtitle}</p>}
      </div>
      {actions && <div className="page-actions">{actions}</div>}
    </div>
  );
}

const TONES = {
  pendiente: ['amber', 'Pendiente'],
  preparando: ['blue', 'Preparando'],
  enviado: ['purple', 'Enviado'],
  entregado: ['green', 'Entregado'],
  cancelado: ['red', 'Cancelado'],
  pagado: ['green', 'Pagado'],
  parcial: ['blue', 'Parcial'],
  anulado: ['gray', 'Anulado'],
  programada: ['blue', 'Programada'],
  en_camino: ['amber', 'En camino'],
  completada: ['green', 'Completada'],
  cancelada: ['red', 'Cancelada'],
  fallida: ['red', 'Fallida'],
  entregada: ['green', 'Entregada'],
  operativo: ['green', 'Operativo'],
  mantenimiento: ['amber', 'Mantenimiento'],
  activo: ['green', 'Activo'],
  inactivo: ['gray', 'Inactivo'],
  mayorista: ['purple', 'Mayorista'],
  minorista: ['blue', 'Minorista'],
  efectivo: ['green', 'Efectivo'],
  qr: ['blue', 'QR'],
  transferencia: ['purple', 'Transferencia'],
  credito: ['amber', 'Crédito'],
  mostrador: ['gray', 'Mostrador'],
  delivery: ['orange', 'Delivery'],
  ruta: ['purple', 'Ruta'],
  whatsapp: ['green', 'WhatsApp'],
  tienda_virtual: ['orange', 'Venta VT'],
  entrada: ['green', 'Entrada'],
  salida: ['red', 'Salida'],
  transferencia_salida: ['amber', 'Transf. salida'],
  transferencia_entrada: ['blue', 'Transf. entrada'],
};

export function Estado({ valor, label }) {
  const [tone, text] = TONES[valor] || ['gray', label || valor];
  return <span className={`badge badge-${tone}`}><i className="dot" />{label || text}</span>;
}

export function Badge({ tone = 'gray', children }) {
  return <span className={`badge badge-${tone}`}>{children}</span>;
}

export function Money({ value, className = '' }) {
  const n = Number(value) || 0;
  return <span className={`money ${className}`}>Bs {n.toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>;
}

export function Num({ value }) {
  return (Number(value) || 0).toLocaleString('es-BO');
}

export function Fecha({ value, time = false, short = false }) {
  if (!value) return <span className="muted">—</span>;
  const raw = String(value);
  // Las fechas sin hora ("2026-11-21") se interpretan como UTC y pueden
  // mostrar el día anterior en Bolivia (UTC-4). Las anclamos al mediodía local.
  const date = /^\d{4}-\d{2}-\d{2}$/.test(raw) ? new Date(`${raw}T12:00:00`) : new Date(value);
  if (Number.isNaN(date.getTime())) return <span>{value}</span>;
  const opts = short ? { day: '2-digit', month: '2-digit' } : { day: '2-digit', month: 'short', year: 'numeric' };
  return (
    <span>
      {date.toLocaleDateString('es-BO', opts)}
      {time && ` · ${date.toLocaleTimeString('es-BO', { hour: '2-digit', minute: '2-digit' })}`}
    </span>
  );
}

export function Avatar({ name = '', size = 36, tone = 'navy' }) {
  const initials = name.split(' ').filter(Boolean).slice(0, 2).map((p) => p[0]).join('').toUpperCase();
  return <span className={`avatar avatar-${tone}`} style={{ width: size, height: size, fontSize: size * 0.36 }}>{initials || 'D'}</span>;
}

// Toda tarjeta lleva al módulo de su indicador. Las páginas pueden pasar un
// onClick propio para abrir un detalle más específico (pestaña, filtro, etc.).
const RUTAS_POR_TARJETA = [
  [/arqueo|facturado|impuesto|libro|contabilidad/i, '/contabilidad'],
  [/caja/i, '/caja'],
  [/cobrado recientemente|pago reciente|comprobante/i, '/cobranzas'],
  [/cobranza|por cobrar|vencid|mora|saldo pendiente/i, '/cobranzas'],
  [/pedido|venta|ticket|factura emitida/i, '/ventas'],
  [/cliente/i, '/clientes'],
  [/kardex|lote|vencimiento/i, '/inventario/kardex'],
  [/visita|agenda/i, '/ventas/agenda'],
  [/entrega|ruta|distribuci|en camino/i, '/distribucion'],
  [/devoluci/i, '/inventario/devoluciones'],
  [/cambio de producto/i, '/cambios'],
  [/promoci/i, '/inventario/promociones'],
  [/conteo/i, '/inventario/conteo'],
  [/producto|stock|inventario|reposici/i, '/inventario'],
  [/demanda/i, '/compras/demanda'],
  [/gasto|combustible|material de oficina/i, '/compras/gastos'],
  [/pago|orden de compra|compra/i, '/compras/ordenes'],
  [/proveedor/i, '/compras/proveedores'],
  [/sueldo|boleta|nómina|nomina/i, '/compras/nomina'],
  [/utilidad|rentabilidad|margen/i, '/reportes/rentabilidad'],
  [/avance mensual|objetivo|meta/i, '/ventas/objetivos'],
  [/catálogo|catalogo/i, '/catalogo'],
  [/camión|camion/i, '/mi-camion'],
  [/mi reporte|mi avance/i, '/mi-reporte'],
  [/crm|cliente 360|scoring/i, '/crm'],
  [/panel general|dashboard|resumen operativo/i, '/dashboard'],
  [/reporte/i, '/reportes'],
  [/auditor|permiso|usuario|administr/i, '/administracion'],
  [/sucursal|empresa/i, '/administracion/sucursales'],
  [/qr de pago/i, '/administracion/personalizacion'],
];

export function rutaDeTarjeta(label = '') {
  const encontrado = RUTAS_POR_TARJETA.find(([expresion]) => expresion.test(String(label)));
  return encontrado ? encontrado[1] : '/dashboard';
}

function moduloDeRuta(ruta = '') {
  if (ruta.startsWith('/inventario')) return 'inventario';
  if (ruta.startsWith('/compras')) return 'compras';
  if (ruta.startsWith('/ventas')) return 'ventas';
  const fijas = {
    '/contabilidad': 'contabilidad', '/caja': 'caja', '/cobranzas': 'cobranzas',
    '/clientes': 'clientes', '/distribucion': 'distribucion', '/cambios': 'cambios',
    '/reportes': 'reportes', '/bi': 'bi', '/mi-reporte': 'mi_reporte',
  };
  return fijas[ruta] || '';
}

export function StatCard({ label, value, hint, icon: Icon, tone = 'orange', trend, onClick }) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const toast = useToast();
  const ruta = onClick ? null : rutaDeTarjeta(label);
  const permitido = !ruta || puede(user, moduloDeRuta(ruta));
  const destino = onClick || (() => {
    if (!permitido) return toast('No tienes acceso a este módulo.', 'error');
    navigate(ruta);
  });
  return (
    <button type="button" className="stat-card clickable" onClick={destino} title={permitido ? `Ver detalle de ${label}` : `${label} · sin acceso`}>
      <div className="stat-top">
        <span className={`stat-icon stat-${tone}`}>{Icon && <Icon size={19} />}</span>
        {trend !== undefined && (
          <span className={`trend ${trend >= 0 ? 'up' : 'down'}`}>{trend >= 0 ? '▲' : '▼'} {Math.abs(trend).toFixed(1)}%</span>
        )}
      </div>
      <strong>{value}</strong>
      <span className="stat-label">{label}</span>
      {hint && <span className="stat-hint">{hint}</span>}
    </button>
  );
}

export function Tabs({ tabs, active, onChange }) {
  return (
    <div className="tabs" role="tablist">
      {tabs.map((tab) => (
        <button
          key={tab.value}
          role="tab"
          aria-selected={active === tab.value}
          className={active === tab.value ? 'active' : ''}
          onClick={() => onChange(tab.value)}
          type="button"
        >
          {tab.label}
          {tab.count !== undefined && <span className="tab-count">{tab.count}</span>}
        </button>
      ))}
    </div>
  );
}

export function ProgressBar({ value = 0, tone = 'orange' }) {
  return (
    <div className="progress">
      <span className={`progress-fill progress-${tone}`} style={{ width: `${Math.min(100, Math.max(0, value))}%` }} />
    </div>
  );
}

export function CambiarClaveModal({ open, onClose, onGuardado }) {
  const toast = useToast();
  const [actual, setActual] = useState('');
  const [nueva, setNueva] = useState('');
  const [rep, setRep] = useState('');
  const [busy, setBusy] = useState(false);
  const guardar = async () => {
    setErrorLocal('');
    if (nueva.length < 8) return setErrorLocal('La nueva contraseña debe tener al menos 8 caracteres.');
    if (nueva !== rep) return setErrorLocal('Las contraseñas nuevas no coinciden.');
    setBusy(true);
    try {
      await api.put('/auth/password', { actual, nueva });
      toast.exito('Contraseña actualizada', 'Ya puedes seguir usando el sistema con tu nueva clave.');
      setActual(''); setNueva(''); setRep('');
      onGuardado?.(); onClose?.();
    } catch (error) { toast(error); } finally { setBusy(false); }
  };
  const [errorLocal, setErrorLocal] = useState('');
  return (
    <Modal open={open} onClose={onClose} title="Cambiar contraseña" subtitle="Usa al menos 8 caracteres. Se aplica de inmediato." size="sm"
      footer={<><button className="btn btn-ghost" onClick={onClose}>Cancelar</button><button className="btn btn-primary" onClick={guardar} disabled={busy}>{busy ? 'Guardando…' : 'Guardar contraseña'}</button></>}>
      <div className="form-stack">
        {errorLocal && <div className="notice notice-danger"><AlertTriangle size={14} /> {errorLocal}</div>}
        <div className="field"><label>Contraseña actual</label><input className="input" type="password" autoComplete="current-password" value={actual} onChange={(e) => setActual(e.target.value)} /></div>
        <div className="field"><label>Nueva contraseña</label><input className="input" type="password" autoComplete="new-password" value={nueva} onChange={(e) => setNueva(e.target.value)} /></div>
        <div className="field"><label>Repetir nueva contraseña</label><input className="input" type="password" autoComplete="new-password" value={rep} onChange={(e) => setRep(e.target.value)} /></div>
      </div>
    </Modal>
  );
}

export function Confirm({ open, onClose, onConfirm, title = '¿Confirmas esta acción?', message, danger = false, loading = false }) {
  return (
    <Modal
      open={open}
      onClose={loading ? undefined : onClose}
      title={title}
      subtitle={message}
      size="sm"
      footer={(
        <>
          <button className="btn btn-ghost" onClick={onClose}>Cancelar</button>
          <button className={`btn ${danger ? 'btn-danger' : 'btn-primary'}`} onClick={onConfirm} disabled={loading}>
            {loading ? 'Procesando…' : 'Confirmar'}
          </button>
        </>
      )}
    >
      <div className={`confirm-icon ${danger ? 'danger' : ''}`}><AlertTriangle size={24} /></div>
    </Modal>
  );
}
