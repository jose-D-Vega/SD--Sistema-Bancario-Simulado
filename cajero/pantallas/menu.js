/**
 * Pantalla 4: Menú Principal — 4 opciones: Tarjetas, Extracción, Consultar Cuenta, Salir.
 */
(function (global) {
  'use strict';

  global.ATMScreens = global.ATMScreens || {};

  global.ATMScreens.menu = {
    titulo: 'Menú Principal',

    render(contenedor, app) {
      if (!global.ATMState.datos.autenticado) {
        app.irA('bienvenida');
        return {};
      }

      global.ATMState.limpiarOperacionTemporal();
      global.ATMState.limpiarExtraccion();
      global.ATMState.seleccionarCuenta(global.ATMState.obtenerTarjetaActiva().cuentaId);
      app.actualizarIndicadoresHardware({ tarjeta: 'active', efectivo: '' });

      const usuario = global.ATMState.datos.nombreUsuario || 'Cliente';

      contenedor.innerHTML = `
        <div class="atm-grid-layout menu-4-opciones">
          <button type="button" class="atm-btn atm-btn--left slot-L2" data-accion="tarjetas">
            <span class="atm-btn-arrow" aria-hidden="true">◀</span>
            <span>Tarjetas</span>
          </button>
          <button type="button" class="atm-btn atm-btn--left slot-L3" data-accion="extraccion">
            <span class="atm-btn-arrow" aria-hidden="true">◀</span>
            <span>Extracción</span>
          </button>

          <div class="atm-center-stage menu-center">
            <p class="menu-bienvenida-label">Bienvenido/a</p>
            <h2 class="menu-usuario-name">${usuario}</h2>
            <p class="menu-instruccion">¿Qué operación deseás realizar?</p>
          </div>

          <button type="button" class="atm-btn atm-btn--right slot-R2" data-accion="cuenta">
            <span>Consultar Cuenta</span>
            <span class="atm-btn-arrow" aria-hidden="true">▶</span>
          </button>
          <button type="button" class="atm-btn atm-btn--danger atm-btn--right slot-R3" data-accion="salir">
            <span>Salir</span>
            <span class="atm-btn-arrow" aria-hidden="true">▶</span>
          </button>
        </div>
      `;

      const acciones = {
        tarjetas:  () => app.irA('tarjetas'),
        extraccion: () => app.irA('extraccion'),
        cuenta:    () => app.irA('cuenta'),
        salir:     () => app.irA('finalizada', { motivo: 'salida' })
      };

      contenedor.querySelectorAll('[data-accion]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const fn = acciones[btn.dataset.accion];
          if (fn) fn();
        });
      });

      app.configurarBotonesLaterales({
        L2: acciones.tarjetas,
        L3: acciones.extraccion,
        R2: acciones.cuenta,
        R3: acciones.salir
      });

      return {
        onKeyDown(e) {
          if (e.key === 'Escape') {
            e.preventDefault();
            acciones.salir();
          }
        }
      };
    }
  };
})(window);
