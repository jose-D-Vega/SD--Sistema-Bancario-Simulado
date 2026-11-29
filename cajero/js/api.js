/**
 * Capa centralizada de datos ficticios y simulación local.
 * Todas las operaciones son simuladas en memoria; luego se conectarán
 * con los endpoints reales del backend en Go.
 */
(function (global) {
  'use strict';

  const CONFIG_DEMO = {
    PIN_INICIAL: '1234',
    EFECTIVO_CAJERO_GS: 15000000,
    MONTO_MINIMO_GS: 20000,
    MONTO_MAXIMO_GS: 1500000,
    MULTIPLO_BILLETE_GS: 10000,
    MONTOS_RAPIDOS: [100000, 200000, 300000, 500000]
  };

  // PIN vigente en memoria durante la sesión del navegador (no se persiste)
  let pinVigente = CONFIG_DEMO.PIN_INICIAL;

  const cajeroSimulado = {
    codigo: 'ATM-ASU-001',
    ubicacion: 'Sucursal Central · Asunción',
    efectivoDisponible: CONFIG_DEMO.EFECTIVO_CAJERO_GS
  };

  // Cuentas asociadas a la tarjeta de demostración
  const cuentasSimuladas = [
    {
      id: 'cta-ca-1',
      titular: 'Titular Demo Sudameris',
      numeroEnmascarado: '•••• •••• 4821',
      tipoCuenta: 'Caja de Ahorro',
      moneda: 'Guaraníes (PYG)',
      saldoDisponible: 2500000
    },
    {
      id: 'cta-cc-2',
      titular: 'Titular Demo Sudameris',
      numeroEnmascarado: '•••• •••• 7390',
      tipoCuenta: 'Cuenta Corriente',
      moneda: 'Guaraníes (PYG)',
      saldoDisponible: 1200000
    }
  ];

  // Movimientos por cuenta (máximo 5 visibles en extracto)
  const movimientosPorCuenta = {
    'cta-ca-1': [
      { fecha: '27/11/2026', descripcion: 'Transferencia recibida', tipo: 'Crédito', importe: 850000 },
      { fecha: '25/11/2026', descripcion: 'Compra con tarjeta', tipo: 'Débito', importe: 145000 },
      { fecha: '23/11/2026', descripcion: 'Extracción ATM', tipo: 'Débito', importe: 300000 },
      { fecha: '20/11/2026', descripcion: 'Pago de servicio ANDE', tipo: 'Débito', importe: 185000 },
      { fecha: '18/11/2026', descripcion: 'Depósito en ventanilla', tipo: 'Crédito', importe: 1200000 }
    ],
    'cta-cc-2': [
      { fecha: '26/11/2026', descripcion: 'Depósito acreditado', tipo: 'Crédito', importe: 600000 },
      { fecha: '24/11/2026', descripcion: 'Pago de servicio Internet', tipo: 'Débito', importe: 160000 },
      { fecha: '21/11/2026', descripcion: 'Compra con tarjeta', tipo: 'Débito', importe: 95000 },
      { fecha: '19/11/2026', descripcion: 'Extracción ATM', tipo: 'Débito', importe: 200000 }
    ]
  };

  // Tarjetas ficticias
  const tarjetaDebito = {
    banco: 'SUDAMERIS',
    tipo: 'Tarjeta de Débito',
    numeroEnmascarado: '•••• •••• •••• 4821',
    ultimos4: '4821',
    estado: 'Activa',
    vencimiento: '••/29',
    cuentaVinculada: '•••• •••• 4821',
    tipoCuentaAsociada: 'Caja de Ahorro'
  };

  const tarjetaCredito = {
    disponible: true,
    banco: 'SUDAMERIS',
    tipo: 'Tarjeta de Crédito Clásica',
    numeroEnmascarado: '•••• •••• •••• 9154',
    ultimos4: '9154',
    estado: 'Activa',
    vencimiento: '••/28',
    limiteCredito: 6000000,
    saldoUtilizado: 1450000,
    limiteAdelanto: 2000000
  };

  function generarCodigoOperacion() {
    return 'OP-' + String(Math.floor(100000 + Math.random() * 900000));
  }

  function fechaActualCorta() {
    const ahora = new Date();
    return {
      fecha: ahora.toLocaleDateString('es-PY'),
      fechaHora: ahora.toLocaleString('es-PY', { dateStyle: 'short', timeStyle: 'short' })
    };
  }

  function registrarMovimiento(cuentaId, descripcion, tipo, importe) {
    const lista = movimientosPorCuenta[cuentaId] || (movimientosPorCuenta[cuentaId] = []);
    lista.unshift({
      fecha: fechaActualCorta().fecha,
      descripcion,
      tipo,
      importe
    });
  }

  function buscarCuenta(cuentaId) {
    if (!cuentaId) return cuentasSimuladas[0];
    return cuentasSimuladas.find((c) => c.id === cuentaId) || cuentasSimuladas[0];
  }

  const ATMData = {
    CONFIG_DEMO,

    obtenerCuentas() {
      return cuentasSimuladas.map((c) => ({ ...c }));
    },

    obtenerResumenCuenta(cuentaId) {
      const c = buscarCuenta(cuentaId);
      return { ...c };
    },

    obtenerMovimientos(cuentaId, limite = 5) {
      const cuenta = buscarCuenta(cuentaId);
      const lista = movimientosPorCuenta[cuenta.id] || [];
      return lista.slice(0, limite).map((m) => ({ ...m }));
    },

    validarPin(pin) {
      if (!pin || pin.length !== 4) {
        return { ok: false, codigo: 'INCOMPLETO', mensaje: 'El PIN debe tener exactamente 4 dígitos.' };
      }
      if (pin !== pinVigente) {
        return { ok: false, codigo: 'INCORRECTO', mensaje: 'PIN incorrecto. Intentá nuevamente.' };
      }
      return { ok: true, codigo: 'OK', mensaje: 'PIN verificado.' };
    },

    validarExtraccion(monto, cuentaId) {
      const cuenta = buscarCuenta(cuentaId);
      if (!Number.isFinite(monto) || monto <= 0) {
        return { ok: false, mensaje: 'Ingresá un monto válido mayor a Gs. 0.' };
      }
      if (monto < CONFIG_DEMO.MONTO_MINIMO_GS) {
        return { ok: false, mensaje: 'El monto mínimo de extracción es Gs. 20.000.' };
      }
      if (monto % CONFIG_DEMO.MULTIPLO_BILLETE_GS !== 0) {
        return { ok: false, mensaje: 'Ingresá un monto múltiplo de Gs. 10.000 (ej.: 50.000 o 100.000).' };
      }
      if (monto > CONFIG_DEMO.MONTO_MAXIMO_GS) {
        return { ok: false, mensaje: 'El límite máximo por extracción es Gs. 1.500.000.' };
      }
      if (monto > cuenta.saldoDisponible) {
        return { ok: false, mensaje: 'Saldo insuficiente en la cuenta seleccionada.' };
      }
      if (monto > cajeroSimulado.efectivoDisponible) {
        return { ok: false, mensaje: 'El cajero no dispone de efectivo suficiente para ese monto.' };
      }
      return { ok: true, mensaje: 'Monto válido.' };
    },

    ejecutarExtraccionSimulada(monto, tipoRecibo, cuentaId) {
      const cuenta = buscarCuenta(cuentaId);
      const validacion = this.validarExtraccion(monto, cuenta.id);
      if (!validacion.ok) return { ok: false, mensaje: validacion.mensaje };

      cuenta.saldoDisponible -= monto;
      cajeroSimulado.efectivoDisponible -= monto;
      registrarMovimiento(cuenta.id, 'Extracción ATM', 'Débito', monto);

      return {
        ok: true,
        operacion: {
          numeroOperacion: generarCodigoOperacion(),
          fechaHora: fechaActualCorta().fechaHora,
          cajero: cajeroSimulado.codigo,
          ubicacion: cajeroSimulado.ubicacion,
          cuenta: cuenta.numeroEnmascarado,
          tipoCuenta: cuenta.tipoCuenta,
          montoExtraido: monto,
          saldoRestante: cuenta.saldoDisponible,
          tipoRecibo
        }
      };
    },

    obtenerTarjetaDebito() {
      return { ...tarjetaDebito };
    },

    obtenerTarjetaCredito() {
      if (!tarjetaCredito.disponible) return { disponible: false };
      const disponibleCredito = Math.max(0, tarjetaCredito.limiteCredito - tarjetaCredito.saldoUtilizado);
      const disponibleAdelanto = Math.min(tarjetaCredito.limiteAdelanto, disponibleCredito);
      return {
        ...tarjetaCredito,
        disponibleCredito,
        disponibleAdelanto
      };
    }
  };

  global.ATMData = ATMData;
})(window);
