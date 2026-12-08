import { useEffect, useRef, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  BadgePercent, Bell, BarChart3, Building2, ChevronDown, ClipboardList, Crown, LayoutDashboard, LogOut, Menu, Palette, Receipt, Tag, Target, TrendingUp, Undo2,
  MapPin, Package, PackageCheck, Search, Settings, ShoppingCart, Truck, Users, Wallet, X, UserRound, Lock,
  FileText, ArrowUpRight, CheckCircle2, AlertTriangle, RefreshCw, Crosshair, WifiOff, CloudUpload, MessageCircle, HeartHandshake, Moon, Sun,
} from 'lucide-react';
import { api, contarCola, descartarColaItem, listarCola, reenviarCola } from '../api';
import { useAuth, puede, ROL_LABEL } from '../auth';
import { esApk } from '../imagen';
import { Avatar, Badge, CambiarClaveModal, Modal, useToast } from '../ui';
import BrandStyle from './BrandStyle';
import AsistenteIA from './AsistenteIA';
import Onboarding from './Onboarding';

const NAV = [
  { group: 'Principal', items: [
    { to: '/', label: 'Dashboard', icon: LayoutDashboard, key: 'dashboard', end: true },
    { to: '/bi', label: 'Tablero por rol', icon: BarChart3, key: 'dashboard' },
  ] },
  {
    group: 'Operación',
    items: [
      { to: '/ventas', label: 'Ventas', icon: ShoppingCart, key: 'ventas', badge: 'pendientes' },

      { to: '/ventas/agenda', label: 'Mi agenda de visitas', icon: MapPin, key: 'ventas', roles: ['preventista'] },
      { to: '/ventas/rutas', label: 'Rutas y zonas de venta', icon: MapPin, key: 'rutas_venta' },
      { to: '/ventas/zonas-mapa', label: 'Mapa de zonas', icon: Crosshair, key: 'rutas_venta' },
      { to: '/ventas/objetivos', label: 'Generar objetivos', icon: Target, key: 'objetivos' },
      { to: '/mi-camion', label: 'Mi camión', icon: Truck, key: 'mi_camion', roles: ['vendedor_camion', 'admin', 'dueno'] },
      { to: '/cambios', label: 'Cambios de producto', icon: Undo2, key: 'cambios' },
      { to: '/clientes', label: 'Clientes', icon: Users, key: 'clientes' },
      { to: '/clientes/categorias', label: 'Categorías', icon: Tag, key: 'clientes' },
      { to: '/cobranzas', label: 'Cobranzas', labelVendedor: 'Mis créditos', icon: Wallet, key: 'cobranzas', alert: 'vencidas' },
    ],
  },
  { group: 'Logística', items: [
    { to: '/distribucion', label: 'Distribución', icon: Truck, key: 'distribucion', badge: 'rutas' },
    { to: '/distribucion/programados', label: 'Pedidos programados', icon: ClipboardList, key: 'distribucion' },
  ] },
  { group: 'Compras y rentabilidad', items: [
    { to: '/compras/demanda', label: 'Demanda y reposición', icon: TrendingUp, key: 'compras' },
    { to: '/compras/solicitudes', label: 'Solicitudes de compra', icon: ClipboardList, key: 'compras' },
    { to: '/compras/ordenes', label: 'Órdenes y pagos', icon: Receipt, key: 'compras' },
    { to: '/compras/proveedores', label: 'Proveedores', icon: Truck, key: 'compras' },
    { to: '/compras/gastos', label: 'Gastos', icon: Wallet, key: 'compras' },
    { to: '/compras/nomina', label: 'Sueldos y boletas', icon: Users, key: 'compras' },
    { to: '/reportes/rentabilidad', label: 'Rentabilidad', icon: TrendingUp, key: 'rentabilidad' },
  ] },
  { group: 'Catálogo', items: [
    { to: '/inventario', label: 'Inventario', icon: Package, key: 'inventario' },
    { to: '/inventario/kardex', label: 'Kardex y lotes', icon: ClipboardList, key: 'inventario' },
    { to: '/inventario/precios', label: 'Actualizar precios', icon: Tag, key: 'inventario' },
    { to: '/inventario/conteo', label: 'Conteo de inventario', icon: ClipboardList, key: 'inventario' },
    { to: '/catalogo', label: 'Generar catálogo', icon: FileText, key: 'catalogo' },
    { to: '/inventario/preparado', label: 'Preparado de carga', icon: PackageCheck, key: 'inventario' },
    { to: '/inventario/promociones', label: 'Promociones', icon: BadgePercent, key: 'inventario' },
    { to: '/inventario/almacenes-moviles', label: 'Almacenes móviles', icon: Truck, key: 'inventario' },
    { to: '/inventario/devoluciones', label: 'Devoluciones', icon: Undo2, key: 'devoluciones' },
  ] },
  { group: 'Análisis', items: [
    { to: '/mi-reporte', label: 'Mi reporte', icon: ClipboardList, key: 'mi_reporte', roles: ['ventas', 'preventista', 'vendedor_camion', 'distribucion', 'cobranzas'] },
    { to: '/reportes', label: 'Reportes', icon: BarChart3, key: 'reportes' },
    { to: '/reportes/automatico', label: 'Reportes automáticos', icon: MessageCircle, key: 'reportes' },
    { to: '/crm', label: 'CRM 360', icon: HeartHandshake, key: 'clientes' },
  ] },
  {
    group: 'Contabilidad',
    items: [
      { to: '/contabilidad', label: 'Contabilidad', icon: Receipt, key: 'contabilidad' },
      { to: '/caja', label: 'Caja y arqueo', icon: Wallet, key: 'caja', roles: ['contador', 'admin', 'dueno', 'supervisor', 'ventas', 'cobranzas'] },
    ],
  },
  {
    group: 'Sistema',
    items: [
      { to: '/dueno', label: 'Panel del dueño', icon: Crown, key: 'dueno', roles: ['dueno'] },
      { to: '/administracion', label: 'Administración', icon: Settings, key: 'administracion' },
      { to: '/administracion/sucursales', label: 'Sucursales', icon: Building2, key: 'sucursales', roles: ['dueno'] },
      { to: '/facturacion', label: 'Facturación SIAT', icon: Receipt, key: 'administracion' },
      { to: '/administracion/personalizacion', label: 'Marca y APK', icon: Palette, key: 'administracion' },
      { to: '/administracion/permisos', label: 'Roles y permisos', icon: Lock, key: 'administracion' },
    ],
  },
];

