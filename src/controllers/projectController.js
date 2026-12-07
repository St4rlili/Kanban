const { ObjectId } = require("mongodb");
const { getDB } = require("../config/db");
const { ID_RE, ApiError, fail } = require("../helpers");

const projects = () => getDB().collection("projects");

// Cada usuario nuevo empieza con un proyecto por defecto
async function createDefaultProject(userId) {
  await projects().insertOne({
    name: "Mi primer proyecto",
    ownerId: new ObjectId(userId),
    memberIds: [],
    isDefault: true,
    createdAt: new Date()
  });
}

async function createProject(userId, body) {
  const name = typeof body.name === "string" ? body.name.trim() : "";

  if (name === "") fail(400, "El nombre del proyecto es obligatorio.");
  if (name.length > 60) fail(400, "El nombre del proyecto no puede superar los 60 caracteres.");

  try {
    const result = await projects().insertOne({
      name,
      ownerId: new ObjectId(userId),
      memberIds: [],
      isDefault: false,
      createdAt: new Date()
    });
    return { ok: true, id: result.insertedId.toString() };
  } catch (e) {
    console.error("createProject: " + e.message);
    fail(500, "Error interno al crear el proyecto.");
  }
}

// Proyectos propios y proyectos compartidos con el usuario
async function listProjects(userId) {
  try {
    const uid = new ObjectId(userId);
    const own = await projects().find({ ownerId: uid }).sort({ isDefault: -1, createdAt: 1 }).toArray();
    const shared = await projects().find({ memberIds: uid }).sort({ createdAt: 1 }).toArray();

    // Nombre del propietario de cada proyecto compartido
    const ownerIds = [...new Set(shared.map((p) => p.ownerId.toString()))].map((id) => new ObjectId(id));
    const owners = ownerIds.length
      ? await getDB().collection("users").find({ _id: { $in: ownerIds } }).toArray()
      : [];
    const names = new Map(owners.map((u) => [u._id.toString(), u.username]));

    return { own, shared: shared.map((p) => ({ ...p, ownerName: names.get(p.ownerId.toString()) || "?" })) };
  } catch (e) {
    console.error("listProjects: " + e.message);
    fail(500, "Error interno al cargar los proyectos.");
  }
}

// Carga un proyecto y comprueba que el usuario tiene acceso (propietario o miembro).
async function getProjectForUser(projectId, userId) {
  if (!ID_RE.test(projectId || "")) fail(404, "Proyecto no encontrado.");

  try {
    const project = await projects().findOne({ _id: new ObjectId(projectId) });
    if (!project) fail(404, "Proyecto no encontrado.");

    const uid = String(userId);
    const isOwner = project.ownerId.toString() === uid;
    const isMember = (project.memberIds || []).some((id) => id.toString() === uid);
    if (!isOwner && !isMember) fail(404, "Proyecto no encontrado.");

    return { project, isOwner };
  } catch (e) {
    if (e instanceof ApiError) throw e;
    console.error("getProjectForUser: " + e.message);
    fail(500, "Error interno al cargar el proyecto.");
  }
}

// Cambia el nombre de un proyecto
async function renameProject(project, body) {
  const name = typeof body.name === "string" ? body.name.trim() : "";

  if (name === "") fail(400, "El nombre del proyecto es obligatorio.");
  if (name.length > 60) fail(400, "El nombre del proyecto no puede superar los 60 caracteres.");

  try {
    await projects().updateOne({ _id: project._id }, { $set: { name } });
    return { ok: true, name };
  } catch (e) {
    console.error("renameProject: " + e.message);
    fail(500, "Error interno al renombrar el proyecto.");
  }
}

// Elimina un proyecto con todas sus tarjetas e invitaciones
async function deleteProject(project) {
  if (project.isDefault) fail(400, "El proyecto por defecto no se puede eliminar.");

  try {
    await getDB().collection("cards").deleteMany({ projectId: project._id });
    await getDB().collection("invitations").deleteMany({ projectId: project._id });
    await projects().deleteOne({ _id: project._id });
    return { ok: true };
  } catch (e) {
    console.error("deleteProject: " + e.message);
    fail(500, "Error interno al eliminar el proyecto.");
  }
}

// Nombre de usuario del propietario de un proyecto
async function getOwnerName(project) {
  const owner = await getDB().collection("users").findOne({ _id: project.ownerId });
  return owner ? owner.username : "?";
}

module.exports = {
  createDefaultProject,
  createProject,
  renameProject,
  deleteProject,
  listProjects,
  getProjectForUser,
  getOwnerName
};
