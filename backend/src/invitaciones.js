// Entrega de credenciales de alta sin depender de un proveedor de correo.
// No hay SMTP configurado: se genera un texto listo para copiar y enlaces
// directos de WhatsApp y correo para que el dueño se lo envíe al administrador.

function soloDigitos(valor) {
  return String(valor || '').replace(/\D/g, '');
}

function textoInvitacion({ nombre, usuario, password, email, telefono, empresa, url }) {
  return [
    `Hola ${nombre || ''}, tu acceso a DADINI SaaS está listo.`,
    `Empresa: ${empresa || 'DADINI'}`,
    `Usuario: ${usuario}`,
    `Contraseña temporal: ${password}`,
    'Ingresa, cambia tu contraseña y configura la verificación en dos pasos.',
    url ? `Acceso: ${url}` : '',
    telefono ? `Teléfono registrado: ${telefono}` : '',
    email ? `Correo registrado: ${email}` : '',
  ].filter(Boolean).join('\n');
}

function urlWhatsApp(telefono, texto) {
  const numero = soloDigitos(telefono);
  if (!numero) return null;
  return `https://wa.me/${numero}?text=${encodeURIComponent(texto)}`;
}

function urlCorreo(email, texto, asunto = 'Tu acceso a DADINI SaaS') {
  if (!email) return null;
  return `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(asunto)}&body=${encodeURIComponent(texto)}`;
}

module.exports = { textoInvitacion, urlWhatsApp, urlCorreo };
