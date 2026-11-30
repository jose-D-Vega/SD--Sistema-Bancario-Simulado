/** Consulta real de cuenta y elección entre pantalla e impresión simulada. */
(function (global) {
  'use strict';

  global.ATMScreens = global.ATMScreens || {};
  let renderId = 0;

  const escapar = (valor) => global.ATMData.escapeHtml(valor);
  const bancoLegible = (id) => id === 'BCO3' ? 'Banco Sudameris' : id;
  const saldoLegible = (cuenta, app) => cuenta.saldo == null
    ? 'Saldo no disponible'
    : app.formatearGuaranies(cuenta.saldo);

  function renderSeleccion(contenedor, app, cuentaBase) {
    const currentRender = ++renderId;
    app.establecerTitulo('Consulta de saldo');
    app.actualizarIndicadoresHardware({ tarjeta: 'active', efectivo: '' });
    contenedor.innerHTML = `
      <div class="atm-grid-layout">
        <div class="atm-center-top" style="gap: 12px;">
          <span class="simulation-tag">${escapar(cuentaBase.tipo)} · ${escapar(cuentaBase.numeroEnmascarado)}</span>
          <h2 class="atm-headline" style="font-size: 25px;">¿Cómo deseás consultar tu saldo?</h2>
          <p class="atm-subtext" style="font-size: 16px;">Elegí si querés ver los datos en pantalla o recibir un comprobante.</p>
          <div class="consulta-arrow-wrap" aria-hidden="true">
            <svg width="42" height="36" viewBox="0 0 42 36" fill="none">
              <path d="M8 4C10 18 20 26 35 28" stroke="currentColor" stroke-width="3.2" stroke-linecap="round"/>
              <path d="M28 21L36 28L27 33" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>
            </svg>
          </div>
        </div>
        <button type="button" class="atm-btn atm-btn--secondary atm-btn--left slot-L4" id="btn-cs-menu">
          <span class="atm-btn-arrow" aria-hidden="true">◀</span><span>Volver al menú</span>
        </button>
        <button type="button" class="atm-btn atm-btn--right slot-R2" id="btn-cs-imprimir">Imprimir</button>
        <button type="button" class="atm-btn atm-btn--right slot-R3" id="btn-cs-pantalla">Pantalla</button>
        <button type="button" class="atm-btn atm-btn--danger atm-btn--right slot-R4" id="btn-cs-salir">Salir</button>
      </div>`;

    let consultando = false;
    const volverMenu = () => app.irA('menu');
    const salir = () => app.irA('finalizada', { motivo: 'salida' });
    const consultar = async (modo) => {
      if (consultando) return;
      consultando = true;
      const sessionId = global.ATMState.datos.sessionId;
      app.configurarBotonesLaterales({});
      contenedor.innerHTML = `
        <div class="center-message-stage">
          <h2 class="atm-headline">Consultando cuenta...</h2>
          <p class="atm-subtext">Obteniendo la información actual del banco.</p>
          <div class="loading-squares"><span class="loading-square"></span><span class="loading-square"></span><span class="loading-square"></span></div>
        </div>`;
      try {
        const cuenta = await global.ATMData.refrescarCuenta();
        if (global.ATMState.datos.sessionId !== sessionId || global.ATMState.datos.pantallaActual !== 'cuenta' || renderId !== currentRender) return;
        global.ATMState.datos.cuenta = cuenta;
        renderResultado(contenedor, app, cuenta, modo);
      } catch (error) {
        if (global.ATMState.datos.sessionId !== sessionId || global.ATMState.datos.pantallaActual !== 'cuenta' || renderId !== currentRender) return;
        consultando = false;
        renderError(contenedor, app, cuentaBase, error, () => consultar(modo));
      }
    };

    contenedor.querySelector('#btn-cs-menu').addEventListener('click', volverMenu);
    contenedor.querySelector('#btn-cs-imprimir').addEventListener('click', () => consultar('imprimir'));
    contenedor.querySelector('#btn-cs-pantalla').addEventListener('click', () => consultar('pantalla'));
    contenedor.querySelector('#btn-cs-salir').addEventListener('click', salir);
    app.configurarBotonesLaterales({ L4: volverMenu, R2: () => consultar('imprimir'), R3: () => consultar('pantalla'), R4: salir });
  }

  function filasCuenta(cuenta, app) {
    return `
      <div class="receipt-row"><span>Banco</span><strong>${escapar(bancoLegible(cuenta.bancoId))}</strong></div>
      <div class="receipt-row"><span>Titular</span><strong>${escapar(cuenta.titular)}</strong></div>
      <div class="receipt-row"><span>Cuenta</span><strong>${escapar(cuenta.numeroEnmascarado)}</strong></div>
      <div class="receipt-row"><span>Tipo de cuenta</span><strong>${escapar(cuenta.tipo)}</strong></div>
      <div class="receipt-row"><span>Estado</span><strong>${escapar(cuenta.estado)}</strong></div>
      <div class="receipt-row"><span>Saldo disponible</span><strong>${saldoLegible(cuenta, app)}</strong></div>`;
  }

  function renderResultado(contenedor, app, cuenta, modo) {
    app.actualizarIndicadoresHardware({ tarjeta: 'active', efectivo: modo === 'imprimir' ? 'warning' : '' });
    if (modo === 'imprimir') {
      const fecha = new Date().toLocaleString('es-PY', { dateStyle: 'short', timeStyle: 'short' });
      app.establecerTitulo('Comprobante de consulta');
      contenedor.innerHTML = `
        <div class="atm-grid-layout">
          <div class="atm-center-full" style="gap: 12px;">
            <div class="status-badge-ok">Comprobante de consulta</div>
            <div class="receipt-card is-thermal">
              <div class="receipt-header"><strong>SUDAMERIS · CONSULTA DE CUENTA</strong></div>
              <div class="receipt-rows"><div class="receipt-row"><span>Fecha y hora</span><strong>${escapar(fecha)}</strong></div>${filasCuenta(cuenta, app)}</div>
            </div>
          </div>
          <button type="button" class="atm-btn atm-btn--secondary atm-btn--left slot-L4" id="btn-csi-menu"><span class="atm-btn-arrow" aria-hidden="true">◀</span><span>Volver al menú</span></button>
          <button type="button" class="atm-btn atm-btn--right slot-R4" id="btn-csi-salir">Finalizar sesión</button>
        </div>`;
      const menu = () => app.irA('menu');
      const salir = () => app.irA('finalizada', { motivo: 'salida' });
      contenedor.querySelector('#btn-csi-menu').addEventListener('click', menu);
      contenedor.querySelector('#btn-csi-salir').addEventListener('click', salir);
      app.configurarBotonesLaterales({ L4: menu, R4: salir });
      return;
    }

    app.establecerTitulo('Consulta de saldo');
    contenedor.innerHTML = `
      <div class="atm-grid-layout">
        <div class="atm-center-full" style="gap: 10px;">
          <div class="status-badge-ok">✓ Consulta exitosa</div>
          <div class="account-card">
            <div class="account-balance-highlight"><span>Saldo disponible</span><strong>${saldoLegible(cuenta, app)}</strong></div>
            <div class="receipt-rows">${filasCuenta(cuenta, app)}</div>
          </div>
        </div>
        <button type="button" class="atm-btn atm-btn--secondary atm-btn--right slot-R4" id="btn-csp-volver">Volver al menú</button>
      </div>`;
    const menu = () => app.irA('menu');
    contenedor.querySelector('#btn-csp-volver').addEventListener('click', menu);
    app.configurarBotonesLaterales({ R4: menu });
  }

  function renderError(contenedor, app, cuenta, reintentar) {
    app.establecerTitulo('Consulta de saldo');
    app.actualizarIndicadoresHardware({ tarjeta: 'active', efectivo: '' });
    contenedor.innerHTML = `
      <div class="atm-grid-layout">
        <div class="atm-center-full"><div class="feedback-msg feedback-msg--error">${escapar('No se pudo consultar la cuenta. Revisá la conexión e intentá nuevamente.')}</div></div>
        <button type="button" class="atm-btn atm-btn--secondary atm-btn--left slot-L4" id="btn-cse-volver">Volver a opciones</button>
        <button type="button" class="atm-btn atm-btn--right slot-R3" id="btn-cse-reintentar">Reintentar</button>
        <button type="button" class="atm-btn atm-btn--danger atm-btn--right slot-R4" id="btn-cse-menu">Menú</button>
      </div>`;
    const menu = () => app.irA('menu');
    const opciones = () => renderSeleccion(contenedor, app, cuenta);
    contenedor.querySelector('#btn-cse-volver').addEventListener('click', opciones);
    contenedor.querySelector('#btn-cse-reintentar').addEventListener('click', reintentar);
    contenedor.querySelector('#btn-cse-menu').addEventListener('click', menu);
    app.configurarBotonesLaterales({ L4: opciones, R3: reintentar, R4: menu });
  }

  global.ATMScreens.cuenta = {
    titulo: 'Consulta de saldo',
    render(contenedor, app) {
      const state = global.ATMState.datos;
      if (!state.autenticado || !state.cuenta) { app.irA('bienvenida'); return {}; }
      renderSeleccion(contenedor, app, state.cuenta);
      return {};
    }
  };
})(window);
