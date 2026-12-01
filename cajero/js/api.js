(function (global) {
  'use strict';
  const CONFIG_ATM = { BANCO_ATM: 'BCO3', EFECTIVO_CAJERO_GS: 15000000, MONTO_MINIMO_GS: 20000, MONTO_MAXIMO_GS: 1500000, MULTIPLO_BILLETE_GS: 10000, MONTOS_RAPIDOS: [100000, 200000, 300000, 500000] };
  let efectivoDisponible = CONFIG_ATM.EFECTIVO_CAJERO_GS;
  const PENDING_OPERATION_KEY = 'sudameris-atm-pending-operation-v1';
  // Los datos visuales no son credenciales bancarias. Solo la tarjeta con cuentaNumero
  // configurado puede iniciar llamadas reales al banco.
  let tarjetas = [];
  const coloresTarjeta = new Set(['green', 'green dark', 'blue', 'gray', 'orange']);
  const camposTexto = ['banco', 'emisor', 'titular', 'tipo', 'tipoCuenta', 'numero', 'ultimos4', 'vencimiento', 'color', 'estado'];

  function validarTarjetas(configuracion) {
    if (!Array.isArray(configuracion) || configuracion.length !== 5) {
      throw new Error('tarjetas.json debe contener exactamente cinco tarjetas.');
    }

    const ids = new Set();
    return configuracion.map((tarjeta, indice) => {
      const etiqueta = `tarjetas.json: registro ${indice + 1}`;
      if (!tarjeta || typeof tarjeta !== 'object' || Array.isArray(tarjeta)) {
        throw new Error(`${etiqueta} debe ser un objeto.`);
      }
      if (typeof tarjeta.id !== 'string' || !/^[a-z0-9][a-z0-9-]*$/.test(tarjeta.id)) {
        throw new Error(`${etiqueta}: id inválido.`);
      }
      if (ids.has(tarjeta.id)) throw new Error(`${etiqueta}: id duplicado (${tarjeta.id}).`);
      ids.add(tarjeta.id);
      if (typeof tarjeta.bancoId !== 'string' || !/^[A-Z0-9_-]+$/.test(tarjeta.bancoId)) {
        throw new Error(`${etiqueta}: bancoId inválido.`);
      }
      if (tarjeta.cuentaNumero !== null && (typeof tarjeta.cuentaNumero !== 'string' || !tarjeta.cuentaNumero.trim())) {
        throw new Error(`${etiqueta}: cuentaNumero debe ser texto no vacío o null.`);
      }
      for (const campo of camposTexto) {
        if (typeof tarjeta[campo] !== 'string') throw new Error(`${etiqueta}: ${campo} debe ser texto.`);
      }
      for (const campo of ['banco', 'emisor', 'numero', 'vencimiento']) {
        if (!tarjeta[campo].trim()) throw new Error(`${etiqueta}: ${campo} no puede estar vacío.`);
      }
      if (!/^\d{4}$/.test(tarjeta.ultimos4)) throw new Error(`${etiqueta}: ultimos4 debe contener cuatro dígitos.`);
      if (!coloresTarjeta.has(tarjeta.color)) throw new Error(`${etiqueta}: color no reconocido.`);
      for (const campo of ['pin', 'password', 'apiKey', 'api_key', 'token']) {
        if (Object.prototype.hasOwnProperty.call(tarjeta, campo)) {
          throw new Error(`${etiqueta}: no se permiten credenciales en la configuración de tarjetas.`);
        }
      }
      return { ...tarjeta };
    });
  }

  const cargaTarjetas = fetch(new URL('data/tarjetas.json', global.location.href), { cache: 'no-store' })
    .then((response) => {
      if (!response.ok) throw new Error(`No se pudo cargar tarjetas.json (HTTP ${response.status}).`);
      return response.json();
    })
    .then((configuracion) => { tarjetas = validarTarjetas(configuracion); });
  // La promesa también se espera desde el arranque de la UI; este handler evita
  // un unhandledrejection si la descarga falla antes de DOMContentLoaded.
  cargaTarjetas.catch(() => {});
  class ATMError extends Error { constructor(message, code, status) { super(message); this.code=code; this.status=status; } }
  const errorMessages = {
    CUENTA_NO_CONFIGURADA: 'Esta tarjeta no tiene una cuenta real configurada.', CUENTA_NO_EXISTE: 'No encontramos esa cuenta.',
    CUENTA_INACTIVA: 'La cuenta no está activa.', PIN_INCORRECTO: 'El PIN ingresado es incorrecto.',
    FONDOS_INSUFICIENTES: 'Saldo insuficiente para realizar la extracción.', LIMITE_EXCEDIDO: 'La extracción supera el límite permitido.',
    BANCO_NO_RECONOCIDO: 'El servicio para ese banco no está disponible.', CONFLICTO_IDEMPOTENCIA: 'No se pudo verificar la operación. Conservá la referencia y consultá al banco.',
    PROXY_NO_CONFIGURADO: 'El proxy del cajero no está configurado.', BACKEND_NO_DISPONIBLE: 'El banco no está disponible en este momento.',
    SIN_CONEXION: 'No hay conexión con el cajero o el banco.', TIMEOUT: 'La solicitud tardó demasiado; verificá el estado antes de intentar otra operación.',
    RESPUESTA_INVALIDA: 'El banco devolvió una respuesta no válida.'
  };
  async function request(path, options={}) {
    const controller = new AbortController(); const timer=setTimeout(()=>controller.abort(), 10000);
    try {
      const response=await fetch('/atm-api'+path,{...options,signal:controller.signal,headers:{'Content-Type':'application/json',...(options.headers||{})}});
      const raw=await response.text(); let data={};
      try { data=raw ? JSON.parse(raw) : {}; } catch (_) { throw new ATMError('El banco devolvió una respuesta no válida.','RESPUESTA_INVALIDA',response.status); }
      if (!response.ok) { const code=data.error||'HTTP_ERROR'; throw new ATMError(errorMessages[code]||'No se pudo completar la solicitud.',code,response.status); }
      return data;
    } catch(e) { if(e.name==='AbortError') throw new ATMError('La solicitud tardó demasiado. Consultá el estado antes de volver a intentar.','TIMEOUT'); if(e instanceof ATMError) throw e; throw new ATMError('No hay conexión con el cajero o el banco.','SIN_CONEXION'); }
    finally { clearTimeout(timer); }
  }
  const mask = n => String(n||'').replace(/.(?=.{4})/g,'•');
  const normalize = d => ({ bancoId:d.banco_id, numeroCuenta:d.numero_cuenta, titular:d.titular||'No disponible', estado:d.estado, tipo:d.tipo||'No disponible', saldo:Object.prototype.hasOwnProperty.call(d,'saldo')?d.saldo:null, numeroEnmascarado:mask(d.numero_cuenta), moneda:'PYG' });
  const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[ch]));
  const ATMData={
    CONFIG_ATM, ATMError, escapeHtml, ready: cargaTarjetas,
    obtenerTarjetas(){return tarjetas.map(t=>({...t}));},
    obtenerTarjeta(id){const t=tarjetas.find(x=>x.id===id); return t?{...t}:null;},
    obtenerTarjetaDebito(){const t=this.obtenerTarjeta(global.ATMState.datos.tarjetaSesionId); return {...t,titular:global.ATMState.datos.cuenta?.titular||t.titular,numeroEnmascarado:t.numero,tipoCuentaAsociada:global.ATMState.datos.cuenta?.tipo||t.tipoCuenta,cuentaVinculada:global.ATMState.datos.cuenta?.numeroEnmascarado||'No configurada'};},
    async consultarCuenta(t){ if(!t?.cuentaNumero) throw new ATMError('Esta tarjeta no tiene una cuenta real configurada.','CUENTA_NO_CONFIGURADA'); const cuenta=normalize(await request(`/cuentas/${encodeURIComponent(t.cuentaNumero)}?banco_cuenta=${encodeURIComponent(t.bancoId)}`)); if(cuenta.bancoId!==t.bancoId||cuenta.numeroCuenta!==t.cuentaNumero) throw new ATMError('La cuenta devuelta no corresponde al banco y tarjeta seleccionados.','CUENTA_NO_COINCIDE'); return cuenta; },
    async validarPin(cuenta,pin){return request('/pin/validar',{method:'POST',body:JSON.stringify({numero_cuenta:cuenta.numeroCuenta,pin})});},
    async ejecutarOperacion(op){return request('/operaciones',{method:'POST',body:JSON.stringify({operacion_id:op.operacion_id,banco_cuenta:op.banco_cuenta,numero_cuenta:op.numero_cuenta,pin:op.pin,importe:op.importe,moneda:'PYG'})});},
    async consultarOperacion(id){return request(`/operaciones/${encodeURIComponent(id)}`);},
    guardarOperacionPendiente(op){try{global.localStorage.setItem(PENDING_OPERATION_KEY,JSON.stringify(op));}catch(_){/* La operación continúa pendiente aunque el navegador no permita persistirla. */}},
    obtenerOperacionPendiente(){try{const raw=global.localStorage.getItem(PENDING_OPERATION_KEY);if(!raw)return null;const op=JSON.parse(raw);const tarjeta=op&&tarjetas.find(t=>t.id===op.tarjetaId);return op&&op.estado==='PENDIENTE'&&/^[0-9a-f-]{36}$/i.test(op.operacion_id)&&tarjeta&&tarjeta.bancoId===op.bancoId&&/^\d{4}$/.test(op.ultimos4)&&Number.isSafeInteger(op.importe)&&op.importe>0?op:null;}catch(_){return null;}},
    actualizarOperacionPendiente(op){try{global.localStorage.setItem(PENDING_OPERATION_KEY,JSON.stringify(op));}catch(_){}},
    eliminarOperacionPendiente(){try{global.localStorage.removeItem(PENDING_OPERATION_KEY);}catch(_){}},
    resolverOperacionPendiente(estado){const op=this.obtenerOperacionPendiente();if(!op)return;op.estado=estado;op.resueltaEn=new Date().toISOString();this.actualizarOperacionPendiente(op);},
    validarExtraccion(monto){const c=global.ATMState.datos.cuenta;if(!Number.isSafeInteger(monto)||monto<CONFIG_ATM.MONTO_MINIMO_GS)return{ok:false,mensaje:'El monto mínimo de extracción es Gs. 20.000.'};if(monto%CONFIG_ATM.MULTIPLO_BILLETE_GS)return{ok:false,mensaje:'Ingresá un monto múltiplo de Gs. 10.000.'};if(monto>CONFIG_ATM.MONTO_MAXIMO_GS)return{ok:false,mensaje:'El límite máximo por extracción es Gs. 1.500.000.'};if(monto>efectivoDisponible)return{ok:false,mensaje:'El cajero no dispone de efectivo suficiente.'};if(c?.saldo!=null&&monto>c.saldo)return{ok:false,mensaje:'Saldo insuficiente en la cuenta.'};return{ok:true};},
    descontarEfectivo(monto){if(!Number.isSafeInteger(monto)||monto<0||monto>efectivoDisponible)throw new Error('Efectivo del cajero insuficiente');efectivoDisponible-=monto;},
    obtenerEfectivoDisponible(){return efectivoDisponible;},
    async refrescarCuenta(){const t=this.obtenerTarjeta(global.ATMState.datos.tarjetaSesionId); return this.consultarCuenta(t);}
  };
  global.ATMData=ATMData;
})(window);
