// Fechas "AAAAMM-DD" en la hora local del usuario (Bolivia, UTC-4).
// `toISOString().slice(0,10)` usa UTC: entre las 20:00 y las 23:59 devuelve
// el día siguiente y hacía que reportes, vencimientos y el POS se desfasaran.

export function fechaLocal(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) return '';
  const anio = d.getFullYear();
  const mes = String(d.getMonth() + 1).padStart(2, '0');
  const dia = String(d.getDate()).padStart(2, '0');
  return `${anio}-${mes}-${dia}`;
}

export function fechaLocalMas(dias, base = new Date()) {
  const d = base instanceof Date ? new Date(base) : new Date(base);
  d.setDate(d.getDate() + Number(dias || 0));
  return fechaLocal(d);
}

export function hoyLocal() {
  return fechaLocal(new Date());
}
