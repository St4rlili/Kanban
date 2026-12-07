// Identificador de MongoDB
const ID_RE = /^[a-f0-9]{24}$/;

// Error "esperado" (validaciones, permisos...)
class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// Corta la ejecución con un código y un mensaje
const fail = (status, message) => {
  throw new ApiError(status, message);
};

// Mensaje para el usuario
const apiError = (error, fallback) => {
  if (error instanceof ApiError) return error.message;
  console.error(error);
  return fallback;
};

// Permite usar funciones async en las rutas
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

// Mensaje que se enseña una sola vez en la siguiente página
const setFlash = (req, type, msg) => {
  req.session.flash = { type, msg };
};

// Inicia la sesión del usuario
const startSession = (req, user) =>
  new Promise((resolve, reject) => {
    req.session.regenerate((err) => {
      if (err) return reject(err);
      req.session.user = user;
      resolve();
    });
  });

// Progreso de las minitareas de una tarjeta: { total, done, percent }
const progressOf = (card) => {
  const subtasks = card.subtasks || [];
  const done = subtasks.filter((subtask) => subtask.completed).length;
  return { total: subtasks.length, done, percent: subtasks.length ? Math.round((done * 100) / subtasks.length) : 0 };
};

// Genera el HTML de una vista parcial
const renderPartial = (res, view, data) =>
  new Promise((resolve, reject) => {
    res.render(view, data, (err, html) => (err ? reject(err) : resolve(html)));
  });

// Peticiones fetch
const wantsJson = (req) => req.get("x-requested-with") === "fetch";

module.exports = { ID_RE, ApiError, fail, apiError, wrap, setFlash, startSession, renderPartial, progressOf, wantsJson };
