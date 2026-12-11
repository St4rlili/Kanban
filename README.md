# Tablero Kanban

Aplicación web estilo Trello hecha con **Node.js, Express y EJS**, que guarda los datos en **MongoDB Atlas**

Cada usuario tiene sus propios proyectos, y cada proyecto es un tablero con cinco columnas: **IDEA, TO DO, DOING, DONE y REFACTORIZACIÓN**.

## Funcionalidades

- **Registro e inicio de sesión**
- **Proyectos**: cada usuario recibe uno por defecto al registrarse, puede crear los que quiera, **renombrarlos** y **eliminarlos**.
- **Tarjetas** con título y descripción en cualquiera de las cinco columnas.
- **Arrastrar y soltar** las tarjetas entre columnas, eligiendo también su posición dentro de la columna.
- **Completar tarjetas**: se marcan con un check y no desaparecen.
- **Minitareas** dentro de cada tarjeta, con progreso (ej. `✓ 2/5`). Se gestionan en un **modal** que se abre al pulsar el título de la tarjeta; la tarjeta del tablero se actualiza por detrás. Se pueden marcar por separado o marcar la tarjeta entera.
- **Compartir proyectos**: el propietario invita por nombre de usuario, el receptor debe aceptar la invitación y se ve quién tiene acceso con unos avatares.

### Permisos

| Acción                                        | Propietario | Miembro (compartido) |
|-----------------------------------------------|:-----------:|:--------------------:|
| Ver el tablero, tarjetas y minitareas         | Sí | Sí |
| Marcar tarjetas y minitareas como completadas | Sí | Sí |
| Crear tarjetas y minitareas                   | Sí | No |
| Mover tarjetas entre columnas                 | Sí | No |
| Eliminar tarjetas y minitareas                | Sí | No |
| Renombrar y eliminar el proyecto              | Sí | No |
| Compartir el proyecto y quitar miembros       | Sí | No |
| Salir del proyecto                            | —  | Sí |

### Reglas de las minitareas

- Marcar (o desmarcar) la tarjeta entera marca (o desmarca) todas sus minitareas.
- Si completas todas las minitareas, la tarjeta se completa sola.
- Si desmarcas una minitarea o añades una nueva, la tarjeta vuelve a quedar pendiente.
- Una tarjeta sin minitareas se marca y desmarca con normalidad.

### Eliminar un proyecto

Al eliminar un proyecto se borran también todas sus tarjetas, minitareas e invitaciones pendientes, y las personas con las que estaba compartido dejan de verlo.

## Requisitos

