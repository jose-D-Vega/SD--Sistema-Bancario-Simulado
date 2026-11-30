(function (g) {
  'use strict';
  g.ATMScreens = g.ATMScreens || {};
  const uuid = () => crypto.randomUUID();
  g.ATMScreens.procesando = {
    titulo: 'Extracción',
    render(c, app) {
      const d = g.ATMState.datos, amount = d.extraccion.montoConfirmado;
      const card = g.ATMData.obtenerTarjeta(d.tarjetaSesionId);
      if (!d.autenticado || !amount || !card?.cuentaNumero || !d.pinOperacion) { app.irA('menu'); return {}; }
      if (d.operacionEnCurso) return {};
      const session = d.sessionId;
      d.operacionEnCurso = true;
      d.operacionTemporal = { id: uuid(), importe: amount, tipoRecibo: d.extraccion.tipoRecibo };
      const operationId = d.operacionTemporal.id;
      const renderLoading = (title, body) => { c.innerHTML = `<div class="center-message-stage"><h2 class="atm-headline">${title}</h2><p class="atm-subtext">${body}</p><div class="loading-squares"><span class="loading-square"></span><span class="loading-square"></span><span class="loading-square"></span></div></div>`; };
      const renderAuthorized = async () => {
        try { d.cuenta = await g.ATMData.refrescarCuenta(); } catch (_) { d.cuenta = { ...d.cuenta, saldo: null }; }
        if (d.sessionId !== session) return;
        g.ATMData.descontarEfectivo(amount);
        const op = d.extraccion.ultimaOperacion = { operacion_id: operationId, estado: 'AUTORIZADO', importe: amount, fechaHora: new Date().toLocaleString('es-PY'), cuenta: d.cuenta, recibo: d.operacionTemporal.tipoRecibo };
        d.operacionEnCurso = false;
        const safe = g.ATMData.escapeHtml;
        c.innerHTML = `<div class="atm-grid-layout"><div class="atm-center-full" style="gap:12px"><div class="status-badge-ok">✓ Retiro autorizado por el banco</div><div class="receipt-card"><div class="receipt-header"><strong>${op.recibo === 'imprimir' ? 'TICKET IMPRESO' : 'COMPROBANTE'}</strong><span>${safe(op.operacion_id)}</span></div><div class="receipt-rows"><div class="receipt-row"><span>Banco</span><strong>${safe(op.cuenta.bancoId)}</strong></div><div class="receipt-row"><span>Titular</span><strong>${safe(op.cuenta.titular)}</strong></div><div class="receipt-row"><span>Cuenta</span><strong>${safe(op.cuenta.numeroEnmascarado)}</strong></div><div class="receipt-row"><span>Fecha y hora</span><strong>${safe(op.fechaHora)}</strong></div><div class="receipt-row"><span>Extracción autorizada</span><strong>${app.formatearGuaranies(amount)}</strong></div><div class="receipt-row"><span>Saldo actualizado</span><strong>${op.cuenta.saldo == null ? 'No disponible' : app.formatearGuaranies(op.cuenta.saldo)}</strong></div></div></div><p class="atm-subtext">Retirá el efectivo simulado por el dispensador.</p></div><button class="atm-btn atm-btn--secondary atm-btn--left slot-L4" id="proc-menu">Menú</button><button class="atm-btn atm-btn--right slot-R4" id="proc-salir">Finalizar</button></div>`;
        const menu = () => app.irA('menu'), salir = () => app.irA('finalizada');
        c.querySelector('#proc-menu').onclick = menu; c.querySelector('#proc-salir').onclick = salir;
        app.actualizarIndicadoresHardware({ tarjeta: 'active', efectivo: 'warning' }); app.configurarBotonesLaterales({ L4: menu, R4: salir });
      };
      const renderDecision = (state, reason) => {
        d.operacionEnCurso = false; d.operacionTemporal.estado = state;
        c.innerHTML = `<div class="atm-grid-layout"><div class="atm-center-full"><div class="feedback-msg ${state === 'RECHAZADO' ? 'feedback-msg--error' : 'feedback-msg--info'}">${state === 'PENDIENTE' ? 'Operación pendiente. No se confirmó la entrega de efectivo.' : `Extracción rechazada: ${reason}`}</div><p class="atm-subtext">Referencia: ${operationId}</p></div>${state === 'PENDIENTE' ? '<button class="atm-btn atm-btn--right slot-R3" id="proc-consultar">Consultar estado</button>' : ''}<button class="atm-btn atm-btn--danger atm-btn--right slot-R4" id="proc-salir">Finalizar</button></div>`;
        app.actualizarIndicadoresHardware({ tarjeta: 'active', efectivo: '' });
        const salir = () => app.irA('finalizada'); c.querySelector('#proc-salir').onclick = salir;
        const map = { R4: salir };
        if (state === 'PENDIENTE') {
          let consultando = false;
          const consultar = async () => { if (consultando) return; consultando = true; app.configurarBotonesLaterales({}); c.querySelector('#proc-consultar').disabled = true; renderLoading('Consultando operación...', 'Esperá la respuesta del banco.');
            try { const current = await g.ATMData.consultarOperacion(operationId); if (d.sessionId !== session) return; const status = String(current.estado || '').toUpperCase(); if (status === 'AUTORIZADO') await renderAuthorized(); else { consultando = false; renderDecision(status === 'RECHAZADO' ? 'RECHAZADO' : 'PENDIENTE', current.motivo_rechazo || 'El banco aún no confirmó el resultado.'); } }
            catch (e) { if (d.sessionId !== session) return; consultando = false; renderDecision('PENDIENTE', e.message || 'No se pudo consultar el estado.'); }
          };
          c.querySelector('#proc-consultar').onclick = consultar; map.R3 = consultar;
        }
        app.configurarBotonesLaterales(map);
      };
      app.actualizarIndicadoresHardware({ tarjeta: 'active', efectivo: 'active' }); app.configurarBotonesLaterales({});
      renderLoading('Procesando tu extracción...', 'Enviando la operación al banco. No retires la tarjeta.');
      (async () => {
        const pin = d.pinOperacion;
        if (card.bancoId !== 'BCO3') d.pinOperacion = null;
        g.ATMState.limpiarPin();
        let result;
        try { result = await g.ATMData.ejecutarOperacion({ operacion_id: operationId, banco_cuenta: card.bancoId, numero_cuenta: card.cuentaNumero, pin, importe: amount }); }
        catch (error) {
          if (error.code === 'PROXY_NO_CONFIGURADO' || (error.status && error.status < 500)) { renderDecision('RECHAZADO', error.message || 'No se pudo enviar la solicitud.'); return; }
          renderLoading('Verificando operación', 'Consultando el mismo identificador para confirmar el resultado.');
          try { result = await g.ATMData.consultarOperacion(operationId); } catch (_) { result = { estado: 'PENDIENTE' }; }
        }
        if (d.sessionId !== session) return;
        const status = String(result.estado || '').toUpperCase();
        if (status === 'AUTORIZADO') await renderAuthorized();
        else if (status === 'RECHAZADO') { const errors = { FONDOS_INSUFICIENTES: 'Saldo insuficiente.', LIMITE_EXCEDIDO: 'Se excedió el límite de extracción.', PIN_INCORRECTO: 'El banco emisor rechazó el PIN.', CUENTA_INACTIVA: 'La cuenta no está activa.', BANCO_NO_RECONOCIDO: 'El servicio para este banco no está disponible.' }; renderDecision(status, errors[result.motivo_rechazo] || 'El banco rechazó la operación.'); }
        else renderDecision('PENDIENTE', 'La operación todavía no pudo confirmarse.');
      })();
      return {};
    }
  };
})(window);
