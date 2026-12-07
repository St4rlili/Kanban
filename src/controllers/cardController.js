const { ObjectId } = require("mongodb");
const { getDB } = require("../config/db");
const { ID_RE, ApiError, fail } = require("../helpers");
const { COLUMN_KEYS } = require("../config/columns");

const cards = () => getDB().collection("cards");

// Posición para colocar una tarjeta al final de una columna
async function nextOrder(projectId, column) {
  const last = await cards().find({ projectId, column }).sort({ order: -1 }).limit(1).toArray();
  return last.length ? last[0].order + 1 : 0;
}

// Tarjetas de un proyecto agrupadas por columna
async function listCardsByColumn(project) {
  try {
    const all = await cards().find({ projectId: project._id }).sort({ order: 1, createdAt: 1 }).toArray();
    const byColumn = Object.fromEntries(COLUMN_KEYS.map((key) => [key, []]));
    all.forEach((card) => {
      if (byColumn[card.column]) byColumn[card.column].push(card);
    });
    return byColumn;
  } catch (e) {
    console.error("listCards: " + e.message);
    fail(500, "Error interno al cargar las tarjetas.");
  }
}

// Solo el propietario del proyecto
async function createCard(project, body) {
  const column = typeof body.column === "string" ? body.column : "";
  const title = typeof body.title === "string" ? body.title.trim() : "";
  const description = typeof body.description === "string" ? body.description.trim() : "";

  if (!COLUMN_KEYS.includes(column)) fail(400, "La columna no es válida.");
  if (title === "") fail(400, "El título de la tarjeta es obligatorio.");
  if (title.length > 100) fail(400, "El título no puede superar los 100 caracteres.");
  if (description.length > 1000) fail(400, "La descripción no puede superar los 1000 caracteres.");

  try {
    const result = await cards().insertOne({
      projectId: project._id,
      column,
      title,
      description,
      completed: false,
      order: await nextOrder(project._id, column),
      subtasks: [],
      createdAt: new Date()
    });
    return { ok: true, id: result.insertedId.toString() };
  } catch (e) {
    console.error("createCard: " + e.message);
    fail(500, "Error interno al crear la tarjeta.");
  }
}

// Busca una tarjeta dentro del proyecto
async function getCard(project, cardId) {
  if (!ID_RE.test(cardId || "")) fail(404, "Tarjeta no encontrada.");

  const card = await cards().findOne({ _id: new ObjectId(cardId), projectId: project._id });
  if (!card) fail(404, "Tarjeta no encontrada.");
  return card;
}

// Cambia una tarjeta de columna y/o de posición
async function moveCard(project, cardId, body) {
  const column = typeof body.column === "string" ? body.column : "";
  if (!COLUMN_KEYS.includes(column)) fail(400, "La columna no es válida.");
  const beforeId = typeof body.beforeId === "string" && ID_RE.test(body.beforeId) ? body.beforeId : null;

  try {
    const card = await getCard(project, cardId);

    const others = await cards()
      .find({ projectId: project._id, column, _id: { $ne: card._id } })
      .sort({ order: 1, createdAt: 1 })
      .toArray();

    let index = others.length;
    if (beforeId) {
      const found = others.findIndex((other) => other._id.toString() === beforeId);
      if (found >= 0) index = found;
    }

    // Se renumera la columna de destino; solo se escribe lo que cambia
    const ordered = [...others.slice(0, index), card, ...others.slice(index)];
    const operations = [];
    ordered.forEach((item, position) => {
      const isMoved = item._id.equals(card._id);
      if (isMoved && (card.column !== column || card.order !== position)) {
        operations.push({ updateOne: { filter: { _id: item._id }, update: { $set: { column, order: position } } } });
      } else if (!isMoved && item.order !== position) {
        operations.push({ updateOne: { filter: { _id: item._id }, update: { $set: { order: position } } } });
      }
    });
    if (operations.length) await cards().bulkWrite(operations);

    return { ok: true };
  } catch (e) {
    if (e instanceof ApiError) throw e;
    console.error("moveCard: " + e.message);
    fail(500, "Error interno al mover la tarjeta.");
  }
}

