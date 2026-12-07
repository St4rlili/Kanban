require("dotenv").config();

const express = require("express");
const session = require("express-session");
const path = require("path");
const { connectDB } = require("./config/db");
const { ID_RE, ApiError, apiError, wrap, setFlash, startSession, renderPartial, progressOf, wantsJson } = require("./helpers");
const { registerUser, loginUser } = require("./controllers/authController");
const {
  createProject,
  renameProject,
  deleteProject,
  listProjects,
  getProjectForUser,
  getOwnerName
} = require("./controllers/projectController");
const {
  inviteUser,
  listPendingInvitations,
  answerInvitation,
  listMembers,
  removeMember
} = require("./controllers/invitationController");
const {
  listCardsByColumn,
  createCard,
  getCard,
  moveCard,
  setCardCompleted,
  deleteCard,
  addSubtask,
  setSubtaskCompleted,
  deleteSubtask
} = require("./controllers/cardController");
const { COLUMNS, COLUMN_KEYS } = require("./config/columns");

if (!process.env.SESSION_SECRET) {
  console.error("Falta SESSION_SECRET en el archivo .env");
  process.exit(1);
}

const app = express();
const PORT = process.env.PORT || 3000;
const isProduction = process.env.NODE_ENV === "production";

if (isProduction) app.set("trust proxy", 1);

app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "views"));

app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

app.use(
  session({
    secret: process.env.SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    cookie: { httpOnly: true, sameSite: "lax", secure: isProduction, maxAge: 7 * 24 * 60 * 60 * 1000 }
  })
);

// Variables disponibles en todas las vistas
app.use((req, res, next) => {
  res.locals.user = req.session.user || null;
  res.locals.flash = req.session.flash || null;
  res.locals.progress = progressOf;
  delete req.session.flash;
  next();
});

// Acceso solo a usuario logueados
const requireLogin = (req, res, next) => {
  if (req.session.user) return next();
  if (wantsJson(req)) return res.status(401).json({ login: true, error: "Tu sesión ha caducado. Vuelve a iniciar sesión." });
  res.redirect("/login");
};

// Carga el proyecto de :id y comprueba que el usuario tiene acceso (propietario o miembro)
const loadProject = wrap(async (req, res, next) => {
  const { project, isOwner } = await getProjectForUser(req.params.id, req.session.user.id);
  req.project = project;
  req.isOwner = isOwner;
  next();
});

// Para acciones que solo puede hacer el propietario del proyecto
const requireOwner = (req, res, next) => {
  if (!req.isOwner) throw new ApiError(403, "Solo el propietario del proyecto puede hacer esto.");
  next();
};

// ---------- Inicio ----------

app.get("/", (req, res) => {
  if (req.session.user) return res.redirect("/projects");
  res.render("index");
});

// ---------- Registro ----------

app.get("/register", (req, res) => {
  if (req.session.user) return res.redirect("/projects");
  res.render("register", { error: null, username: "" });
});

app.post("/register", wrap(async (req, res) => {
  const username = String(req.body.username || "");

  if (req.body.password !== req.body.password_confirm) {
    return res.status(400).render("register", { error: "Las contraseñas no coinciden", username });
  }

  try {
    const user = await registerUser(req.body);
    await startSession(req, { id: user.id, username: user.username });
    setFlash(req, "success", "¡Cuenta creada! Bienvenido/a.");
    res.redirect("/projects");
  } catch (error) {
    res.status(error.status || 500).render("register", { error: apiError(error, "No se pudo crear la cuenta"), username });
  }
}));

// ---------- Login / logout ----------

app.get("/login", (req, res) => {
  if (req.session.user) return res.redirect("/projects");
  res.render("login", { error: null, username: "" });
});

app.post("/login", wrap(async (req, res) => {
  const username = String(req.body.username || "");

  try {
    const user = await loginUser(req.body);
    await startSession(req, { id: user.id, username: user.username });
    res.redirect("/projects");
  } catch (error) {
    res.status(error.status || 500).render("login", { error: apiError(error, "No se pudo iniciar sesión"), username });
  }
}));

app.post("/logout", (req, res) => {
  req.session.destroy(() => {
    res.clearCookie("connect.sid");
    res.redirect("/login");
  });
});

// ---------- Proyectos ----------

app.get("/projects", requireLogin, wrap(async (req, res) => {
  const { own, shared } = await listProjects(req.session.user.id);
  const invitations = await listPendingInvitations(req.session.user.id);
  res.render("projects", { own, shared, invitations });
}));

