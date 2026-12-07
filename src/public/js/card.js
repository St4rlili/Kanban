// Detalle de una tarjeta
(function () {
  const detail = document.getElementById("detalle");
  if (!detail) return;

  const UI = window.UI;
  const modal = document.getElementById("modal-tarjeta");
  const board = document.querySelector(".tablero");

  // Sustituye en el tablero la tarjeta que ha cambiado (nuevo progreso, completada...)
  function updateBoardCard(html) {
    if (!html) return;
    const fresh = UI.htmlToElement(html);
    const current = document.getElementById(fresh.id);
    if (current) current.replaceWith(fresh);
  }

  /* ---------- Acciones dentro del detalle ---------- */
  detail.addEventListener("submit", async function (event) {
    const form = event.target.closest("form[data-ajax]");
    if (!form) return;
    event.preventDefault();

    if (form.dataset.ajax === "subtask-create" && !form.elements.title.value.trim()) {
      UI.toast("El título de la minitarea es obligatorio.", "error");
      form.elements.title.focus();
      return;
    }

    const focusSelector = form.dataset.focus || "";
    const button = form.querySelector('[type="submit"]');
    if (button) button.disabled = true;
    detail.classList.add("detalle--guardando");

    try {
      const data = await UI.send(form.action, Object.fromEntries(new FormData(form)));
      detail.innerHTML = data.html;
      updateBoardCard(data.cardHtml);

      // Se devuelve el foco para poder seguir con el teclado
      const target = focusSelector ? detail.querySelector(focusSelector) : null;
      if (target) target.focus();
    } catch (error) {
      if (button) button.disabled = false;
      UI.toast(error.message, "error");
    } finally {
      detail.classList.remove("detalle--guardando");
    }
  });

  /* ---------- Modal ---------- */
  if (!modal || !board) return;

  board.addEventListener("click", async function (event) {
    const link = event.target.closest(".tarjeta__enlace");
    if (!link || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();

    try {
      const data = await UI.get(link.href);
      detail.innerHTML = data.html;
      if (!modal.open) modal.showModal();
    } catch (error) {
      UI.toast(error.message, "error");
    }
  });

  modal.querySelector(".modal__cerrar").addEventListener("click", function () {
    modal.close();
  });

  // Cerrar al pulsar fuera del modal
  modal.addEventListener("click", function (event) {
    if (event.target === modal) modal.close();
  });

  modal.addEventListener("close", function () {
    detail.innerHTML = "";
  });
})();
