const { createApp, computed, ref } = Vue;
const paths = {
  plus: "M12 4v16M4 12h16",
  menu: "M4 5h16M4 12h16M4 19h16",
  home: "M3 10 12 3l9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1Z",
  send: "M5 19 19 5M5 5h14v14",
  receive: "M19 5 5 19M5 5v14h14",
  grid: "M4 4h6v6H4ZM14 4h6v6h-6ZM4 14h6v6H4ZM14 14h6v6h-6Z",
  user: "M20 21v-2a6 6 0 0 0-6-6h-4a6 6 0 0 0-6 6v2M16 6a4 4 0 1 1-8 0 4 4 0 0 1 8 0",
  bell: "M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4",
  eye: "M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Zm13 0a3 3 0 1 1-6 0 3 3 0 0 1 6 0",
  qr: "M3 3h7v7H3ZM14 3h7v7h-7ZM3 14h7v7H3ZM14 14h3v3h4v4h-7ZM21 14v3M17 21v-3",
  history: "M3 5v5h5M3 10a9 9 0 1 1 1 8M12 7v5l3 2",
  wallet: "M3 6h17v14H3ZM3 6V4h15v2M15 11h6v5h-6Z",
  shield: "M12 2 3 6v6c0 5 9 10 9 10s9-5 9-10V6ZM8 12l3 3 5-6",
  copy: "M8 8h13v13H8ZM16 8V3H3v13h5",
  search: "M16 16l5 5M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0",
  help: "M9 8a3 3 0 1 1 5 2c-2 1-2 2-2 3M12 17v.1M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0",
};
const app = createApp({
  setup() {
    const Bank = EsmeraldaBank;
    const Api = globalThis.SudamerisApi || null;
    // `connected` se activa sólo si hay configuración de API y el servidor
    // responde /health. Si no, la app funciona como demo local.
    const connected = ref(false);
    const apiStatus = ref(Api && Api.enabled ? "checking" : "off");
    if (new URLSearchParams(location.search).get("restablecer") === "1") {
      localStorage.removeItem("esmeralda-banca-v2");
      history.replaceState(null, "", location.pathname);
    }
    let saved;
    try {
      saved = JSON.parse(localStorage.getItem("esmeralda-banca-v2"));
    } catch {}
    const db = Vue.reactive(Bank.migrate(saved));
    for (const item of db.external)
      if (item.bank === "Esmeralda") item.bank = "SUDAMERIS";
    const currentUser = ref(db.users[0]);
    const profile = computed(() => currentUser.value.profile),
      username = computed(() => currentUser.value.username),
      accountAlias = computed(() => Bank.accountAlias(account.value)),
      aliasRaw = computed(() => (account.value && account.value.alias) || ""),
      accounts = computed(() => currentUser.value.accounts),
      transactions = computed(() => currentUser.value.transactions),
      settings = computed(() => currentUser.value.settings),
      cardFrozen = computed({
        get: () => currentUser.value.cardFrozen,
        set: (v) => (currentUser.value.cardFrozen = v),
      });
    const paymentCode = ref(""),
      paymentError = ref(""),
      support = ref({ subject: "Transferencias", message: "" }),
      supportError = ref("");
    const saveSupport = () => {
      if (!support.value.message.trim()) {
        supportError.value = "Escribí tu consulta.";
        return;
      }
      supportError.value = "";
      if (!db.support) db.support = [];
      db.support.push({
        id: "AY-" + Date.now(),
        user: currentUser.value.id,
        ...support.value,
      });
      persist();
      supportSent.value = true;
    };
    const digest = async (text) =>
      Array.from(
        new Uint8Array(
          await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)),
        ),
      )
        .map((x) => x.toString(16).padStart(2, "0"))
        .join("");
    const DOCUMENT_PATTERN = /^[0-9]{5,12}$/,
      EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    const digitsOf = (v) => String(v || "").replace(/\D/g, "");
    const passwordHasWhitespace = (value) => /\s/.test(value);
    const logged = ref(false),
      page = ref("inicio"),
      termsFrom = ref("inicio"),
      auth = ref("login"),
      credentials = ref({ user: "", password: "" }),
      registration = ref({
        name: "",
        username: "",
        confirm: "",
        document: "",
        type: Bank.TIPO.AHORRO,
        accepted: false,
      }),
      usernameEdited = ref(false),
      authError = ref(""),
      showPassword = ref(false),
      activeAccount = ref(0),
      balanceVisible = ref(true),
      homeTab = ref("cuentas"),
      toast = ref(""),
      modal = ref(""),
      search = ref(""),
      filter = ref("Todos"),
      transferStep = ref(1),
      transfer = ref({}),
      transferError = ref(""),
      transferStatus = ref(""),
      bancos = ref([]),
      bancosStatus = ref("idle"),
      bancosError = ref(""),
      busy = ref(false),
      paymentKind = ref("transfer"),
      receipt = ref(null),
      unread = ref(true),
      supportSent = ref(false),
      passwords = ref({ current: "", next: "", confirm: "" }),
      passwordErrors = ref({}),
      profileErrors = ref({}),
      fieldErrors = ref({}),
      aliasChoice = ref(""),
      aliasTarget = ref(-1),
      aliasError = ref(""),
      nuevaCuenta = ref({ type: Bank.TIPO.AHORRO }),
      nuevaCuentaError = ref("");
    let toastTimer;
    const account = computed(() => accounts.value[activeAccount.value]),
      initials = computed(() =>
        profile.value.name
          .split(" ")
          .filter(Boolean)
          .slice(0, 2)
          .map((x) => x[0])
          .join(""),
      ),
      firstName = computed(() => profile.value.name.split(" ")[0]);
    // -----------------------------------------------------------------
    // Modo conectado: usuario y cuentas vienen del backend.
    // -----------------------------------------------------------------
    const mapCuenta = (c) => ({
      type: c.tipo,
      number: c.numero_cuenta,
      balance: Number(c.saldo),
      status: c.estado,
      alias: c.alias || null,
      creado_en: c.creado_en,
      spent: 0,
      spentDate: "",
    });
    const mapUsuario = (u, cuentas) => ({
      id: u.id,
      username: u.username,
      profile: {
        name: u.nombre,
        document: u.documento,
        email: u.email || "",
        phone: u.telefono || "",
      },
      accounts: (cuentas || []).map(mapCuenta),
      transactions: [],
      settings: { notifications: true },
      cardFrozen: false,
      passwordHash: "",
    });
    const aplicarSesion = (usuario, cuentas) => {
      const actual = accounts.value[activeAccount.value]
        ? accounts.value[activeAccount.value].number
        : null;
      const user = mapUsuario(usuario, cuentas);
      db.users.splice(0, db.users.length, user);
      db.external.splice(0, db.external.length);
      db.operations = {};
      currentUser.value = user;
      const idx = actual
        ? user.accounts.findIndex((a) => a.number === actual)
        : -1;
      activeAccount.value = idx >= 0 ? idx : 0;
    };
    const cargarMovimientos = async () => {
      if (!connected.value) return;
      const cuenta = account.value;
      if (!cuenta) return;
      const r = await Api.movimientos(cuenta.number);
      currentUser.value.transactions = (r.movimientos || []).map((m) => {
        const saliente = m.direccion === "SALIENTE";
        const contraparte = saliente
          ? m.numero_cuenta_destino
          : m.numero_cuenta_origen;
        return {
          id:
            "ESM-" +
            String(m.id).replace(/-/g, "").slice(0, 8).toUpperCase(),
          title:
            (saliente ? "Envío a" : "Recibido de") +
            " ···" +
            String(contraparte || "").slice(-4),
          amount: saliente ? -Number(m.importe) : Number(m.importe),
          category:
            m.concepto ||
            (m.tipo === "TRANSFERENCIA_INTERNA"
              ? "Transferencia interna"
              : "Operación"),
          date: new Date(m.creado_en).toLocaleString("es-PY", {
            timeZone: "America/Asuncion",
            day: "2-digit",
            month: "short",
            hour: "2-digit",
            minute: "2-digit",
          }),
          status:
            m.estado === "COMPLETADA"
              ? "Completada"
              : m.estado === "PENDIENTE"
                ? "Pendiente"
                : "Rechazada",
          account: activeAccount.value,
        };
      });
    };
    const refrescar = async () => {
      if (!connected.value) return;
      const [usuario, cuentas] = await Promise.all([Api.me(), Api.cuentas()]);
      aplicarSesion(usuario, cuentas);
      await cargarMovimientos();
    };
    const money = (n) =>
      new Intl.NumberFormat("es-PY", { maximumFractionDigits: 0 }).format(n);
    // El backend guarda los códigos (CUENTA_CORRIENTE, ACTIVA); la app los
    // muestra lindos sin perder el dato real.
    const tipoLabel = (cuenta) => Bank.TIPO_LABEL[cuenta.type] || cuenta.type;
    const estadoLabel = (estado) => Bank.ESTADO_LABEL[estado] || estado;
    const formatearAlias = (valor) => Bank.formatearAlias(valor);
    const tiposCuenta = Object.entries(Bank.TIPO_LABEL).map(([value, label]) => ({
      value,
      label,
    }));
    const persist = () => {
      if (connected.value) return; // con sesión del servidor manda la API
      try {
        localStorage.setItem("esmeralda-banca-v2", JSON.stringify(db));
      } catch {
        notify("No se pudo guardar en este navegador");
      }
    };
    const notify = (t) => {
      toast.value = t;
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => (toast.value = ""), 3500);
    };
    // Cambiar de cuenta tiene que ser deliberado: avisamos cuál quedó activa.
    const seleccionarCuenta = (index) => {
      if (index === activeAccount.value) return;
      activeAccount.value = index;
      const cuenta = accounts.value[index];
      if (cuenta)
        notify("Cuenta ••••" + cuenta.number.slice(-4) + " seleccionada");
    };
    // -----------------------------------------------------------------
    // Tarjetas: el número de tarjeta ES el número de cuenta (acuerdo del
    // equipo, sin tabla de tarjetas). El PIN se deriva del número de cuenta
    // con la misma regla que usó el backend para sembrar pin_hash.
    // -----------------------------------------------------------------
    const PIN_SALT = "SUDAMERIS-PIN-BCO3:";
    const pinPara = (numero) => {
      let h = 2166136261 >>> 0;
      const s = PIN_SALT + String(numero || "");
      for (let i = 0; i < s.length; i++) {
        h ^= s.charCodeAt(i);
        h = Math.imul(h, 16777619) >>> 0;
      }
      return String(h % 10000).padStart(4, "0");
    };
    const formatearNumeroCuenta = (numero) =>
      String(numero || "").replace(/(\d{3})(?=\d)/g, "$1 ");
    const vencimientoDe = (cuenta) => {
      const base =
        cuenta && cuenta.creado_en ? new Date(cuenta.creado_en) : null;
      if (!base || Number.isNaN(base.getTime())) return "12/31";
      return (
        String(base.getMonth() + 1).padStart(2, "0") +
        "/" +
        String((base.getFullYear() + 5) % 100).padStart(2, "0")
      );
    };
    const datosTarjetaVisibles = ref(true);
    const pinVisible = ref(false);
    const pinValor = ref("");
    const pinError = ref("");
    const tarjeta = computed(() => {
      const cuenta = account.value;
      if (!cuenta) return null;
      return { numero: cuenta.number, vencimiento: vencimientoDe(cuenta) };
    });
    const pausadas = ref([]);
    try {
      pausadas.value =
        JSON.parse(localStorage.getItem("sudameris-tarjetas-pausadas")) || [];
    } catch {}
    const tarjetaPausada = computed(
      () => !!account.value && pausadas.value.includes(account.value.number),
    );
    const persistirPausadas = () => {
      try {
        localStorage.setItem(
          "sudameris-tarjetas-pausadas",
          JSON.stringify(pausadas.value),
        );
      } catch {}
    };
    const alternarPausa = () => {
      const numero = account.value && account.value.number;
      if (!numero) return;
      pausadas.value = pausadas.value.includes(numero)
        ? pausadas.value.filter((n) => n !== numero)
        : [...pausadas.value, numero];
      persistirPausadas();
      pinVisible.value = false;
      notify(tarjetaPausada.value ? "Tarjeta pausada" : "Tarjeta activada");
    };
    const alternarPin = () => {
      pinError.value = "";
      if (pinVisible.value) {
        pinVisible.value = false;
        return;
      }
      if (!account.value) return;
      pinValor.value = pinPara(account.value.number);
      pinVisible.value = true;
    };
    const elegirTarjeta = (index) => {
      seleccionarCuenta(index);
      modal.value = "";
      pinVisible.value = false;
    };
    // El texto legal vive en terminos.md; se carga al abrir la página.
    const terminosParrafos = ref([]);
    let terminosCargados = false;
    const cargarTerminos = async () => {
      if (terminosCargados) return;
      try {
        const res = await fetch("terminos.md", { cache: "no-cache" });
        if (!res.ok) throw new Error();
        const texto = await res.text();
        terminosParrafos.value = texto
          .split(/\r?\n\s*\r?\n/)
          .map((p) => p.trim())
          .filter(Boolean);
        terminosCargados = true;
      } catch {
        terminosParrafos.value = [
          "No pudimos cargar los términos y condiciones. Probá de nuevo más tarde.",
        ];
      }
    };
    const go = (p) => {
      if (p === "perfil") {
        profileErrors.value = {};
      }
      if (p === "alias") {
        aliasError.value = "";
        aliasTarget.value = -1;
      }
      page.value = p;
      window.scrollTo({ top: 0, behavior: "instant" });
    };
    // Términos y condiciones: se abren desde el registro, sin cerrar sesión.
    const abrirTerminos = () => {
      termsFrom.value = page.value;
      page.value = "terminos";
      cargarTerminos();
      window.scrollTo({ top: 0, behavior: "instant" });
    };
    const cerrarTerminos = () => {
      page.value = termsFrom.value || "inicio";
      window.scrollTo({ top: 0, behavior: "instant" });
    };
    const resetSession = () => {
      activeAccount.value = 0;
      search.value = "";
      filter.value = "Todos";
      homeTab.value = "cuentas";
      receipt.value = null;
      unread.value = false;
      notices.value = [];
      transferStep.value = 1;
      transferError.value = "";
      supportSent.value = false;
      passwords.value = { current: "", next: "", confirm: "" };
      passwordErrors.value = {};
      profileErrors.value = {};
      fieldErrors.value = {};
      aliasChoice.value = "";
      aliasTarget.value = -1;
      aliasError.value = "";
      nuevaCuentaError.value = "";
      supportError.value = "";
      paymentCode.value = "";
      paymentError.value = "";
      balanceVisible.value = true;
    };
    const logout = async () => {
      if (connected.value && Api && Api.token()) {
        try {
          await Api.logout();
        } catch {}
        Api.setToken("");
      }
      logged.value = false;
      modal.value = "";
      auth.value = "login";
      credentials.value = { user: "", password: "" };
      resetSession();
    };
    const setAuth = (mode) => {
      auth.value = mode;
      authError.value = "";
      fieldErrors.value = {};
      showPassword.value = false;
      credentials.value.user = "";
      registration.value.confirm = "";
      registration.value.accepted = false;
      usernameEdited.value = false;
    };
    // Sugiere un @ a partir del nombre mientras el usuario no lo edite a mano.
    const sugerirUsuario = () => {
      if (usernameEdited.value) return;
      registration.value.username = registration.value.name
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-z0-9]+/g, ".")
        .replace(/^\.+|\.+$/g, "")
        .slice(0, 30);
    };
    const authenticate = async () => {
      authError.value = "";
      if (apiStatus.value === "checking") {
        authError.value = "Conectando con el servidor… esperá un segundo.";
        return;
      }
      if (busy.value) return;
      const password = credentials.value.password,
        errors = {};
      if (auth.value === "recover") {
        const email = credentials.value.user.trim().toLowerCase();
        if (!EMAIL_PATTERN.test(email))
          errors.user = "Ingresá un correo válido.";
        fieldErrors.value = errors;
        if (!errors.user)
          authError.value =
            "Para recuperar tu acceso, contactá a atención al cliente.";
        return;
      }
      // El "usuario" es el @ de la app. También aceptamos la cédula para
      // entrar más rápido (el backend hoy sólo busca por username).
      const registering = auth.value === "register",
        reg = registration.value,
        id = (registering ? reg.username : credentials.value.user)
          .trim()
          .toLowerCase()
          .replace(/^@+/, "");
      if (registering) {
        if (!id) errors.username = "Elegí tu usuario (@).";
        else if (!Bank.USERNAME_RE.test(id))
          errors.username =
            "Usá de 3 a 30 caracteres: minúsculas, números, punto, guion o guion bajo.";
        else if (!connected.value && !Bank.usernameDisponible(db, id))
          errors.username = "Ese usuario (@) ya está en uso.";
      } else if (!id) errors.user = "Ingresá tu usuario (@) o tu cédula.";
      if (!password) errors.password = "Ingresá tu contraseña.";
      else if (passwordHasWhitespace(password))
        errors.password = "La contraseña no puede contener espacios.";
      if (registering) {
        const documento = (reg.document || "").trim();
        if (!reg.name.trim()) errors.name = "Ingresá tu nombre y apellido.";
        if (!documento) errors.document = "Ingresá tu número de documento.";
        else if (!DOCUMENT_PATTERN.test(documento))
          errors.document = "Ingresá un documento de 5 a 12 dígitos.";
        else if (!connected.value && db.users.some((u) => u.profile.document === documento))
          errors.document = "Ya existe una cuenta con ese documento.";
        if (!reg.confirm) errors.confirm = "Repetí tu contraseña.";
        else if (!errors.password && password !== reg.confirm)
          errors.confirm = "Las contraseñas no coinciden.";
        if (!reg.accepted)
          errors.terms = "Tenés que aceptar las condiciones de uso.";
      }
      fieldErrors.value = errors;
      if (Object.keys(errors).length) return;
      busy.value = true;
      try {
        if (connected.value) {
          if (registering) {
            const r = await Api.registro({
              username: id,
              documento: (reg.document || "").trim(),
              nombre: reg.name.trim(),
              password,
              tipo_cuenta_inicial: reg.type,
            });
            Api.setToken(r.token);
            resetSession();
            aplicarSesion(r.usuario, r.cuenta ? [r.cuenta] : []);
          } else {
            const r = await Api.login(id, password);
            Api.setToken(r.token);
            const cuentas = await Api.cuentas();
            resetSession();
            aplicarSesion(r.usuario, cuentas);
          }
          credentials.value = { user: "", password: "" };
          registration.value = {
            name: "",
            username: "",
            confirm: "",
            document: "",
            type: Bank.TIPO.AHORRO,
            accepted: false,
          };
          usernameEdited.value = false;
          logged.value = true;
          go(registering ? "alias" : "inicio");
          if (registering) {
            notify("Cuenta creada. Elegí tu alias.");
            abrirAlias(0);
          }
          await cargarMovimientos();
          return;
        }
        if (registering) {
          const user = {
            id: crypto.randomUUID(),
            username: id,
            passwordHash: await digest(password),
            profile: {
              name: reg.name.trim(),
              document: (reg.document || "").trim(),
              email: "",
              phone: "",
            },
            accounts: [],
            transactions: [],
            settings: { notifications: true },
            cardFrozen: false,
          };
          Bank.openAccount(db, user, reg.type);
          db.users.push(user);
          currentUser.value = user;
          persist();
        } else {
          const user = db.users.find(
            (u) => u.username === id || u.profile.document === id,
          );
          if (!user || user.passwordHash !== (await digest(password)))
            throw Error("Usuario o contraseña incorrectos.");
          currentUser.value = user;
        }
        credentials.value = { user: "", password: "" };
        registration.value = {
          name: "",
          username: "",
          confirm: "",
          document: "",
          type: Bank.TIPO.AHORRO,
          accepted: false,
        };
        usernameEdited.value = false;
        resetSession();
        logged.value = true;
        go(registering ? "alias" : "inicio");
        if (registering) {
          notify("Cuenta creada. Elegí tu alias.");
          abrirAlias(0);
        }
      } catch (e) {
        authError.value = e.message;
      } finally {
        busy.value = false;
      }
    };
    const invalidarDestino = () => {
      transfer.value.name = "";
      transfer.value.numeroDestino = "";
      transfer.value.destinoBanco = "";
      transfer.value.activa = false;
      transfer.value.resuelto = false;
      transfer.value.idempotencyKey = "";
    };
    const seleccionarBanco = (id) => {
      if (transfer.value.bank === id) return;
      transfer.value.bank = id;
      invalidarDestino();
      transferError.value = "";
      if (transferStep.value > 1) transferStep.value = 1;
    };
    const actualizarIdentificadorDestino = () => {
      invalidarDestino();
      transferError.value = "";
    };
    const cargarBancos = async () => {
      if (!connected.value || !Api) return;
      bancosStatus.value = "loading";
      bancosError.value = "";
      try {
        const respuesta = await Api.bancos();
        if (!respuesta || !Array.isArray(respuesta.bancos))
          throw Error("La respuesta de bancos no tiene un formato válido.");
        const vistos = new Set();
        bancos.value = respuesta.bancos.filter((b) => {
          if (!b || typeof b.banco_id !== "string" || !b.banco_id.trim() ||
              typeof b.nombre !== "string" || !b.nombre.trim() || vistos.has(b.banco_id)) return false;
          vistos.add(b.banco_id);
          return true;
        });
        bancosStatus.value = "ready";
        const propio = bancos.value.find((b) => b.banco_id === "BCO3");
        const elegido = bancos.value.find((b) => b.banco_id === transfer.value.bank);
        if (propio && (!elegido || !bancos.value.some((b) => b.banco_id === transfer.value.bank))) {
          transfer.value.bank = "BCO3";
          invalidarDestino();
        } else if (!elegido && bancos.value.length) {
          transfer.value.bank = bancos.value[0].banco_id;
          invalidarDestino();
        }
      } catch (e) {
        bancos.value = [];
        bancosStatus.value = "error";
        bancosError.value = e.message || "No se pudieron cargar los bancos.";
      }
    };
    const nombreBanco = (id) => bancos.value.find((b) => b.banco_id === id)?.nombre || id;
    const bancoExterno = computed(() => connected.value && transfer.value.bank !== "BCO3");
    const startTransfer = () => {
      transfer.value = {
        bank: connected.value ? "BCO3" : "SUDAMERIS",
        destination: "",
        name: "",
        amount: "",
        concept: "",
        resuelto: false,
      };
      transferStep.value = 1;
      transferError.value = "";
      transferStatus.value = "";
      paymentKind.value = "transfer";
      if (connected.value && bancosStatus.value !== "ready") cargarBancos();
      go("enviar");
    };
    const registrarAviso = (t, amount) => {
      if (!settings.value.notifications) return;
      notices.value.unshift({
        title:
          t.status === "Pendiente"
            ? "Envío pendiente de confirmación"
            : "Tu envío se completó",
        text: "Envío de " + money(amount) + " Gs. a " + t.title,
        date: "Ahora",
      });
      unread.value = true;
    };
    const advanceTransfer = async () => {
      transferError.value = "";
      if (busy.value) return;
      const texto = String(transfer.value.destination || "").trim();
      const amount = Number(transfer.value.amount);
      try {
        if (texto.startsWith("@"))
          throw Error(
            "El usuario (@) sirve para identificarte dentro de la app, no para transferir. Usá el alias o el número de cuenta.",
          );

        if (connected.value) {
          if (transferStep.value === 1) {
            const banco = bancos.value.find((b) => b.banco_id === transfer.value.bank);
            if (bancosStatus.value !== "ready")
              throw Error(bancosError.value || "Esperá a que se carguen los bancos o reintentá.");
            if (!banco) throw Error("Seleccioná un banco destino válido.");
            if (!texto) throw Error("Ingresá un alias o número de cuenta.");
            if (transfer.value.bank !== "BCO3" && /[^0-9]/.test(texto))
              throw Error("Para este banco ingresá el número de cuenta real, solo con números.");
            busy.value = true;
            const destino = await Api.resolverDestino(
              transfer.value.bank,
              texto,
            );
            if (!destino || destino.banco !== transfer.value.bank ||
                typeof destino.numero_cuenta !== "string" || !destino.numero_cuenta ||
                typeof destino.titular !== "string" || !destino.titular ||
                typeof destino.activa !== "boolean")
              throw Error("El servidor devolvió datos de destinatario inválidos.");
            if (!destino.activa)
              throw Error("La cuenta de destino está inactiva.");
            transfer.value.name = destino.titular;
            transfer.value.numeroDestino = destino.numero_cuenta;
            transfer.value.destinoBanco = destino.banco;
            transfer.value.activa = destino.activa;
            transfer.value.resuelto = true;
            transfer.value.idempotencyKey = "";
            transferStep.value = 2;
            return;
          }
          if (!transfer.value.resuelto || !transfer.value.activa ||
              transfer.value.destinoBanco !== transfer.value.bank || !transfer.value.numeroDestino)
            throw Error("Volvé a resolver los datos del destinatario antes de continuar.");
          if (!Number.isSafeInteger(amount) || amount <= 0 || amount > 10000000)
            throw Error("Ingresá un importe entero entre 1 y 10.000.000 Gs.");
          if (amount > account.value.balance)
            throw Error("Tu saldo disponible no alcanza para este envío.");
          if (transferStep.value === 2) {
            transferStep.value = 3;
            return;
          }
          busy.value = true;
          const payload = {
            numero_cuenta_origen: account.value.number,
            numero_cuenta_destino: transfer.value.numeroDestino,
            importe: amount,
            idempotency_key: transfer.value.idempotencyKey || (transfer.value.idempotencyKey = crypto.randomUUID()),
            ...(transfer.value.concept ? { concepto: transfer.value.concept } : {}),
          };
          if (transfer.value.bank !== "BCO3") payload.banco_destino = transfer.value.bank;
          let op;
          try {
            op = transfer.value.bank === "BCO3"
              ? await Api.transferirInterna(payload)
              : await Api.transferirInterbancaria(payload);
          } catch (e) {
            if (e.status === 404 && transfer.value.bank !== "BCO3" &&
                e.message === "Error del servidor (404)")
              throw Error("El servicio de transferencias interbancarias no está habilitado en este entorno.");
            if (!e.status || e.status >= 500) {
              transferStatus.value = "uncertain";
              transferError.value = "No pudimos confirmar el resultado. Verificá tus movimientos antes de volver a intentarlo.";
              return;
            }
            throw e;
          }
          if (!op || !["COMPLETADA", "PENDIENTE", "RESERVADA", "RECHAZADA"].includes(op.estado))
            throw Error("El servidor no confirmó un estado válido para la transferencia.");
          if (op.estado === "RECHAZADA") throw Error(op.motivo_rechazo || "La transferencia fue rechazada.");
          if (op.estado === "COMPLETADA" || op.estado === "PENDIENTE" || op.estado === "RESERVADA") {
            try { await refrescar(); } catch {}
          }
          const t = {
            id:
              "ESM-" +
              String(op.id).replace(/-/g, "").slice(0, 8).toUpperCase(),
            title: transfer.value.name,
            amount: -amount,
            category: transfer.value.concept || "Transferencia enviada",
            date: new Date(op.creado_en).toLocaleString("es-PY", {
              timeZone: "America/Asuncion",
              day: "2-digit",
              month: "short",
              hour: "2-digit",
              minute: "2-digit",
            }),
            status: op.estado === "COMPLETADA" ? "Completada" : "Pendiente",
            account: activeAccount.value,
          };
          registrarAviso(t, amount);
          openReceipt(t);
          return;
        }

        const dest = Bank.validateDestination(
          db,
          currentUser.value,
          activeAccount.value,
          transfer.value.bank,
          texto,
        );
        transfer.value.name = dest.name;
        if (transferStep.value === 1) {
          transferStep.value = 2;
          return;
        }
        if (!Number.isSafeInteger(amount) || amount <= 0 || amount > 10000000)
          throw Error("Ingresá un importe entero entre 1 y 10.000.000 Gs.");
        if (amount > account.value.balance)
          throw Error("Tu saldo disponible no alcanza para este envío.");
        if (transferStep.value === 2) {
          transferStep.value = 3;
          return;
        }
        busy.value = true;
        const t = Bank.execute(
          db,
          currentUser.value,
          activeAccount.value,
          transfer.value,
          paymentKind.value,
          crypto.randomUUID(),
        );
        persist();
        registrarAviso(t, amount);
        openReceipt(t);
      } catch (e) {
        transferError.value = e.message;
      } finally {
        busy.value = false;
      }
    };
    const readPaymentCode = () => {
      paymentError.value = "";
      if (paymentCode.value.trim().toUpperCase() !== "ESM-CANTINA-5500") {
        paymentError.value = "No encontramos ese código de pago.";
        return;
      }
      transfer.value = {
        bank: "SUDAMERIS",
        destination: "80012345",
        name: "Cantina Tecnología UNCA",
        amount: 5500,
        concept: "Pago QR",
      };
      transferStep.value = 2;
      transferError.value = "";
      paymentKind.value = "qr";
      go("enviar");
    };
    const openReceipt = (t) => {
      receipt.value = t;
      go("comprobante");
    };
    const filteredTransactions = computed(() =>
      transactions.value.filter(
        (t) =>
          t.account === activeAccount.value &&
          (filter.value === "Todos" ||
            (filter.value === "Ingresos" ? t.amount > 0 : t.amount < 0)) &&
          (t.title + " " + t.category + " " + t.id)
            .toLowerCase()
            .includes(search.value.toLowerCase()),
      ),
    );
    const copy = async (t) => {
      try {
        await navigator.clipboard.writeText(t);
        notify("Copiado al portapapeles");
      } catch {
        notify("Seleccioná el texto para copiarlo: " + t);
      }
    };
    const shareAccount = async () => {
      const text =
        profile.value.name +
        " · Banco SUDAMERIS · Cuenta " +
        account.value.number +
        (accountAlias.value ? " · Alias " + accountAlias.value : "");
      if (navigator.share) {
        try {
          await navigator.share({ title: "Mis datos bancarios", text });
        } catch (e) {
          if (e.name !== "AbortError") copy(text);
        }
      } else copy(text);
    };
    const download = (name, text, type = "text/plain;charset=utf-8") => {
      const url = URL.createObjectURL(new Blob([text], { type }));
      const a = document.createElement("a");
      a.href = url;
      a.download = name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    };
    const downloadReceipt = () => {
      const t = receipt.value;
      download(
        t.id + ".txt",
        "SUDAMERIS · COMPROBANTE\n\nOperación: " +
          t.id +
          "\nDestino/origen: " +
          t.title +
          "\nImporte: " +
          money(Math.abs(t.amount)) +
          " Gs.\nConcepto: " +
          t.category +
          "\nFecha: " +
          t.date +
          "\nEstado: " +
          t.status +
          "\n\nSUDAMERIS · Banca móvil",
      );
      notify("Comprobante descargado");
    };
    const exportHistory = () => {
      const esc = (x) => '"' + String(x).replaceAll('"', '""') + '"';
      download(
        "movimientos-sudameris.csv",
        "\uFEFF" +
          [
            ["Operación", "Descripción", "Importe PYG", "Fecha", "Estado"],
            ...filteredTransactions.value.map((t) => [
              t.id,
              t.title,
              t.amount,
              t.date,
              t.status,
            ]),
          ]
            .map((r) => r.map(esc).join(";"))
            .join("\r\n"),
        "text/csv;charset=utf-8",
      );
      notify("Movimientos exportados");
    };
    // -----------------------------------------------------------------
    // Alias: es de la CUENTA (no del perfil) y es único en todo el sistema.
    // El usuario (@) es otra cosa: sirve para identificarte en la app.
    // -----------------------------------------------------------------
    const aliasOptions = computed(() =>
      aliasTarget.value >= 0
        ? Bank.aliasOptions(db, currentUser.value, aliasTarget.value)
        : [],
    );
    const abrirAlias = (index) => {
      aliasTarget.value = index;
      aliasChoice.value = currentUser.value.accounts[index].alias || "";
      aliasError.value = "";
      modal.value = "alias";
    };
    const cerrarAlias = () => {
      modal.value = "";
      aliasError.value = "";
    };
    const guardarAlias = async () => {
      try {
        if (connected.value) {
          const cuenta = currentUser.value.accounts[aliasTarget.value];
          const valor = Bank.normalizarAlias(aliasChoice.value);
          const opcion = aliasOptions.value.find((o) => o.value === valor);
          if (!opcion)
            throw Error("El alias tiene que ser tu cédula o tu celular.");
          if (opcion.taken)
            throw Error("Ese alias ya está en uso en " + opcion.by + ".");
          const actualizada = await Api.cambiarAlias(cuenta.number, valor);
          cuenta.alias = actualizada.alias || valor;
          modal.value = "";
          notify("Alias actualizado: " + Bank.formatearAlias(cuenta.alias));
          return;
        }
        const valor = Bank.setAlias(
          db,
          currentUser.value,
          aliasTarget.value,
          aliasChoice.value,
        );
        persist();
        modal.value = "";
        notify("Alias actualizado: " + valor);
      } catch (e) {
        aliasError.value = e.message;
      }
    };
    // -----------------------------------------------------------------
    // Abrir otra cuenta sin volver a registrarse.
    // -----------------------------------------------------------------
    const abrirNuevaCuenta = () => {
      nuevaCuenta.value = { type: Bank.TIPO.AHORRO };
      nuevaCuentaError.value = "";
      modal.value = "nueva-cuenta";
    };
    const crearCuenta = async () => {
      try {
        if (connected.value) {
          const cuenta = await Api.crearCuenta(nuevaCuenta.value.type);
          await refrescar();
          const index = currentUser.value.accounts.findIndex(
            (a) => a.number === cuenta.numero_cuenta,
          );
          activeAccount.value = index >= 0 ? index : 0;
          modal.value = "";
          go("inicio");
          notify("Cuenta abierta");
          return;
        }
        const { index } = Bank.openAccount(
          db,
          currentUser.value,
          nuevaCuenta.value.type,
        );
        persist();
        activeAccount.value = index;
        modal.value = "";
        go("inicio");
        notify("Cuenta abierta");
      } catch (e) {
        nuevaCuentaError.value = e.message;
      }
    };
    const saveProfile = async () => {
      const p = profile.value,
        errors = {};
      p.name = p.name.trim();
      p.email = (p.email || "").trim().toLowerCase();
      p.phone = (p.phone || "").trim();
      if (!p.name) errors.name = "Ingresá tu nombre y apellido.";
      if (p.email && !EMAIL_PATTERN.test(p.email))
        errors.email = "Ingresá un correo válido.";
      if (p.phone && digitsOf(p.phone).length < 7)
        errors.phone = "Ingresá un celular válido.";
      profileErrors.value = errors;
      if (Object.keys(errors).length) return;
      if (connected.value) {
        try {
          const u = await Api.actualizarPerfil({
            nombre: p.name,
            email: p.email,
            telefono: p.phone,
          });
          p.name = u.nombre;
          p.email = u.email || "";
          p.phone = u.telefono || "";
          notify("Perfil actualizado");
        } catch (e) {
          notify(e.message);
        }
        return;
      }
      persist();
      notify("Perfil actualizado");
    };
    const changePassword = async () => {
      const p = passwords.value,
        errors = {};
      if (!p.current) errors.current = "Ingresá tu contraseña actual.";
      if (!p.next) errors.next = "Ingresá una contraseña nueva.";
      else if (passwordHasWhitespace(p.next))
        errors.next = "La contraseña no puede contener espacios.";
      if (!p.confirm) errors.confirm = "Repetí la nueva contraseña.";
      else if (p.next && p.next !== p.confirm)
        errors.confirm = "Las contraseñas no coinciden.";
      if (
        !connected.value &&
        !errors.current &&
        (await digest(p.current)) !== currentUser.value.passwordHash
      )
        errors.current = "La contraseña actual no coincide.";
      passwordErrors.value = errors;
      if (Object.keys(errors).length) return;
      if (connected.value) {
        try {
          await Api.cambiarPassword({ actual: p.current, nueva: p.next });
          passwords.value = { current: "", next: "", confirm: "" };
          modal.value = "";
          notify("Contraseña actualizada. Iniciá sesión de nuevo.");
          logout();
        } catch (e) {
          passwordErrors.value.current = e.message;
        }
        return;
      }
      currentUser.value.passwordHash = await digest(p.next);
      persist();
      passwords.value = { current: "", next: "", confirm: "" };
      modal.value = "";
      notify("Contraseña actualizada");
    };
    Vue.watch(modal, (m) => {
      if (m === "password") {
        passwords.value = { current: "", next: "", confirm: "" };
        passwordErrors.value = {};
      }
    });
    // Contactos: personas de la app, identificadas por su @. Para transferir
    // se usa su alias (o el número de cuenta si todavía no eligió uno).
    const contacts = computed(() => {
      const lista = [];
      for (const user of db.users) {
        if (user.id === currentUser.value.id) continue;
        const cuenta = user.accounts.find((a) => a.status === "ACTIVA");
        if (!cuenta) continue;
        lista.push({
          name: user.profile.name,
          handle: user.username,
          alias: cuenta.alias || "",
          aliasVisible: cuenta.alias
            ? Bank.formatearAlias(cuenta.alias)
            : cuenta.number,
          destination: cuenta.alias || cuenta.number,
          hasAlias: !!cuenta.alias,
        });
      }
      return lista;
    });
    const menu = computed(() => {
      const items = [
      { title: "Pagar QR", subtitle: "", icon: "qr", page: "qr" },
      {
        title: "Mis tarjetas",
        subtitle: "Estado, controles y límites",
        icon: "wallet",
        page: "tarjetas",
      },
      {
        title: "Mis alias",
        subtitle: "Tu cédula o celular para recibir",
        icon: "copy",
        page: "alias",
      },
      {
        title: "Movimientos",
        subtitle: "Consultá y exportá tu actividad",
        icon: "history",
        page: "movimientos",
      },
      {
        title: "Seguridad y ajustes",
        subtitle: "Acceso, privacidad y avisos",
        icon: "shield",
        page: "ajustes",
      },
      {
        title: "Notificaciones",
        subtitle: "Las novedades de tu cuenta",
        icon: "bell",
        page: "notificaciones",
      },
      {
        title: "Ayuda y contacto",
        subtitle: "Respuestas cuando las necesitás",
        icon: "help",
        page: "ayuda",
      },
      ];
      // El pago con QR todavía no tiene backend.
      return connected.value ? items.filter((m) => m.page !== "qr") : items;
    });
    const notices = ref([]);
    const faqs = [
      {
        q: "¿Qué diferencia hay entre mi usuario (@) y mi alias?",
        a: "El usuario (@) es tu identidad dentro de la app: lo usás para entrar y para que te encuentren tus contactos. El alias es tu cédula o tu celular, y es el dato que se comparte entre bancos para que te transfieran.",
      },
      {
        q: "¿Por qué no puedo elegir mi cédula como alias?",
        a: "Porque el alias es único en todo el sistema. Si ese dato ya está usado como alias en otro banco, no se puede repetir.",
      },
      {
        q: "¿Cuántas cuentas y alias puedo tener?",
        a: "Hasta cinco cuentas. Como el alias se elige entre tu cédula y tu celular, como máximo podés tener dos alias.",
      },
      {
        q: "¿Cómo pido otra cuenta?",
        a: "Desde Inicio, tocá «Solicitar nuevo producto» y elegí cuenta corriente o caja de ahorro. No hace falta volver a registrarte.",
      },
      {
        q: "¿Cómo envío dinero a otro banco?",
        a: "Entrá a Enviar, elegí el banco destino e ingresá el alias o cuenta. Indicá el importe y revisá los datos antes de confirmar.",
      },
      {
        q: "¿Qué pasa si una transferencia queda pendiente?",
        a: "Todavía no hay confirmación del banco destino. Revisá el estado en tus movimientos antes de iniciar otra operación. El importe queda reservado.",
      },
      {
        q: "¿Cómo recibo dinero?",
        a: "Desde Recibir podés copiar tu alias o compartir los datos de tu cuenta. El QR contiene el banco, titular, cuenta y alias.",
      },
      {
        q: "¿Cuáles son los límites?",
        a: "Hasta 10.000.000 Gs. por transferencia y 10.000.000 Gs. diarios combinando transferencias salientes y retiros.",
      },
      {
        q: "¿Qué significa una cuenta bloqueada o cerrada?",
        a: "Una cuenta bloqueada no puede enviar ni recibir dinero. Una cuenta cerrada no admite operaciones. Podés consultar ambas desde Cuentas.",
      },
    ];
    const qrData = computed(() => {
      const code = qrcode(0, "M");
      code.addData(
        JSON.stringify({
          banco: "SUDAMERIS",
          cuenta: account.value.number,
          alias: accountAlias.value,
          titular: profile.value.name,
        }),
        "Byte",
      );
      code.make();
      return code;
    });
    const qrSize = computed(() => qrData.value.getModuleCount() + 8);
    const qrPath = computed(() => {
      let d = "";
      const code = qrData.value;
      for (let y = 0; y < code.getModuleCount(); y++)
        for (let x = 0; x < code.getModuleCount(); x++)
          if (code.isDark(y, x)) d += `M${x + 4} ${y + 4}h1v1h-1Z`;
      return d;
    });
    // Si hay API configurada, se prueba /health y se restaura la sesión
    // guardada. Si el servidor no responde, la app queda en modo demo.
    const boot = async () => {
      if (!Api || !Api.enabled) return;
      try {
        await Api.health();
      } catch {
        apiStatus.value = "offline";
        return;
      }
      connected.value = true;
      apiStatus.value = "online";
      await cargarBancos();
      if (!Api.token()) return;
      try {
        const [usuario, cuentas] = await Promise.all([Api.me(), Api.cuentas()]);
        aplicarSesion(usuario, cuentas);
        logged.value = true;
        page.value = "inicio";
        await cargarMovimientos();
      } catch {
        Api.setToken("");
      }
    };
    Vue.watch(activeAccount, () => {
      pinVisible.value = false;
      if (connected.value && logged.value) cargarMovimientos();
    });
    const reintentar = () => {
      apiStatus.value = "checking";
      boot();
    };
    boot();
    return {
      accountAlias,
      aliasRaw,
      connected,
      apiStatus,
      reintentar,
      profile,
      username,
      accounts,
      transactions,
      settings,
      cardFrozen,
      logged,
      page,
      auth,
      credentials,
      registration,
      authError,
      showPassword,
      activeAccount,
      balanceVisible,
      homeTab,
      toast,
      modal,
      search,
      filter,
      transferStep,
      transfer,
      transferError,
      transferStatus,
      bancos,
      bancosStatus,
      bancosError,
      bancoExterno,
      cargarBancos,
      seleccionarBanco,
      actualizarIdentificadorDestino,
      nombreBanco,
      busy,
      paymentKind,
      receipt,
      unread,
      supportSent,
      passwords,
      passwordErrors,
      profileErrors,
      fieldErrors,
      supportError,
      setAuth,
      aliasChoice,
      aliasOptions,
      aliasTarget,
      aliasError,
      abrirAlias,
      cerrarAlias,
      guardarAlias,
      nuevaCuenta,
      nuevaCuentaError,
      abrirNuevaCuenta,
      crearCuenta,
      tiposCuenta,
      tipoLabel,
      estadoLabel,
      formatearAlias,
      seleccionarCuenta,
      datosTarjetaVisibles,
      pinVisible,
      pinValor,
      pinError,
      tarjeta,
      tarjetaPausada,
      alternarPausa,
      alternarPin,
      elegirTarjeta,
      formatearNumeroCuenta,
      abrirTerminos,
      cerrarTerminos,
      terminosParrafos,
      usernameEdited,
      sugerirUsuario,
      account,
      initials,
      firstName,
      money,
      persist,
      notify,
      go,
      logout,
      authenticate,
      startTransfer,
      advanceTransfer,
      openReceipt,
      filteredTransactions,
      copy,
      shareAccount,
      downloadReceipt,
      exportHistory,
      saveProfile,
      changePassword,
      contacts,
      menu,
      notices,
      faqs,
      qrPath,
      qrSize,
      paymentCode,
      paymentError,
      readPaymentCode,
      support,
      saveSupport,
    };
  },
});
app.component("icon", {
  props: ["name"],
  template:
    '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path :d="d"/></svg>',
  computed: {
    d() {
      return paths[this.name] || paths.grid;
    },
  },
});
app.component("page-title", {
  props: ["title", "subtitle"],
  emits: ["back"],
  template:
    '<div class="page-title"><button @click="$emit(\'back\')">← Volver</button><h2>{{title}}</h2><p v-if="subtitle">{{subtitle}}</p></div>',
});
app.mount("#app");