// Interfaz propia para celular/tablet (WebView de la APK o pantallas < 900 px).
// Usa exactamente el mismo NAV y la misma función puede(): ningún módulo
// aparece si el administrador no lo autorizó. Los datos siguen viniendo de la
// API, que filtra por sucursal/empresa, así una empresa nunca ve otra.
function MovilHub({ children, user, navegar, cerrarSesion, notificaciones, abrirNotificacion, marcarLeidas, miEmpresa, sucursales, sucursalId, cambiarSucursal, pendientes, rutasActivas, vencidas, rutaActual, abrirMenu, setAbrirMenu, ventasPeriodo, enLinea, colaPendiente, sincronizando, reenviarCola, apk, hayApkNueva, verPendientes, cambiarClave }) {
  const [busqueda, setBusqueda] = useState('');
  const [notifAbierta, setNotifAbierta] = useState(false);
  const [perfilAbierto, setPerfilAbierto] = useState(false);
  const esInicio = rutaActual === '/';
  // En la app el análisis es personal: solo Mi reporte, nunca los reportes
  // generales ni los automáticos de la empresa.
  const grupos = NAV.map((grupo) => ({
    ...grupo,
    items: grupo.items
      .filter((item) => grupo.group !== 'Análisis' || item.to === '/mi-reporte')
      .filter((item) => puede(user, item.key) && (!item.roles || item.roles.includes(user?.rol) || ['admin', 'dueno'].includes(user?.rol))),
  })).filter((grupo) => grupo.items.length);
  const todos = grupos.flatMap((g) => g.items);
  const filtrados = busqueda.trim()
    ? todos.filter((i) => `${etiquetaNav(i, user)} ${PAGE_TITLES[i.to]?.[1] || ''}`.toLowerCase().includes(busqueda.trim().toLowerCase()))
    : todos;
  const visibles = abrirMenu || busqueda.trim() ? filtrados : todos.slice(0, 0);

  const tarjeta = (item) => {
    const Icono = item.icon;
    const numero = item.badge === 'pendientes' ? pendientes : item.badge === 'rutas' ? rutasActivas : 0;
    const alerta = item.alert === 'vencidas' ? vencidas : 0;
    return (
      <button key={item.to} className="movil-card" onClick={() => { navegar(item.to); setAbrirMenu(false); setBusqueda(''); }}>
        <span className="movil-card-icon"><Icono size={20} /></span>
        <strong>{etiquetaNav(item, user)}</strong>
        <small>{PAGE_TITLES[item.to]?.[1] || 'Ver módulo'}</small>
        {(numero > 0 || alerta > 0) && <span className="movil-card-badge">{numero || alerta}</span>}
      </button>
    );
  };

  return (
    <div className="movil-app">
      <BrandStyle />
      {(!enLinea || colaPendiente > 0 || sincronizando) && (
        <div className={`banner-conexion ${enLinea ? 'sync' : 'off'}`}>
          {enLinea ? <CloudUpload size={15} /> : <WifiOff size={15} />}
          <span>
            {!enLinea ? `Sin conexión · ${colaPendiente} cambio(s) guardado(s)`
              : sincronizando ? `Enviando cambios ${sincronizando.actual}/${sincronizando.total}…`
                : `${colaPendiente} cambio(s) pendiente(s)`}
          </span>
          {enLinea && colaPendiente > 0 && !sincronizando && <>
            <button className="btn btn-sm" onClick={verPendientes}>Ver pendientes</button>
            <button className="btn btn-sm" onClick={() => reenviarCola()}>Reenviar ahora</button>
          </>}
        </div>
      )}
      {hayApkNueva && apk?.url && (
        <div className="notice notice-info" style={{ margin: '8px 12px 0' }}>
          App nueva: versión {apk.version}. <a href={apk.url}>Actualizar APK</a>
        </div>
      )}
      <header className="movil-header">
        <div className="movil-header-row">
          <button className="movil-brand" onClick={() => navegar('/dashboard')}>
            <img src="/logo-dadini-icon.png" alt="DADINI" />
            <span><strong>DADINI</strong><small>{miEmpresa?.empresa || user?.empresa?.nombre || 'Gestión SaaS'}</small></span>
          </button>
          <div className="movil-header-actions">
            <button className="movil-icon" aria-label="Notificaciones" onClick={() => setNotifAbierta(true)}>
              <Bell size={19} />{notificaciones.length > 0 && <i />}
            </button>
            <button className="movil-icon" aria-label="Mi cuenta" onClick={() => setPerfilAbierto(true)}><UserRound size={19} /></button>
          </div>
        </div>
        <div className="movil-search"><Search size={15} /><input value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder="Buscar una función…" /></div>
        {sucursales.length > 1 && (
          <select className="movil-sucursal" value={sucursalId || ''} onChange={(e) => cambiarSucursal(e.target.value)}>
            {sucursales.map((s) => <option key={s.id} value={s.id}>{s.nombre}</option>)}
          </select>
        )}
      </header>

      {esInicio && !busqueda.trim() && !abrirMenu && (
        <section className="movil-resumen">
          <button onClick={() => navegar('/ventas')}><span>Ventas del período</span><strong>Bs {Number(ventasPeriodo || 0).toFixed(2)}</strong></button>
          {puede(user, 'administracion') && <button onClick={() => navegar('/administracion')}><span>Usuarios</span><strong>{miEmpresa?.usuarios?.total ?? 0}{miEmpresa?.usuarios?.limites?.usuarios ? `/${miEmpresa.usuarios.limites.usuarios}` : ''}</strong></button>}
          {puede(user, 'sucursales') && <button onClick={() => navegar('/administracion/sucursales')}><span>Vigencia</span><strong>{miEmpresa?.dias_restantes != null ? `${miEmpresa.dias_restantes} días` : 'Sin límite'}</strong></button>}
        </section>
      )}

      <main className="movil-main">
        {esInicio && !busqueda.trim() && !abrirMenu && (
          <>
            <div className="movil-section-head"><h2>Tus funciones</h2><button onClick={() => { setAbrirMenu(false); document.querySelector('.movil-search input')?.focus(); }}>Buscar función <Search size={13} /></button></div>
            {grupos.map((grupo) => (
              <section key={grupo.group} className="movil-grupo">
                <h3>{grupo.group}</h3>
                <div className="movil-grid">{grupo.items.map(tarjeta)}</div>
              </section>
            ))}
          </>
        )}
        {(abrirMenu || busqueda.trim()) && (
          <>
            <div className="movil-section-head"><h2>{busqueda.trim() ? `Resultados para “${busqueda}”` : 'Todas las funciones'}</h2><button onClick={() => { setAbrirMenu(false); setBusqueda(''); }}>Cerrar <X size={13} /></button></div>
            {visibles.length ? <div className="movil-grid">{visibles.map(tarjeta)}</div> : <p className="movil-vacio">No hay funciones con ese nombre.</p>}
          </>
        )}
        {!esInicio && <div className="movil-pagina">{children}</div>}
      </main>

      <nav className="movil-bottom">
        <button className={esInicio && !abrirMenu ? 'active' : ''} onClick={() => { navegar('/dashboard'); setAbrirMenu(false); }}><LayoutDashboard size={19} /><span>Inicio</span></button>
        {puede(user, 'venta_nueva') && <button className={rutaActual === '/ventas/nueva' ? 'active' : ''} onClick={() => { navegar('/ventas/nueva'); setAbrirMenu(false); setBusqueda(''); }}><ShoppingCart size={19} /><span>Vender</span></button>}
        {puede(user, 'mi_reporte') && <button className={rutaActual === '/mi-reporte' ? 'active' : ''} onClick={() => { navegar('/mi-reporte'); setAbrirMenu(false); setBusqueda(''); }}><BarChart3 size={19} /><span>Mi reporte</span></button>}
        <button className={abrirMenu ? 'active' : ''} onClick={() => setAbrirMenu((v) => !v)}><Menu size={19} /><span>Funciones</span></button>
      </nav>

      <Modal open={notifAbierta} onClose={() => setNotifAbierta(false)} title="Notificaciones" footer={notificaciones.length ? <button className="btn btn-ghost" onClick={() => { marcarLeidas(); setNotifAbierta(false); }}>Marcar leídas</button> : null}>
        {!notificaciones.length && <p className="small muted">Todo al día.</p>}
        {notificaciones.map((n) => <button key={n.id} className="btn btn-ghost btn-block" onClick={() => { abrirNotificacion(n); setNotifAbierta(false); }}><strong>{n.titulo}</strong><span className="cell-sub">{n.detalle}</span></button>)}
      </Modal>
      <Modal open={perfilAbierto} onClose={() => setPerfilAbierto(false)} title={user?.nombre || 'Mi cuenta'} subtitle={ROL_LABEL[user?.rol] || user?.rol}
        footer={<>
          <button className="btn btn-outline" onClick={() => { setPerfilAbierto(false); cambiarClave(); }}><Lock size={14} /> Cambiar contraseña</button>
          <button className="btn btn-danger-soft" onClick={cerrarSesion}><LogOut size={14} /> Cerrar sesión</button>
        </>}>
        <div className="form-stack">
          <div className="mini-stat"><span>Empresa</span><strong>{miEmpresa?.empresa || '—'}</strong></div>
          <div className="mini-stat"><span>Módulos activos</span><strong>{(miEmpresa?.modulos || []).join(', ') || 'Según permisos'}</strong></div>
          <p className="hint">Creado por DADINI S STORE</p>
        </div>
      </Modal>
    </div>
  );
}

