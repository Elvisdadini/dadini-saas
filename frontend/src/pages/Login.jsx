import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, ArrowRight, CheckCircle2, Eye, EyeOff, Loader2, Lock, ShieldCheck, Smartphone, Truck, UserRound, Wallet } from 'lucide-react';
import { api } from '../api';
import { useAuth } from '../auth';
import { useToast } from '../ui';

const CLAVE_USUARIO = 'dadini_usuario';

export default function LoginPage() {
  const { user, login, verificar2FA, cancelar2FA, desafio2fa, loading: authLoading, refresh } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const [identificador, setIdentificador] = useState('');
  const [password, setPassword] = useState('');
  const [pin, setPin] = useState('');
  const [show, setShow] = useState(false);
  const [usarPin, setUsarPin] = useState(false);
  const [recordar, setRecordar] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [codigo2fa, setCodigo2fa] = useState('');
  const [creadoPor, setCreadoPor] = useState('Creado por DADINI S STORE');
  const [empresaAcceso, setEmpresaAcceso] = useState('');
  const [claveActual, setClaveActual] = useState('');
  const [claveNueva, setClaveNueva] = useState('');
  const [claveRep, setClaveRep] = useState('');
  const [cambiando, setCambiando] = useState(false);

  useEffect(() => {
    const guardado = localStorage.getItem(CLAVE_USUARIO);
    if (guardado) { setIdentificador(guardado); setRecordar(true); }
    api.get('/health').then((r) => { if (r?.marca?.creado_por) setCreadoPor(r.marca.creado_por); }).catch(() => {});
    const id = new URLSearchParams(location.search).get('sucursal');
    if (id) {
      api.get('/empresas-publicas').then((r) => {
        const empresa = (r.empresas || []).find((e) => Number(e.id) === Number(id));
        if (empresa) setEmpresaAcceso(empresa.empresa || empresa.nombre);
      }).catch(() => {});
    }
  }, [location.search]);

  useEffect(() => {
    if (!authLoading && user && !user.requiere_cambio) navigate('/dashboard', { replace: true });
  }, [user, authLoading, navigate]);

  const finalizarIngreso = () => {
    if (recordar) localStorage.setItem(CLAVE_USUARIO, identificador.trim());
    else localStorage.removeItem(CLAVE_USUARIO);
    const from = location.state?.from;
    navigate(from && from !== '/login' && from !== '/' ? from : '/dashboard', { replace: true });
  };

  const entrar = async () => {
    setError('');
    if (!identificador.trim()) return setError('Ingresa tu usuario.');
    setLoading(true);
    try {
      const ingresado = usarPin
        ? await login(identificador.trim(), undefined, pin.trim())
        : await login(identificador.trim(), password, undefined);
      if (ingresado) finalizarIngreso();
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const verificar = async () => {
    setError('');
    if (!codigo2fa.trim()) return setError('Ingresa el código de 6 dígitos.');
    setLoading(true);
    try {
      await verificar2FA(codigo2fa.trim());
      finalizarIngreso();
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const cambiarClave = async (evento) => {
    evento.preventDefault();
    setError('');
    if (claveNueva.length < 8) return setError('La nueva contraseña debe tener al menos 8 caracteres.');
    if (claveNueva !== claveRep) return setError('Las contraseñas nuevas no coinciden.');
    setCambiando(true);
    try {
      await api.put('/auth/password', { actual: claveActual, nueva: claveNueva });
      await refresh();
      toast('Contraseña actualizada. Ya puedes ingresar al panel.');
      navigate('/', { replace: true });
    } catch (err) {
      setError(err.message);
    } finally { setCambiando(false); }
  };

  const volver = () => {
    cancelar2FA();
    setCodigo2fa('');
    setError('');
  };

  const cambiarUsuario = () => {
    localStorage.removeItem(CLAVE_USUARIO);
    setRecordar(false);
    setIdentificador('');
    setPassword('');
    setPin('');
  };

  return (
    <div className="login-page">
      <section className="login-showcase">
        <div className="login-brand">
          <img className="brand-logo" src="/logo-dadini-icon.png" alt="DADINI" />
          <div>
            <strong>DADINI</strong>
            <span>Gestión SaaS · Bolivia</span>
            <span style={{ display: 'block', fontSize: 10, opacity: 0.75, marginTop: 2 }}>{creadoPor}</span>
          </div>
        </div>

        <div className="login-hero">
          <span className="tag"><ShieldCheck size={12} /> Plataforma operativa integral</span>
          <h1>Todo tu negocio,<br />en un solo <em>lugar.</em></h1>
          <p>Ventas, distribución, inventario, cobranzas y administración conectados en tiempo real. La plataforma que acompaña el crecimiento de DADINI.</p>
          <div className="login-features">
            <div><CheckCircle2 size={16} /> Punto de venta</div>
            <div><Truck size={16} /> Rutas y entregas</div>
            <div><Wallet size={16} /> Cobranzas</div>
          </div>
          <div className="login-stats">
            <div className="login-stat"><strong>100%</strong><span>Operativo</span></div>
            <div className="login-stat"><strong>14</strong><span>Productos activos</span></div>
            <div className="login-stat"><strong>3</strong><span>Almacenes conectados</span></div>
          </div>
        </div>

        <div className="login-footer">
          <span>DADINI © {new Date().getFullYear()} · Cochabamba, Bolivia</span>
          <span style={{ fontSize: 10, opacity: 0.8 }}>{creadoPor}</span>
          <span>Acceso corporativo</span>
        </div>
      </section>

      <section className="login-form-wrap">
        <div className="login-form">
          <span className="eyebrow">{empresaAcceso ? `Acceso corporativo · ${empresaAcceso}` : 'Acceso al panel'}</span>
          <h2>Bienvenido de nuevo</h2>
          <p>Ingresa con tu usuario y contraseña, o solo con tu PIN.</p>

          {error && <div className="notice notice-danger" style={{ marginBottom: 14 }}><Lock size={15} /> {error}</div>}

          {user?.requiere_cambio ? (
            <form onSubmit={cambiarClave}>
              <div className="notice notice-warn" style={{ marginBottom: 14 }}>
                <Lock size={15} />
                <span>Tu contraseña es temporal. Cámbiala para continuar.</span>
              </div>
              <div className="field">
                <label>Contraseña temporal</label>
                <input className="input" type="password" autoComplete="current-password" value={claveActual} onChange={(e) => setClaveActual(e.target.value)} />
              </div>
              <div className="field-row">
                <div className="field"><label>Nueva contraseña</label><input className="input" type="password" autoComplete="new-password" value={claveNueva} onChange={(e) => setClaveNueva(e.target.value)} /></div>
                <div className="field"><label>Repetir contraseña</label><input className="input" type="password" autoComplete="new-password" value={claveRep} onChange={(e) => setClaveRep(e.target.value)} /></div>
              </div>
              <button type="submit" className="btn btn-primary btn-lg btn-block" style={{ marginTop: 6 }} disabled={cambiando}>
                {cambiando ? <><Loader2 size={17} className="spin" /> Guardando…</> : 'Cambiar contraseña'}
              </button>
            </form>
          ) : desafio2fa ? (
            <form onSubmit={(e) => { e.preventDefault(); verificar(); }}>
              <div className="notice notice-info" style={{ marginBottom: 14 }}>
                <Smartphone size={15} />
                <span>Verificación en dos pasos. Abre tu app de autenticación e ingresa el código de 6 dígitos (o un código de recuperación).</span>
              </div>
              <div className="field">
                <label>Código de verificación</label>
                <input className="input" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={codigo2fa} onChange={(e) => setCodigo2fa(e.target.value)} placeholder="000000" autoFocus />
              </div>
              <button type="submit" className="btn btn-primary btn-lg btn-block" style={{ marginTop: 6 }} disabled={loading}>
                {loading ? <><Loader2 size={17} className="spin" /> Verificando…</> : <>Verificar e ingresar <ArrowRight size={16} /></>}
              </button>
              <button type="button" className="btn btn-ghost btn-block" style={{ marginTop: 8 }} onClick={volver}><ArrowLeft size={14} /> Volver al inicio de sesión</button>
            </form>
          ) : (
            <form onSubmit={(e) => { e.preventDefault(); entrar(); }}>
              {recordar && identificador ? (
                <div className="notice notice-info" style={{ marginBottom: 14 }}>
                  <UserRound size={15} />
                  <span>Usuario recordado: <strong>{identificador}</strong></span>
                  <button type="button" className="btn btn-ghost btn-sm" style={{ marginLeft: 'auto' }} onClick={cambiarUsuario}>Cambiar</button>
                </div>
              ) : (
                <div className="field">
                  <label>Usuario</label>
                  <div style={{ position: 'relative' }}>
                    <UserRound size={15} style={{ position: 'absolute', left: 11, top: 11, color: 'var(--muted-2)' }} />
                    <input className="input" style={{ paddingLeft: 34 }} value={identificador} onChange={(e) => setIdentificador(e.target.value)} placeholder="Ej. admin" autoComplete="username" />
                  </div>
                </div>
              )}
              <div className="field">
                <label>{usarPin ? 'PIN' : 'Contraseña'}</label>
                <div className="login-pass">
                  <input className="input" type={show ? 'text' : 'password'} value={usarPin ? pin : password} onChange={(e) => usarPin ? setPin(e.target.value) : setPassword(e.target.value)} placeholder={usarPin ? '••••' : '••••••••'} autoComplete="current-password" />
                  <button type="button" className="icon-btn" onClick={() => setShow((v) => !v)} aria-label="Mostrar contraseña">{show ? <EyeOff size={16} /> : <Eye size={16} />}</button>
                </div>
              </div>
              <div className="login-options">
                <label className="check"><input type="checkbox" checked={recordar} onChange={(e) => setRecordar(e.target.checked)} /> Mantener usuario en este dispositivo</label>
                <label className="check"><input type="checkbox" checked={usarPin} onChange={(e) => setUsarPin(e.target.checked)} /> Ingresar con PIN</label>
              </div>
              <button type="submit" className="btn btn-primary btn-lg btn-block" style={{ marginTop: 6 }} disabled={loading}>
                {loading ? <><Loader2 size={17} className="spin" /> Ingresando…</> : <>Ingresar al panel <ArrowRight size={16} /></>}
              </button>
            </form>
          )}

          <p className="login-legal">
            Solo personal autorizado de DADINI. Las actividades quedan registradas en la auditoría del sistema.
            <br /><a href="/landing/" style={{ fontSize: 11 }}>Conoce DADINI SaaS y prueba 15 días gratis</a>
          </p>
        </div>
      </section>
    </div>
  );
}
