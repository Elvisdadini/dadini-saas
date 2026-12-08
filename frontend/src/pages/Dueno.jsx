import { useCallback, useEffect, useState } from 'react';
import {
  BadgePercent, Check, Crown, Pencil, Plus, RefreshCcw, Save, ShieldCheck, Trash2, UserPlus, Users,
} from 'lucide-react';
import { api } from '../api';
import { passwordTemporal } from '../seguridad';
import { Badge, Modal, PageHeader, SkeletonRows, StatCard, useToast } from '../ui';

const PLAN_VACIO = { nombre: '', precio: '', precio_anual: '', usuarios_incluidos: 5, almacenes_incluidos: 3, descuento_porcentaje: 0, activo: true, destacado: false, caracteristicas: '' };
const DESCUENTO_VACIO = { nombre: '', porcentaje: '', activo: true };
const LANDING_VACIO = {
  titulo: 'Todo tu negocio, en un solo lugar.',
  subtitulo: 'Ventas, rutas, entregas, cobranzas, inventario y contabilidad conectados en tiempo real. Web y app móvil con la misma información y permisos por rol.',
  cta_texto: 'Empezar 15 días gratis',
  cta_url: 'https://wa.me/59177954683?text=Quiero%20la%20prueba%20gratuita%20de%20DADINI%20SaaS',
  video_url: '/landing/demo.webm',
  banners: [
    { titulo: 'Ventas', url: '/landing/banner-ventas.svg' },
    { titulo: 'Distribución', url: '/landing/banner-distribucion.svg' },
    { titulo: 'Reportes', url: '/landing/banner-reportes.svg' },
  ],
};