app.post("/projects", requireLogin, wrap(async (req, res) => {
  try {
    await createProject(req.session.user.id, req.body);
    setFlash(req, "success", "Proyecto creado.");
  } catch (e) {
    setFlash(req, "error", apiError(e, "No se pudo crear el proyecto."));
  }
  res.redirect("/projects");
}));

// ---------- Tablero de un proyecto ----------

app.get("/projects/:id", requireLogin, loadProject, wrap(async (req, res) => {
  const cardsByColumn = await listCardsByColumn(req.project);
  const members = await listMembers(req.project);
  const ownerName = req.isOwner ? req.session.user.username : await getOwnerName(req.project);
  res.render("board", { project: req.project, isOwner: req.isOwner, ownerName, members, columns: COLUMNS, cardsByColumn });
}));

// ---------- Renombrar y eliminar proyectos (solo el propietario) ----------

app.post("/projects/:id/rename", requireLogin, loadProject, requireOwner, wrap(async (req, res) => {
  let name = null;
  let error = null;
  let status = 200;
  try {
    name = (await renameProject(req.project, req.body)).name;
  } catch (e) {
    error = apiError(e, "No se pudo renombrar el proyecto.");
    status = e.status || 500;
  }

  if (wantsJson(req)) {
    return error ? res.status(status).json({ ok: false, error }) : res.json({ ok: true, name });
  }

  setFlash(req, error ? "error" : "success", error || "Proyecto renombrado.");
  res.redirect(`/projects/${req.project._id}`);
}));

app.post("/projects/:id/delete", requireLogin, loadProject, requireOwner, wrap(async (req, res) => {
  try {
    await deleteProject(req.project);
    setFlash(req, "success", `Proyecto «${req.project.name}» eliminado.`);
    res.redirect("/projects");
  } catch (e) {
    setFlash(req, "error", apiError(e, "No se pudo eliminar el proyecto."));
    res.redirect(`/projects/${req.project._id}`);
  }
}));

// ---------- Compartir ----------

app.get("/projects/:id/share", requireLogin, loadProject, requireOwner, wrap(async (req, res) => {
  const members = await listMembers(req.project);
  res.render("share", { project: req.project, members });
}));

app.post("/projects/:id/share", requireLogin, loadProject, requireOwner, wrap(async (req, res) => {
  try {
    const result = await inviteUser(req.project, req.session.user.id, req.body);
    setFlash(req, "success", `Invitación enviada a ${result.username}. Podrá ver el proyecto cuando la acepte.`);
  } catch (e) {
    setFlash(req, "error", apiError(e, "No se pudo enviar la invitación."));
  }
  res.redirect(`/projects/${req.project._id}/share`);
}));

// El propietario quita a un miembro, o un miembro se sale del proyecto
app.post("/projects/:id/members/:userId/remove", requireLogin, loadProject, wrap(async (req, res) => {
  const leaving = req.params.userId === req.session.user.id;
  let failed = false;

  try {
    await removeMember(req.project, req.session.user.id, req.isOwner, req.params.userId);
    setFlash(req, "success", leaving ? "Has salido del proyecto." : "Miembro quitado del proyecto.");
  } catch (e) {
    failed = true;
    setFlash(req, "error", apiError(e, "No se pudo quitar al miembro."));
  }

  if (leaving && !failed) return res.redirect("/projects");
  res.redirect(req.isOwner ? `/projects/${req.project._id}/share` : `/projects/${req.project._id}`);
}));

// Responder a una invitación recibida
const answer = (accept) =>
  wrap(async (req, res) => {
    try {
      await answerInvitation(req.session.user.id, req.params.id, accept);
      setFlash(req, "success", accept ? "Invitación aceptada. El proyecto ya aparece en tu lista." : "Invitación rechazada.");
    } catch (e) {
      setFlash(req, "error", apiError(e, "No se pudo responder a la invitación."));
    }
    res.redirect("/projects");
  });

app.post("/invitations/:id/accept", requireLogin, answer(true));
app.post("/invitations/:id/reject", requireLogin, answer(false));

// ---------- Tarjetas ----------

// HTML de una tarjeta ya actualizad
const cardHtml = async (req, res, cardId) => {
  const card = await getCard(req.project, cardId);
  return renderPartial(res, "partials/card", { card, project: req.project, isOwner: req.isOwner });
};

// HTML del contenido de la página de una tarjeta
const detailHtml = async (req, res, cardId) => {
  const card = await getCard(req.project, cardId);
  const column = COLUMNS.find((c) => c.key === card.column);
  return renderPartial(res, "partials/card-detail", { card, column, project: req.project, isOwner: req.isOwner });
};