// Cualquier miembro del proyecto puede marcar o desmarcar una tarjeta como completada
async function setCardCompleted(project, cardId, body) {
  const raw = body.completed;
  if (raw !== true && raw !== false && raw !== "true" && raw !== "false") {
    fail(400, "Indica si la tarjeta está completada.");
  }
  const completed = raw === true || raw === "true";

  try {
    const card = await getCard(project, cardId);

    // Marcar (o desmarcar) la tarjeta entera marca (o desmarca) todas sus minitareas
    const subtasks = (card.subtasks || []).map((subtask) => ({ ...subtask, completed }));
    await cards().updateOne({ _id: card._id }, { $set: { completed, subtasks } });
    return { ok: true };
  } catch (e) {
    if (e instanceof ApiError) throw e;
    console.error("setCardCompleted: " + e.message);
    fail(500, "Error interno al actualizar la tarjeta.");
  }
}

// Solo el propietario del proyecto
async function deleteCard(project, cardId) {
  try {
    const card = await getCard(project, cardId);
    await cards().deleteOne({ _id: card._id });
    return { ok: true };
  } catch (e) {
    if (e instanceof ApiError) throw e;
    console.error("deleteCard: " + e.message);
    fail(500, "Error interno al eliminar la tarjeta.");
  }
}

/* ---------- Minitareas ---------- */

const MAX_SUBTASKS = 50;

// Guarda las minitareas y recalcula si la tarjeta está completada
async function saveSubtasks(card, subtasks) {
  const completed = subtasks.length > 0 ? subtasks.every((subtask) => subtask.completed) : card.completed;
  await cards().updateOne({ _id: card._id }, { $set: { subtasks, completed } });
}

function findSubtask(card, subtaskId) {
  if (!ID_RE.test(subtaskId || "")) fail(404, "Minitarea no encontrada.");

  const subtask = (card.subtasks || []).find((item) => item._id.toString() === subtaskId);
  if (!subtask) fail(404, "Minitarea no encontrada.");
  return subtask;
}

// Solo el propietario del proyecto
async function addSubtask(project, cardId, body) {
  const title = typeof body.title === "string" ? body.title.trim() : "";
  if (title === "") fail(400, "El título de la minitarea es obligatorio.");
  if (title.length > 100) fail(400, "El título de la minitarea no puede superar los 100 caracteres.");

  try {
    const card = await getCard(project, cardId);
    const subtasks = card.subtasks || [];
    if (subtasks.length >= MAX_SUBTASKS) {
      fail(400, `Una tarjeta no puede tener más de ${MAX_SUBTASKS} minitareas.`);
    }

    await saveSubtasks(card, [...subtasks, { _id: new ObjectId(), title, completed: false }]);
    return { ok: true };
  } catch (e) {
    if (e instanceof ApiError) throw e;
    console.error("addSubtask: " + e.message);
    fail(500, "Error interno al crear la minitarea.");
  }
}

// Cualquier miembro del proyecto puede marcar o desmarcar una minitarea
async function setSubtaskCompleted(project, cardId, subtaskId, body) {
  const raw = body.completed;
  if (raw !== true && raw !== false && raw !== "true" && raw !== "false") {
    fail(400, "Indica si la minitarea está completada.");
  }
  const completed = raw === true || raw === "true";

  try {
    const card = await getCard(project, cardId);
    findSubtask(card, subtaskId);

    const subtasks = card.subtasks.map((subtask) =>
      subtask._id.toString() === subtaskId ? { ...subtask, completed } : subtask
    );
    await saveSubtasks(card, subtasks);
    return { ok: true };
  } catch (e) {
    if (e instanceof ApiError) throw e;
    console.error("setSubtaskCompleted: " + e.message);
    fail(500, "Error interno al actualizar la minitarea.");
  }
}

// Solo el propietario del proyecto (se controla en server.js)
async function deleteSubtask(project, cardId, subtaskId) {
  try {
    const card = await getCard(project, cardId);
    findSubtask(card, subtaskId);

    await saveSubtasks(card, card.subtasks.filter((subtask) => subtask._id.toString() !== subtaskId));
    return { ok: true };
  } catch (e) {
    if (e instanceof ApiError) throw e;
    console.error("deleteSubtask: " + e.message);
    fail(500, "Error interno al eliminar la minitarea.");
  }
}

module.exports = {
  listCardsByColumn,
  createCard,
  getCard,
  moveCard,
  setCardCompleted,
  deleteCard,
  addSubtask,
  setSubtaskCompleted,
  deleteSubtask
};