const ROLES_MIS = ['ventas', 'preventista', 'vendedor_camion', 'distribucion', 'cobranzas'];
const ETIQUETAS_MIS = {
  '/ventas': 'Mis ventas',
  '/clientes': 'Mis clientes',
  '/clientes/categorias': 'Mis categorías',
  '/catalogo': 'Catálogo',
  '/ventas/rutas': 'Mis rutas y zonas',
  '/ventas/zonas-mapa': 'Mis zonas',
  '/ventas/objetivos': 'Mis objetivos',
  '/cobranzas': 'Mis cobranzas',
  '/inventario/devoluciones': 'Mis devoluciones',
  '/distribucion': 'Mis entregas',
  '/distribucion/programados': 'Mis pedidos programados',
};

function etiquetaNav(item, user) {
  if (item.to === '/cobranzas' && ['ventas', 'preventista'].includes(user?.rol)) return 'Mis créditos';
  if (ROLES_MIS.includes(user?.rol) && ETIQUETAS_MIS[item.to]) return ETIQUETAS_MIS[item.to];
  return item.label;
}

function destinoNotificacion(nota) {
  if (nota?.ruta) return nota.ruta;
  const texto = `${nota?.tipo || ''} ${nota?.titulo || ''}`.toLowerCase();
  if (/empresa|sucursal/.test(texto)) return '/administracion/sucursales';
  if (/vencimiento|kardex|lote/.test(texto)) return '/inventario/kardex';
  if (/carga|entrega|ruta|distribuc/.test(texto)) return '/distribucion';
  if (/cobranza|cobro|mora/.test(texto)) return '/cobranzas';
  if (/visita/.test(texto)) return '/ventas/agenda';
  if (/stock|inventario|producto/.test(texto)) return '/inventario';
  if (/pedido|venta|factura|qr/.test(texto)) return '/ventas/nueva';
  if (/objetivo|reporte/.test(texto)) return '/mi-reporte';
  if (/contabilidad|impuesto|libro|arqueo/.test(texto)) return '/contabilidad';
  return '/';
}

function tituloSegunRol(ruta, titulo, user) {
  if (!ROLES_MIS.includes(user?.rol) || !ETIQUETAS_MIS[ruta]) return titulo;
  if (ruta === '/catalogo') return ['Catálogo', 'Ver, compartir y descargar catálogos'];
  return [ETIQUETAS_MIS[ruta], 'Solo los registros asignados a ti'];
}

const PAGE_TITLES = {
  '/': ['Panel general', 'Resumen operativo'],
  '/bi': ['Tablero por rol', 'Métricas según tu responsabilidad'],
  '/ventas': ['Ventas', 'Pedidos y facturación'],
  '/ventas/nueva': ['Nueva venta', 'Punto de venta'],
  '/inventario/preparado': ['Preparado de carga', 'Cierre y carga de camión'],
  '/ventas/agenda': ['Mi agenda de visitas', 'Preventa por ruta y día'],
  '/ventas/rutas': ['Rutas y zonas de venta', 'Días de visita, vendedores y distribuidores'],
  '/ventas/zonas-mapa': ['Mapa de zonas', 'Cuadrantes, clientes fuera de zona y reasignación'],
  '/ventas/objetivos': ['Generar objetivos', 'Metas mensuales'],
  '/mi-camion': ['Mi camión', 'Stock, solicitudes y devoluciones'],
  '/clientes': ['Clientes', 'Cartera comercial'],
  '/cambios': ['Cambios de producto', 'Registro y verificación por distribución'],
  '/clientes/categorias': ['Categorías de clientes', 'Descuentos y precios'],
  '/cobranzas': ['Cobranzas', 'Cuentas por cobrar'],
  '/caja': ['Caja y arqueo', 'Apertura, movimientos y cierre'],
  '/facturacion': ['Facturación SIAT', 'Normativa vigente y facturas'],
  '/distribucion': ['Distribución', 'Rutas y entregas'],
  '/distribucion/programados': ['Pedidos programados', 'Entregas del día siguiente'],
  '/compras/solicitudes': ['Solicitudes de compra', 'Reposición de inventario'],
  '/compras/demanda': ['Demanda y reposición', 'Predicción por historial de ventas'],
  '/compras/ordenes': ['Órdenes y pagos', 'Compras a proveedores'],
  '/compras/proveedores': ['Proveedores', 'Configuración de proveedores'],
  '/compras/gastos': ['Gastos', 'Tipos y movimientos'],
  '/compras/nomina': ['Sueldos y boletas', 'Planilla mensual'],
  '/reportes/rentabilidad': ['Rentabilidad', 'Dashboard financiero'],
  '/inventario': ['Inventario', 'Productos y almacenes'],
  '/inventario/kardex': ['Kardex y lotes', 'Lotes, vencimientos y movimientos FEFO'],
  '/inventario/precios': ['Actualizar precios', 'Cambio masivo de precios y costos'],
  '/inventario/conteo': ['Conteo de inventario', 'Conteo físico, responsables y congelamiento'],
  '/catalogo': ['Generar catálogo', 'PDF carta para compartir por WhatsApp'],
  '/inventario/promociones': ['Promociones', 'Reglas de venta'],
  '/inventario/almacenes-moviles': ['Almacenes móviles', 'Carga para venta directa'],
  '/inventario/devoluciones': ['Devoluciones', 'Verificación y reingreso'],
  '/reportes': ['Reportes', 'Análisis del negocio'],
  '/contabilidad': ['Contabilidad', 'Libros, impuestos y validaciones'],
  '/mi-reporte': ['Mi reporte', 'Solo mis resultados diarios y mensuales'],
  '/reportes/automatico': ['Reportes automáticos', 'Resumen diario preparado para WhatsApp'],
  '/crm': ['CRM 360', 'Scoring RFM y plan de acción por cliente'],
  '/dueno': ['Panel del dueño', 'Planes, precios y descuentos'],
  '/administracion': ['Administración', 'Configuración del sistema'],
  '/administracion/sucursales': ['Sucursales', 'Aislamiento de datos por cadena'],
  '/administracion/personalizacion': ['Marca y APK', 'Identidad visual y nube'],
  '/administracion/permisos': ['Roles y permisos', 'Modelos de acceso y funciones por usuario'],
};

