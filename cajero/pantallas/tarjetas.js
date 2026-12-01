(function (global) {
  'use strict';
  global.ATMScreens = global.ATMScreens || {};
  global.ATMScreens.tarjetas = {
    titulo: 'Tarjeta de débito',
    render(contenedor, app) {
      if (!global.ATMState.datos.autenticado) { app.irA('bienvenida'); return {}; }
      const t = global.ATMData.obtenerTarjetaDebito();
      const escapar = global.ATMData.escapeHtml;
      t.estado = global.ATMState.datos.tarjetaVerificadaId === global.ATMState.datos.tarjetaSesionId
        ? 'Verificada'
        : 'Pendiente de validación';
      app.actualizarIndicadoresHardware({ tarjeta: 'active', efectivo: '' });
      contenedor.innerHTML = `<div class="atm-grid-layout"><section class="atm-center-full card-detail-layout"><div class="card-visual-mini card-tone-${t.color.replace(' ','-')}"><div class="card-visual-mini-top"><span>${escapar(t.banco)}</span><span>${escapar(t.estado.toUpperCase())}</span></div><div class="card-visual-mini-num">${escapar(t.numeroEnmascarado)}</div><div class="card-visual-mini-holder">${escapar(t.titular)}</div><div class="card-visual-mini-foot"><span>DÉBITO · ${escapar(t.tipoCuentaAsociada)}</span><span>Vence: ${escapar(t.vencimiento)}</span></div></div><div class="info-summary-card"><h3>Tarjeta utilizada</h3><div class="receipt-rows"><div class="receipt-row"><span>Banco emisor</span><strong>${escapar(t.emisor)}</strong></div><div class="receipt-row"><span>Tipo de tarjeta</span><strong>Débito</strong></div><div class="receipt-row"><span>Nombre del titular</span><strong>${escapar(t.titular)}</strong></div><div class="receipt-row"><span>Número</span><strong>${escapar(t.numeroEnmascarado)}</strong></div><div class="receipt-row"><span>Estado</span><strong>${escapar(t.estado)}</strong></div><div class="receipt-row"><span>Cuenta asociada</span><strong>${escapar(t.tipoCuentaAsociada)} · ${escapar(t.cuentaVinculada)}</strong></div></div></div></section><button type="button" class="atm-btn atm-btn--secondary atm-btn--right slot-R4" id="btn-tar-volver"><span>Volver</span></button></div>`;
      const volver=()=>app.irA('menu');
      contenedor.querySelector('#btn-tar-volver').addEventListener('click',volver);
      app.configurarBotonesLaterales({R4:volver});
      return {};
    }
  };
})(window);
