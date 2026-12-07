const bcrypt = require("bcryptjs");
const { getDB } = require("../config/db");
const { ApiError, fail } = require("../helpers");
const { createDefaultProject } = require("./projectController");

const BCRYPT_ROUNDS = 10;
const DUMMY_HASH = bcrypt.hashSync("relleno-para-igualar-tiempos", BCRYPT_ROUNDS);

function readCredentials(body) {
  const username = typeof body.username === "string" ? body.username.trim().toLowerCase() : "";
  const password = typeof body.password === "string" ? body.password : "";
  return [username, password];
}

// Registro de nuevos usuarios
async function registerUser(body) {
  const [username, password] = readCredentials(body);

  if (username === "" || password === "") {
    fail(400, "El usuario y la contraseña son obligatorios.");
  }
  if (username.length < 3 || username.length > 30) {
    fail(400, "El usuario debe tener entre 3 y 30 caracteres.");
  }
  if (!/^[a-z0-9_]+$/.test(username)) {
    fail(400, "El usuario solo puede tener letras, números y guion bajo.");
  }
  if (password.length < 6) {
    fail(400, "La contraseña debe tener al menos 6 caracteres.");
  }

  try {
    const users = getDB().collection("users");

    if (await users.findOne({ username })) {
      fail(400, "El nombre de usuario ya está registrado.");
    }

    const result = await users.insertOne({
      username,
      password: await bcrypt.hash(password, BCRYPT_ROUNDS),
      createdAt: new Date()
    });

    await createDefaultProject(result.insertedId);

    return { ok: true, id: result.insertedId.toString(), username };
  } catch (e) {
    if (e instanceof ApiError) throw e;
    if (e.code === 11000) fail(400, "El nombre de usuario ya está registrado.");
    console.error("register: " + e.message);
    fail(500, "Error interno al registrar.");
  }
}

// Inicio de sesión
async function loginUser(body) {
  const [username, password] = readCredentials(body);

  if (username === "" || password === "") {
    fail(400, "El usuario y la contraseña son obligatorios.");
  }

  try {
    const user = await getDB().collection("users").findOne({ username });
    const valid = await bcrypt.compare(password, user ? user.password : DUMMY_HASH);

    if (!user || !valid) {
      fail(401, "Credenciales incorrectas.");
    }

    return { ok: true, id: user._id.toString(), username: user.username };
  } catch (e) {
    if (e instanceof ApiError) throw e;
    console.error("login: " + e.message);
    fail(500, "Error interno en el login.");
  }
}

module.exports = { readCredentials, registerUser, loginUser };
