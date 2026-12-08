const test = require('node:test');
const assert = require('node:assert/strict');
const os = require('os');
const fs = require('fs');
const path = require('path');

delete process.env.DATABASE_URL;
delete process.env.DB_HOST;
delete process.env.DB_NAME;
delete process.env.DB_USER;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dadini-horario-'));
const dbmod = require('../src/db');
const horario = require('../src/horario');

test('domingo no es día laboral y el siguiente es lunes', async () => {
  await dbmod.init({ jsonDir: dir });
  const cfg = horario.configuracionHorarios();
  cfg.dias_laborables = [1, 2, 3, 4, 5, 6];
  assert.ok(horario.estadoVentas().hasOwnProperty('dia_habil'));
  assert.equal(horario.proximoDiaLaboral('2026-12-06'), '2026-12-07');
});

test('la configuración del mes permite cambiar días laborables', () => {
  const cfg = horario.configuracionHorarios();
  cfg.meses = { '2026-12': { dias_laborables: [1, 2, 3, 4, 5] } };
  assert.deepEqual(horario.horarioDelMes('2026-12-04').dias_laborables, [1, 2, 3, 4, 5]);
});
