(function (global) {
  'use strict';
  const CONFIG_DEMO = { PIN_INICIAL: '1234', EFECTIVO_CAJERO_GS: 15000000, MONTO_MINIMO_GS: 20000, MONTO_MAXIMO_GS: 1500000, MULTIPLO_BILLETE_GS: 10000, MONTOS_RAPIDOS: [100000, 200000, 300000, 500000] };
  const cajero = { codigo: 'ATM-ASU-001', ubicacion: 'Sucursal Central · Asunción', efectivoDisponible: CONFIG_DEMO.EFECTIVO_CAJERO_GS };
  const tarjetas = [
    { id:'sud-ca', banco:'SUDAMERIS', emisor:'Sudameris', titular:'TITULAR DEMO', tipo:'Tarjeta de débito', tipoCuenta:'Caja de ahorro', pin:'1234', color:'green', numero:'•••• •••• •••• 4821', ultimos4:'4821', cuentaId:'cta-sud-ca', cuentaNumero:'•••• •••• •••• 1048', estado:'Activa', vencimiento:'••/29' },
    { id:'sud-cc', banco:'SUDAMERIS', emisor:'Sudameris', titular:'TITULAR DEMO', tipo:'Tarjeta de débito', tipoCuenta:'Cuenta corriente', pin:'2468', color:'green dark', numero:'•••• •••• •••• 7390', ultimos4:'7390', cuentaId:'cta-sud-cc', cuentaNumero:'•••• •••• •••• 2086', estado:'Activa', vencimiento:'••/29' },
    { id:'continental', banco:'CONTINENTAL', emisor:'Banco Continental', titular:'TITULAR DEMO', tipo:'Tarjeta de débito', tipoCuenta:'Caja de ahorro', pin:'3579', color:'blue', numero:'•••• •••• •••• 6153', ultimos4:'6153', cuentaId:'cta-cont', cuentaNumero:'•••• •••• •••• 7731', estado:'Activa', vencimiento:'••/30' },
    { id:'familiar', banco:'FAMILIAR', emisor:'Banco Familiar', titular:'TITULAR DEMO', tipo:'Tarjeta de débito', tipoCuenta:'Cuenta corriente', pin:'4812', color:'gray', numero:'•••• •••• •••• 2947', ultimos4:'2947', cuentaId:'cta-fam', cuentaNumero:'•••• •••• •••• 3892', estado:'Activa', vencimiento:'••/30' },
    { id:'itau', banco:'ITAÚ', emisor:'Banco Itaú', titular:'TITULAR DEMO', tipo:'Tarjeta de débito', tipoCuenta:'Caja de ahorro', pin:'5926', color:'orange', numero:'•••• •••• •••• 8306', ultimos4:'8306', cuentaId:'cta-itau', cuentaNumero:'•••• •••• •••• 5614', estado:'Activa', vencimiento:'••/31' }
  ];
  const cuentas = [
    { id:'cta-sud-ca', tarjetaId:'sud-ca', titular:'Titular Demo Sudameris', numeroEnmascarado:'•••• •••• •••• 1048', tipoCuenta:'Caja de ahorro', moneda:'Guaraníes (PYG)', saldoDisponible:2500000 },
    { id:'cta-sud-cc', tarjetaId:'sud-cc', titular:'Titular Demo Sudameris', numeroEnmascarado:'•••• •••• •••• 2086', tipoCuenta:'Cuenta corriente', moneda:'Guaraníes (PYG)', saldoDisponible:1200000 },
    { id:'cta-cont', tarjetaId:'continental', titular:'Titular Demo Continental', numeroEnmascarado:'•••• •••• •••• 7731', tipoCuenta:'Caja de ahorro', moneda:'Guaraníes (PYG)', saldoDisponible:1800000 },
    { id:'cta-fam', tarjetaId:'familiar', titular:'Titular Demo Familiar', numeroEnmascarado:'•••• •••• •••• 3892', tipoCuenta:'Cuenta corriente', moneda:'Guaraníes (PYG)', saldoDisponible:null },
    { id:'cta-itau', tarjetaId:'itau', titular:'Titular Demo Itaú', numeroEnmascarado:'•••• •••• •••• 5614', tipoCuenta:'Caja de ahorro', moneda:'Guaraníes (PYG)', saldoDisponible:950000 }
  ];
  const movimientos = {};
  const fecha = () => new Date().toLocaleString('es-PY',{dateStyle:'short',timeStyle:'short'});
  const cuentaDeTarjeta = (id) => { const t=tarjetas.find(x=>x.id===id)||tarjetas[0]; return cuentas.find(c=>c.id===t.cuentaId); };
  const buscarCuenta = (id) => cuentas.find(c=>c.id===id) || cuentaDeTarjeta(global.ATMState && (global.ATMState.datos.tarjetaSesionId || global.ATMState.datos.tarjetaSeleccionadaId));
  const ATMData = {
    CONFIG_DEMO,
    obtenerTarjetas(){ return tarjetas.map(t=>({...t})); },
    obtenerTarjeta(id){ const t=tarjetas.find(x=>x.id===id)||tarjetas[0]; return {...t}; },
    obtenerTarjetaDebito(){ const t=this.obtenerTarjeta(global.ATMState.datos.tarjetaSesionId||global.ATMState.datos.tarjetaSeleccionadaId); return {...t, tipoCuentaAsociada:t.tipoCuenta, cuentaVinculada:t.cuentaNumero, numeroEnmascarado:t.numero, disponible:true}; },
    obtenerCuentaDeTarjeta(id){ return {...cuentaDeTarjeta(id)}; },
    obtenerCuentas(){ return [this.obtenerCuentaDeTarjeta(global.ATMState.datos.tarjetaSesionId||global.ATMState.datos.tarjetaSeleccionadaId)]; },
    obtenerResumenCuenta(id){ return {...buscarCuenta(id)}; },
    obtenerMovimientos(id, limite=5){ return (movimientos[id]||[]).slice(0,limite).map(m=>({...m})); },
    validarPin(pin, tarjetaId){ const t=this.obtenerTarjeta(tarjetaId||global.ATMState.datos.tarjetaSesionId); if(!pin||pin.length!==4)return {ok:false,codigo:'INCOMPLETO',mensaje:'El PIN debe tener exactamente 4 dígitos.'}; return pin===t.pin?{ok:true,codigo:'OK',mensaje:'PIN verificado.'}:{ok:false,codigo:'INCORRECTO',mensaje:'PIN incorrecto. Intentá nuevamente.'}; },
    validarExtraccion(monto, cuentaId){ const c=buscarCuenta(cuentaId); if(!Number.isFinite(monto)||monto<=0)return {ok:false,mensaje:'Ingresá un monto válido mayor a Gs. 0.'}; if(monto<CONFIG_DEMO.MONTO_MINIMO_GS)return {ok:false,mensaje:'El monto mínimo de extracción es Gs. 20.000.'}; if(monto%CONFIG_DEMO.MULTIPLO_BILLETE_GS!==0)return {ok:false,mensaje:'Ingresá un monto múltiplo de Gs. 10.000.'}; if(monto>CONFIG_DEMO.MONTO_MAXIMO_GS)return {ok:false,mensaje:'El límite máximo por extracción es Gs. 1.500.000.'}; if(c.saldoDisponible!=null&&monto>c.saldoDisponible)return {ok:false,mensaje:'Saldo insuficiente en la cuenta.'}; if(monto>cajero.efectivoDisponible)return {ok:false,mensaje:'El cajero no dispone de efectivo suficiente.'}; return {ok:true,mensaje:'Monto válido.'}; },
    ejecutarExtraccionSimulada(monto,tipoRecibo,cuentaId){ const c=buscarCuenta(cuentaId), v=this.validarExtraccion(monto,c.id); if(!v.ok)return {ok:false,mensaje:v.mensaje}; if(c.saldoDisponible!=null)c.saldoDisponible-=monto; cajero.efectivoDisponible-=monto; (movimientos[c.id]||(movimientos[c.id]=[])).unshift({fecha:new Date().toLocaleDateString('es-PY'),descripcion:'Extracción ATM',tipo:'Débito',importe:monto}); return {ok:true,operacion:{numeroOperacion:'OP-'+Math.floor(100000+Math.random()*900000),fechaHora:fecha(),cajero:cajero.codigo,ubicacion:cajero.ubicacion,cuenta:c.numeroEnmascarado,tipoCuenta:c.tipoCuenta,montoExtraido:monto,saldoRestante:c.saldoDisponible,tipoRecibo}}; }
  };
  global.ATMData=ATMData;
})(window);
