// Buscador de singles de Haru TCG.
// Descarga la lista de cartas de un juego (publicada cada hora en GitHub Pages) y filtra en el navegador.
// La parte de lógica (sin DOM) se exporta para poder probarla con Node.

export const CAMPOS = ['id', 'handle', 'titulo', 'imagen', 'precio', 'disponible', 'expansion', 'rareza', 'tipo', 'arquetipo', 'goat', 'alta', 'vendidos', 'variante'];
export const PREFIJO_IMAGEN = 'https://cdn.shopify.com/s/files/1/0797/1219/0699/files/';
export const ORDENES = [
  ['vendidos', 'Más vendidos'],
  ['precio-asc', 'Precio: menor a mayor'],
  ['precio-desc', 'Precio: mayor a menor'],
  ['nombre', 'Nombre A-Z'],
  ['nuevos', 'Más nuevos'],
];
const ORDEN_TIPOS_YGO = ['Monstruo', 'Mágica', 'Trampa', 'Fusión', 'Sincro', 'Xyz', 'Link', 'Péndulo', 'Skill', 'Token'];
// Mismo ícono que los botones de agregar del tema (carrito con un más).
const ICONO_AGREGAR = '<svg aria-hidden="true" focusable="false" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="none" width="22" height="22"><path stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M16.608 9.421V6.906H3.392v8.016c0 .567.224 1.112.624 1.513.4.402.941.627 1.506.627H8.63M8.818 3h2.333c.618 0 1.212.247 1.649.686a2.35 2.35 0 0 1 .683 1.658v1.562H6.486V5.344c0-.622.246-1.218.683-1.658A2.33 2.33 0 0 1 8.82 3"/><path stroke="currentColor" stroke-linecap="round" stroke-width="1.5" d="M14.608 12.563v5m2.5-2.5h-5"/></svg>';
const FILTROS = ['stock', 'exp', 'rar', 'tipo', 'arq', 'goat', 'precio', 'q'];
const LISTAS = ['exp', 'rar', 'tipo', 'arq'];
const PARAMS = ['juego', 'q', 'exp', 'rar', 'tipo', 'arq', 'goat', 'pmin', 'pmax', 'orden', 'stock'];