// Ejecuta una acción sobre una tarjeta y responde según quién la pida
const cardAction = (action, { anchor, detail = false } = {}) =>
  wrap(async (req, res) => {
    const fromDetail = detail || req.body.view === "detail";
    let result = {};
    let error = null;
    let status = 200;
    try {
      result = (await action(req)) || {};
    } catch (e) {
      error = apiError(e, "No se pudo completar la acción.");
      status = e.status || 500;
    }

    if (wantsJson(req)) {
      if (error) return res.status(status).json({ ok: false, error });
      const payload = { ok: true };
      if (result.cardId) {
        payload.html = fromDetail ? await detailHtml(req, res, result.cardId) : await cardHtml(req, res, result.cardId);
        // Desde el detalle se devuelve también la tarjeta del tablero, para actualizarla por detrás del modal
        if (fromDetail) payload.cardHtml = await cardHtml(req, res, result.cardId);
      }
      return res.json(payload);
    }

    if (error) setFlash(req, "error", error);
    if (fromDetail && ID_RE.test(req.params.cardId)) {
      return res.redirect(`/projects/${req.project._id}/cards/${req.params.cardId}`);
    }
    res.redirect(`/projects/${req.project._id}${anchor ? anchor(req) : ""}`);
  });

const cardAnchor = (req) => (ID_RE.test(req.params.cardId) ? `#tarjeta-${req.params.cardId}` : "");
const columnAnchor = (req) => (COLUMN_KEYS.includes(req.body.column) ? `#columna-${req.body.column}` : "");

app.post("/projects/:id/cards", requireLogin, loadProject, requireOwner,
  cardAction(async (req) => ({ cardId: (await createCard(req.project, req.body)).id }), { anchor: columnAnchor }));

// Detalle de una tarjeta: descripción y minitareas
app.get("/projects/:id/cards/:cardId", requireLogin, loadProject, wrap(async (req, res) => {
  if (wantsJson(req)) return res.json({ ok: true, html: await detailHtml(req, res, req.params.cardId) });

  const card = await getCard(req.project, req.params.cardId);
  const column = COLUMNS.find((c) => c.key === card.column);
  res.render("card", { project: req.project, card, column, isOwner: req.isOwner });
}));

app.post("/projects/:id/cards/:cardId/move", requireLogin, loadProject, requireOwner,
  cardAction(async (req) => {
    await moveCard(req.project, req.params.cardId, req.body);
    return { cardId: req.params.cardId };
  }, { anchor: cardAnchor }));

app.post("/projects/:id/cards/:cardId/complete", requireLogin, loadProject,
  cardAction(async (req) => {
    await setCardCompleted(req.project, req.params.cardId, req.body);
    return { cardId: req.params.cardId };
  }, { anchor: cardAnchor }));

app.post("/projects/:id/cards/:cardId/delete", requireLogin, loadProject, requireOwner,
  cardAction((req) => deleteCard(req.project, req.params.cardId)));

// ---------- Minitareas ----------

app.post("/projects/:id/cards/:cardId/subtasks", requireLogin, loadProject, requireOwner,
  cardAction(async (req) => {
    await addSubtask(req.project, req.params.cardId, req.body);
    return { cardId: req.params.cardId };
  }, { detail: true }));

app.post("/projects/:id/cards/:cardId/subtasks/:subtaskId/complete", requireLogin, loadProject,
  cardAction(async (req) => {
    await setSubtaskCompleted(req.project, req.params.cardId, req.params.subtaskId, req.body);
    return { cardId: req.params.cardId };
  }, { detail: true }));

app.post("/projects/:id/cards/:cardId/subtasks/:subtaskId/delete", requireLogin, loadProject, requireOwner,
  cardAction(async (req) => {
    await deleteSubtask(req.project, req.params.cardId, req.params.subtaskId);
    return { cardId: req.params.cardId };
  }, { detail: true }));

// ---------- Errores ----------

app.use((req, res) => {
  res.status(404).render("error", { message: "Página no encontrada" });
});

app.use((err, req, res, next) => {
  const status = err instanceof ApiError ? err.status : 500;
  const message = err instanceof ApiError ? err.message : "Error interno del servidor";
  if (!(err instanceof ApiError)) console.error(err);

  if (wantsJson(req)) return res.status(status).json({ ok: false, error: message });
  res.status(status).render("error", { message });
});

// ---------- Arranque ----------

connectDB()
  .then(() => {
    app.listen(PORT, () => console.log(`Servidor corriendo en http://localhost:${PORT}`));
  })
  .catch((err) => {
    console.error("No se pudo conectar a MongoDB:", err.message);
    process.exit(1);
  });
