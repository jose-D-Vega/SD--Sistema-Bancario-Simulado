/**
 * Controlador principal de navegación, teclado, botones laterales y utilidades del ATM.
 */
(function (global) {
  'use strict';

  const formatoGs = new Intl.NumberFormat('es-PY');

  document.addEventListener('DOMContentLoaded', async () => {
    try {
      await global.ATMData.ready;
    } catch (error) {
      const contenido = document.getElementById('pantalla-contenido');
      if (contenido) {
        const detalle = global.ATMData.escapeHtml(error?.message || 'No se pudo cargar la configuración de tarjetas.');
        contenido.innerHTML = `<div class="feedback-msg feedback-msg--error" role="alert">${detalle}</div>`;
      }
      return;
    }

    const contenedor = document.getElementById('pantalla-contenido');
    const tituloEl = document.getElementById('screen-title');
    const relojEl = document.getElementById('atm-reloj');
    const slotTarjeta = document.getElementById('hw-card-slot');
    const slotEfectivo = document.getElementById('hw-cash-slot');
    const selectorTarjetas = document.getElementById('btn-selector-tarjetas');
    const drawer = document.getElementById('panel-tarjetas');
    const backdrop = document.getElementById('tarjetas-backdrop');
    const listaTarjetas = document.getElementById('lista-tarjetas-demo');
    const botonesLaterales = document.querySelectorAll('.hw-side-btn[data-side]');

    let manejadoresLaterales = {};
    let controladorPantallaActual = {};

    const cerrarDrawer = () => { drawer.hidden = true; backdrop.hidden = true; };
    const abrirDrawer = () => {
      if (global.ATMState.datos.pantallaActual !== 'bienvenida') return;
      const escapar = global.ATMData.escapeHtml;
      listaTarjetas.innerHTML = global.ATMData.obtenerTarjetas().map((t) => `
        <button type="button" class="demo-bank-card card-tone-${t.color.replace(' ', '-')} ${t.id === global.ATMState.datos.tarjetaSeleccionadaId ? 'is-selected' : ''}" draggable="true" data-card-id="${escapar(t.id)}" aria-label="Seleccionar ${escapar(t.emisor)}, ${escapar(t.tipoCuenta)}">
          <span class="demo-card-bank">${escapar(t.banco)}<small>DÉBITO</small></span><span class="demo-card-chip"></span><span class="demo-card-number">${escapar(t.numero)}</span><span class="demo-card-holder">${escapar(t.titular)}</span><span class="demo-card-bottom"><span>${escapar(t.tipoCuenta)}</span><strong>${escapar(t.ultimos4)}</strong></span>
        </button>`).join('');
      listaTarjetas.querySelectorAll('[data-card-id]').forEach((card) => {
        card.addEventListener('click', () => {
          global.ATMState.datos.tarjetaSeleccionadaId = card.dataset.cardId;
          const elegida = global.ATMData.obtenerTarjeta(card.dataset.cardId);
          const preview = document.getElementById('tarjeta-preview');
          if (preview) {
            preview.className = 'debit-card-preview card-tone-' + elegida.color.replace(' ', '-');
            preview.querySelector('.debit-card-top span').textContent = elegida.banco;
            preview.querySelector('#preview-num').textContent = elegida.numero;
            preview.querySelector('#preview-holder').textContent = elegida.titular;
            preview.querySelector('#preview-type').textContent = elegida.tipoCuenta;
            const detail = document.getElementById('welcome-card-detail');
            if (detail) detail.textContent = elegida.emisor + ' · ' + elegida.tipoCuenta;
          }
          abrirDrawer();
        });
        card.addEventListener('dragstart', (e) => { e.dataTransfer.setData('text/plain', card.dataset.cardId); e.dataTransfer.effectAllowed = 'copy'; });
      });
      drawer.hidden = false; backdrop.hidden = false;
    };
    selectorTarjetas.addEventListener('click', abrirDrawer);
    document.getElementById('btn-cerrar-tarjetas').addEventListener('click', cerrarDrawer);
    backdrop.addEventListener('click', cerrarDrawer);
    backdrop.addEventListener('dragover', (e) => {
      const area = document.querySelector('.card-insert-visual');
      if (!area) return;
      const r = area.getBoundingClientRect();
      if (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) { e.preventDefault(); area.classList.add('is-drop-ready'); }
    });
    backdrop.addEventListener('drop', (e) => {
      const area = document.querySelector('.card-insert-visual');
      if (!area) return;
      const r = area.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) return;
      e.preventDefault();
      const id = e.dataTransfer.getData('text/plain');
      if (!global.ATMData.obtenerTarjetas().some(t => t.id === id)) return;
      global.ATMState.datos.tarjetaSeleccionadaId = id;
      cerrarDrawer();
      app.irA('bienvenida');
    });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !drawer.hidden) cerrarDrawer(); });

    const actualizarReloj = () => {
      if (!relojEl) return;
      relojEl.textContent = new Date().toLocaleTimeString('es-PY', {
        hour: '2-digit',
        minute: '2-digit'
      });
    };

    actualizarReloj();
    global.setInterval(actualizarReloj, 15000);

    botonesLaterales.forEach((btn) => {
      btn.addEventListener('click', () => {
        const lado = btn.dataset.side;
        const accion = manejadoresLaterales[lado];
        if (typeof accion === 'function') {
          accion();
        }
      });
    });

    document.addEventListener('keydown', (e) => {
      const tag = e.target && e.target.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
        if (e.key !== 'Escape') return;
      }
      if (controladorPantallaActual && typeof controladorPantallaActual.onKeyDown === 'function') {
        controladorPantallaActual.onKeyDown(e);
      }
    });

    const app = {
      establecerTitulo(texto) {
        tituloEl.textContent = texto || '';
      },

      formatearGuaranies(monto) {
        const valor = Math.max(0, Math.round(Number(monto) || 0));
        return 'Gs. ' + formatoGs.format(valor);
      },

      configurarBotonesLaterales(mapa) {
        manejadoresLaterales = mapa || {};
        botonesLaterales.forEach((btn) => {
          const lado = btn.dataset.side;
          const activo = typeof manejadoresLaterales[lado] === 'function';
          btn.disabled = !activo;
        });
      },

      actualizarIndicadoresHardware({ tarjeta, efectivo }) {
        slotTarjeta.classList.remove('is-active', 'is-warning');
        slotEfectivo.classList.remove('is-active', 'is-warning');

        if (tarjeta === 'active') slotTarjeta.classList.add('is-active');
        if (tarjeta === 'warning') slotTarjeta.classList.add('is-warning');

        if (efectivo === 'active') slotEfectivo.classList.add('is-active');
        if (efectivo === 'warning') slotEfectivo.classList.add('is-warning');
      },

      crearTecladoNumerico({ onDigit, onBackspace, onClear }) {
        const grid = document.createElement('div');
        grid.className = 'keypad-grid';
        grid.setAttribute('role', 'group');
        grid.setAttribute('aria-label', 'Teclado numérico');

        const teclas = [
          { label: '1', tipo: 'digit', valor: '1' },
          { label: '2', tipo: 'digit', valor: '2' },
          { label: '3', tipo: 'digit', valor: '3' },
          { label: '4', tipo: 'digit', valor: '4' },
          { label: '5', tipo: 'digit', valor: '5' },
          { label: '6', tipo: 'digit', valor: '6' },
          { label: '7', tipo: 'digit', valor: '7' },
          { label: '8', tipo: 'digit', valor: '8' },
          { label: '9', tipo: 'digit', valor: '9' },
          { label: 'Limpiar', tipo: 'clear' },
          { label: '0', tipo: 'digit', valor: '0' },
          { label: '⌫', tipo: 'backspace', ariaLabel: 'Borrar último dígito' }
        ];

        teclas.forEach((tecla) => {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'keypad-key';
          btn.textContent = tecla.label;
          if (tecla.ariaLabel) btn.setAttribute('aria-label', tecla.ariaLabel);
          if (tecla.tipo === 'clear') btn.classList.add('keypad-key--clear');

          btn.addEventListener('click', () => {
            if (tecla.tipo === 'digit' && onDigit) onDigit(tecla.valor);
            if (tecla.tipo === 'backspace' && onBackspace) onBackspace();
            if (tecla.tipo === 'clear' && onClear) onClear();
          });

          grid.appendChild(btn);
        });

        return grid;
      },

      cancelarYVolverInicio() {
        global.ATMState.reiniciarSesion();
        this.irA('bienvenida');
      },

      irA(nombrePantalla, opciones) {
        const pantalla = global.ATMScreens && global.ATMScreens[nombrePantalla];
        if (!pantalla) {
          return;
        }

        if (nombrePantalla === 'finalizada') {
          global.ATMState.limpiarPin();
          global.ATMState.datos.pinOperacion = null;
        }

        global.ATMState.limpiarTemporizadores();
        global.ATMState.datos.pantallaActual = nombrePantalla;
        const enInicio = nombrePantalla === 'bienvenida';
        selectorTarjetas.hidden = !enInicio;
        if (!enInicio) cerrarDrawer();
        const tarjeta = global.ATMData.obtenerTarjeta(global.ATMState.datos.tarjetaSesionId || global.ATMState.datos.tarjetaSeleccionadaId);

        this.establecerTitulo(pantalla.titulo || '');
        this.configurarBotonesLaterales({});

        // Reinicia la animación de entrada sin duplicar nodos
        contenedor.style.animation = 'none';
        void contenedor.offsetWidth;
        contenedor.style.animation = '';

        controladorPantallaActual = pantalla.render(contenedor, this, opciones) || {};
      }
    };

    global.ATMApp = app;
    app.irA('bienvenida');
  });
})(window);
