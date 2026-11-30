/** Pantalla principal del cajero. */
(function (global) {
  'use strict';
  global.ATMScreens = global.ATMScreens || {};
  global.ATMScreens.menu = {
    titulo: 'Menú Principal',
    render(contenedor, app) {
      const state = global.ATMState.datos;
      if (!state.autenticado || !state.cuenta) { app.irA('bienvenida'); return {}; }
      global.ATMState.limpiarOperacionTemporal();
      global.ATMState.limpiarExtraccion();
      global.ATMState.seleccionarCuenta(state.cuenta.numeroCuenta);
      app.actualizarIndicadoresHardware({ tarjeta: 'active', efectivo: '' });
      const usuario = String(state.nombreUsuario || 'Cliente').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
      contenedor.innerHTML = `
        <div class="atm-grid-layout menu-4-opciones">
          <button type="button" class="atm-btn atm-btn--left slot-L2" data-accion="tarjetas"><span class="atm-btn-arrow" aria-hidden="true">&#9664;</span><span>Tarjetas</span></button>
          <button type="button" class="atm-btn atm-btn--left slot-L3" data-accion="extraccion"><span class="atm-btn-arrow" aria-hidden="true">&#9664;</span><span>Extracción</span></button>
          <div class="atm-center-stage menu-center"><p class="menu-bienvenida-label">Bienvenido/a</p><h2 class="menu-usuario-name">${usuario}</h2><p class="menu-instruccion">¿Qué operación deseás realizar?</p></div>
          <button type="button" class="atm-btn atm-btn--right slot-R2" data-accion="cuenta"><span>Consultar Cuenta</span><span class="atm-btn-arrow" aria-hidden="true">&#9654;</span></button>
          <button type="button" class="atm-btn atm-btn--danger atm-btn--right slot-R3" data-accion="salir"><span>Salir</span><span class="atm-btn-arrow" aria-hidden="true">&#9654;</span></button>
        </div>`;
      const actions = { tarjetas: () => app.irA('tarjetas'), extraccion: () => app.irA('extraccion'), cuenta: () => app.irA('cuenta'), salir: () => app.irA('finalizada', { motivo: 'salida' }) };
      contenedor.querySelectorAll('[data-accion]').forEach(button => button.addEventListener('click', () => actions[button.dataset.accion] && actions[button.dataset.accion]()));
      app.configurarBotonesLaterales({ L2: actions.tarjetas, L3: actions.extraccion, R2: actions.cuenta, R3: actions.salir });
      return { onKeyDown(e) { if (e.key === 'Escape') { e.preventDefault(); actions.salir(); } } };
    }
  };
})(window);
