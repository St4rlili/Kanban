// Utilidades del navegador
(function () {
  document.documentElement.classList.add("js");

  /* ---------- Avisos ---------- */
  let box = null;

  function toast(message, type) {
    type = type || "info";

    if (!box) {
      box = document.createElement("div");
      box.className = "avisos";
      box.setAttribute("aria-live", "polite");
      document.body.append(box);
    }

    const notice = document.createElement("div");
    notice.className = "aviso aviso--" + type;
    notice.setAttribute("role", type === "error" ? "alert" : "status");

    const text = document.createElement("span");
    text.textContent = message;

    const close = document.createElement("button");
    close.type = "button";
    close.className = "aviso__cerrar";
    close.setAttribute("aria-label", "Cerrar aviso");
    close.textContent = "✕";

    const remove = function () {
      notice.classList.add("aviso--saliendo");
      setTimeout(function () { notice.remove(); }, 200);
    };
    close.addEventListener("click", remove);
    setTimeout(remove, type === "error" ? 6000 : 3500);

    notice.append(text, close);
    box.append(notice);
  }

  /* ---------- Confirmación ---------- */
  function confirmDialog(message, okText) {
    return new Promise(function (resolve) {
      const dialog = document.createElement("dialog");
      dialog.className = "confirmar";

      const form = document.createElement("form");
      form.method = "dialog";
      form.className = "confirmar__contenido";

      const text = document.createElement("p");
      text.className = "confirmar__texto";
      text.textContent = message;

      const buttons = document.createElement("div");
      buttons.className = "confirmar__botones";

      const cancel = document.createElement("button");
      cancel.value = "cancel";
      cancel.className = "boton boton--secundario";
      cancel.textContent = "Cancelar";

      const ok = document.createElement("button");
      ok.value = "ok";
      ok.className = "boton boton--peligro-solido";
      ok.textContent = okText || "Eliminar";

      buttons.append(cancel, ok);
      form.append(text, buttons);
      dialog.append(form);

      dialog.addEventListener("close", function () {
        resolve(dialog.returnValue === "ok");
        dialog.remove();
      });

      document.body.append(dialog);
      dialog.showModal();
      cancel.focus();
    });
  }

  /* ---------- Peticiones al servidor ---------- */
  async function request(url, options) {
    let response;
    try {
      response = await fetch(url, options);
    } catch (error) {
      throw new Error("No se pudo contactar con el servidor.");
    }

    let data = {};
    try {
      data = await response.json();
    } catch (error) {
    }

    if (data.login) {
      window.location.href = "/login";
      throw new Error("Tu sesión ha caducado.");
    }
    if (!response.ok || data.ok === false) {
      throw new Error(data.error || "No se pudo completar la acción.");
    }
    return data;
  }

  // Envía un formulario con fetch
  function send(url, params) {
    return request(url, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", "X-Requested-With": "fetch" },
      body: new URLSearchParams(params || {})
    });
  }

  // Pide datos al servidor
  function get(url) {
    return request(url, { headers: { "X-Requested-With": "fetch" } });
  }

  function htmlToElement(html) {
    const template = document.createElement("template");
    template.innerHTML = html.trim();
    return template.content.firstElementChild;
  }

  document.querySelectorAll("[data-flash]").forEach(function (node) {
    toast(node.textContent.trim(), node.dataset.flash);
    node.remove();
  });

  /* ---------- Confirmación en formularios normales ---------- */
  document.addEventListener("click", async function (event) {
    const button = event.target.closest("[data-confirm]");
    if (!button || button.closest("[data-ajax]")) return;

    event.preventDefault();
    if (await confirmDialog(button.dataset.confirm, button.dataset.confirmOk)) {
      button.form.requestSubmit(button);
    }
  });

  window.UI = { toast: toast, confirm: confirmDialog, send: send, get: get, htmlToElement: htmlToElement };
})();
