const express = require('express');
const rateLimit = require('express-rate-limit');
const { authRequired } = require('../auth');
const ai = require('../ai');

const router = express.Router();
router.use(authRequired);

const limiteIA = rateLimit({
  windowMs: 60_000,
  max: 40,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Demasiadas consultas al asistente. Espera un minuto.' },
});

router.get('/estado', (req, res) => {
  res.json({
    configurado: ai.estaConfigurado(),
    modelo: ai.modelo,
    herramientas: ai.HERRAMIENTAS,
    aviso: ai.estaConfigurado() ? null : 'Define OPENAI_API_KEY en Render para activar el asistente.',
  });
});

router.get('/alertas', (req, res) => {
  res.json(ai.alertas(req));
});

router.post('/sugerencias', limiteIA, async (req, res) => {
  try {
    const resultado = await ai.sugerencias(req, { mejorar: req.body?.mejorar === true });
    res.json(resultado);
  } catch (error) {
    res.status(502).json({ error: `No se pudieron calcular las sugerencias: ${error.message}` });
  }
});

router.post('/chat', limiteIA, async (req, res) => {
  try {
    // Sin créditos de OpenAI el asistente responde con reglas locales: el
    // sistema sigue siendo útil y no muestra un error 503 al usuario.
    if (!ai.estaConfigurado()) {
      const local = await ai.sugerencias(req);
      const lineas = (local.sugerencias || []).slice(0, 5)
        .map((s) => `• ${s.titulo}: ${s.detalle}`).join('\n');
      return res.json({
        ok: true, modo: 'local',
        respuesta: `Estoy en modo local (sin conexión a OpenAI). Con la información actual:\n${lineas || 'No hay datos suficientes para responder.'}\n\nPara consultas libres, activa OPENAI_API_KEY en el servidor.`,
        propuestas: (local.sugerencias || []).slice(0, 3).map((s) => s.accion).filter(Boolean),
      });
    }
    const resultado = await ai.chatear({
      mensaje: req.body?.mensaje,
      pagina: req.body?.pagina,
      historial: Array.isArray(req.body?.historial) ? req.body.historial : [],
    }, req);
    res.status(resultado.ok ? 200 : 503).json(resultado);
  } catch (error) {
    res.status(502).json({ ok: false, error: `El asistente no pudo responder: ${error.message}` });
  }
});

router.post('/ejecutar', limiteIA, (req, res) => {
  const resultado = ai.ejecutarAccion({
    herramienta: req.body?.herramienta,
    args: req.body?.args || {},
  }, req);
  res.status(resultado.ok ? 200 : 400).json(resultado);
});

router.post('/ocr-factura', limiteIA, async (req, res) => {
  try {
    const resultado = await ai.extraerFactura(req.body?.imagen);
    res.status(resultado.ok ? 200 : 400).json(resultado);
  } catch (error) {
    res.status(502).json({ ok: false, error: `No se pudo leer la factura: ${error.message}` });
  }
});

module.exports = router;