export default function Dueno() {
  const toast = useToast();
  const [config, setConfig] = useState(null);
  const [planes, setPlanes] = useState([]);
  const [descuentos, setDescuentos] = useState([]);
  const [landing, setLanding] = useState(LANDING_VACIO);
  const [horarios, setHorarios] = useState({ dias_laborables: [1, 2, 3, 4, 5, 6], hora_apertura: '08:00', hora_cierre: '18:00', tienda_virtual: true, app_activa: true, meses: {} });
  const [cobranza, setCobranza] = useState({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [planModal, setPlanModal] = useState(false);
  const [planEdit, setPlanEdit] = useState(null);
  const [planForm, setPlanForm] = useState(PLAN_VACIO);
  const [descModal, setDescModal] = useState(false);
  const [descEdit, setDescEdit] = useState(null);
  const [descForm, setDescForm] = useState(DESCUENTO_VACIO);
  const [ownerModal, setOwnerModal] = useState(false);
  const [ownerForm, setOwnerForm] = useState({ nombre: '', email: '', password: '' });
  const [duenos, setDuenos] = useState([]);

  const cargar = useCallback(async () => {
    setLoading(true);
    try {
      const [c, u] = await Promise.all([api.get('/configuracion/panel-dueno'), api.get('/usuarios')]);
      const cfg = c.configuracion;
      setConfig(cfg);
      setPlanes(cfg.planes || []);
      setDescuentos(cfg.descuentos_globales || []);
      setLanding({ ...LANDING_VACIO, ...(cfg.landing || {}) });
      setHorarios(cfg.horarios || horarios);
      setCobranza(cfg.cobranza || {});
      setDuenos((u.usuarios || []).filter((x) => x.rol === 'dueno'));
    } catch (error) { toast(error.message, 'error'); } finally { setLoading(false); }
  }, [toast]);

  useEffect(() => { cargar(); }, [cargar]);

  const guardarTodo = async () => {
    setSaving(true);
    try {
      await api.put('/configuracion/panel-dueno', { planes, descuentos_globales: descuentos, cobranza, landing, horarios });
      toast('Guardado. La landing/#demo ya muestra los cambios.');
      await cargar();
    } catch (error) { toast(error.message, 'error'); } finally { setSaving(false); }
  };

  const abrirPlan = (plan = null) => {
    setPlanEdit(plan);
    setPlanForm(plan ? { ...plan, caracteristicas: (plan.caracteristicas || []).join(', ') } : PLAN_VACIO);
    setPlanModal(true);
  };

  const guardarPlan = () => {
    if (!planForm.nombre) return toast('El nombre del plan es obligatorio.', 'error');
    const item = {
      ...planForm,
      id: planEdit?.id || Math.max(0, ...planes.map((p) => p.id || 0)) + 1,
      codigo: planEdit?.codigo || `PLAN-${String(Math.max(0, ...planes.map((p) => p.id || 0)) + 1).padStart(3, '0')}`,
      precio: Number(planForm.precio) || 0,
      precio_anual: Number(planForm.precio_anual) || 0,
      usuarios_incluidos: Number(planForm.usuarios_incluidos) || 1,
      almacenes_incluidos: Number(planForm.almacenes_incluidos) || 1,
      descuento_porcentaje: Number(planForm.descuento_porcentaje) || 0,
      destacado: Boolean(planForm.destacado),
      caracteristicas: String(planForm.caracteristicas).split(',').map((x) => x.trim()).filter(Boolean),
    };
    setPlanes(planEdit ? planes.map((p) => (p.id === item.id ? item : p)) : [...planes, item]);
    setPlanModal(false);
  };

  const abrirDesc = (d = null) => {
    setDescEdit(d);
    setDescForm(d ? { ...d } : DESCUENTO_VACIO);
    setDescModal(true);
  };

  const guardarDesc = () => {
    if (!descForm.nombre) return toast('El nombre del descuento es obligatorio.', 'error');
    const item = {
      ...descForm,
      id: descEdit?.id || Math.max(0, ...descuentos.map((d) => d.id || 0)) + 1,
      codigo: descEdit?.codigo || `DESC-${String(Math.max(0, ...descuentos.map((d) => d.id || 0)) + 1).padStart(3, '0')}`,
      porcentaje: Number(descForm.porcentaje) || 0,
    };
    setDescuentos(descEdit ? descuentos.map((d) => (d.id === item.id ? item : d)) : [...descuentos, item]);
    setDescModal(false);
  };

  const cambiarBanner = (indice, campo, valor) => setLanding((l) => ({
    ...l, banners: (l.banners || []).map((b, i) => (i === indice ? { ...b, [campo]: valor } : b)),
  }));

  const crearDueno = async () => {
    if (!ownerForm.nombre || !ownerForm.email) return toast('Nombre y correo son obligatorios.', 'error');
    try {
      const temporal = ownerForm.password || passwordTemporal();
      await api.post('/usuarios', { ...ownerForm, password: temporal, rol: 'dueno', cargo: 'Dueño del sistema' });
      toast(`Dueño creado. Contraseña temporal: ${temporal}`, 'info');
      setOwnerModal(false);
      setOwnerForm({ nombre: '', email: '', password: '' });
      await cargar();
    } catch (error) { toast(error.message, 'error'); }
  };

  return (
    <>
      <PageHeader
        eyebrow="Panel del dueño"
        title="Control total del sistema"
        subtitle="Precios de planes, descuentos, bloqueos por deuda y usuarios con acceso completo."
        actions={<>
          <button className="btn btn-outline" onClick={cargar}><RefreshCcw size={14} /> Actualizar</button>
          <button className="btn btn-primary" onClick={guardarTodo} disabled={saving}><Save size={14} /> {saving ? 'Guardando…' : 'Guardar cambios'}</button>
        </>}
      />

      <div className="stat-grid mb-16" style={{ gridTemplateColumns: 'repeat(4, minmax(0,1fr))' }}>
        <StatCard label="Planes" value={planes.length} icon={Crown} tone="purple" hint="Configurados" />
        <StatCard label="Descuentos globales" value={descuentos.length} icon={BadgePercent} tone="orange" hint="Activos/desactivados" />
        <StatCard label="Usuarios dueños" value={duenos.length} icon={ShieldCheck} tone="green" hint="Acceso total" />
        <StatCard label="Bloqueo por mora" value={cobranza.bloquear_clientes_con_mora ? 'Activo' : 'Inactivo'} icon={Users} tone="blue" hint="Clientes con deuda" />
      </div>

      <div className="panel mb-16">
        <div className="panel-head"><div><h3>Planes y precios</h3><p>El plan contratado define límites; estos valores son administrables por el dueño</p></div>
          <button className="btn btn-soft btn-sm" onClick={() => abrirPlan()}><Plus size={13} /> Nuevo plan</button>
        </div>
        {loading ? <SkeletonRows rows={4} /> : (
          <div className="grid grid-3" style={{ gap: 12, padding: 14 }}>
            {planes.map((p) => (
              <div className="card card-pad" key={p.id} style={{ padding: 14 }}>
                <div className="inline" style={{ justifyContent: 'space-between' }}>
                  <strong style={{ fontSize: 15 }}>{p.nombre}</strong>
                  <Badge tone={p.activo ? 'green' : 'gray'}>{p.activo ? 'Activo' : 'Inactivo'}</Badge>
                </div>
                <div style={{ fontSize: 22, fontWeight: 800, marginTop: 8 }}>Bs {p.precio}<span className="small muted">/mes</span></div>
                <div className="small muted">Bs {p.precio_anual}/año · {p.usuarios_incluidos} usuarios · {p.almacenes_incluidos} almacenes</div>
                <div className="inline mt-8">{p.caracteristicas?.map((c) => <Badge key={c} tone="gray">{c}</Badge>)}</div>
                <button className="btn btn-outline btn-sm mt-8" onClick={() => abrirPlan(p)}><Pencil size={12} /> Editar</button>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="panel mb-16">
        <div className="panel-head"><div><h3>Landing y banner del demo</h3><p>Lo que ve el público en /landing/#demo. Se actualiza al guardar.</p></div>
          <a className="btn btn-outline btn-sm" href="/landing/#demo" target="_blank" rel="noreferrer">Ver landing</a>
        </div>
        <div className="panel-body form-stack">
          <div className="field"><label>Título principal</label><input className="input" value={landing.titulo || ''} onChange={(e) => setLanding({ ...landing, titulo: e.target.value })} /></div>
          <div className="field"><label>Subtítulo</label><textarea className="textarea" rows={3} value={landing.subtitulo || ''} onChange={(e) => setLanding({ ...landing, subtitulo: e.target.value })} /></div>
          <div className="field-row">
            <div className="field"><label>Texto del botón principal</label><input className="input" value={landing.cta_texto || ''} onChange={(e) => setLanding({ ...landing, cta_texto: e.target.value })} /></div>
            <div className="field"><label>Enlace del botón</label><input className="input" value={landing.cta_url || ''} onChange={(e) => setLanding({ ...landing, cta_url: e.target.value })} /></div>
          </div>
          <div className="field"><label>Video de demostración (URL)</label><input className="input" value={landing.video_url || ''} onChange={(e) => setLanding({ ...landing, video_url: e.target.value })} /></div>
          <div className="divider" />
          <strong className="small">Banners del demo</strong>
          {(landing.banners || []).map((b, i) => (
            <div className="field-row" key={i}>
              <div className="field"><label>Título</label><input className="input" value={b.titulo || ''} onChange={(e) => cambiarBanner(i, 'titulo', e.target.value)} /></div>
              <div className="field"><label>Imagen (URL)</label><input className="input" value={b.url || ''} onChange={(e) => cambiarBanner(i, 'url', e.target.value)} /></div>
              <button className="btn btn-ghost btn-sm" style={{ alignSelf: 'end' }} onClick={() => setLanding((l) => ({ ...l, banners: l.banners.filter((_, x) => x !== i) }))}><Trash2 size={13} color="var(--red)" /></button>
            </div>
          ))}
          <button className="btn btn-soft btn-sm" onClick={() => setLanding((l) => ({ ...l, banners: [...(l.banners || []), { titulo: '', url: '' }] }))}><Plus size={13} /> Agregar banner</button>
          <p className="small muted">Los planes y descuentos se editan arriba; solo los activos aparecen en la landing.</p>
        </div>
      </div>

      <div className="panel mb-16">
        <div className="panel-head"><div><h3>Horario de atención y operación</h3><p>Días laborables, horario de ventas, tienda virtual y uso de la app. Aplica a todo el sistema.</p></div></div>
        <div className="panel-body form-stack">
          <div className="field"><label>Días laborables</label><div className="inline" style={{ gap: 8, flexWrap: 'wrap' }}>
            {['D', 'L', 'M', 'X', 'J', 'V', 'S'].map((dia, i) => (
              <label className="check" key={dia}><input type="checkbox" checked={(horarios.dias_laborables || []).includes(i)} onChange={(e) => setHorarios({
                ...horarios,
                dias_laborables: e.target.checked
                  ? [...new Set([...(horarios.dias_laborables || []), i])].sort()
                  : (horarios.dias_laborables || []).filter((x) => x !== i),
              })} /> {dia}</label>
            ))}
          </div></div>
          <div className="field-row">
            <div className="field"><label>Apertura</label><input type="time" className="input" value={horarios.hora_apertura || '08:00'} onChange={(e) => setHorarios({ ...horarios, hora_apertura: e.target.value })} /></div>
            <div className="field"><label>Cierre</label><input type="time" className="input" value={horarios.hora_cierre || '18:00'} onChange={(e) => setHorarios({ ...horarios, hora_cierre: e.target.value })} /></div>
          </div>
          <label className="check"><input type="checkbox" checked={horarios.tienda_virtual !== false} onChange={(e) => setHorarios({ ...horarios, tienda_virtual: e.target.checked })} /> Tienda virtual activa (pedidos fuera de horario)</label>
          <label className="check"><input type="checkbox" checked={horarios.app_activa !== false} onChange={(e) => setHorarios({ ...horarios, app_activa: e.target.checked })} /> Uso de la app móvil activo</label>
          <p className="small muted">Fuera de este horario no se registran ventas en mostrador, pero la tienda virtual sí toma pedidos y programa la entrega para el siguiente día laboral.</p>
        </div>
      </div>

      <div className="grid grid-2 mb-16" style={{ gap: 16 }}>
        <div className="panel">
          <div className="panel-head"><div><h3>Descuentos globales</h3><p>Se pueden aplicar a planes o suscripciones</p></div>
            <button className="btn btn-soft btn-sm" onClick={() => abrirDesc()}><Plus size={13} /> Agregar</button>
          </div>
          <div className="panel-body">
            {descuentos.map((d) => (
              <div className="info-row" key={d.id}>
                <span><BadgePercent size={12} /> {d.nombre} <Badge tone={d.activo ? 'green' : 'gray'}>{d.porcentaje}%</Badge></span>
                <span className="inline">
                  <button className="icon-btn" onClick={() => abrirDesc(d)}><Pencil size={13} /></button>
                  <button className="icon-btn" onClick={() => setDescuentos(descuentos.filter((x) => x.id !== d.id))}><Trash2 size={13} color="var(--red)" /></button>
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="panel">
          <div className="panel-head"><div><h3>Bloqueos y accesos</h3><p>Reglas automáticas y usuarios con acceso total</p></div>
            <button className="btn btn-soft btn-sm" onClick={() => setOwnerModal(true)}><UserPlus size={13} /> Crear dueño</button>
          </div>
          <div className="panel-body form-stack">
            <label className="check"><input type="checkbox" checked={!!cobranza.bloquear_clientes_con_mora} onChange={(e) => setCobranza({ ...cobranza, bloquear_clientes_con_mora: e.target.checked })} /> Bloquear automáticamente clientes con cuentas vencidas</label>
            <label className="check"><input type="checkbox" checked={!!cobranza.bloquear_usuarios_con_deuda} onChange={(e) => setCobranza({ ...cobranza, bloquear_usuarios_con_deuda: e.target.checked })} /> Bloquear usuarios con deuda pendiente</label>
            <div className="divider" />
            <strong className="small">Usuarios dueños</strong>
            {duenos.map((u) => <div className="info-row" key={u.id}><span>{u.nombre} · {u.email}</span><Badge tone="purple">Acceso total</Badge></div>)}
          </div>
        </div>
      </div>

      <Modal open={planModal} onClose={() => setPlanModal(false)} title={planEdit ? 'Editar plan' : 'Nuevo plan'} size="md"
        footer={<><button className="btn btn-ghost" onClick={() => setPlanModal(false)}>Cancelar</button><button className="btn btn-primary" onClick={guardarPlan}><Check size={14} /> Guardar plan</button></>}>
        <div className="form-stack">
          <div className="field"><label>Nombre</label><input className="input" value={planForm.nombre} onChange={(e) => setPlanForm({ ...planForm, nombre: e.target.value })} /></div>
          <div className="field-row">
            <div className="field"><label>Precio mensual (Bs)</label><input type="number" className="input" value={planForm.precio} onChange={(e) => setPlanForm({ ...planForm, precio: e.target.value })} /></div>
            <div className="field"><label>Precio anual (Bs)</label><input type="number" className="input" value={planForm.precio_anual} onChange={(e) => setPlanForm({ ...planForm, precio_anual: e.target.value })} /></div>
          </div>
          <div className="field-row">
            <div className="field"><label>Usuarios incluidos</label><input type="number" className="input" value={planForm.usuarios_incluidos} onChange={(e) => setPlanForm({ ...planForm, usuarios_incluidos: e.target.value })} /></div>
            <div className="field"><label>Almacenes incluidos</label><input type="number" className="input" value={planForm.almacenes_incluidos} onChange={(e) => setPlanForm({ ...planForm, almacenes_incluidos: e.target.value })} /></div>
          </div>
          <div className="field"><label>Descuento del plan (%)</label><input type="number" className="input" value={planForm.descuento_porcentaje} onChange={(e) => setPlanForm({ ...planForm, descuento_porcentaje: e.target.value })} /></div>
          <div className="field"><label>Características (separadas por coma)</label><input className="input" value={planForm.caracteristicas} onChange={(e) => setPlanForm({ ...planForm, caracteristicas: e.target.value })} /></div>
          <label className="check"><input type="checkbox" checked={planForm.activo !== false} onChange={(e) => setPlanForm({ ...planForm, activo: e.target.checked })} /> Plan activo (visible en la landing)</label>
          <label className="check"><input type="checkbox" checked={!!planForm.destacado} onChange={(e) => setPlanForm({ ...planForm, destacado: e.target.checked })} /> Destacar en la landing</label>
        </div>
      </Modal>

      <Modal open={descModal} onClose={() => setDescModal(false)} title={descEdit ? 'Editar descuento' : 'Nuevo descuento'} size="sm"
        footer={<><button className="btn btn-ghost" onClick={() => setDescModal(false)}>Cancelar</button><button className="btn btn-primary" onClick={guardarDesc}>Guardar</button></>}>
        <div className="form-stack">
          <div className="field"><label>Nombre</label><input className="input" value={descForm.nombre} onChange={(e) => setDescForm({ ...descForm, nombre: e.target.value })} /></div>
          <div className="field"><label>Porcentaje</label><input type="number" className="input" value={descForm.porcentaje} onChange={(e) => setDescForm({ ...descForm, porcentaje: e.target.value })} /></div>
          <label className="check"><input type="checkbox" checked={descForm.activo} onChange={(e) => setDescForm({ ...descForm, activo: e.target.checked })} /> Activo</label>
        </div>
      </Modal>

      <Modal open={ownerModal} onClose={() => setOwnerModal(false)} title="Crear usuario dueño" subtitle="Tendrá acceso a todos los módulos y configuraciones" size="sm"
        footer={<><button className="btn btn-ghost" onClick={() => setOwnerModal(false)}>Cancelar</button><button className="btn btn-primary" onClick={crearDueno}>Crear dueño</button></>}>
        <div className="form-stack">
          <div className="field"><label>Nombre</label><input className="input" value={ownerForm.nombre} onChange={(e) => setOwnerForm({ ...ownerForm, nombre: e.target.value })} /></div>
          <div className="field"><label>Correo</label><input className="input" type="email" value={ownerForm.email} onChange={(e) => setOwnerForm({ ...ownerForm, email: e.target.value })} /></div>
          <div className="field"><label>Contraseña</label><input className="input" value={ownerForm.password} onChange={(e) => setOwnerForm({ ...ownerForm, password: e.target.value })} /></div>
        </div>
      </Modal>
    </>
  );
}