- [Node.js](https://nodejs.org/) 18 o superior
- Una base de datos en [MongoDB Atlas](https://www.mongodb.com/atlas)

## Instalación

```bash
git clone <url-del-repositorio>
cd tablero-kanban
npm install
cp .env.example .env
```

Edita `.env` con tus datos y arranca la aplicación:

```bash
npm run dev    # desarrollo
npm start      # producción
```

Abre <http://localhost:3000>.

## Variables de entorno

| Variable         | Descripción |
|------------------|-------------|
| `PORT`           | Puerto del servidor (por defecto `3000`). |
| `MONGODB_URI`    | Cadena de conexión de MongoDB Atlas. |
| `SESSION_SECRET` | Cadena larga y aleatoria para firmar las sesiones. |
| `DB_NAME`        | *(Opcional)* Nombre de la base de datos. Por defecto `KanbanDB`. |

## Estructura del proyecto

```
.
└── src/
    ├── server.js             # Express, sesión, guardas de acceso y todas las rutas (por secciones)
    ├── helpers.js            # ApiError/fail, wrap, setFlash, startSession, renderPartial, progressOf...
    ├── config/
    │   ├── db.js             # Conexión a MongoDB (connectDB, getDB) e índices
    │   └── columns.js        # Las cinco columnas fijas
    ├── controllers/          # Lógica y validaciones, con acceso directo a MongoDB
    │   ├── authController.js         # readCredentials, registerUser, loginUser
    │   ├── projectController.js      # proyectos: crear, renombrar, eliminar, listar
    │   ├── cardController.js         # tarjetas y minitareas
    │   └── invitationController.js   # invitaciones y miembros
    ├── views/                # Plantillas EJS
    │   └── partials/         # Trozos reutilizables (la tarjeta, el detalle, el progreso...)
    └── public/
        ├── css/              # Estilos por secciones, con unidades relativas (rem/em/%)
        └── js/
            ├── ui.js         # Avisos, confirmación y peticiones fetch (los usan los demás)
            ├── board.js      # Tablero dinámico, arrastrar y soltar y menú del proyecto
            └── card.js       # Modal de la tarjeta y sus minitareas
```

### Base de datos

La base de datos se llama **KanbanDB** y tiene estas colecciones:

| Colección     | Campos principales |
|---------------|--------------------|
| `users`       | `username` (único), `password` (hash), `createdAt` |
| `projects`    | `name`, `ownerId`, `memberIds`, `isDefault`, `createdAt` |
| `cards`       | `projectId`, `column`, `title`, `description`, `completed`, `order`, `subtasks[]` (`_id`, `title`, `completed`) |
| `invitations` | `projectId`, `fromId`, `toId`, `status` (`pending`, `accepted`, `rejected`) |

## Rutas

Todas requieren sesión iniciada, salvo las de inicio, registro y login.

| Método | Ruta | Descripción |
|--------|------|-------------|
| GET | `/` | Inicio |
| GET / POST | `/register` | Crear cuenta |
| GET / POST | `/login` | Iniciar sesión |
| POST | `/logout` | Cerrar sesión |
| GET / POST | `/projects` | Listar (propios, compartidos e invitaciones) / crear proyecto |
| GET | `/projects/:id` | Tablero del proyecto |
| POST | `/projects/:id/rename` | Renombrar el proyecto *(propietario)* |
| POST | `/projects/:id/delete` | Eliminar el proyecto con sus tarjetas e invitaciones *(propietario; no el proyecto por defecto)* |
| GET / POST | `/projects/:id/share` | Página de compartir / invitar a un usuario *(propietario)* |
| POST | `/projects/:id/members/:userId/remove` | Quitar a un miembro *(propietario)* o salirse uno mismo |
| POST | `/projects/:id/cards` | Crear tarjeta *(propietario)* |
| GET | `/projects/:id/cards/:cardId` | Detalle de la tarjeta y sus minitareas (modal en el tablero; página si no hay JavaScript) |
| POST | `/projects/:id/cards/:cardId/move` | Cambiar de columna y posición (`column`, `beforeId`) *(propietario)* |
| POST | `/projects/:id/cards/:cardId/complete` | Marcar o desmarcar como completada |
| POST | `/projects/:id/cards/:cardId/delete` | Eliminar tarjeta *(propietario)* |
| POST | `/projects/:id/cards/:cardId/subtasks` | Crear minitarea *(propietario)* |
| POST | `/projects/:id/cards/:cardId/subtasks/:subtaskId/complete` | Marcar o desmarcar minitarea |
| POST | `/projects/:id/cards/:cardId/subtasks/:subtaskId/delete` | Eliminar minitarea *(propietario)* |
| POST | `/invitations/:id/accept` | Aceptar una invitación |
| POST | `/invitations/:id/reject` | Rechazar una invitación |

## Modelo de datos

![Modelo de datos](img/diagrama-clases-modelo.png)

## Módulos y controladores

![Módulos y controladores](img/diagrama-clases-modulos.png)

## Problemas encontrados y soluciones

Problemas detectados durante el desarrollo, y cómo se resolvieron.

### 1. Permisos comprobados solo en la interfaz
- **Problema:** ocultar los botones a los miembros no impide hacer la petición a mano.
- **Solución:** los permisos se comprueban en el servidor (`requireOwner`). Quien no tiene acceso a un proyecto recibe 404, para no revelar que existe, y un miembro que intenta una acción del propietario recibe 403.

### 2. Tarjeta y minitareas podían contradecirse
- **Problema:** una tarjeta podía figurar como completada con minitareas pendientes, o al revés.
- **Solución:** reglas de sincronización en `cardController`: completar la tarjeta completa todas sus minitareas, completar todas las minitareas completa la tarjeta, y desmarcar o añadir una minitarea deja la tarjeta pendiente.

### 3. La confirmación de eliminar mostraba el nombre antiguo
- **Problema:** tras renombrar un proyecto sin recargar la página, la ventana de confirmación de "Eliminar proyecto" seguía nombrando el proyecto con su nombre anterior, porque el mensaje se generó al cargar la página.
- **Solución:** al renombrar, el mensaje de confirmación se actualiza con el nombre nuevo.