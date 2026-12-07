const { ObjectId } = require("mongodb");
const { getDB } = require("../config/db");
const { ID_RE, ApiError, fail } = require("../helpers");

const invitations = () => getDB().collection("invitations");
const projects = () => getDB().collection("projects");
const users = () => getDB().collection("users");

// Nombres de usuario por id
async function usernamesById(ids) {
  const unique = [...new Set(ids.map((id) => id.toString()))].map((id) => new ObjectId(id));
  if (!unique.length) return new Map();

  const found = await users().find({ _id: { $in: unique } }).toArray();
  return new Map(found.map((user) => [user._id.toString(), user.username]));
}

// Invitar a un usuario a un proyecto
// El receptor pasa a ser miembro cuando acepta la invitación
async function inviteUser(project, fromUserId, body) {
  const username = typeof body.username === "string" ? body.username.trim().toLowerCase() : "";
  if (username === "") fail(400, "Escribe el nombre de usuario con quien quieres compartir.");

  try {
    const target = await users().findOne({ username });
    if (!target) fail(404, "No existe ningún usuario con ese nombre.");

    if (target._id.toString() === String(fromUserId)) {
      fail(400, "No puedes compartir un proyecto contigo mismo.");
    }
    if ((project.memberIds || []).some((id) => id.toString() === target._id.toString())) {
      fail(400, `${target.username} ya es miembro de este proyecto.`);
    }
    if (await invitations().findOne({ projectId: project._id, toId: target._id, status: "pending" })) {
      fail(400, `${target.username} ya tiene una invitación pendiente.`);
    }

    await invitations().insertOne({
      projectId: project._id,
      fromId: new ObjectId(fromUserId),
      toId: target._id,
      status: "pending",
      createdAt: new Date()
    });
    return { ok: true, username: target.username };
  } catch (e) {
    if (e instanceof ApiError) throw e;
    console.error("inviteUser: " + e.message);
    fail(500, "Error interno al enviar la invitación.");
  }
}

// Invitaciones pendientes de un usuario, con el nombre del proyecto y de quien invita
async function listPendingInvitations(userId) {
  try {
    const pending = await invitations().find({ toId: new ObjectId(userId), status: "pending" }).sort({ createdAt: -1 }).toArray();
    if (!pending.length) return [];

    const projectIds = [...new Set(pending.map((i) => i.projectId.toString()))].map((id) => new ObjectId(id));
    const found = await projects().find({ _id: { $in: projectIds } }).toArray();
    const projectNames = new Map(found.map((p) => [p._id.toString(), p.name]));
    const senders = await usernamesById(pending.map((i) => i.fromId));

    return pending
      .filter((i) => projectNames.has(i.projectId.toString()))
      .map((i) => ({
        _id: i._id,
        projectName: projectNames.get(i.projectId.toString()),
        fromName: senders.get(i.fromId.toString()) || "?"
      }));
  } catch (e) {
    console.error("listPendingInvitations: " + e.message);
    fail(500, "Error interno al cargar las invitaciones.");
  }
}

// Solo el destinatario puede responder, y solo mientras la invitación esté pendiente
async function answerInvitation(userId, invitationId, accept) {
  if (!ID_RE.test(invitationId || "")) fail(404, "Invitación no encontrada.");

  try {
    const invitation = await invitations().findOne({
      _id: new ObjectId(invitationId),
      toId: new ObjectId(userId),
      status: "pending"
    });
    if (!invitation) fail(404, "Invitación no encontrada.");

    if (accept) {
      const result = await projects().updateOne(
        { _id: invitation.projectId },
        { $addToSet: { memberIds: new ObjectId(userId) } }
      );
      if (result.matchedCount === 0) fail(404, "El proyecto ya no existe.");
    }

    await invitations().updateOne({ _id: invitation._id }, { $set: { status: accept ? "accepted" : "rejected" } });
    return { ok: true };
  } catch (e) {
    if (e instanceof ApiError) throw e;
    console.error("answerInvitation: " + e.message);
    fail(500, "Error interno al responder la invitación.");
  }
}

// Miembros de un proyecto: [{ id, username }]
async function listMembers(project) {
  try {
    const ids = project.memberIds || [];
    const names = await usernamesById(ids);
    return ids.map((id) => ({ id: id.toString(), username: names.get(id.toString()) || "?" }));
  } catch (e) {
    console.error("listMembers: " + e.message);
    fail(500, "Error interno al cargar los miembros.");
  }
}

// El propietario puede quitar a cualquier miembro
async function removeMember(project, requesterId, isOwner, memberId) {
  if (!ID_RE.test(memberId || "")) fail(404, "Ese usuario no es miembro del proyecto.");
  if (!isOwner && memberId !== String(requesterId)) {
    fail(403, "Solo el propietario puede quitar a otros miembros.");
  }

  try {
    const ids = project.memberIds || [];
    const remaining = ids.filter((id) => id.toString() !== memberId);
    if (remaining.length === ids.length) fail(404, "Ese usuario no es miembro del proyecto.");

    await projects().updateOne({ _id: project._id }, { $set: { memberIds: remaining } });
    return { ok: true };
  } catch (e) {
    if (e instanceof ApiError) throw e;
    console.error("removeMember: " + e.message);
    fail(500, "Error interno al quitar al miembro.");
  }
}

module.exports = { inviteUser, listPendingInvitations, answerInvitation, listMembers, removeMember };
