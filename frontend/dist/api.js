// Cliente de la API del banco (Gin + CockroachDB).
// Guarda el token de sesión en localStorage y traduce los errores del
// servidor a mensajes que la interfaz pueda mostrar.
(() => {
  const cfg = window.SUDAMERIS || {};
  const base = String(cfg.api || "").replace(/\/+$/, "");
  const TOKEN_KEY = "sudameris-token";

  async function request(path, { method = "GET", body, auth = true } = {}) {
    const headers = {};
    if (body !== undefined) headers["Content-Type"] = "application/json";
    const token = localStorage.getItem(TOKEN_KEY);
    if (auth && token) headers.Authorization = "Bearer " + token;

    let res;
    try {
      res = await fetch(base + path, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch {
      throw new Error("No se pudo conectar con el servidor.");
    }

    let data = null;
    try {
      data = await res.json();
    } catch {}

    if (!res.ok) {
      const detalle =
        (data && (data.error || data.motivo_rechazo || data.message || data.mensaje)) ||
        "Error del servidor (" + res.status + ")";
      const err = new Error(detalle);
      err.status = res.status;
      err.data = data;
      throw err;
    }
    return data;
  }

  function qs(valor) {
    return encodeURIComponent(String(valor));
  }

  const Api = {
    enabled: !!base,
    base,
    token: () => localStorage.getItem(TOKEN_KEY),
    setToken: (token) =>
      token
        ? localStorage.setItem(TOKEN_KEY, token)
        : localStorage.removeItem(TOKEN_KEY),

    health: () => request("/health", { auth: false }),

    login: (usuario, password) =>
      request("/usuarios/login", {
        method: "POST",
        body: { usuario, password },
        auth: false,
      }),

    registro: (payload) =>
      request("/usuarios/registro", {
        method: "POST",
        body: payload,
        auth: false,
      }),

    logout: () => request("/usuarios/logout", { method: "POST" }),

    me: () => request("/usuarios/me"),
    cuentas: () => request("/usuarios/me/cuentas"),
    bancos: () => request("/bancos", { auth: false }),

    movimientos: (numero, limite = 50) =>
      request("/cuentas/" + qs(numero) + "/movimientos?limite=" + limite),

    resolverDestino: (banco, identificador) =>
      request(
        "/transferencias/resolver-destino?banco=" +
          qs(banco) +
          "&identificador=" +
          qs(identificador),
        { auth: false },
      ),

    transferirInterna: (payload) =>
      request("/transferencias/internas", { method: "POST", body: payload }),

    transferirInterbancaria: (payload) =>
      request("/transferencias/interbancarias", { method: "POST", body: payload }),

    cambiarAlias: (numero, alias) =>
      request("/cuentas/" + qs(numero) + "/alias", {
        method: "PATCH",
        body: { alias },
      }),

    crearCuenta: (tipo) =>
      request("/usuarios/me/cuentas", { method: "POST", body: { tipo } }),

    actualizarPerfil: (payload) =>
      request("/usuarios/me", { method: "PATCH", body: payload }),

    cambiarPassword: (payload) =>
      request("/usuarios/me/password", { method: "PATCH", body: payload }),
  };

  globalThis.SudamerisApi = Api;
})();
