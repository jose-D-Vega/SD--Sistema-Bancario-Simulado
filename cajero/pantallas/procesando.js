(function (g) {
  'use strict';
  g.ATMScreens = g.ATMScreens || {};
  const uuid = () => crypto.randomUUID();
  const labelBank = (bankId) => ({ BCO1: 'Continental', BCO2: 'Familiar', BCO3: 'Sudameris', BCO4: 'Itaú' }[bankId] || bankId || 'Banco emisor');

  g.ATMScreens.procesando = {
    titulo: 'Extracción',
    render(c, app, options = {}) {
      const d = g.ATMState.datos;
      const pendienteExistente = options.recuperarPendiente ? null : g.ATMData.obtenerOperacionPendiente();
      const recuperar = Boolean(options.recuperarPendiente || pendienteExistente);
      if (pendienteExistente) {
        d.tarjetaSesionId = pendienteExistente.tarjetaId;
        d.operacionTemporal = { ...pendienteExistente, id: pendienteExistente.operacion_id };
        d.extraccion.montoConfirmado = pendienteExistente.importe;
        d.pinOperacion = null;
        g.ATMState.limpiarPin();
      }
      const amount = recuperar ? d.operacionTemporal.importe : d.extraccion.montoConfirmado;
      const card = g.ATMData.obtenerTarjeta(d.tarjetaSesionId);
      if ((!recuperar && (!d.autenticado || !amount || !card?.cuentaNumero || !d.pinOperacion)) || (recuperar && !d.operacionTemporal.id)) { app.irA('bienvenida'); return {}; }
      if (d.operacionEnCurso) return {};
      const session = d.sessionId;
      d.operacionEnCurso = true;
      if (!recuperar) {
        const op = {
          operacion_id: uuid(), bancoId: card.bancoId, tarjetaId: card.id,
          ultimos4: card.ultimos4, importe: amount, creadoEn: new Date().toISOString(),
          estado: 'PENDIENTE', tipoRecibo: d.extraccion.tipoRecibo || 'pantalla'
        };
        d.operacionTemporal = { ...op };
        // Guardar antes del POST permite retomar por consulta si hay recarga o cierre inesperado.
        g.ATMData.guardarOperacionPendiente(op);
      }
      const operationId = d.operacionTemporal.id || d.operacionTemporal.operacion_id;
      let efectivoDescontado = false;
      let consultando = false;
      const safe = g.ATMData.escapeHtml;
      const renderLoading = (title, body) => { c.innerHTML = `<div class="center-message-stage"><h2 class="atm-headline">${safe(title)}</h2><p class="atm-subtext">${safe(body)}</p><div class="loading-squares"><span class="loading-square"></span><span class="loading-square"></span><span class="loading-square"></span></div></div>`; };

      const renderAuthorized = async (result) => {
        if (efectivoDescontado) return;
        efectivoDescontado = true;
        d.operacionTemporal.estado = 'AUTORIZADO';
        g.ATMData.resolverOperacionPendiente('AUTORIZADO');
        // Sólo una autorización confirmada descuenta el efectivo simulado de esta instancia.
        g.ATMData.descontarEfectivo(amount);
        let cuenta = d.cuenta;
        if (card?.cuentaNumero && !recuperar) {
          try { cuenta = d.cuenta = await g.ATMData.refrescarCuenta(); }
          catch (_) { cuenta = { ...cuenta, saldo: null }; }
        }
        if (d.sessionId !== session) return;
        const recibo = d.operacionTemporal.tipoRecibo || 'pantalla';
        const nombre = cuenta?.titular || 'No disponible';
        const numero = cuenta?.numeroEnmascarado || `•••• ${d.operacionTemporal.ultimos4 || card?.ultimos4 || ''}`;
        const saldo = cuenta?.saldo == null ? 'No disponible' : app.formatearGuaranies(cuenta.saldo);
        d.extraccion.ultimaOperacion = { operacion_id: operationId, estado: 'AUTORIZADO', importe: amount, fechaHora: new Date().toLocaleString('es-PY'), cuenta, recibo };
        d.operacionEnCurso = false;
        c.innerHTML = `<div class="atm-grid-layout"><div class="atm-center-full" style="gap:12px"><div class="status-badge-ok">✓ Retiro autorizado por el banco</div><div class="receipt-card"><div class="receipt-header"><strong>${recibo === 'imprimir' ? 'TICKET IMPRESO' : 'COMPROBANTE'}</strong><span>${safe(operationId)}</span></div><div class="receipt-rows"><div class="receipt-row"><span>Banco emisor</span><strong>${safe(labelBank(d.operacionTemporal.bancoId || card?.bancoId))}</strong></div><div class="receipt-row"><span>Titular</span><strong>${safe(nombre)}</strong></div><div class="receipt-row"><span>Cuenta</span><strong>${safe(numero)}</strong></div><div class="receipt-row"><span>Fecha y hora</span><strong>${safe(new Date().toLocaleString('es-PY'))}</strong></div><div class="receipt-row"><span>Extracción autorizada</span><strong>${app.formatearGuaranies(amount)}</strong></div><div class="receipt-row"><span>Saldo actualizado</span><strong>${safe(saldo)}</strong></div></div></div><p class="atm-subtext">Retirá el efectivo simulado por el dispensador.</p></div><button class="atm-btn atm-btn--secondary atm-btn--left slot-L4" id="proc-menu">Menú</button><button class="atm-btn atm-btn--right slot-R4" id="proc-salir">Finalizar</button></div>`;
        const menu = () => app.irA('menu'), salir = () => app.irA('finalizada');
        c.querySelector('#proc-menu').onclick = menu; c.querySelector('#proc-salir').onclick = salir;
        app.actualizarIndicadoresHardware({ tarjeta: 'active', efectivo: 'warning' });
        app.configurarBotonesLaterales({ L4: menu, R4: salir });
      };

      const renderDecision = (state, message) => {
        const definitivo = state === 'AUTORIZADO' || state === 'RECHAZADO';
        d.operacionEnCurso = false;
        d.operacionTemporal.estado = state;
        if (definitivo) g.ATMData.resolverOperacionPendiente(state);
        const pendiente = !definitivo;
        c.innerHTML = `<div class="atm-grid-layout"><div class="atm-center-full"><div class="feedback-msg ${state === 'RECHAZADO' ? 'feedback-msg--error' : 'feedback-msg--info'}">${pendiente ? 'Operación pendiente de confirmación. No se confirmó la entrega de efectivo.' : `Extracción rechazada: ${safe(message || 'El banco rechazó la operación.')}`}</div><p class="atm-subtext">Referencia: ${safe(operationId)}</p><p class="atm-subtext">${pendiente ? 'El cajero no descontó efectivo ni generó un comprobante de extracción exitosa.' : ''}</p></div>${pendiente ? '<button class="atm-btn atm-btn--right slot-R3" id="proc-consultar">Consultar estado</button>' : ''}<button class="atm-btn atm-btn--danger atm-btn--right slot-R4" id="proc-salir">Finalizar</button></div>`;
        app.actualizarIndicadoresHardware({ tarjeta: 'active', efectivo: '' });
        const salir = () => app.irA('finalizada');
        c.querySelector('#proc-salir').onclick = salir;
        const map = { R4: salir };
        if (pendiente) {
          const consultar = async () => {
            if (consultando) return;
            consultando = true;
            app.configurarBotonesLaterales({});
            renderLoading('Consultando operación...', 'Se consultará la misma referencia; no se enviará otra extracción.');
            try {
              const actual = await g.ATMData.consultarOperacion(operationId);
              if (d.sessionId !== session) return;
              const status = String(actual?.estado || '').toUpperCase();
              if (status === 'AUTORIZADO') await renderAuthorized(actual);
              else if (status === 'RECHAZADO') renderDecision('RECHAZADO', actual.motivo_rechazo || 'El banco rechazó la operación.');
              else {
                consultando = false;
                renderDecision('PENDIENTE', 'El resultado todavía no fue confirmado.');
              }
            } catch (_) {
              if (d.sessionId !== session) return;
              consultando = false;
              renderDecision('PENDIENTE', 'No se pudo consultar. La operación continúa pendiente.');
            }
          };
          c.querySelector('#proc-consultar').onclick = consultar;
          map.R3 = consultar;
        }
        app.configurarBotonesLaterales(map);
      };

      app.actualizarIndicadoresHardware({ tarjeta: 'active', efectivo: '' });
      app.configurarBotonesLaterales({});
      renderLoading(recuperar ? 'Consultando operación pendiente...' : 'Procesando tu extracción...', recuperar ? 'Se consultará la referencia guardada. No se reenviará la extracción.' : 'Enviando la operación al banco. No retires la tarjeta.');
      (async () => {
        let result;
        if (recuperar) {
          try { result = await g.ATMData.consultarOperacion(operationId); }
          catch (_) { if (d.sessionId === session) renderDecision('PENDIENTE', 'No se pudo consultar. La operación continúa pendiente.'); return; }
        } else {
          const pin = d.pinOperacion;
          if (card.bancoId !== 'BCO3') d.pinOperacion = null;
          g.ATMState.limpiarPin();
          try {
            result = await g.ATMData.ejecutarOperacion({ operacion_id: operationId, banco_cuenta: card.bancoId, numero_cuenta: card.cuentaNumero, pin, importe: amount });
          } catch (_) {
            // Un fallo de transporte no permite afirmar rechazo. Consultar el mismo ID evita duplicar la extracción.
            renderLoading('Verificando operación', 'Consultando la misma referencia para confirmar el resultado.');
            try { result = await g.ATMData.consultarOperacion(operationId); }
            catch (_) { if (d.sessionId === session) renderDecision('PENDIENTE', 'No se pudo confirmar el resultado. Consultá nuevamente más tarde.'); return; }
          }
        }
        if (d.sessionId !== session) return;
        const status = String(result?.estado || '').toUpperCase();
        if (status === 'AUTORIZADO') await renderAuthorized(result);
        else if (status === 'RECHAZADO') {
          const errors = { FONDOS_INSUFICIENTES: 'Saldo insuficiente.', LIMITE_EXCEDIDO: 'Se excedió el límite de extracción.', PIN_INCORRECTO: 'El banco emisor rechazó el PIN.', CUENTA_INACTIVA: 'La cuenta no está activa.', BANCO_NO_RECONOCIDO: 'El servicio para este banco no está disponible.' };
          renderDecision('RECHAZADO', errors[result.motivo_rechazo] || 'El banco rechazó la operación.');
        } else renderDecision('PENDIENTE', 'El resultado todavía no pudo confirmarse.');
      })();
      return {};
    }
  };
})(window);