export function normalizar(texto) {
  return String(texto ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

// Arma las cartas a partir del archivo por columnas del índice.
export function prepararJuego(archivo) {
  const cols = { ...archivo.columnas };
  for (const campo of archivo.delta || []) {
    let acc = 0;
    cols[campo] = cols[campo].map((d) => (acc += d));
  }
  const t = archivo.tablas;
  const cartas = new Array(archivo.total);
  for (let i = 0; i < archivo.total; i++) {
    const titulo = cols.titulo[i];
    const c = {
      id: cols.id[i], h: cols.handle[i], t: titulo, img: cols.imagen[i], p: cols.precio[i],
      d: cols.disponible[i] === 1, e: cols.expansion[i], r: cols.rareza[i], ti: cols.tipo[i],
      a: cols.arquetipo[i], g: cols.goat[i] === 1, f: cols.alta[i], mv: cols.vendidos[i], v: cols.variante[i],
    };
    c.tn = normalizar(titulo);
    // Texto de búsqueda: título, link y el código sin guiones (ledu-en028 → leduen028).
    c.s = `${c.tn} ${c.h} ${c.tn.replace(/[-\s]/g, '')}`;
    cartas[i] = c;
  }
  return { id: archivo.juego, nombre: archivo.nombre, generado: archivo.generado, tablas: t, cartas };
}

export function estadoInicial(juego, expansion = '', tipos = []) {
  return { juego, q: '', exp: expansion ? [expansion] : [], rar: [], tipo: [...tipos], arq: [], goat: false, pmin: null, pmax: null, orden: 'vendidos', stock: true };
}

export function estadoDesdeURL(params, porDefecto) {
  const tiene = PARAMS.some((p) => params.has(p));
  if (!tiene) return porDefecto;
  const num = (v) => (v === null || v === '' || isNaN(Number(v)) ? null : Number(v));
  const orden = params.get('orden');
  return {
    juego: params.get('juego') || porDefecto.juego,
    q: params.get('q') || '',
    exp: params.getAll('exp'),
    rar: params.getAll('rar'),
    tipo: params.getAll('tipo'),
    arq: params.getAll('arq'),
    goat: params.get('goat') === '1',
    pmin: num(params.get('pmin')),
    pmax: num(params.get('pmax')),
    orden: ORDENES.some(([o]) => o === orden) ? orden : 'vendidos',
    stock: params.get('stock') !== '0',
  };
}

// Devuelve los parámetros del estado, sobre los que ya tenía la dirección (sin pisar los ajenos).
export function estadoAURL(estado, base = new URLSearchParams()) {
  const p = new URLSearchParams(base);
  for (const k of PARAMS) p.delete(k);
  p.set('juego', estado.juego);
  if (estado.q) p.set('q', estado.q);
  for (const k of LISTAS) for (const v of estado[k]) p.append(k, v);
  if (estado.goat) p.set('goat', '1');
  if (estado.pmin != null) p.set('pmin', String(estado.pmin));
  if (estado.pmax != null) p.set('pmax', String(estado.pmax));
  if (estado.orden !== 'vendidos') p.set('orden', estado.orden);
  if (!estado.stock) p.set('stock', '0');
  return p;
}

const TABLA_DE = { exp: 'expansion', rar: 'rareza', tipo: 'tipo', arq: 'arquetipo' };
const CAMPO_DE = { exp: 'e', rar: 'r', tipo: 'ti', arq: 'a' };

// Filtra, cuenta las opciones de cada filtro (con los demás filtros aplicados) y ordena.
export function filtrar(juego, estado) {
  const sets = {};
  for (const k of LISTAS) {
    const tabla = juego.tablas[TABLA_DE[k]] || [];
    sets[k] = estado[k].length ? new Set(estado[k].map((v) => tabla.indexOf(v)).filter((i) => i >= 0)) : null;
    // Un valor que no existe en este juego no debe dejar todo vacío por error.
    if (sets[k] && sets[k].size === 0) sets[k] = new Set([-2]);
  }
  const tokens = normalizar(estado.q).split(/\s+/).filter(Boolean);
  const conteos = {
    exp: new Map(), rar: new Map(), tipo: new Map(), arq: new Map(), goat: 0, stock: 0,
  };
  const sumar = (m, i) => { if (i >= 0) m.set(i, (m.get(i) || 0) + 1); };
  const sumarFaceta = (k, c) => {
    if (k === 'goat') { if (c.g) conteos.goat++; }
    else if (k === 'stock') { if (c.d) conteos.stock++; }
    else if (CAMPO_DE[k]) sumar(conteos[k], c[CAMPO_DE[k]]);
  };
  const resultados = [];
  for (const c of juego.cartas) {
    let falla = null, fallas = 0;
    const no = (k) => { fallas++; falla = k; };
    if (estado.stock && !c.d) no('stock');
    if (sets.exp && !sets.exp.has(c.e)) no('exp');
    if (sets.rar && !sets.rar.has(c.r)) no('rar');
    if (sets.tipo && !sets.tipo.has(c.ti)) no('tipo');
    if (fallas > 1) continue;
    if (sets.arq && !sets.arq.has(c.a)) no('arq');
    if (estado.goat && !c.g) no('goat');
    if ((estado.pmin != null && c.p < estado.pmin) || (estado.pmax != null && c.p > estado.pmax)) no('precio');
    if (fallas > 1) continue;
    if (tokens.length && !tokens.every((tk) => c.s.includes(tk))) no('q');
    if (fallas === 0) {
      resultados.push(c);
      for (const k of FILTROS) sumarFaceta(k, c);
    } else if (fallas === 1) {
      sumarFaceta(falla, c);
    }
  }
  ordenar(resultados, estado.orden);
  return { resultados, conteos };
}

export function ordenar(lista, orden) {
  const porOrden = {
    vendidos: (a, b) => a.mv - b.mv,
    'precio-asc': (a, b) => a.p - b.p || a.mv - b.mv,
    'precio-desc': (a, b) => b.p - a.p || a.mv - b.mv,
    nombre: (a, b) => (a.tn < b.tn ? -1 : a.tn > b.tn ? 1 : 0),
    nuevos: (a, b) => b.f - a.f || b.id - a.id,
  }[orden] || ((a, b) => a.mv - b.mv);
  // Las agotadas siempre al final, con cualquier orden.
  return lista.sort((a, b) => (b.d - a.d) || porOrden(a, b));
}

export function formatearPrecio(valor, formato = '${{amount_with_comma_separator}}') {
  const partes = (decimales, miles, sep) => {
    const [ent, dec] = Number(valor).toFixed(decimales).split('.');
    const conMiles = ent.replace(/\B(?=(\d{3})+(?!\d))/g, miles);
    return dec ? `${conMiles}${sep}${dec}` : conMiles;
  };
  const reemplazos = {
    amount: () => partes(2, ',', '.'),
    amount_no_decimals: () => partes(0, ',', '.'),
    amount_with_comma_separator: () => partes(2, '.', ','),
    amount_no_decimals_with_comma_separator: () => partes(0, '.', ','),
    amount_with_apostrophe_separator: () => partes(2, "'", '.'),
    amount_with_period_and_space_separator: () => partes(2, ' ', '.'),
  };
  return formato.replace(/\{\{\s*(\w+)\s*\}\}/, (_, k) => (reemplazos[k] || reemplazos.amount)());
}

export function contarActivos(estado) {
  return LISTAS.reduce((n, k) => n + estado[k].length, 0) + (estado.goat ? 1 : 0) + (estado.pmin != null || estado.pmax != null ? 1 : 0) + (estado.q ? 1 : 0);
}

// ---------------------------------------------------------------------------------------------
// Interfaz

const esc = (s) => String(s).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
const JUEGOS_POR_DEFECTO = [
  ['yugioh', 'Yu-Gi-Oh!'], ['onepiece', 'One Piece'], ['dragonball', 'Dragon Ball FW'], ['riftbound', 'Riftbound'], ['lorcana', 'Lorcana'],
];
const CLAVE_VOLVER = 'haru-buscador:volver';
const HORAS_VIEJO = 3;

if (typeof HTMLElement !== 'undefined' && !customElements.get('haru-buscador')) {
  class HaruBuscador extends HTMLElement {
    #juegos = new Map();
    #juego = null;
    #estado = null;
    #resultados = [];
    #mostradas = 0;
    #conteos = null;
    #observador = null;
    #verTodas = { exp: false, rar: false };
    #acIndice = -1;
    #temporizadores = {};
    #prefijo = PREFIJO_IMAGEN;
    #listaJuegos = JUEGOS_POR_DEFECTO;

    connectedCallback() {
      if (this.dataset.listo) return;
      this.dataset.listo = '1';
      this.indice = (this.dataset.indice || '').replace(/\/?$/, '/');
      this.porTanda = Number(this.dataset.porTanda) || 24;
      this.moneda = this.dataset.moneda || '${{amount_with_comma_separator}}';
      this.raiz = this.dataset.raiz || '/';
      const inicial = estadoInicial(this.dataset.juego || 'yugioh', this.dataset.expansion || '', (this.dataset.tipo || '').split('|').filter(Boolean));
      this.#estado = estadoDesdeURL(new URLSearchParams(location.search), inicial);
      this.#armar();
      this.#cargarResumen();
      this.#cambiarJuego(this.#estado.juego, { conservar: true });
    }

    disconnectedCallback() {
      this.#observador?.disconnect();
      this.#medios?.removeEventListener('change', this.#ubicarFiltros);
    }

    // ---------- estructura fija ----------
    #armar() {
      this.querySelector('[data-ref="cargando"]')?.remove();
      const uid = `hb${Math.random().toString(36).slice(2, 8)}`;
      const plantilla = document.createElement('div');
      plantilla.innerHTML = `
        <div class="hb-juegos" role="group" aria-label="Juego" data-ref="juegos"></div>
        <div class="hb-buscar">
          <label class="hb-sr" for="${uid}-q">Buscar por nombre o código</label>
          <span class="hb-buscar__lupa" aria-hidden="true"></span>
          <input id="${uid}-q" type="search" autocomplete="off" enterkeyhint="search" placeholder="Buscar por nombre o código (ej. LEDU-EN028)" data-ref="q">
          <button type="button" class="hb-buscar__borrar" data-accion="borrar-q" aria-label="Borrar búsqueda" hidden>×</button>
        </div>
        <div class="hb-cuerpo">
          <aside class="hb-lateral" aria-labelledby="${uid}-lat" data-ref="lateral"><h2 id="${uid}-lat">Filtros</h2></aside>
          <div class="hb-principal">
            <div class="hb-barra">
              <button type="button" class="hb-btn-filtrar" data-accion="abrir-panel" aria-haspopup="dialog">Filtrar<span data-ref="nfiltros" hidden></span></button>
              <div class="hb-orden">
                <label class="hb-sr" for="${uid}-orden">Ordenar</label>
                <select id="${uid}-orden" data-ref="orden">${ORDENES.map(([v, t]) => `<option value="${v}">${t}</option>`).join('')}</select>
              </div>
            </div>
            <div class="hb-chips" data-ref="chips"></div>
            <p class="hb-total" data-ref="total" aria-live="polite"></p>
            <div data-ref="aviso"></div>
            <ul class="hb-grilla" data-ref="grilla"></ul>
            <div class="hb-centinela" data-ref="centinela"></div>
            <button type="button" class="hb-mas" data-accion="mas" hidden>Ver más cartas</button>
          </div>
        </div>
        <dialog class="hb-panel" aria-labelledby="${uid}-pt" data-ref="panel">
          <div class="hb-panel__agarre" aria-hidden="true"></div>
          <div class="hb-panel__cab"><h2 id="${uid}-pt">Filtros</h2><button type="button" class="hb-panel__cerrar" data-accion="cerrar-panel" aria-label="Cerrar filtros">×</button></div>
          <div class="hb-panel__cuerpo" data-ref="panelCuerpo"></div>
          <div class="hb-panel__pie">
            <button type="button" class="hb-panel__limpiar" data-accion="limpiar">Limpiar</button>
            <button type="button" class="hb-panel__ver" data-accion="cerrar-panel" data-ref="ver">Ver cartas</button>
          </div>
        </dialog>`;
      this.append(...plantilla.childNodes);
      this.refs = {};
      this.querySelectorAll('[data-ref]').forEach((el) => { this.refs[el.dataset.ref] = el; });
      this.filtros = document.createElement('div');
      this.filtros.className = 'hb-filtros';

      this.#medios = matchMedia('(min-width: 990px)');
      this.#medios.addEventListener('change', this.#ubicarFiltros);
      this.#ubicarFiltros();

      this.addEventListener('click', this.#alClick);
      this.addEventListener('input', this.#alEscribir);
      this.addEventListener('change', this.#alCambiar);
      this.addEventListener('keydown', this.#alTecla);
      this.refs.panel.addEventListener('click', (e) => { if (e.target === this.refs.panel) this.refs.panel.close(); });
      this.refs.q.value = this.#estado.q;
      this.refs.orden.value = this.#estado.orden;
      this.#pintarJuegos();

      if ('IntersectionObserver' in window) {
        this.#observador = new IntersectionObserver((entradas) => {
          if (entradas.some((e) => e.isIntersecting)) this.#mostrarMas();
        }, { rootMargin: '800px 0px' });
        this.#observador.observe(this.refs.centinela);
      }
      addEventListener('pagehide', () => this.#guardarPosicion());
    }

    #medios = null;
    #ubicarFiltros = () => {
      const destino = this.#medios.matches ? this.refs.lateral : this.refs.panelCuerpo;
      if (this.filtros.parentElement !== destino) destino.append(this.filtros);
      if (this.#medios.matches && this.refs.panel.open) this.refs.panel.close();
    };

    #pintarJuegos() {
      this.refs.juegos.innerHTML = this.#listaJuegos
        .map(([id, nombre]) => `<button type="button" class="hb-juego" data-juego="${id}" aria-pressed="${id === this.#estado.juego}">${esc(nombre)}</button>`)
        .join('');
    }

    async #cargarResumen() {
      try {
        const r = await fetch(`${this.indice}resumen.json`);
        if (!r.ok) return;
        const resumen = await r.json();
        if (resumen.prefijoImagen) this.#prefijo = resumen.prefijoImagen;
        if (Array.isArray(resumen.juegos) && resumen.juegos.length) {
          this.#listaJuegos = resumen.juegos.filter((g) => g.cartas > 0).map((g) => [g.id, g.nombre]);
          this.#pintarJuegos();
        }
        const horas = (Date.now() - Date.parse(resumen.generado)) / 36e5;
        if (horas > HORAS_VIEJO) console.warn(`[haru-buscador] La lista de cartas tiene ${horas.toFixed(1)} horas. Revisar la tarea de GitHub.`);
      } catch { /* el resumen es opcional */ }
    }

    async #obtenerJuego(id) {
      if (this.#juegos.has(id)) return this.#juegos.get(id);
      const promesa = fetch(`${this.indice}${id}.json`).then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json();
      }).then(prepararJuego);
      this.#juegos.set(id, promesa);
      promesa.catch(() => this.#juegos.delete(id));
      return promesa;
    }

    async #cambiarJuego(id, { conservar = false } = {}) {
      if (!conservar) {
        const e = this.#estado;
        this.#estado = { ...e, juego: id, exp: [], rar: [], tipo: [], arq: [], goat: false };
        this.#verTodas = { exp: false, rar: false };
      }
      this.refs.juegos.querySelectorAll('[data-juego]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.juego === id)));
      this.refs.total.textContent = 'Cargando cartas…';
      this.refs.aviso.innerHTML = '';
      this.refs.grilla.setAttribute('aria-busy', 'true');
      try {
        const juego = await this.#obtenerJuego(id);
        if (this.#estado.juego !== id) return;
        this.#juego = juego;
        this.#pintarFiltrosFijos();
        this.#actualizar({ restaurar: conservar });
      } catch (error) {
        console.error('[haru-buscador]', error);
        this.refs.total.textContent = '';
        this.refs.grilla.innerHTML = '';
        this.refs.aviso.innerHTML = `<p class="hb__aviso">No pudimos cargar el buscador en este momento. <a href="${esc(this.dataset.respaldo || '/search')}">Ver las cartas igual</a> o probá de nuevo en un rato.</p>`;
      } finally {
        this.refs.grilla.removeAttribute('aria-busy');
      }
    }

    // ---------- filtros: partes que no cambian con cada clic ----------
    #pintarFiltrosFijos() {
      const ygo = this.#juego.id === 'yugioh';
      const e = this.#estado;
      this.filtros.innerHTML = `
        <div class="hb-sec">
          <button type="button" class="hb-switch" role="switch" aria-checked="${e.stock}" data-accion="stock">
            <span><b>Solo con stock</b><small data-ref="nstock"></small></span><span class="hb-switch__sw" aria-hidden="true"></span>
          </button>
        </div>
        <div class="hb-sec" data-sec="exp" role="group" aria-labelledby="hbf-exp">
          <h3 class="hb-sec__h" id="hbf-exp">Expansión <small data-ref="sel-exp" hidden></small></h3>
          <input class="hb-mini" type="search" placeholder="Buscar expansión…" aria-label="Buscar expansión" data-ref="buscarExp" autocomplete="off">
          <ul class="hb-lista" data-ref="listaExp"></ul>
          <button type="button" class="hb-ver-mas" data-accion="ver-todas-exp" data-ref="verTodasExp" hidden></button>
        </div>
        <div class="hb-sec" data-sec="rar" role="group" aria-labelledby="hbf-rar">
          <h3 class="hb-sec__h" id="hbf-rar">Rareza <small data-ref="sel-rar" hidden></small></h3>
          ${ygo ? `
          <input class="hb-mini" type="search" placeholder="Buscar rareza…" aria-label="Buscar rareza" data-ref="buscarRar" autocomplete="off">
          <ul class="hb-lista" data-ref="listaRar"></ul>
          <button type="button" class="hb-ver-mas" data-accion="ver-todas-rar" data-ref="verTodasRar" hidden></button>`
          : '<div class="hb-pills" data-ref="pillsRar"></div>'}
        </div>
        <div class="hb-sec" data-sec="tipo" role="group" aria-labelledby="hbf-tipo">
          <h3 class="hb-sec__h" id="hbf-tipo">Tipo de carta <small data-ref="sel-tipo" hidden></small></h3>
          <div class="hb-pills" data-ref="pillsTipo"></div>
        </div>
        ${ygo ? `
        <div class="hb-sec" data-sec="arq" role="group" aria-labelledby="hbf-arq">
          <h3 class="hb-sec__h" id="hbf-arq">Arquetipo <small data-ref="sel-arq" hidden></small></h3>
          <div class="hb-ac__chips" data-ref="chipsArq"></div>
          <div class="hb-ac">
            <input class="hb-mini" type="text" role="combobox" aria-expanded="false" aria-controls="hbf-arq-lista" aria-autocomplete="list"
              placeholder="Escribí un arquetipo (ej. Cyber)" aria-label="Buscar arquetipo" data-ref="buscarArq" autocomplete="off">
            <ul class="hb-ac__lista" id="hbf-arq-lista" role="listbox" aria-label="Arquetipos" data-ref="listaArq" hidden></ul>
          </div>
        </div>
        <div class="hb-sec" data-sec="goat">
          <button type="button" class="hb-switch" role="switch" aria-checked="${e.goat}" data-accion="goat">
            <span><b>Formato GOAT</b><small data-ref="ngoat"></small></span><span class="hb-switch__sw" aria-hidden="true"></span>
          </button>
        </div>` : ''}
        <div class="hb-sec" data-sec="precio" role="group" aria-labelledby="hbf-precio">
          <h3 class="hb-sec__h" id="hbf-precio">Precio</h3>
          <div class="hb-precio">
            <label>Desde<input type="number" inputmode="numeric" min="0" step="1" data-ref="pmin" value="${e.pmin ?? ''}" placeholder="$ mín."></label>
            <label>Hasta<input type="number" inputmode="numeric" min="0" step="1" data-ref="pmax" value="${e.pmax ?? ''}" placeholder="$ máx."></label>
          </div>
        </div>`;
      this.filtros.querySelectorAll('[data-ref]').forEach((el) => { this.refs[el.dataset.ref] = el; });
      // Filtros que la tienda eligió ocultar desde el editor del tema.
      const ocultar = new Set((this.dataset.ocultar || '').split(',').filter(Boolean));
      this.filtros.querySelectorAll('[data-sec]').forEach((el) => { el.hidden = ocultar.has(el.dataset.sec); });
      if (ygo) delete this.refs.pillsRar;
      else { delete this.refs.buscarRar; delete this.refs.listaRar; delete this.refs.verTodasRar; }
      if (!ygo) { delete this.refs.chipsArq; delete this.refs.buscarArq; delete this.refs.listaArq; delete this.refs.ngoat; }
    }

    // ---------- ciclo principal ----------
    #actualizar({ restaurar = false, volverArriba = false } = {}) {
      if (!this.#juego) return;
      const t0 = performance.now();
      const { resultados, conteos } = filtrar(this.#juego, this.#estado);
      this.#resultados = resultados;
      this.#conteos = conteos;
      this.#pintarFiltros();
      this.#pintarChips();
      const n = resultados.length;
      this.refs.total.innerHTML = `<b>${n.toLocaleString('es-AR')}</b> ${n === 1 ? 'carta' : 'cartas'}`;
      this.refs.ver.textContent = `Ver ${n.toLocaleString('es-AR')} ${n === 1 ? 'carta' : 'cartas'}`;
      const activos = contarActivos(this.#estado);
      this.refs.nfiltros.hidden = !activos;
      this.refs.nfiltros.textContent = String(activos);
      this.#guardarURL();

      let cuantas = this.porTanda;
      let scroll = null;
      if (restaurar) {
        try {
          const v = JSON.parse(sessionStorage.getItem(CLAVE_VOLVER) || 'null');
          if (v && v.url === location.href) { cuantas = Math.max(cuantas, v.mostradas); scroll = v.scroll; }
        } catch { /* sin sessionStorage */ }
      }
      this.#mostradas = 0;
      this.refs.grilla.innerHTML = '';
      if (!n) {
        this.refs.grilla.innerHTML = `<li class="hb-vacio"><p>No encontramos cartas con estos filtros.</p><button type="button" data-accion="limpiar">Limpiar filtros</button></li>`;
        this.refs.grilla.firstElementChild.style.gridColumn = '1 / -1';
      }
      this.#mostrarMas(cuantas);
      if (scroll != null) requestAnimationFrame(() => scrollTo(0, scroll));
      else if (volverArriba) {
        const arriba = this.refs.juegos.getBoundingClientRect().top + scrollY - 12;
        if (scrollY > arriba) scrollTo(0, arriba);
      }
      const ms = performance.now() - t0;
      if (ms > 500) console.warn(`[haru-buscador] Actualizar tardó ${ms.toFixed(0)} ms`);
    }

    #mostrarMas(cuantas = this.porTanda) {
      const desde = this.#mostradas;
      const hasta = Math.min(this.#resultados.length, desde + cuantas);
      if (hasta <= desde) { this.querySelector('[data-accion="mas"]').hidden = true; return; }
      let html = '';
      for (let i = desde; i < hasta; i++) html += this.#tarjeta(this.#resultados[i]);
      this.refs.grilla.insertAdjacentHTML('beforeend', html);
      this.#mostradas = hasta;
      this.querySelector('[data-accion="mas"]').hidden = this.#observador ? true : hasta >= this.#resultados.length;
    }

    #imagen(c, ancho) {
      if (!c.img) return '';
      const url = /^https?:/.test(c.img) ? c.img : this.#prefijo + c.img;
      return `${url}${url.includes('?') ? '&' : '?'}width=${ancho}`;
    }

    #tarjeta(c) {
      const t = this.#juego.tablas;
      const rareza = c.r >= 0 ? t.rareza[c.r] : '';
      const titulo = esc(c.t);
      const img = c.img
        ? `<img src="${this.#imagen(c, 360)}" srcset="${this.#imagen(c, 200)} 200w, ${this.#imagen(c, 360)} 360w, ${this.#imagen(c, 540)} 540w" sizes="(min-width: 990px) 240px, 50vw" alt="" loading="lazy" decoding="async" width="421" height="614">`
        : '';
      return `<li class="hb-carta${c.d ? '' : ' hb-carta--agotada'}" data-id="${c.id}">
        <div class="hb-carta__img">${img}${c.d
          ? `<button type="button" class="hb-carta__agregar" data-accion="agregar" data-variante="${c.v}" aria-label="Agregar ${titulo} al carrito">${ICONO_AGREGAR}</button>`
          : '<span class="hb-carta__agotado">Agotado</span>'}</div>
        <h3 class="hb-carta__titulo"><a class="hb-carta__link" href="${this.raiz}products/${encodeURIComponent(c.h)}">${titulo}</a></h3>
        ${rareza ? `<span class="hb-carta__rareza">${esc(rareza)}</span>` : ''}
        <span class="hb-carta__precio">${formatearPrecio(c.p, this.moneda)}</span>
      </li>`;
    }

    // ---------- filtros: partes que cambian ----------
    #pintarFiltros() {
      const e = this.#estado;
      const k = this.#conteos;
      const t = this.#juego.tablas;
      const nf = (n) => n.toLocaleString('es-AR');
      if (this.refs.nstock) this.refs.nstock.textContent = `${nf(k.stock)} con stock`;
      this.filtros.querySelector('[data-accion="stock"]')?.setAttribute('aria-checked', String(e.stock));
      const goat = this.filtros.querySelector('[data-accion="goat"]');
      if (goat) { goat.setAttribute('aria-checked', String(e.goat)); this.refs.ngoat.textContent = `${nf(k.goat)} cartas del formato`; }
      for (const clave of LISTAS) {
        const sel = this.refs[`sel-${clave}`];
        if (sel) { sel.hidden = !e[clave].length; sel.textContent = `${e[clave].length} ${e[clave].length === 1 ? 'elegida' : 'elegidas'}`; }
      }

      // Listas con buscador: las elegidas arriba, después por cantidad.
      this.#pintarLista('exp', 'expansion', 'Exp', 'expansiones');
      if (this.refs.listaRar) this.#pintarLista('rar', 'rareza', 'Rar', 'rarezas');
      else this.refs.pillsRar.innerHTML = this.#pills('rar', t.rareza, k.rar, (a, b) => b.n - a.n || a.nombre.localeCompare(b.nombre));
      const ordenTipo = this.#juego.id === 'yugioh'
        ? (a, b) => ORDEN_TIPOS_YGO.indexOf(a.nombre) - ORDEN_TIPOS_YGO.indexOf(b.nombre)
        : (a, b) => b.n - a.n || a.nombre.localeCompare(b.nombre);
      this.refs.pillsTipo.innerHTML = this.#pills('tipo', t.tipo, k.tipo, ordenTipo);

      if (this.refs.chipsArq) {
        this.refs.chipsArq.innerHTML = e.arq.map((a) => `<button type="button" class="hb-chip" data-quitar="arq" data-valor="${esc(a)}" aria-label="Quitar arquetipo ${esc(a)}">${esc(a)}</button>`).join('');
        this.#pintarSugerencias();
      }
    }

    #pintarLista(clave, tabla, sufijo, plural) {
      const e = this.#estado;
      const mapa = this.#conteos[clave];
      const buscar = normalizar(this.refs[`buscar${sufijo}`]?.value || '');
      const items = this.#juego.tablas[tabla].map((nombre, i) => ({ nombre, n: mapa.get(i) || 0, on: e[clave].includes(nombre) }))
        .filter((x) => x.on || x.n > 0 || buscar)
        .filter((x) => !buscar || normalizar(x.nombre).includes(buscar))
        .sort((a, b) => (b.on - a.on) || (b.n - a.n) || a.nombre.localeCompare(b.nombre));
      const todas = this.#verTodas[clave];
      const limite = todas || buscar ? items.length : Math.max(8, e[clave].length);
      this.refs[`lista${sufijo}`].innerHTML = items.slice(0, limite).map((x) => this.#casilla(clave, x)).join('')
        || `<li class="hb-check hb-check--cero">No hay ${plural} con ese nombre</li>`;
      const boton = this.refs[`verTodas${sufijo}`];
      boton.hidden = Boolean(buscar) || (items.length - limite <= 0 && !todas);
      boton.textContent = todas ? 'Ver menos' : `Ver todas (${items.length})`;
    }

    #casilla(clave, x) {
      return `<li><label class="hb-check${x.n || x.on ? '' : ' hb-check--cero'}"><input type="checkbox" data-filtro="${clave}" value="${esc(x.nombre)}"${x.on ? ' checked' : ''}> ${esc(x.nombre)}<em>${x.n.toLocaleString('es-AR')}</em></label></li>`;
    }

    #pills(clave, tabla, mapa, orden) {
      const e = this.#estado;
      return tabla.map((nombre, i) => ({ nombre, n: mapa.get(i) || 0, on: e[clave].includes(nombre) }))
        .filter((x) => x.n > 0 || x.on)
        .sort(orden)
        .map((x) => `<button type="button" class="hb-pill" data-filtro="${clave}" data-valor="${esc(x.nombre)}" aria-pressed="${x.on}">${esc(x.nombre)}<em>${x.n.toLocaleString('es-AR')}</em></button>`)
        .join('');
    }

    #pintarSugerencias() {
      const input = this.refs.buscarArq;
      const lista = this.refs.listaArq;
      const texto = normalizar(input.value.trim());
      if (!texto) { lista.hidden = true; input.setAttribute('aria-expanded', 'false'); return; }
      const t = this.#juego.tablas.arquetipo;
      const opciones = t.map((nombre, i) => ({ nombre, n: this.#conteos.arq.get(i) || 0 }))
        .filter((x) => x.n > 0 && !this.#estado.arq.includes(x.nombre) && normalizar(x.nombre).includes(texto))
        .sort((a, b) => (normalizar(b.nombre).startsWith(texto) - normalizar(a.nombre).startsWith(texto)) || b.n - a.n)
        .slice(0, 8);
      this.#acIndice = Math.min(this.#acIndice, opciones.length - 1);
      lista.innerHTML = opciones.length
        ? opciones.map((x, i) => `<li class="hb-ac__op" role="option" id="hbf-arq-${i}" data-valor="${esc(x.nombre)}" aria-selected="${i === this.#acIndice}">${esc(x.nombre)}<em>${x.n.toLocaleString('es-AR')}</em></li>`).join('')
        : '<li class="hb-ac__op" role="option" aria-disabled="true">Sin coincidencias</li>';
      lista.hidden = false;
      input.setAttribute('aria-expanded', 'true');
      if (this.#acIndice >= 0) input.setAttribute('aria-activedescendant', `hbf-arq-${this.#acIndice}`);
      else input.removeAttribute('aria-activedescendant');
    }

    #pintarChips() {
      const e = this.#estado;
      const chip = (quitar, valor, texto) => `<button type="button" class="hb-chip" data-quitar="${quitar}" data-valor="${esc(valor)}" aria-label="Quitar filtro ${esc(texto)}">${esc(texto)}</button>`;
      const partes = [];
      if (e.stock) partes.push(chip('stock', '', 'Con stock'));
      if (e.q) partes.push(chip('q', '', `“${e.q}”`));
      for (const k of LISTAS) for (const v of e[k]) partes.push(chip(k, v, v));
      if (e.goat) partes.push(chip('goat', '', 'Formato GOAT'));
      if (e.pmin != null || e.pmax != null) {
        const desde = e.pmin != null ? formatearPrecio(e.pmin, this.moneda) : '';
        const hasta = e.pmax != null ? formatearPrecio(e.pmax, this.moneda) : '';
        partes.push(chip('precio', '', desde && hasta ? `${desde} a ${hasta}` : desde ? `Desde ${desde}` : `Hasta ${hasta}`));
      }
      if (contarActivos(e)) partes.push('<button type="button" class="hb-chip hb-chip--limpiar" data-accion="limpiar">Limpiar</button>');
      this.refs.chips.innerHTML = partes.join('');
    }

    // ---------- estado ----------
    #cambiar(cambios, opciones = {}) {
      // Conserva el foco del teclado en la misma opción después de volver a dibujar los filtros.
      const activo = document.activeElement;
      const foco = activo && this.filtros.contains(activo) && activo.dataset.filtro
        ? `[data-filtro="${activo.dataset.filtro}"][${activo.dataset.valor != null ? 'data-valor' : 'value'}="${CSS.escape(activo.dataset.valor ?? activo.value)}"]`
        : activo?.dataset.accion && this.filtros.contains(activo) ? `[data-accion="${activo.dataset.accion}"]` : null;
      this.#estado = { ...this.#estado, ...cambios };
      this.#actualizar({ volverArriba: true, ...opciones });
      if (foco) this.filtros.querySelector(foco)?.focus();
    }

    #alternar(clave, valor) {
      const lista = this.#estado[clave];
      this.#cambiar({ [clave]: lista.includes(valor) ? lista.filter((v) => v !== valor) : [...lista, valor] });
    }

    #limpiar() {
      const e = this.#estado;
      this.#estado = { ...estadoInicial(e.juego), orden: e.orden };
      this.refs.q.value = '';
      this.querySelector('[data-accion="borrar-q"]').hidden = true;
      if (this.refs.buscarExp) this.refs.buscarExp.value = '';
      if (this.refs.buscarRar) this.refs.buscarRar.value = '';
      if (this.refs.buscarArq) this.refs.buscarArq.value = '';
      if (this.refs.pmin) this.refs.pmin.value = '';
      if (this.refs.pmax) this.refs.pmax.value = '';
      this.#actualizar({ volverArriba: true });
    }

    #guardarURL() {
      const p = estadoAURL(this.#estado, new URLSearchParams(location.search));
      const url = `${location.pathname}?${p.toString()}${location.hash}`;
      if (url !== `${location.pathname}${location.search}${location.hash}`) history.replaceState(history.state, '', url);
    }

    #guardarPosicion() {
      try {
        sessionStorage.setItem(CLAVE_VOLVER, JSON.stringify({ url: location.href, mostradas: this.#mostradas, scroll: scrollY }));
      } catch { /* sin sessionStorage */ }
    }

    #esperar(clave, ms, fn) {
      clearTimeout(this.#temporizadores[clave]);
      this.#temporizadores[clave] = setTimeout(fn, ms);
    }

    // ---------- eventos ----------
    #alClick = (ev) => {
      const el = ev.target.closest('button, [data-valor], a');
      if (!el || !this.contains(el)) return;
      if (el.matches('.hb-carta__link')) { this.#guardarPosicion(); return; }
      if (el.dataset.juego) { if (el.dataset.juego !== this.#estado.juego) this.#cambiarJuego(el.dataset.juego); return; }
      if (el.dataset.quitar) {
        const k = el.dataset.quitar;
        if (k === 'stock') this.#cambiar({ stock: false });
        else if (k === 'goat') this.#cambiar({ goat: false });
        else if (k === 'q') { this.refs.q.value = ''; this.querySelector('[data-accion="borrar-q"]').hidden = true; this.#cambiar({ q: '' }); }
        else if (k === 'precio') { this.refs.pmin.value = ''; this.refs.pmax.value = ''; this.#cambiar({ pmin: null, pmax: null }); }
        else this.#alternar(k, el.dataset.valor);
        return;
      }
      if (el.classList.contains('hb-pill')) { this.#alternar(el.dataset.filtro, el.dataset.valor); return; }
      if (el.classList.contains('hb-ac__op') && el.dataset.valor) { this.#elegirArquetipo(el.dataset.valor); return; }
      switch (el.dataset.accion) {
        case 'abrir-panel': this.refs.panel.showModal(); break;
        case 'cerrar-panel': this.refs.panel.close(); break;
        case 'limpiar': this.#limpiar(); break;
        case 'stock': this.#cambiar({ stock: !this.#estado.stock }); break;
        case 'goat': this.#cambiar({ goat: !this.#estado.goat }); break;
        case 'ver-todas-exp': this.#verTodas.exp = !this.#verTodas.exp; this.#pintarFiltros(); break;
        case 'ver-todas-rar': this.#verTodas.rar = !this.#verTodas.rar; this.#pintarFiltros(); break;
        case 'borrar-q': this.refs.q.value = ''; el.hidden = true; this.#cambiar({ q: '' }); this.refs.q.focus(); break;
        case 'mas': this.#mostrarMas(); break;
        case 'agregar': this.#agregar(el); break;
      }
    };

    #alEscribir = (ev) => {
      const el = ev.target;
      if (el === this.refs.q) {
        this.querySelector('[data-accion="borrar-q"]').hidden = !el.value;
        this.#esperar('q', 180, () => this.#cambiar({ q: el.value.trim() }, { volverArriba: false }));
      } else if (el === this.refs.buscarExp || el === this.refs.buscarRar) {
        this.#pintarFiltros();
      } else if (el === this.refs.buscarArq) {
        this.#acIndice = -1;
        this.#pintarSugerencias();
      } else if (el === this.refs.pmin || el === this.refs.pmax) {
        this.#esperar('precio', 600, () => this.#aplicarPrecio());
      }
    };

    #alCambiar = (ev) => {
      const el = ev.target;
      if (el === this.refs.orden) this.#cambiar({ orden: el.value });
      else if (el.dataset.filtro && el.type === 'checkbox') this.#alternar(el.dataset.filtro, el.value);
      else if (el === this.refs.pmin || el === this.refs.pmax) { clearTimeout(this.#temporizadores.precio); this.#aplicarPrecio(); }
    };

    #alTecla = (ev) => {
      if (ev.target === this.refs.q && ev.key === 'Enter') { ev.preventDefault(); clearTimeout(this.#temporizadores.q); this.#cambiar({ q: this.refs.q.value.trim() }, { volverArriba: false }); this.refs.q.blur(); return; }
      if (ev.target !== this.refs.buscarArq) return;
      const ops = [...this.refs.listaArq.querySelectorAll('[data-valor]')];
      if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
        ev.preventDefault();
        if (!ops.length) return;
        this.#acIndice = ev.key === 'ArrowDown' ? (this.#acIndice + 1) % ops.length : (this.#acIndice - 1 + ops.length) % ops.length;
        this.#pintarSugerencias();
      } else if (ev.key === 'Enter') {
        ev.preventDefault();
        const op = ops[this.#acIndice] || ops[0];
        if (op) this.#elegirArquetipo(op.dataset.valor);
      } else if (ev.key === 'Escape') {
        this.refs.buscarArq.value = '';
        this.#pintarSugerencias();
      }
    };

    #elegirArquetipo(valor) {
      this.refs.buscarArq.value = '';
      this.#acIndice = -1;
      if (!this.#estado.arq.includes(valor)) this.#alternar('arq', valor);
      this.refs.buscarArq.focus();
    }

    #aplicarPrecio() {
      const leer = (input) => (input.value === '' ? null : Math.max(0, Number(input.value)));
      let pmin = leer(this.refs.pmin);
      let pmax = leer(this.refs.pmax);
      if (pmin != null && pmax != null && pmin > pmax) [pmin, pmax] = [pmax, pmin];
      if (pmin === this.#estado.pmin && pmax === this.#estado.pmax) return;
      this.#cambiar({ pmin, pmax }, { volverArriba: false });
    }

    // ---------- carrito ----------
    // Mismo efecto del tema: la imagen de la carta vuela hasta el ícono del carrito.
    #volarAlCarrito(boton) {
      try {
        const icono = document.querySelector('.header-actions__cart-icon');
        const img = boton.closest('.hb-carta')?.querySelector('img');
        if (!icono || !img || !customElements.get('fly-to-cart')) return;
        if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        const vuelo = document.createElement('fly-to-cart');
        vuelo.classList.add('fly-to-cart--quick');
        vuelo.style.setProperty('background-image', `url(${img.currentSrc || img.src})`);
        vuelo.style.setProperty('--start-opacity', '0');
        vuelo.source = boton;
        vuelo.destination = icono;
        document.body.appendChild(vuelo);
      } catch { /* el efecto es solo decorativo */ }
    }

    async #agregar(boton) {
      if (boton.getAttribute('aria-busy') === 'true') return;
      boton.setAttribute('aria-busy', 'true');
      const variante = boton.dataset.variante;
      let Evento = null;
      try { ({ CartLinesUpdateEvent: Evento } = await import('@shopify/events')); } catch { /* el tema no lo ofrece */ }
      const diferido = Evento?.createPromise?.();
      if (Evento && diferido) {
        boton.dispatchEvent(new Evento({ action: 'add', context: 'product', lines: [{ merchandiseId: String(variante), quantity: 1 }], promise: diferido.promise }));
      }
      const secciones = [...document.querySelectorAll('cart-items-component')].map((el) => el.dataset.sectionId).filter(Boolean);
      const resolver = async (respuesta, didError) => {
        if (!diferido) return;
        try {
          const carrito = await (await fetch(`${this.raiz}cart.js`, { headers: { Accept: 'application/json' } })).json();
          diferido.resolve({
            cart: Evento.createCartFromAjaxResponse(carrito),
            detail: { items: carrito.items, source: 'haru-buscador', sourceId: this.id || 'haru-buscador', itemCount: 1, sections: respuesta?.sections, didError },
          });
        } catch (error) { diferido.reject(error); }
      };
      try {
        const r = await fetch(`${this.dataset.carrito || '/cart/add'}.js`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
          body: JSON.stringify({ items: [{ id: Number(variante), quantity: 1 }], ...(secciones.length ? { sections: secciones.join(',') } : {}) }),
        });
        const datos = await r.json();
        if (!r.ok || datos.status) {
          await resolver(null, true);
          this.#marcarAgotada(boton);
          this.#aviso(r.status === 422 ? 'Esta carta ya no tiene stock suficiente.' : 'No se pudo agregar la carta. Probá de nuevo.');
          return;
        }
        await resolver(datos, false);
        this.#volarAlCarrito(boton);
        boton.classList.add('hb-carta__agregar--ok');
        boton.textContent = '✓';
        this.#aviso('Carta agregada al carrito.');
        setTimeout(() => { boton.classList.remove('hb-carta__agregar--ok'); boton.innerHTML = ICONO_AGREGAR; }, 1800);
      } catch (error) {
        console.error('[haru-buscador]', error);
        diferido?.reject(error);
        this.#aviso('No se pudo agregar la carta. Revisá tu conexión.');
      } finally {
        boton.removeAttribute('aria-busy');
      }
    }

    #marcarAgotada(boton) {
      const li = boton.closest('.hb-carta');
      const carta = this.#juego?.cartas.find((c) => String(c.id) === li?.dataset.id);
      if (carta) carta.d = false;
      li?.classList.add('hb-carta--agotada');
      boton.replaceWith(Object.assign(document.createElement('span'), { className: 'hb-carta__agotado', textContent: 'Agotado' }));
    }

    #aviso(texto) {
      this.querySelector('.hb-toast')?.remove();
      const t = Object.assign(document.createElement('div'), { className: 'hb-toast', textContent: texto });
      t.setAttribute('role', 'status');
      this.append(t);
      setTimeout(() => t.remove(), 3500);
    }
  }
  customElements.define('haru-buscador', HaruBuscador);
}
