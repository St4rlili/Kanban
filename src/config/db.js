const { MongoClient } = require("mongodb");

// Nombre de la base de datos en MongoDB Atlas
const DB_NAME = process.env.DB_NAME || "KanbanDB";

let db = null;

// Se conecta una sola vez al arrancar
async function connectDB() {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("Falta MONGODB_URI en el archivo .env");

  const client = new MongoClient(uri);
  await client.connect();
  db = client.db(DB_NAME);
  await createIndexes(db);
  console.log(`Conectado a MongoDB Atlas (base de datos ${DB_NAME})`);
  return db;
}

// Índices de las colecciones
async function createIndexes(database) {
  await database.collection("users").createIndex({ username: 1 }, { unique: true });
  await database.collection("projects").createIndex({ ownerId: 1 });
  await database.collection("projects").createIndex({ memberIds: 1 });
  await database.collection("cards").createIndex({ projectId: 1, column: 1, order: 1 });
  await database.collection("invitations").createIndex({ toId: 1, status: 1 });
}

function getDB() {
  if (!db) throw new Error("La base de datos no está conectada");
  return db;
}

module.exports = { connectDB, getDB };
