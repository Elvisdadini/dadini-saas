// Contraseñas temporales imprevisibles: antes se prellenaba "Dadini2026!" en
// los formularios y bastaba con aceptar para dejar una credencial conocida.
export function passwordTemporal() {
  const bytes = new Uint8Array(9);
  if (globalThis.crypto?.getRandomValues) globalThis.crypto.getRandomValues(bytes);
  else for (let i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor(Math.random() * 256);
  const final = bytes.map((n) => 'abcdefghjkmnpqrstuvwxyz23456789'[n % 32]).join('');
  return `Dadini-${final}`;
}