let cacheResumen = { id: null, en: 0, data: null };
let ultimoAvisoErrorGuardado = '';

export default function Shell({ children }) {
  const { user, plan, branding, apk, refresh, logout, sucursales, sucursalId, cambiarSucursal } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const [tema, setTema] = useState(() => localStorage.getItem('dadini_tema') || 'claro');
  const [resumen, setResumen] = useState(null);
  const [miEmpresa, setMiEmpresa] = useState(null);
  const [errorResumen, setErrorResumen] = useState('');
  const [enLinea, setEnLinea] = useState(typeof navigator === 'undefined' ? true : navigator.onLine);
  const [colaPendiente, setColaPendiente] = useState(0);
  const [sincronizando, setSincronizando] = useState(null);
  const [notifOpen, setNotifOpen] = useState(false);
  const [abrirMenu, setAbrirMenu] = useState(false);
  const [hayApkNueva, setHayApkNueva] = useState(false);
  const [colaAbierta, setColaAbierta] = useState(false);
  const [claveAbierta, setClaveAbierta] = useState(false);
  const [colaDetalle, setColaDetalle] = useState([]);
  const esMovilAhora = () => typeof window !== 'undefined' && (
    !new URLSearchParams(window.location.search).has('escritorio')
    && (/DadiniSaasApp|Android|iPhone|iPad/i.test(navigator.userAgent)
      || window.innerWidth < 900
      || new URLSearchParams(window.location.search).has('movil'))
  );
  const [esMovil, setEsMovil] = useState(esMovilAhora);
  const [userOpen, setUserOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [notifs, setNotifs] = useState([]);
  const [syncOpen, setSyncOpen] = useState(false);
  const [syncProgreso, setSyncProgreso] = useState(null);
  const [syncError, setSyncError] = useState('');
  const notifRef = useRef(null);
  const userRef = useRef(null);

  useEffect(() => {
    setOpen(false);
    setNotifOpen(false);
    setUserOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    // La APK es WebView: avisar cuando el servidor publica una versión mayor.
    const versionActual = '21.0.9';
    setHayApkNueva(Boolean(esApk() && apk?.version && apk.version !== versionActual));
  }, [apk?.version]);

  useEffect(() => {
    document.documentElement.dataset.theme = tema;
    localStorage.setItem('dadini_tema', tema);
    window.dispatchEvent(new CustomEvent('dadini:tema'));
  }, [tema]);

  useEffect(() => {
    const actualizar = () => setColaPendiente(contarCola());
    const online = () => { setEnLinea(true); actualizar(); };
    const offline = () => { setEnLinea(false); actualizar(); };
    const cola = (e) => setColaPendiente(e.detail?.count ?? contarCola());
    const progreso = (e) => setSincronizando(e.detail || null);
    const terminado = (e) => {
      setSincronizando(null);
      setColaPendiente(e.detail?.pendientes ?? contarCola());
      if (e.detail?.errores?.length) {
        toast(`${e.detail.errores.length} cambio(s) no se pudieron enviar: ${e.detail.errores[0].error}`, 'error');
      }
      if (e.detail?.enviadas) {
        ultimoAvisoErrorGuardado = '';
        toast(`${e.detail.enviadas} cambio(s) enviados correctamente`);
        cacheResumen = { id: null, en: 0, data: null };
        api.get('/dashboard?periodo=7d').then((data) => {
          setResumen(data);
          setNotifs(data.notificaciones || []);
        }).catch(() => {});
      }
    };
    window.addEventListener('online', online);
    window.addEventListener('offline', offline);
    window.addEventListener('dadini:cola', cola);
    window.addEventListener('dadini:sincronizando', progreso);
    window.addEventListener('dadini:sincronizado', terminado);
    const errorGuardado = (evento) => {
      const mensaje = evento.detail?.mensaje;
      if (!mensaje || mensaje === ultimoAvisoErrorGuardado) return;
      ultimoAvisoErrorGuardado = mensaje;
      toast(`No se pudo guardar en el servidor: ${mensaje}`, 'error');
    };
    window.addEventListener('dadini:db-error', errorGuardado);
    actualizar();
    return () => {
      window.removeEventListener('online', online);
      window.removeEventListener('offline', offline);
      window.removeEventListener('dadini:cola', cola);
      window.removeEventListener('dadini:sincronizando', progreso);
      window.removeEventListener('dadini:sincronizado', terminado);
      window.removeEventListener('dadini:db-error', errorGuardado);
    };
  }, [toast]);

  useEffect(() => {
    if (!user) return undefined;
    let vivo = true;
    api.get('/mi-empresa').then((data) => { if (vivo) setMiEmpresa(data); }).catch(() => {});
    return () => { vivo = false; };
  }, [user]);

  // El resumen se consulta una vez por usuario y se reutiliza 60 s: navegar
  // por el menú no debe recalcular el dashboard en el servidor.
  useEffect(() => {
    if (!user) return undefined;
    if (cacheResumen.id === user.id && Date.now() - cacheResumen.en < 60_000) {
      setResumen(cacheResumen.data);
      setNotifs(cacheResumen.data?.notificaciones || []);
      return undefined;
    }
    let vivo = true;
    setErrorResumen('');
    api.get('/dashboard?periodo=7d').then((data) => {
      if (!vivo) return;
      cacheResumen = { id: user.id, en: Date.now(), data };
      setResumen(data);
      setNotifs(data.notificaciones || []);
    }).catch((error) => { if (vivo) setErrorResumen(error.message); });
    return () => { vivo = false; };
  }, [user]);

  // Notificacionespush: la APK expone DadiniBridge.notificar; en navegador
  // solo actualiza la campana. Se consulta cada minuto sin bloquear la UI.
  useEffect(() => {
    if (!user) return undefined;
    const clave = 'dadini_notif_last_id';
    let vivo = true;
    const consultar = async () => {
      try {
        const desde = Number(localStorage.getItem(clave) || 0);
        const r = await api.get(`/notificaciones/pendientes?desde_id=${desde}`);
        if (!vivo || !r.notificaciones?.length) return;
        localStorage.setItem(clave, String(r.ultimo_id));
        setNotifs((actual) => [...r.notificaciones, ...actual].slice(0, 20));
        if (window.DadiniBridge?.notificar) {
          r.notificaciones.forEach((n) => window.DadiniBridge.notificar(
            n.titulo, n.detalle, `${window.location.origin}${destinoNotificacion(n)}`,
          ));
        }
      } catch { /* silencioso: es un aviso secundario */ }
    };
    consultar();
    const timer = window.setInterval(consultar, 60_000);
    return () => { vivo = false; window.clearInterval(timer); };
  }, [user]);

  useEffect(() => {
    const onClick = (e) => {
      if (notifRef.current && !notifRef.current.contains(e.target)) setNotifOpen(false);
      if (userRef.current && !userRef.current.contains(e.target)) setUserOpen(false);
    };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, []);

  const markRead = async () => {
    try {
      await api.post('/dashboard/notificaciones/leer', {});
      setNotifs([]);
    } catch (error) {
      toast(error.message, 'error');
    }
  };

  const abrirNotificacion = async (nota) => {
    const destino = destinoNotificacion(nota);
    try { await api.post(`/notificaciones/leer/${nota.id}`, {}); } catch (error) { /* no bloquea la navegación */ }
    setNotifs((actual) => actual.filter((n) => n.id !== nota.id));
    setNotifOpen(false);
    navigate(destino);
  };

  // Sincronización global con progreso: se inicia en el servidor y se sondea
  // el avance para mostrar porcentaje, etapa y errores exactos.
  useEffect(() => {
    if (!syncOpen || !syncProgreso?.activo) return undefined;
    const timer = window.setInterval(async () => {
      try {
        const data = await api.get('/sincronizacion/progreso');
        setSyncProgreso(data);
        if (!data.activo && data.estado !== 'en_curso') {
          toast(data.estado === 'exitoso' ? 'Sincronización exitosa' : 'La sincronización falló', data.estado === 'exitoso' ? 'info' : 'error');
        }
      } catch (error) {
        setSyncError(error.message);
      }
    }, 700);
    return () => window.clearInterval(timer);
  }, [syncOpen, syncProgreso?.activo]);

  const sincronizarGlobal = async () => {
    setSyncOpen(true);
    setSyncError('');
    setSyncProgreso({ activo: true, estado: 'en_curso', porcentaje: 0, etapa: 'Iniciando', mensaje: 'Iniciando sincronización…', errores: [], avisos: [] });
    try {
      const r = await api.post('/sincronizacion/forzar', {});
      if (!r.iniciado) {
        setSyncProgreso(null);
        setSyncError(r.motivo || 'No se pudo iniciar la sincronización.');
      }
    } catch (error) {
      setSyncProgreso(null);
      setSyncError(error.message);
    }
  };

  useEffect(() => {
    const actualizar = () => setEsMovil(esMovilAhora());
    window.addEventListener('resize', actualizar);
    return () => window.removeEventListener('resize', actualizar);
  }, []);

  if (esMovil) {
    return (
      <MovilHub
        children={children}
        user={user}
        navegar={navigate}
        cerrarSesion={logout}
        notificaciones={notifs}
        abrirNotificacion={abrirNotificacion}
        marcarLeidas={markRead}
        miEmpresa={miEmpresa}
        sucursales={sucursales}
        sucursalId={sucursalId}
        cambiarSucursal={cambiarSucursal}
        pendientes={resumen?.kpis?.pedidos_pendientes || 0}
        rutasActivas={resumen?.rutas?.filter((r) => r.estado === 'en_camino').length || 0}
        vencidas={resumen?.kpis?.cobranzas_vencidas || 0}
        rutaActual={location.pathname}
        abrirMenu={abrirMenu}
        setAbrirMenu={setAbrirMenu}
        ventasPeriodo={resumen?.kpis?.ventas_periodo || 0}
        enLinea={enLinea}
        colaPendiente={colaPendiente}
        sincronizando={sincronizando}
        reenviarCola={reenviarCola}
        apk={apk}
        hayApkNueva={hayApkNueva}
        verPendientes={() => { setColaDetalle(listarCola()); setColaAbierta(true); }}
        cambiarClave={() => setClaveAbierta(true)}
      />
    );
  }

  const pageBase = PAGE_TITLES[location.pathname] || (location.pathname.startsWith('/ventas/') ? ['Detalle de venta', 'Ventas'] : location.pathname.startsWith('/distribucion/') ? ['Detalle de ruta', 'Distribución'] : ['DADINI SaaS', 'Panel']);
  const page = tituloSegunRol(location.pathname, pageBase, user);
  const pendientes = resumen?.kpis?.pedidos_pendientes || 0;
  const rutas = resumen?.rutas?.filter((r) => r.estado === 'en_camino').length || 0;
  const vencidas = resumen?.kpis?.cobranzas_vencidas || 0;

  return (
    <div className="app">
      <BrandStyle />
      {hayApkNueva && apk?.url && (
        <div className="notice notice-info" style={{ margin: '10px 18px 0' }}>
          Hay una versión nueva de la app ({apk.version}). <a href={apk.url}>Descargar e instalar</a>
        </div>
      )}
      {(!enLinea || colaPendiente > 0 || sincronizando) && (
        <div className={`banner-conexion ${enLinea ? 'sync' : 'off'}`}>
          {enLinea ? <CloudUpload size={15} /> : <WifiOff size={15} />}
          <span>
            {!enLinea
              ? `Sin conexión · ${colaPendiente} cambio(s) guardado(s) en este dispositivo`
              : sincronizando
                ? `Enviando cambios ${sincronizando.actual}/${sincronizando.total}…`
                : `${colaPendiente} cambio(s) pendiente(s) de enviar`}
          </span>
          {enLinea && colaPendiente > 0 && !sincronizando && (
            <>
              <button className="btn btn-sm" onClick={() => { setColaDetalle(listarCola()); setColaAbierta(true); }}>Ver pendientes</button>
              <button className="btn btn-sm" onClick={() => reenviarCola()}>Reenviar ahora</button>
            </>
          )}
        </div>
      )}
      <aside className={`sidebar ${open ? 'open' : ''}`}>
        <button className="sidebar-brand brand-interactivo" onClick={() => navigate('/dashboard')} title="Ir al Dashboard">
          <img className="brand-logo" src="/logo-dadini-icon.png" alt="DADINI" />
          <div className="brand-copy">
            <strong>DADINI</strong>
            <span>Gestión SaaS</span>
          </div>
        </button>
        <div className="sidebar-scroll">
          {NAV.map((group) => (
            <div key={group.group}>
              <span className="nav-label">{group.group}</span>
              {group.items.filter((item) => puede(user, item.key) && (!item.roles || item.roles.includes(user?.rol) || ['admin', 'dueno'].includes(user?.rol))).map((item) => {
                const Icon = item.icon;
                const badge = item.badge === 'pendientes' ? pendientes : item.badge === 'rutas' ? rutas : 0;
                return (
                  <NavLink key={item.to} to={item.to} end={item.end} className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
                    <Icon size={17} />
                    <span>{etiquetaNav(item, user)}</span>
                    {badge > 0 && <span className="nav-count">{badge}</span>}
                    {item.alert === 'vencidas' && vencidas > 0 && <span className="nav-count" style={{ background: 'var(--red)' }}>{vencidas}</span>}
                  </NavLink>
                );
              })}
            </div>
          ))}
        </div>
        <div className="sidebar-footer">
          <div className="plan-mini">
            <div className="plan-row">
              <strong>{miEmpresa?.empresa || 'DADINI SaaS'}</strong>
              <span>{miEmpresa?.activa === false ? 'Desactivada' : 'Acceso habilitado'}</span>
            </div>
            <div className="plan-bar"><i style={{ width: miEmpresa?.dias_restantes != null && miEmpresa?.vigencia?.hasta
              ? `${Math.max(4, Math.min(100, Number(miEmpresa.dias_restantes) / 365 * 100))}%` : '100%' }} /></div>
            <div className="plan-row">
              <span className="small" title={(miEmpresa?.modulos || []).join(', ')}>{(miEmpresa?.modulos || []).join(' · ') || 'Todos los módulos'}</span>
            </div>
            <div className="plan-row">
              <span>Usuarios {miEmpresa?.usuarios?.total ?? 0}{miEmpresa?.usuarios?.limites?.usuarios ? `/${miEmpresa.usuarios.limites.usuarios}` : ''}</span>
              <span>Faltan {miEmpresa?.usuarios?.restantes?.usuarios ?? '—'}</span>
            </div>
            <div className="plan-row">
              <span>Hasta {miEmpresa?.vigencia?.hasta || 'sin vencimiento'}</span>
              <span>{miEmpresa?.dias_restantes != null ? `${miEmpresa.dias_restantes} días` : 'Sin límite'}</span>
            </div>
          </div>
          <div className="created-by" style={{ fontSize: 10, textAlign: 'right', padding: '0 12px 8px', opacity: 0.75 }}>
            {branding?.creado_por || 'Creado por DADINI S STORE'}
          </div>
          <div className="sidebar-user">
            <Avatar name={user?.nombre} size={32} tone="orange" />
            <div>
              <strong>{user?.nombre}</strong>
              <span>{ROL_LABEL[user?.rol] || user?.rol}</span>
            </div>
            <button className="logout-btn" onClick={logout} title="Cerrar sesión"><LogOut size={15} /></button>
          </div>
        </div>
      </aside>
      {open && <div className="sidebar-overlay" onClick={() => setOpen(false)} />}

      <div className="main">
        <header className="topbar">
          <button className="icon-btn menu-toggle" onClick={() => setOpen(true)} aria-label="Abrir menú"><Menu size={20} /></button>
          <div className="topbar-title">
            <span>{page[1]}</span>
            <strong>{page[0]}</strong>
          </div>
          <GlobalSearch puede={puede} user={user} navigate={navigate} />
          <div className="topbar-actions">
            <button className="icon-btn" title={tema === 'oscuro' ? 'Modo claro' : 'Modo oscuro'} onClick={() => setTema(tema === 'oscuro' ? 'claro' : 'oscuro')}>
              {tema === 'oscuro' ? <Sun size={17} /> : <Moon size={17} />}
            </button>
            {sucursales.length > 1 && (
              <select className="select" value={sucursalId || ''} onChange={(e) => cambiarSucursal(e.target.value)} title="Sucursal activa">
                {sucursales.map((s) => <option key={s.id} value={s.id}>{s.nombre}</option>)}
              </select>
            )}
            <AsistenteIA pagina={page[0]} />
            {puede(user, 'administracion') && (
              <button className="btn btn-outline btn-sm" onClick={sincronizarGlobal} title="Guardar y sincronizar todos los cambios">
                <RefreshCw size={14} /> Sincronizar
              </button>
            )}
            {errorResumen && <button className="btn btn-ghost btn-sm" onClick={() => { cacheResumen = { id: null, en: 0, data: null }; setErrorResumen(''); window.location.reload(); }} title={errorResumen}>Reintentar carga</button>}
            <div style={{ position: 'relative' }} ref={notifRef}>
              <button className="icon-btn" onClick={() => setNotifOpen((v) => !v)} aria-label="Notificaciones" style={{ position: 'relative' }}>
                <Bell size={18} />
                {notifs.length > 0 && <span style={{ position: 'absolute', top: 6, right: 7, width: 7, height: 7, borderRadius: '50%', background: 'var(--orange)' }} />}
              </button>
              {notifOpen && (
                <div className="dropdown" style={{ width: 315 }}>
                  <div className="dropdown-head">
                    <strong>Notificaciones</strong>
                    {notifs.length > 0 && <button onClick={markRead}>Marcar leídas</button>}
                  </div>
                  <div className="notif-list">
                    {notifs.length === 0 && <p style={{ padding: 16, fontSize: 12, color: 'var(--muted)' }}>Todo al día. No tienes alertas pendientes.</p>}
                    {notifs.map((n) => (
                      <button className="notif-item" key={n.id} onClick={() => abrirNotificacion(n)} title={`Ir a ${destinoNotificacion(n)}`}>
                        <span className="notif-dot" />
                        <div>
                          <strong>{n.titulo}</strong>
                          <p>{n.detalle}</p>
                          <small className="notif-destino">Ir a {destinoNotificacion(n)} <ArrowUpRight size={11} /></small>
                        </div>
                      </button>
                    ))}
                  </div>
                  <button className="dropdown-item" onClick={() => { navigate('/dashboard'); setNotifOpen(false); }}>Ver panel completo <ArrowUpRight size={13} style={{ marginLeft: 'auto' }} /></button>
                </div>
              )}
            </div>
            <div style={{ position: 'relative' }} ref={userRef}>
              <button className="topbar-avatar" onClick={() => setUserOpen((v) => !v)}>
                <Avatar name={user?.nombre} size={31} tone="navy" />
                <span className="avatar-copy">
                  <strong>{user?.nombre}</strong>
                  <span>{user?.cargo || ROL_LABEL[user?.rol]}</span>
                </span>
                <ChevronDown size={14} color="#8a9cb0" />
              </button>
              {userOpen && (
                <div className="dropdown">
                  <div style={{ padding: '8px 10px 10px', borderBottom: '1px solid var(--line)', marginBottom: 5 }}>
                    <strong style={{ display: 'block', fontSize: 12.5 }}>{user?.nombre}</strong>
                    <span style={{ fontSize: 10.5, color: 'var(--muted)' }}>{user?.email}</span>
                  </div>
                  <button className="dropdown-item" onClick={() => { setProfileOpen(true); setUserOpen(false); }}><UserRound size={15} /> Mi perfil</button>
                  <button className="dropdown-item" onClick={() => { setClaveAbierta(true); setUserOpen(false); }}><Lock size={15} /> Cambiar contraseña</button>
                  {puede(user, 'administracion') && <button className="dropdown-item" onClick={() => { navigate('/administracion'); setUserOpen(false); }}><Settings size={15} /> Configuración</button>}
                  <div className="divider" style={{ margin: '4px 0' }} />
                  <button className="dropdown-item danger" onClick={logout}><LogOut size={15} /> Cerrar sesión</button>
                </div>
              )}
            </div>
          </div>
        </header>
        <main className="content">{children}</main>
      </div>

      <ProfileModal open={profileOpen} onClose={() => setProfileOpen(false)} user={user} refresh={refresh} />

      <Modal
        open={syncOpen}
        onClose={() => setSyncOpen(false)}
        title="Sincronización del sistema"
        subtitle="Guarda todos los cambios y los envía a la nube"
        size="md"
        footer={<button className="btn btn-primary" onClick={() => setSyncOpen(false)} disabled={syncProgreso?.activo}>Cerrar</button>}
      >
        {syncError && <div className="notice notice-danger"><AlertTriangle size={14} /> {syncError}</div>}
        {syncProgreso && (
          <>
            <div className="sync-head">
              <span>{syncProgreso.etapa || 'Procesando…'}</span>
              <strong>{syncProgreso.porcentaje || 0}%</strong>
            </div>
            <div className="sync-track"><i style={{ width: `${syncProgreso.porcentaje || 0}%` }} /></div>
            <p className="sync-mensaje">{syncProgreso.mensaje}</p>

            {syncProgreso.estado === 'exitoso' && (
              <div className="notice notice-success"><CheckCircle2 size={14} /> Sincronización exitosa. Todos los cambios están guardados.</div>
            )}
            {syncProgreso.estado === 'fallido' && (
              <div className="notice notice-danger"><AlertTriangle size={14} /> La sincronización falló. Revisa los errores exactos abajo.</div>
            )}

            {!!syncProgreso.errores?.length && (
              <div className="sync-errores">
                <strong>Errores</strong>
                {syncProgreso.errores.map((e, i) => (
                  <div key={i} className="sync-error-item"><b>{e.etapa}</b><span>{e.mensaje}</span></div>
                ))}
              </div>
            )}
            {!!syncProgreso.avisos?.length && (
              <details className="sync-detalles">
                <summary>Detalle de la sincronización</summary>
                {syncProgreso.avisos.map((a, i) => <p key={i}>{a}</p>)}
              </details>
            )}
          </>
        )}
      </Modal>

      <Modal
        open={colaAbierta}
        onClose={() => setColaAbierta(false)}
        title="Cambios pendientes de enviar"
        subtitle="Cada cambio se reenvía solo al volver la red. También puedes reenviar o descartar uno."
        size="md"
        footer={<>
          <button className="btn btn-ghost" onClick={() => setColaAbierta(false)}>Cerrar</button>
          <button className="btn btn-primary" onClick={() => { reenviarCola(); setColaDetalle(listarCola()); }} disabled={!colaDetalle.length}>Reenviar ahora</button>
        </>}
      >
        {!colaDetalle.length && <p className="small muted">No hay cambios pendientes.</p>}
        {colaDetalle.map((item) => (
          <div className="info-row" key={item.id}>
            <span>
              <Badge tone="amber">{item.method}</Badge> {item.path}
              <small className="cell-sub">Guardado: {new Date(item.createdAt).toLocaleString('es-BO')} · intentos: {item.intentos}</small>
            </span>
            <button className="icon-btn" title="Descartar este cambio" onClick={() => {
              descartarColaItem(item.id);
              setColaDetalle(listarCola());
              toast('Cambio descartado.', 'info');
            }}><Trash2 size={13} color="var(--red)" /></button>
          </div>
        ))}
      </Modal>

      <CambiarClaveModal open={claveAbierta} onClose={() => setClaveAbierta(false)} onGuardado={refresh} />
      <Onboarding />
    </div>
  );
}

function GlobalSearch({ user, puede, navigate }) {
  const [term, setTerm] = useState('');
  const [results, setResults] = useState({ productos: [], clientes: [] });
  const [open, setOpen] = useState(false);
  const [visible, setVisible] = useState(false);
  const boxRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => {
    const onClick = (e) => { if (boxRef.current && !boxRef.current.contains(e.target)) setOpen(false); };
    const onKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setVisible(true);
        setOpen(true);
      }
      if (e.key === 'Escape') { setOpen(false); setVisible(false); inputRef.current?.blur(); }
    };
    document.addEventListener('mousedown', onClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onClick);
      document.removeEventListener('keydown', onKey);
    };
  }, []);

  useEffect(() => { if (visible) inputRef.current?.focus(); }, [visible]);

  useEffect(() => {
    if (!term.trim()) { setResults({ productos: [], clientes: [] }); return undefined; }
    // Sin abort, una respuesta lenta de un término anterior podía sobrescribir
    // los resultados del término actual.
    const control = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const opciones = { signal: control.signal };
        const calls = [api.get(`/productos?search=${encodeURIComponent(term)}`, opciones).catch(() => ({ productos: [] }))];
        if (puede(user, 'clientes')) calls.push(api.get(`/clientes?search=${encodeURIComponent(term)}`, opciones).catch(() => ({ clientes: [] })));
        const [prod, cli] = await Promise.all(calls);
        if (!control.signal.aborted) {
          setResults({ productos: (prod.productos || []).slice(0, 4), clientes: (cli?.clientes || []).slice(0, 4) });
        }
      } catch (error) { /* silencio */ }
    }, 250);
    return () => { window.clearTimeout(timer); control.abort(); };
  }, [term, user, puede]);

  const go = (path) => { setOpen(false); setVisible(false); setTerm(''); navigate(path); };

  return (
    <div className={`topbar-search ${visible ? 'abierto' : ''}`} ref={boxRef}>
      <Search size={15} className="search-icon" />
      <input
        ref={inputRef}
        value={term}
        onChange={(e) => { setTerm(e.target.value); setOpen(true); }}
        onFocus={() => setOpen(true)}
        placeholder="Buscar clientes o productos…"
      />
      <kbd className="search-kbd">{typeof navigator !== 'undefined' && navigator.platform?.toLowerCase().includes('mac') ? '⌘K' : 'Ctrl+K'}</kbd>

      {open && (
        <div className="search-panel">
          {!term && (
            <>
              <span className="group-label">Accesos rápidos</span>
              {puede(user, 'venta_nueva') && <button className="search-result" onClick={() => go('/ventas/nueva')}><ShoppingCart size={14} /> Nueva venta <small>POS</small></button>}
              {puede(user, 'distribucion') && <button className="search-result" onClick={() => go('/distribucion')}><Truck size={14} /> Rutas de hoy <small>Logística</small></button>}
              {puede(user, 'cobranzas') && <button className="search-result" onClick={() => go('/cobranzas')}><Wallet size={14} /> Cuentas por cobrar <small>Cobranzas</small></button>}
            </>
          )}
          {results.productos.length > 0 && (
            <>
              <span className="group-label">Productos</span>
              {results.productos.map((p) => (
                <button key={p.id} className="search-result" onClick={() => go(`/inventario?q=${encodeURIComponent(p.nombre)}`)}>
                  <span style={{ fontSize: 16 }}>{p.emoji}</span> {p.nombre} <small>{p.stock_total} {p.unidad}</small>
                </button>
              ))}
            </>
          )}
          {results.clientes.length > 0 && (
            <>
              <span className="group-label">Clientes</span>
              {results.clientes.map((c) => (
                <button key={c.id} className="search-result" onClick={() => go(`/clientes?q=${encodeURIComponent(c.nombre)}`)}>
                  <Users size={14} /> {c.nombre} <small>{c.zona}</small>
                </button>
              ))}
            </>
          )}
          {term && !results.productos.length && !results.clientes.length && <p style={{ padding: 14, fontSize: 11.5, color: 'var(--muted)' }}>Sin coincidencias para “{term}”.</p>}
        </div>
      )}
    </div>
  );
}

