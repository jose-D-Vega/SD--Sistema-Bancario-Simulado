(function (g) {
  'use strict';
  g.ATMScreens = g.ATMScreens || {};
  g.ATMScreens.validacion = {
    titulo: '',
    render(c, app) {
      app.actualizarIndicadoresHardware({ tarjeta: 'active', efectivo: '' });
      app.configurarBotonesLaterales({});
      c.innerHTML = '<div class="center-message-stage"><h2 class="atm-headline">Leyendo tarjeta y consultando cuenta...</h2><p class="atm-subtext">Esperá mientras verificamos los datos con el banco.</p><div class="loading-squares"><span class="loading-square"></span><span class="loading-square"></span><span class="loading-square"></span></div></div>';
      const session = g.ATMState.datos.sessionId;
      const tarjeta = g.ATMData.obtenerTarjeta(g.ATMState.datos.tarjetaSesionId);
      (async () => {
        try {
          if (!tarjeta) throw new g.ATMData.ATMError('Tarjeta no reconocida.', 'TARJETA_NO_RECONOCIDA');
          if (!tarjeta.cuentaNumero) throw new g.ATMData.ATMError('Esta tarjeta todavía no tiene una cuenta de prueba configurada.', 'CUENTA_NO_CONFIGURADA');
          const cuenta = await g.ATMData.consultarCuenta(tarjeta);
          if (g.ATMState.datos.sessionId !== session) return;
          if (cuenta.estado !== 'ACTIVA') throw new g.ATMData.ATMError(cuenta.estado === 'BLOQUEADA' ? 'La cuenta está bloqueada.' : 'La cuenta no está activa.', 'CUENTA_INACTIVA');
          g.ATMState.datos.cuenta = cuenta;
          g.ATMState.datos.nombreUsuario = cuenta.titular;
          g.ATMState.seleccionarCuenta(cuenta.numeroCuenta);
          if (tarjeta.bancoId === 'BCO3') {
            g.ATMState.datos.pinPurpose = 'login';
            app.irA('pin');
          } else {
            // El PIN externo se solicita al confirmar la extracción y se envía a autorización.
            // No se marca como validado aquí ni se llama al endpoint local de PIN Sudameris.
            g.ATMState.datos.autenticado = true;
            app.irA('menu');
          }
        } catch (e) {
          if (g.ATMState.datos.sessionId !== session) return;
          c.innerHTML = `<div class="atm-grid-layout"><div class="atm-center-full"><div class="feedback-msg feedback-msg--error">${g.ATMData.escapeHtml(e.message || 'No se pudo validar la tarjeta.')}</div></div><button class="atm-btn atm-btn--secondary atm-btn--right slot-R4" id="validacion-volver">Volver</button></div>`;
          const volver = () => app.cancelarYVolverInicio();
          c.querySelector('#validacion-volver').onclick = volver;
          app.configurarBotonesLaterales({ R4: volver });
        }
      })();
      return {};
    }
  };
})(window);
