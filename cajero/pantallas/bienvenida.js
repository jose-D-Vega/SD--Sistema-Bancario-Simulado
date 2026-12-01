(function (global) {
  'use strict';
  global.ATMScreens = global.ATMScreens || {};
  global.ATMScreens.bienvenida = {
    titulo: '',
    render(contenedor, app) {
      app.actualizarIndicadoresHardware({ tarjeta: '', efectivo: '' });
      const tarjeta = global.ATMData.obtenerTarjeta(global.ATMState.datos.tarjetaSeleccionadaId);
      const escapar = global.ATMData.escapeHtml;
      const pendiente = global.ATMData.obtenerOperacionPendiente();
      const detallePendiente = pendiente ? `${global.ATMData.escapeHtml(pendiente.bancoId)} · ${global.ATMData.escapeHtml(pendiente.ultimos4)}` : '';
      contenedor.innerHTML = `<div class="welcome-stage"><div><h2 class="welcome-title">Bienvenido a Sudameris</h2><p class="welcome-subtitle">Para comenzar a operar, insertá tu tarjeta de débito en el lector iluminado.</p></div><div class="card-insert-visual" id="btn-area-tarjeta" role="button" tabindex="0" aria-label="Área para insertar tarjeta"><div class="debit-card-preview card-tone-${tarjeta.color.replace(' ','-')}" id="tarjeta-preview"><div class="debit-card-top"><span id="preview-bank">${escapar(tarjeta.banco)}</span><span>DÉBITO</span></div><div class="debit-card-chip"></div><div class="debit-card-num" id="preview-num">${escapar(tarjeta.numero)}</div><div class="debit-card-holder" id="preview-holder">${escapar(tarjeta.titular)}</div><div class="preview-account-type" id="preview-type">${escapar(tarjeta.tipoCuenta)}</div></div><div class="card-reader-arrow" aria-hidden="true"><div class="reader-slot-box"><svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14"></path><path d="m13 6 6 6-6 6"></path></svg></div><span>Insertar aquí</span></div></div><p class="welcome-selected-bank" id="welcome-card-detail">${escapar(tarjeta.emisor)} · ${escapar(tarjeta.tipoCuenta)}</p><button type="button" class="atm-btn btn-primary-large" id="btn-insertar-tarjeta">Insertar tarjeta</button>${pendiente ? `<div class="feedback-msg feedback-msg--info" role="status">Hay una extracción pendiente de confirmación (${detallePendiente}). Podés consultar su estado.</div><button type="button" class="atm-btn atm-btn--secondary" id="btn-recuperar-pendiente">Consultar operación pendiente</button>` : ''}</div>`;
      if (pendiente) contenedor.querySelector('#btn-recuperar-pendiente').addEventListener('click', () => {
        global.ATMState.reiniciarSesion();
        global.ATMState.datos.tarjetaSesionId = pendiente.tarjetaId;
        global.ATMState.datos.operacionTemporal = { id: pendiente.operacion_id, importe: pendiente.importe, tipoRecibo: pendiente.tipoRecibo, recuperada: true };
        global.ATMState.datos.extraccion.montoConfirmado = pendiente.importe;
        app.irA('procesando', { recuperarPendiente: true });
      });
      const area = contenedor.querySelector('#btn-area-tarjeta');
      area.addEventListener('dragover', (e) => { e.preventDefault(); area.classList.add('is-drop-ready'); });
      area.addEventListener('dragleave', (e) => { if (!area.contains(e.relatedTarget)) area.classList.remove('is-drop-ready'); });
      area.addEventListener('drop', (e) => {
        e.preventDefault(); area.classList.remove('is-drop-ready');
        const id = e.dataTransfer.getData('text/plain');
        const seleccion = global.ATMData.obtenerTarjetas().find(t => t.id === id);
        if (!seleccion) return;
        global.ATMState.datos.tarjetaSeleccionadaId = id;
        app.irA('bienvenida');
      });
      const iniciar = () => {
        global.ATMState.reiniciarSesion();
        global.ATMState.datos.tarjetaSesionId = global.ATMState.datos.tarjetaSeleccionadaId;
        global.ATMState.datos.tarjetaInsertada = true;
        app.irA('validacion');
      };
      contenedor.querySelector('#btn-insertar-tarjeta').addEventListener('click', iniciar);
      area.addEventListener('click', (e) => { if (e.target.closest('.card-reader-arrow')) iniciar(); });
      area.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); iniciar(); } });
      app.configurarBotonesLaterales({ R4: iniciar });
      return { onKeyDown(e) { if (e.key === 'Enter') { e.preventDefault(); iniciar(); } } };
    }
  };
})(window);