function ProfileModal({ open, onClose, user, refresh }) {
  const toast = useToast();
  const [tab, setTab] = useState('perfil');
  const [form, setForm] = useState({ nombre: user?.nombre || '', telefono: user?.telefono || '', cargo: user?.cargo || '' });
  const [pass, setPass] = useState({ actual: '', nueva: '', repetir: '' });
  const [dosfa, setDosfa] = useState({ activo: false, pendiente: false, recuperacion_restantes: 0 });
  const [setup2fa, setSetup2fa] = useState(null);
  const [codigo2fa, setCodigo2fa] = useState('');
  const [codigosRec, setCodigosRec] = useState([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (open) setForm({ nombre: user?.nombre || '', telefono: user?.telefono || '', cargo: user?.cargo || '' });
  }, [open, user]);

  useEffect(() => {
    if (!open) return;
    api.get('/auth/2fa/estado').then(setDosfa).catch(() => {});
  }, [open]);

  const saveProfile = async () => {
    setLoading(true);
    try {
      await api.put('/auth/perfil', form);
      await refresh();
      toast('Perfil actualizado correctamente');
      onClose();
    } catch (error) {
      toast(error.message, 'error');
    } finally { setLoading(false); }
  };

  const savePass = async () => {
    if (pass.nueva !== pass.repetir) return toast('Las contraseñas nuevas no coinciden.', 'error');
    setLoading(true);
    try {
      await api.put('/auth/password', { actual: pass.actual, nueva: pass.nueva });
      toast('Contraseña actualizada');
      setPass({ actual: '', nueva: '', repetir: '' });
      onClose();
    } catch (error) {
      toast(error.message, 'error');
    } finally { setLoading(false); }
  };

  const iniciar2fa = async () => {
    setLoading(true);
    try {
      const r = await api.post('/auth/2fa/iniciar', {});
      setSetup2fa(r);
      setCodigo2fa('');
      setCodigosRec([]);
      toast('Configura tu app de autenticación con el secreto mostrado');
    } catch (error) { toast(error.message, 'error'); } finally { setLoading(false); }
  };

  const confirmar2fa = async () => {
    setLoading(true);
    try {
      const r = await api.post('/auth/2fa/confirmar', { codigo: codigo2fa.trim() });
      setCodigosRec(r.codigos || []);
      setSetup2fa(null);
      setCodigo2fa('');
      setDosfa({ activo: true, pendiente: false, recuperacion_restantes: r.codigos?.length || 0 });
      toast('Verificación en dos pasos activada');
    } catch (error) { toast(error.message, 'error'); } finally { setLoading(false); }
  };

  const desactivar2fa = async () => {
    setLoading(true);
    try {
      await api.post('/auth/2fa/desactivar', { codigo: codigo2fa.trim() });
      setCodigo2fa('');
      setCodigosRec([]);
      setDosfa({ activo: false, pendiente: false, recuperacion_restantes: 0 });
      toast('Verificación en dos pasos desactivada');
    } catch (error) { toast(error.message, 'error'); } finally { setLoading(false); }
  };

  return (
    <Modal open={open} onClose={onClose} title="Mi cuenta" subtitle="Datos personales y seguridad de acceso">
      <div className="tabs mb-16">
        <button className={tab === 'perfil' ? 'active' : ''} onClick={() => setTab('perfil')}><UserRound size={14} /> Perfil</button>
        <button className={tab === 'seguridad' ? 'active' : ''} onClick={() => setTab('seguridad')}><Lock size={14} /> Seguridad</button>
      </div>
      {tab === 'perfil' ? (
        <div className="form-stack">
          <div className="inline" style={{ gap: 13 }}>
            <Avatar name={user?.nombre} size={52} tone="orange" />
            <div>
              <strong style={{ display: 'block' }}>{user?.nombre}</strong>
              <span className="small muted">{user?.email} · {ROL_LABEL[user?.rol]}</span>
            </div>
          </div>
          <div className="field"><label>Nombre completo</label><input className="input" value={form.nombre} onChange={(e) => setForm({ ...form, nombre: e.target.value })} /></div>
          <div className="field-row">
            <div className="field"><label>Teléfono</label><input className="input" value={form.telefono} onChange={(e) => setForm({ ...form, telefono: e.target.value })} /></div>
            <div className="field"><label>Cargo</label><input className="input" value={form.cargo} onChange={(e) => setForm({ ...form, cargo: e.target.value })} /></div>
          </div>
          <div className="modal-foot" style={{ padding: '4px 0 0', background: 'none', border: 0 }}>
            <button className="btn btn-ghost" onClick={onClose}>Cancelar</button>
            <button className="btn btn-primary" onClick={saveProfile} disabled={loading}>Guardar cambios</button>
          </div>
        </div>
      ) : (
        <div className="form-stack">
          <div className="notice notice-info"><Lock size={15} /> Usa una contraseña de al menos 8 caracteres con letras y números.</div>
          <div className="field"><label>Contraseña actual</label><input type="password" className="input" value={pass.actual} onChange={(e) => setPass({ ...pass, actual: e.target.value })} /></div>
          <div className="field-row">
            <div className="field"><label>Nueva contraseña</label><input type="password" className="input" value={pass.nueva} onChange={(e) => setPass({ ...pass, nueva: e.target.value })} /></div>
            <div className="field"><label>Repetir contraseña</label><input type="password" className="input" value={pass.repetir} onChange={(e) => setPass({ ...pass, repetir: e.target.value })} /></div>
          </div>
          <div className="panel mt-16">
            <div className="panel-head">
              <div><h3>Verificación en dos pasos</h3><p>Protege el acceso con una app de autenticación (TOTP)</p></div>
              <Badge tone={dosfa.activo ? 'green' : dosfa.pendiente ? 'amber' : 'gray'}>{dosfa.activo ? 'Activa' : dosfa.pendiente ? 'Configurando' : 'Inactiva'}</Badge>
            </div>
            <div className="panel-body">
              {codigosRec.length > 0 && (
                <div className="notice notice-warn mb-12"><strong>Guarda estos códigos de recuperación</strong> — se muestran una sola vez.
                  <pre className="preview-box mt-8" style={{ minHeight: 'auto' }}>{codigosRec.join('\n')}</pre>
                </div>
              )}
              {setup2fa ? (
                <div className="form-stack">
                  <div className="notice notice-info">Escanea el enlace con tu app de autenticación o copia el secreto. Luego ingresa el código de 6 dígitos para activar.</div>
                  <div className="field"><label>Secreto (cópialo ahora)</label><input className="input" readOnly value={setup2fa.secreto || ''} onFocus={(e) => e.target.select()} /></div>
                  <a className="btn btn-soft btn-sm" href={setup2fa.uri} target="_blank" rel="noreferrer">Abrir enlace otpauth en el celular</a>
                  <div className="field"><label>Código de 6 dígitos</label><input className="input" inputMode="numeric" maxLength={6} value={codigo2fa} onChange={(e) => setCodigo2fa(e.target.value)} placeholder="000000" /></div>
                  <div className="inline">
                    <button className="btn btn-primary" onClick={confirmar2fa} disabled={loading || codigo2fa.trim().length !== 6}>Activar 2FA</button>
                    <button className="btn btn-ghost" onClick={() => setSetup2fa(null)}>Cancelar</button>
                  </div>
                </div>
              ) : dosfa.activo ? (
                <div className="form-stack">
                  <span className="hint">Códigos de recuperación disponibles: {dosfa.recuperacion_restantes}. Cada uno se puede usar una sola vez.</span>
                  <div className="field"><label>Código actual (para desactivar)</label><input className="input" inputMode="numeric" maxLength={6} value={codigo2fa} onChange={(e) => setCodigo2fa(e.target.value)} placeholder="000000" /></div>
                  <button className="btn btn-outline" onClick={desactivar2fa} disabled={loading || codigo2fa.trim().length !== 6}>Desactivar verificación en dos pasos</button>
                </div>
              ) : (
                <div className="form-stack">
                  <span className="hint">Al activarla, tu contraseña seguirá siendo el primer paso y necesitarás un código de tu celular para ingresar.</span>
                  <button className="btn btn-outline" onClick={iniciar2fa} disabled={loading}>Activar verificación en dos pasos</button>
                </div>
              )}
            </div>
          </div>
          <div className="modal-foot" style={{ padding: '4px 0 0', background: 'none', border: 0 }}>
            <button className="btn btn-ghost" onClick={onClose}>Cancelar</button>
            <button className="btn btn-primary" onClick={savePass} disabled={loading}>Actualizar contraseña</button>
          </div>
        </div>
      )}
    </Modal>
  );
}
