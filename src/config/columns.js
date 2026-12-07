// Columnas fijas de todos los proyectos, en el orden en que se muestran
const COLUMNS = [
  { key: "idea", name: "IDEA" },
  { key: "todo", name: "TO DO" },
  { key: "doing", name: "DOING" },
  { key: "done", name: "DONE" },
  { key: "refactorizacion", name: "REFACTORIZACIÓN" }
];

const COLUMN_KEYS = COLUMNS.map((column) => column.key);

module.exports = { COLUMNS, COLUMN_KEYS };
