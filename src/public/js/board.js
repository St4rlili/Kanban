// Tablero dinámico: crear, mover (arrastrando), completar y eliminar tarjetas
(function () {
  const board = document.querySelector(".tablero");
  if (!board) return;

  const UI = window.UI;
  const projectId = board.dataset.project;
  const isOwner = board.dataset.owner === "true";

  /* ---------- Utilidades ---------- */
  function columnList(key) {
    return board.querySelector('.columna[data-column="' + key + '"] .columna__tarjetas');
  }

  function cardUrl(card, action) {
    return "/projects/" + projectId + "/cards/" + card.dataset.card + "/" + action;
  }

  // Recalcula el contador de cada columna y si está vacía
  function updateCounts() {
    board.querySelectorAll(".columna").forEach(function (column) {
      const total = column.querySelectorAll(".columna__tarjetas > .tarjeta").length;
      column.querySelector(".columna__contador").textContent = String(total);
      column.classList.toggle("columna--vacia", total === 0);
    });
  }

  /* ---------- Completar ---------- */
  async function completeCard(form) {
    const card = form.closest(".tarjeta");
    const button = form.querySelector("button");
    const wasDone = card.classList.contains("tarjeta--completada");

    button.disabled = true;
    card.classList.toggle("tarjeta--completada", !wasDone);

    try {
      const data = await UI.send(form.action, Object.fromEntries(new FormData(form)));
      card.replaceWith(UI.htmlToElement(data.html));
    } catch (error) {
      card.classList.toggle("tarjeta--completada", wasDone);
      button.disabled = false;
      UI.toast(error.message, "error");
    }
  }

  /* ---------- Eliminar ---------- */
  async function deleteCard(form) {
    const card = form.closest(".tarjeta");
    const message = form.querySelector("[data-confirm]").dataset.confirm;

    if (!(await UI.confirm(message, "Eliminar"))) return;

    card.classList.add("tarjeta--saliendo");
    try {
      await UI.send(form.action, {});
      setTimeout(function () {
        card.remove();
        updateCounts();
      }, 180);
      UI.toast("Tarjeta eliminada.", "info");
    } catch (error) {
      card.classList.remove("tarjeta--saliendo");
      UI.toast(error.message, "error");
    }
  }

  /* ---------- Mover ---------- */
  async function moveCard(card, column, beforeId) {
    const list = columnList(column);
    if (!list) return;

    const reference = beforeId ? list.querySelector('.tarjeta[data-card="' + beforeId + '"]') : null;
    const fromList = card.parentElement;
    const fromNext = card.nextElementSibling;

    if (card === reference) return;
    if (fromList === list && card.nextElementSibling === reference) return;

    list.insertBefore(card, reference);
    card.classList.add("tarjeta--guardando");
    updateCounts();

    try {
      const data = await UI.send(cardUrl(card, "move"), { column: column, beforeId: beforeId || "" });
      card.replaceWith(UI.htmlToElement(data.html));
    } catch (error) {
      fromList.insertBefore(card, fromNext);
      card.classList.remove("tarjeta--guardando");
      updateCounts();
      UI.toast(error.message, "error");
    }
  }

  /* ---------- Crear ---------- */
  async function createCard(form) {
    const title = form.elements.title.value.trim();
    if (!title) {
      UI.toast("El título de la tarjeta es obligatorio.", "error");
      form.elements.title.focus();
      return;
    }

    const button = form.querySelector('[type="submit"]');
    button.disabled = true;

    try {
      const data = await UI.send(form.action, Object.fromEntries(new FormData(form)));
      columnList(form.dataset.column).append(UI.htmlToElement(data.html));
      updateCounts();
      form.reset(); // el formulario sigue abierto para añadir varias tarjetas seguidas
      form.elements.title.focus();
    } catch (error) {
      UI.toast(error.message, "error");
    } finally {
      button.disabled = false;
    }
  }

  /* ---------- Formularios ---------- */
  board.addEventListener("submit", function (event) {
    const form = event.target.closest("form[data-ajax]");
    if (!form) return;
    event.preventDefault();

    const kind = form.dataset.ajax;
    if (kind === "complete") completeCard(form);
    else if (kind === "delete") deleteCard(form);
    else if (kind === "create") createCard(form);
  });

  board.addEventListener("keydown", function (event) {
    const details = event.target.closest(".anadir-tarjeta");
    if (event.key === "Escape" && details) details.open = false;
  });

  /* ---------- Menú del proyecto ---------- */
  const menu = document.querySelector(".menu-proyecto");
  if (menu) {
    document.addEventListener("click", function (event) {
      if (menu.open && !menu.contains(event.target)) menu.open = false;
    });
    menu.addEventListener("keydown", function (event) {
      if (event.key === "Escape") {
        menu.open = false;
        menu.querySelector("summary").focus();
      }
    });
    menu.addEventListener("toggle", function () {
      if (!menu.open) return;
      const input = menu.querySelector('input[name="name"]');
      input.focus();
      input.select();
    });

    const renameForm = menu.querySelector('form[data-ajax="rename"]');
    let currentName = renameForm.elements.name.defaultValue;

    renameForm.addEventListener("submit", async function (event) {
      event.preventDefault();
      const form = event.currentTarget;
      const name = form.elements.name.value.trim();
      if (!name) {
        UI.toast("El nombre del proyecto es obligatorio.", "error");
        return;
      }

      const button = form.querySelector('[type="submit"]');
      button.disabled = true;
      try {
        const data = await UI.send(form.action, { name: name });
        document.querySelector(".barra-tablero__titulo").textContent = data.name;
        document.title = data.name + " · Tablero Kanban";
        form.elements.name.value = data.name;

        const deleteButton = menu.querySelector("[data-confirm]");
        if (deleteButton) {
          deleteButton.dataset.confirm = deleteButton.dataset.confirm.replace("«" + currentName + "»", function () {
            return "«" + data.name + "»";
          });
        }
        currentName = data.name;

        menu.open = false;
        UI.toast("Proyecto renombrado.", "success");
      } catch (error) {
        UI.toast(error.message, "error");
      } finally {
        button.disabled = false;
      }
    });
  }

  /* ---------- Arrastrar y soltar---------- */
  if (!isOwner) return;

  let dragged = null;
  const gap = document.createElement("li"); // hueco que marca dónde caerá la tarjeta
  gap.className = "tarjeta-hueco";
  gap.setAttribute("aria-hidden", "true");

  function clearDestination() {
    board.querySelectorAll(".columna--destino").forEach(function (column) {
      column.classList.remove("columna--destino");
    });
  }

  function endDrag() {
    gap.remove();
    clearDestination();
    if (dragged) dragged.classList.remove("tarjeta--arrastrando");
    dragged = null;
  }

  function cardAfter(list, y) {
    const cards = Array.from(list.querySelectorAll(".tarjeta:not(.tarjeta--arrastrando)"));
    return (
      cards.find(function (card) {
        const box = card.getBoundingClientRect();
        return y < box.top + box.height / 2;
      }) || null
    );
  }

  board.addEventListener("dragstart", function (event) {
    const card = event.target.closest('.tarjeta[draggable="true"]');
    if (!card) return;

    dragged = card;
    event.dataTransfer.setData("text/plain", card.dataset.card);
    event.dataTransfer.effectAllowed = "move";
    setTimeout(function () {
      if (dragged === card) card.classList.add("tarjeta--arrastrando");
    }, 0);
  });

  board.addEventListener("dragend", endDrag);

  board.addEventListener("dragover", function (event) {
    const column = event.target.closest(".columna");
    if (!dragged || !column) return;

    event.preventDefault();
    event.dataTransfer.dropEffect = "move";

    board.querySelectorAll(".columna--destino").forEach(function (other) {
      if (other !== column) other.classList.remove("columna--destino");
    });
    column.classList.add("columna--destino");

    const list = column.querySelector(".columna__tarjetas");
    const after = cardAfter(list, event.clientY);
    if (gap.parentElement !== list || gap.nextElementSibling !== after) list.insertBefore(gap, after);
  });

  board.addEventListener("dragleave", function (event) {
    if (dragged && !board.contains(event.relatedTarget)) {
      gap.remove();
      clearDestination();
    }
  });

  board.addEventListener("drop", function (event) {
    const column = event.target.closest(".columna");
    if (!dragged || !column) return;
    event.preventDefault();

    const card = dragged;
    const list = column.querySelector(".columna__tarjetas");

    let next = gap.parentElement === list ? gap.nextElementSibling : null;
    while (next && (next === card || !next.dataset.card)) next = next.nextElementSibling;

    endDrag();
    moveCard(card, column.dataset.column, next ? next.dataset.card : "");
  });
})();
