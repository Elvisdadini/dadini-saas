const express = require('express');
const { authRequired } = require('../auth');
const { MODULOS, ACCIONES, TODOS, PLANTILLAS, CATALOGO, CRUD, CODIGOS_DETALLADOS, TECHO_POR_ROL, permisosUsuario } = require('../permisos');

const router = express.Router();
router.use(authRequired);

router.get('/', (req, res) => {
  return res.json({ modulos: MODULOS, acciones: ACCIONES, todos: TODOS, plantillas: PLANTILLAS, catalogo: CATALOGO, crud: CRUD, codigosDetallados: CODIGOS_DETALLADOS, techos: TECHO_POR_ROL });
});

router.get('/mios', (req, res) => {
  return res.json({ permisos: permisosUsuario(req.user, require('../tenant').dbReal()), rol: req.user.rol });
});

module.exports = router;
