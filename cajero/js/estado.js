/**
 * Estado temporal en memoria de la sesión actual del ATM.
 * No persiste credenciales ni PIN en archivos ni almacenamiento del navegador.
 */
(function (global) {
  'use strict';

  const estadoInicial = () => ({
    pantallaActual: 'bienvenida',
    sessionId: 0,
    tarjetaInsertada: false,
    tarjetaSeleccionadaId: 'sud-ca',
    tarjetaSesionId: null,
    tarjetaVerificadaId: null,
    pinPurpose: 'login',
    autenticado: false,
    pinIngresado: '',
    intentosPinFallidos: 0,
    cuentaSeleccionadaId: null,
    cuenta: null,
    efectivoDisponible: 15000000,
    operacionEnCurso: false,
    pinOperacion: null,
    extraccion: {
      montoInput: '',
      montoConfirmado: 0,
      tipoRecibo: null,
      ultimaOperacion: null
    },
    operacionTemporal: {},
    temporizadores: [],
    intervalos: []
  });

  const ATMState = {
    datos: estadoInicial(),

    registrarTimeout(fn, ms) {
      const id = global.setTimeout(fn, ms);
      this.datos.temporizadores.push(id);
      return id;
    },

    registrarInterval(fn, ms) {
      const id = global.setInterval(fn, ms);
      this.datos.intervalos.push(id);
      return id;
    },

    limpiarTemporizadores() {
      this.datos.temporizadores.forEach((id) => global.clearTimeout(id));
      this.datos.intervalos.forEach((id) => global.clearInterval(id));
      this.datos.temporizadores = [];
      this.datos.intervalos = [];
    },

    limpiarPin() {
      this.datos.pinIngresado = '';
    },

    limpiarExtraccion() {
      this.datos.extraccion = {
        montoInput: '',
        montoConfirmado: 0,
        tipoRecibo: null,
        ultimaOperacion: null
      };
    },

    limpiarOperacionTemporal() {
      this.datos.operacionTemporal = {};
    },

    seleccionarCuenta(cuentaId) {
      this.datos.cuentaSeleccionadaId = cuentaId || null;
    },

    obtenerTarjetaActiva() {
      return global.ATMData.obtenerTarjeta(this.datos.tarjetaSesionId || this.datos.tarjetaSeleccionadaId);
    },

    reiniciarSesion() {
      const tarjetaSeleccionadaId = this.datos.tarjetaSeleccionadaId || 'sud-ca';
      this.limpiarTemporizadores();
      const sessionId = this.datos.sessionId + 1;
      this.datos = estadoInicial();
      this.datos.sessionId = sessionId;
      this.datos.tarjetaSeleccionadaId = tarjetaSeleccionadaId;
    }
  };

  global.ATMState = ATMState;
})(window);
