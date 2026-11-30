import { createStore } from './store.js';
import { COUNTRIES, flagUrl, normalize } from './countries.js';

/* ───────────────────────── Réglages ───────────────────────── */
// Empreinte SHA-256 du mot de passe (le mot de passe n'apparaît pas en clair ici)
const PASSWORD_HASH = '5c56815d2e91f5fd9a3d5709db7decd53983f5a03f90438dac63e3221ce1e06a';
const AUTH_KEY = 'noel-famille-auth';

const TYPES = [
  { key: 'entree', label: 'Entrée', plural: 'Entrées' },
  { key: 'plat', label: 'Plat', plural: 'Plats' },
  { key: 'dessert', label: 'Dessert', plural: 'Desserts' },
  { key: 'boisson', label: 'Boisson', plural: 'Boissons' },
];
const TYPE = Object.fromEntries(TYPES.map((t) => [t.key, t]));

const DAYS = [
  { key: '24', title: 'Repas 24 des pays', short: 'Repas du 24', hasCountry: true },
  { key: '25', title: 'Repas du 25', short: 'Repas du 25', hasCountry: false },
];
const DAY = Object.fromEntries(DAYS.map((d) => [d.key, d]));

/* ───────────────────────── Utilitaires ───────────────────────── */
const $ = (sel, root = document) => root.querySelector(sel);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
));

const ICONS = {
  grip: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><g fill="currentColor"><circle cx="9" cy="6" r="1.6"/><circle cx="15" cy="6" r="1.6"/><circle cx="9" cy="12" r="1.6"/><circle cx="15" cy="12" r="1.6"/><circle cx="9" cy="18" r="1.6"/><circle cx="15" cy="18" r="1.6"/></g></svg>',
  trash: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  camera: '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><circle cx="12" cy="13" r="3.2" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>',
  close: '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  plus: '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" fill="none"/></svg>',
};

let store = null;
let state = { people: [], dishes: [] };
let dragging = false;
let pendingRender = false;
let sortables = [];

const board = $('#board');

/* ───────────────────────── Mot de passe ───────────────────────── */
async function sha256(text) {
  const bytes = new TextEncoder().encode(text);
  if (window.crypto && crypto.subtle) {
    const buf = await crypto.subtle.digest('SHA-256', bytes);
    return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  return sha256Fallback(bytes); // ex : http://192.168.x.x (crypto.subtle indisponible)
}

function sha256Fallback(bytes) {
  const K = [];
  let n = 2;
  while (K.length < 64) {
    let prime = true;
    for (let d = 2; d * d <= n; d += 1) if (n % d === 0) { prime = false; break; }
    if (prime) K.push((Math.cbrt(n) % 1) * 2 ** 32 | 0);
    n += 1;
  }
  const H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
  const len = bytes.length;
  const total = Math.ceil((len + 9) / 64) * 64;
  const msg = new Uint8Array(total);
  msg.set(bytes);
  msg[len] = 0x80;
  const view = new DataView(msg.buffer);
  view.setUint32(total - 4, len * 8);
  const rotr = (x, r) => (x >>> r) | (x << (32 - r));
  const W = new Array(64);
  for (let off = 0; off < total; off += 64) {
    for (let i = 0; i < 16; i += 1) W[i] = view.getUint32(off + i * 4);
    for (let i = 16; i < 64; i += 1) {
      const s0 = rotr(W[i - 15], 7) ^ rotr(W[i - 15], 18) ^ (W[i - 15] >>> 3);
      const s1 = rotr(W[i - 2], 17) ^ rotr(W[i - 2], 19) ^ (W[i - 2] >>> 10);
      W[i] = (W[i - 16] + s0 + W[i - 7] + s1) | 0;
    }
    let [a, b, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i += 1) {
      const t1 = (h + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + W[i]) | 0;
      const t2 = ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
    }
    [a, b, c, d, e, f, g, h].forEach((v, i) => { H[i] = (H[i] + v) | 0; });
  }
  return H.map((v) => (v >>> 0).toString(16).padStart(8, '0')).join('');
}

function isAuthed() {
  try { return sessionStorage.getItem(AUTH_KEY) === '1'; } catch { return false; }
}

function initGate() {
  if (isAuthed()) { unlock(); return; }
  const form = $('#gate-form');
  const input = $('#gate-input');
  const error = $('#gate-error');
  input.focus();

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const ok = (await sha256(input.value.trim().toLowerCase())) === PASSWORD_HASH;
    if (ok) {
      try { sessionStorage.setItem(AUTH_KEY, '1'); } catch { /* navigation privée */ }
      unlock();
    } else {
      error.hidden = false;
      form.classList.remove('shake');
      void form.offsetWidth;
      form.classList.add('shake');
      input.select();
    }
  });
}

function unlock() {
  $('#gate').remove();
  $('#app').hidden = false;
  start();
}

/* ───────────────────────── Démarrage ───────────────────────── */
async function start() {
  board.innerHTML = '<div class="loading">Chargement…</div>';
  try {
    store = await createStore((err) => {
      console.error(err);
      toast(errorMessage(err));
    });
  } catch (e) {
    console.error(e);
    board.innerHTML = `<div class="loading">Impossible de se connecter à la base de données.<br><small>${esc(e.message)}</small></div>`;
    return;
  }
  if (store.mode === 'demo') $('#demo-banner').hidden = false;

  bindEvents();
  store.subscribe((s) => {
    state = s;
    if (dragging) pendingRender = true;
    else render();
  });
}

function errorMessage(err) {
  if (err && err.code === 'permission-denied') {
    return 'Accès refusé par Firebase : vérifiez les règles Firestore.';
  }
  return 'Oups, la modification n\'a pas pu être enregistrée. Réessayez.';
}

function handleWriteError(err) {
  console.error(err);
  toast(err && err.message && !err.code ? err.message : errorMessage(err));
}

/* ───────────────────────── Rendu ───────────────────────── */
const byOrder = (a, b) => (a.order ?? 0) - (b.order ?? 0) || (a.createdAt ?? 0) - (b.createdAt ?? 0);

function sortedPeople() {
  return [...state.people].sort(byOrder);
}

function dishesFor(personId, day, type) {
  return state.dishes
    .filter((d) => d.personId === personId && d.day === day && d.type === type)
    .sort(byOrder);
}

function render() {
  const people = sortedPeople();
  $('#empty').hidden = people.length > 0;
  board.innerHTML = people.map(renderColumn).join('');
  renderCounters();
  initSortables();
}

function renderColumn(p) {
  const count = state.dishes.filter((d) => d.personId === p.id).length;
  return `
  <section class="column" data-person="${esc(p.id)}">
    <header class="col-head">
      <span class="col-handle" title="Glisser pour déplacer la colonne" aria-hidden="true">${ICONS.grip}</span>
      <button class="col-name" type="button" data-action="rename-person" title="Renommer">${esc(p.name)}</button>
    </header>
    <div class="col-body">
      ${DAYS.map((day) => renderDay(p, day)).join('')}
    </div>
    <footer class="col-foot">
      <button class="icon-btn icon-btn-danger" type="button" data-action="delete-person"
              aria-label="Supprimer ${esc(p.name)}" title="Supprimer ${esc(p.name)}">${ICONS.trash}</button>
      <span class="col-count">${count} plat${count > 1 ? 's' : ''}</span>
    </footer>
  </section>`;
}

function renderDay(p, day) {
  const groups = TYPES.map((t) => {
    const list = dishesFor(p.id, day.key, t.key);
    return `
      <div class="group group-${t.key}${list.length ? '' : ' is-empty'}">
        <div class="group-label">${t.plural}</div>
        <ul class="dish-list" data-person="${esc(p.id)}" data-day="${day.key}" data-type="${t.key}">
          ${list.map(renderDish).join('')}
        </ul>
      </div>`;
  }).join('');

  return `
    <div class="day day-${day.key}">
      <h3 class="day-title">${day.title}</h3>
      ${day.hasCountry ? renderCountry(p) : ''}
      <div class="groups">${groups}</div>
      <button class="add-dish" type="button" data-action="add-dish" data-day="${day.key}">
        ${ICONS.plus}<span>Ajouter un plat</span>
      </button>
    </div>`;
}

function countryFlag(country) {
  if (!country) return '';
  return country.flagData || (country.code ? flagUrl(country.code, 160) : '');
}

function renderCountry(p) {
  const c = p.country;
  if (!c) {
    return `
      <button class="country country-empty" type="button" data-action="pick-country">
        ${ICONS.plus}<span>Choisir un pays</span>
      </button>`;
  }
  const flag = countryFlag(c);
  return `
    <button class="country" type="button" data-action="pick-country" title="Changer de pays">
      <span class="country-name">${esc(c.name)}</span>
      ${flag ? `<img class="flag" src="${esc(flag)}" alt="Drapeau : ${esc(c.name)}" loading="lazy">` : ''}
    </button>`;
}

function renderDish(d) {
  const t = TYPE[d.type] || TYPES[1];
  return `
    <li class="dish" data-id="${esc(d.id)}" data-action="open-dish" tabindex="0" role="button">
      <span class="badge badge-${t.key}">${t.label}</span>
      <span class="dish-name">${esc(d.name)}</span>
            ${d.thumb
        ? `<img class="dish-thumb" src="${esc(d.thumb)}" alt="" loading="lazy">`
        : (d.hasPhoto ? `<span class="dish-photo-icon" title="Photo disponible">${ICONS.camera}</span>` : '')}
    </li>`;
}

function renderCounters() {
  const ids = new Set(state.people.map((p) => p.id));
  const dishes = state.dishes.filter((d) => ids.has(d.personId));
  $('#counters').innerHTML = DAYS.map((day) => {
    const items = TYPES.map((t) => {
      const n = dishes.filter((d) => d.day === day.key && d.type === t.key).length;
      const label = (n > 1 ? t.plural : t.label).toLowerCase();
      return `<span class="counter${n ? '' : ' is-zero'}"><b>${n}</b> ${label}</span>`;
    }).join('');
    return `<div class="counter-group"><span class="counter-title">${day.short}</span>${items}</div>`;
  }).join('');
}

/* ───────────────────────── Glisser-déposer ───────────────────────── */
function initSortables() {
  sortables.forEach((s) => s.destroy());
  sortables = [];
  if (!window.Sortable) return;

  const common = {
    animation: 160,
    delay: 180,
    delayOnTouchOnly: true,
    ghostClass: 'is-ghost',
    chosenClass: 'is-chosen',
    onStart: () => {
      dragging = true;
      document.body.classList.add('dragging');
    },
  };

  sortables.push(window.Sortable.create(board, {
    ...common,
    handle: '.col-handle',
    draggable: '.column',
    onEnd: onColumnsEnd,
  }));

  board.querySelectorAll('.dish-list').forEach((el) => {
    sortables.push(window.Sortable.create(el, {
      ...common,
      onStart: () => {
        common.onStart();
        document.body.dataset.dragType = el.dataset.type; // affiche les listes vides du même type
      },
      group: `dish-${el.dataset.type}`, // on ne mélange pas entrées / plats / desserts
      draggable: '.dish',
      emptyInsertThreshold: 24,
      onEnd: onDishEnd,
    }));
  });
}

function endDrag() {
  dragging = false;
  pendingRender = false;
  document.body.classList.remove('dragging');
  delete document.body.dataset.dragType;
}

function onColumnsEnd(evt) {
  endDrag();
  if (evt.oldIndex === evt.newIndex) { render(); return; }
  const ids = [...board.querySelectorAll('.column')].map((c) => c.dataset.person);
  ids.forEach((id, i) => {
    const p = state.people.find((x) => x.id === id);
    if (p) p.order = i;
  });
  render();
  store.reorderPeople(ids).catch(handleWriteError);
}

function onDishEnd(evt) {
  endDrag();
  const updates = [];
  new Set([evt.from, evt.to]).forEach((list) => {
    const { person, day } = list.dataset;
    [...list.querySelectorAll('.dish')].forEach((li, i) => {
      const d = state.dishes.find((x) => x.id === li.dataset.id);
      if (!d) return;
      if (d.personId !== person || d.day !== day || d.order !== i) {
        d.personId = person;
        d.day = day;
        d.order = i;
        updates.push({ id: d.id, personId: person, day, order: i });
      }
    });
  });
  render();
  if (updates.length) store.moveDishes(updates).catch(handleWriteError);
}

/* ───────────────────────── Événements ───────────────────────── */
function bindEvents() {
  $('#add-person').addEventListener('click', () => openPersonForm());

  board.addEventListener('click', (e) => {
    const el = e.target.closest('[data-action]');
    if (!el) return;
    const col = el.closest('.column');
    const person = col && state.people.find((p) => p.id === col.dataset.person);
    switch (el.dataset.action) {
      case 'rename-person': return person && openPersonForm(person);
      case 'delete-person': return person && deletePerson(person);
      case 'pick-country': return person && openCountryPicker(person);
      case 'add-dish': return person && openDishForm({ person, day: el.dataset.day });
      case 'open-dish': {
        const dish = state.dishes.find((d) => d.id === el.dataset.id);
        return dish && openDishDetail(dish);
      }
      default: return undefined;
    }
  });

  board.addEventListener('keydown', (e) => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('.dish')) {
      e.preventDefault();
      e.target.click();
    }
  });
}

/* ───────────────────────── Modales ───────────────────────── */
function openModal({ title, body, footer = '', className = '', onMount }) {
  const root = $('#modal-root');
  const wrap = document.createElement('div');
  wrap.className = 'modal-backdrop';
  wrap.innerHTML = `
    <div class="modal ${className}" role="dialog" aria-modal="true" aria-label="${esc(title)}">
      <header class="modal-head">
        <h2>${esc(title)}</h2>
        <button class="icon-btn modal-close" type="button" data-close aria-label="Fermer">${ICONS.close}</button>
      </header>
      <div class="modal-body">${body}</div>
      ${footer ? `<footer class="modal-foot">${footer}</footer>` : ''}
    </div>`;
  root.appendChild(wrap);
  document.body.classList.add('modal-open');

  let downOnBackdrop = false;
  const close = () => {
    wrap.remove();
    document.removeEventListener('keydown', onKey);
    if (!root.children.length) document.body.classList.remove('modal-open');
  };
  const onKey = (e) => {
    if (e.key === 'Escape' && root.lastElementChild === wrap) close();
  };
  wrap.addEventListener('pointerdown', (e) => { downOnBackdrop = e.target === wrap; });
  wrap.addEventListener('click', (e) => {
    if ((e.target === wrap && downOnBackdrop) || e.target.closest('[data-close]')) close();
  });
  document.addEventListener('keydown', onKey);

  const modal = wrap.querySelector('.modal');
  requestAnimationFrame(() => wrap.classList.add('open'));
  if (onMount) onMount(modal, close);
  return { modal, close };
}

function confirmDialog({ title = 'Confirmation', message, detail = '', confirmLabel = 'Supprimer' }) {
  return new Promise((resolve) => {
    let answered = false;
    const { modal, close } = openModal({
      title,
      className: 'modal-sm',
      body: `<p class="confirm-text">${esc(message)}</p>${detail ? `<p class="muted">${esc(detail)}</p>` : ''}`,
      footer: `
        <button class="btn btn-ghost" type="button" data-close>Annuler</button>
        <button class="btn btn-danger" type="button" data-confirm>${esc(confirmLabel)}</button>`,
    });
    const observer = new MutationObserver(() => {
      if (!modal.isConnected) { observer.disconnect(); if (!answered) resolve(false); }
    });
    observer.observe($('#modal-root'), { childList: true });
    modal.querySelector('[data-confirm]').addEventListener('click', () => {
      answered = true;
      resolve(true);
      close();
    });
    modal.querySelector('[data-confirm]').focus();
  });
}

/* Personne : ajout / renommage */
function openPersonForm(person = null) {
  openModal({
    title: person ? 'Renommer' : 'Ajouter une personne',
    className: 'modal-sm',
    body: `
      <form id="person-form" class="form">
        <label class="field">
          <span class="field-label">Prénom / nom</span>
          <input class="input" name="name" maxlength="40" required placeholder="Ex : Mamie Jo"
                 value="${esc(person ? person.name : '')}" autocomplete="off">
        </label>
      </form>`,
    footer: `
      <button class="btn btn-ghost" type="button" data-close>Annuler</button>
      <button class="btn btn-primary" type="submit" form="person-form">${person ? 'Enregistrer' : 'Ajouter'}</button>`,
    onMount(modal, close) {
      const form = modal.querySelector('#person-form');
      const input = form.elements.name;
      input.focus();
      input.select();
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const name = input.value.trim();
        if (!name) return;
        setBusy(modal, true);
        try {
          if (person) await store.updatePerson(person.id, { name });
          else {
            await store.addPerson(name);
            requestAnimationFrame(() => board.scrollTo({ left: board.scrollWidth, behavior: 'smooth' }));
          }
          close();
        } catch (err) {
          handleWriteError(err);
          setBusy(modal, false);
        }
      });
    },
  });
}

async function deletePerson(person) {
  const n = state.dishes.filter((d) => d.personId === person.id).length;
  const ok = await confirmDialog({
    title: 'Supprimer la colonne',
    message: `Êtes-vous sûr de vouloir supprimer ${person.name} ?`,
    detail: n ? `Ses ${n} plat${n > 1 ? 's' : ''} seront aussi supprimé${n > 1 ? 's' : ''}.` : '',
  });
  if (!ok) return;
  try { await store.deletePerson(person.id); } catch (err) { handleWriteError(err); }
}

/* Pays */
function openCountryPicker(person) {
  const current = person.country;
  const items = COUNTRIES.map((c) => `
    <button type="button" class="country-option${current && current.code === c.code ? ' is-current' : ''}"
            data-code="${c.code}" data-search="${esc(normalize(c.name))}">
      <img src="${flagUrl(c.code, 80)}" alt="" loading="lazy" width="32" height="22">
      <span>${esc(c.name)}</span>
    </button>`).join('');

  openModal({
    title: `Pays de ${person.name}`,
    className: 'modal-lg',
    body: `
      <input type="search" class="input" id="country-search" placeholder="Rechercher un pays…" autocomplete="off">
      <div class="country-grid" id="country-grid">${items}</div>
      <p class="muted country-none" id="country-none" hidden>Aucun pays trouvé.</p>
      <details class="custom-country">
        <summary>Pays non listé ? Ajoutez-le avec votre propre drapeau</summary>
        <form id="custom-country-form" class="form">
          <label class="field">
            <span class="field-label">Nom du pays</span>
            <input class="input" name="name" maxlength="40" required autocomplete="off">
          </label>
          <div class="field">
            <span class="field-label">Image du drapeau</span>
            ${photoPickerHtml('Choisir une image')}
          </div>
          <button class="btn btn-primary" type="submit">Valider ce pays</button>
        </form>
      </details>`,
    footer: `
      ${current ? '<button class="btn btn-ghost btn-danger-text" type="button" data-remove-country>Retirer le pays</button>' : ''}
      <span class="spacer"></span>
      <button class="btn btn-ghost" type="button" data-close>Annuler</button>`,
    onMount(modal, close) {
      const search = modal.querySelector('#country-search');
      const grid = modal.querySelector('#country-grid');
      const none = modal.querySelector('#country-none');
      if (window.matchMedia('(pointer: fine)').matches) search.focus();

      search.addEventListener('input', () => {
        const q = normalize(search.value);
        let visible = 0;
        grid.querySelectorAll('.country-option').forEach((b) => {
          const show = !q || b.dataset.search.includes(q);
          b.hidden = !show;
          if (show) visible += 1;
        });
        none.hidden = visible > 0;
      });

      grid.addEventListener('click', async (e) => {
        const btn = e.target.closest('.country-option');
        if (!btn) return;
        const c = COUNTRIES.find((x) => x.code === btn.dataset.code);
        try {
          await store.updatePerson(person.id, { country: { code: c.code, name: c.name } });
          close();
        } catch (err) { handleWriteError(err); }
      });

      const remove = modal.querySelector('[data-remove-country]');
      if (remove) {
        remove.addEventListener('click', async () => {
          try { await store.updatePerson(person.id, { country: null }); close(); } catch (err) { handleWriteError(err); }
        });
      }

      const form = modal.querySelector('#custom-country-form');
      const picker = bindPhotoPicker(form, { maxSize: 320 });
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const name = form.elements.name.value.trim();
        if (!name) return;
        const flagData = picker.value();
        if (!flagData) { toast('Ajoutez une image de drapeau.'); return; }
        try {
          await store.updatePerson(person.id, { country: { code: null, name, flagData } });
          close();
        } catch (err) { handleWriteError(err); }
      });
    },
  });
}

/* Plat : ajout / modification */
function openDishForm({ person, day, dish = null }) {
  const currentType = dish ? dish.type : null;
  const dayKey = dish ? dish.day : day;
  const radios = TYPES.map((t) => `
    <label class="seg-option">
      <input type="radio" name="type" value="${t.key}" ${currentType === t.key ? 'checked' : ''} required>
      <span>${t.label}</span>
    </label>`).join('');

  openModal({
    title: dish ? 'Modifier le plat' : `Ajouter un plat · ${DAY[dayKey].short}`,
    body: `
      <form id="dish-form" class="form">
        <p class="muted form-context">Pour <strong>${esc(person.name)}</strong> — ${esc(DAY[dayKey].title)}</p>
        <div class="field">
          <span class="field-label">C'est une…</span>
          <div class="seg" role="radiogroup">${radios}</div>
        </div>
        <label class="field">
          <span class="field-label">Nom du plat</span>
          <input class="input" name="name" maxlength="80" required autocomplete="off"
                 placeholder="Ex : Bûche au chocolat" value="${esc(dish ? dish.name : '')}">
        </label>
        <div class="field">
          <span class="field-label">Photo <em>(optionnelle)</em></span>
          ${photoPickerHtml('Ajouter une photo')}
        </div>
      </form>`,
    footer: `
      <button class="btn btn-ghost" type="button" data-close>Annuler</button>
      <button class="btn btn-primary" type="submit" form="dish-form">${dish ? 'Enregistrer' : 'Ajouter'}</button>`,
    onMount(modal, close) {
      const form = modal.querySelector('#dish-form');
      const picker = bindPhotoPicker(form, { maxSize: 1100 });
      if (dish && dish.hasPhoto) {
        picker.loading(true);
        store.getPhoto(dish.id).then((src) => picker.setInitial(src)).catch(() => picker.loading(false));
      }
      if (!currentType) form.querySelector('input[name="type"]').focus();
      else form.elements.name.focus();

      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const type = form.elements.type.value;
        const name = form.elements.name.value.trim();
        if (!type) { toast('Choisissez : entrée, plat ou dessert.'); return; }
        if (!name) return;
        if (picker.isBusy()) { toast('Photo en cours de préparation…'); return; }
        setBusy(modal, true);
        try {
          if (dish) {
            const patch = { type, name };
            if (type !== dish.type) patch.order = Date.now(); // va en bas du nouveau groupe
            let photo; // undefined = photo inchangée
            if (picker.changed()) {
              photo = picker.value();
              patch.thumb = photo ? await makeThumb(photo) : null;
            }
            await store.updateDish(dish.id, patch, photo);
          } else {
            const photo = picker.value();
            const thumb = photo ? await makeThumb(photo) : null;
            await store.addDish({ personId: person.id, day: dayKey, type, name, thumb }, photo);
          }
          close();
        } catch (err) {
          handleWriteError(err);
          setBusy(modal, false);
        }
      });
    },
  });
}

/* Plat : détail (clic sur la carte) */
function openDishDetail(dish) {
  const person = state.people.find((p) => p.id === dish.personId);
  const t = TYPE[dish.type] || TYPES[1];
  openModal({
    title: dish.name,
    body: `
      <div class="detail">
        <div class="detail-meta">
          <span class="badge badge-${t.key}">${t.label}</span>
          <span>${esc(DAY[dish.day].short)}</span>
          ${person ? `<span>· apporté par <strong>${esc(person.name)}</strong></span>` : ''}
        </div>
        ${dish.hasPhoto
          ? '<div class="detail-photo is-loading"><span class="spinner" aria-label="Chargement"></span></div>'
          : '<div class="detail-nophoto">Pas de photo pour ce plat.</div>'}
      </div>`,
    footer: `
      <button class="btn btn-ghost btn-danger-text" type="button" data-delete>${ICONS.trash}<span>Supprimer</span></button>
      <span class="spacer"></span>
      <button class="btn btn-primary" type="button" data-edit>Modifier</button>`,
    onMount(modal, close) {
      if (dish.hasPhoto) {
        const box = modal.querySelector('.detail-photo');
        store.getPhoto(dish.id).then((src) => {
          box.classList.remove('is-loading');
          box.innerHTML = src
            ? `<img src="${esc(src)}" alt="Photo : ${esc(dish.name)}">`
            : '<div class="detail-nophoto">Photo introuvable.</div>';
        }).catch(() => {
          box.classList.remove('is-loading');
          box.innerHTML = '<div class="detail-nophoto">Impossible de charger la photo.</div>';
        });
      }
      modal.querySelector('[data-edit]').addEventListener('click', () => {
        close();
        if (person) openDishForm({ person, dish });
      });
      modal.querySelector('[data-delete]').addEventListener('click', async () => {
        const ok = await confirmDialog({
          title: 'Supprimer le plat',
          message: `Êtes-vous sûr de vouloir supprimer « ${dish.name} » ?`,
        });
        if (!ok) return;
        try { await store.deleteDish(dish.id); close(); } catch (err) { handleWriteError(err); }
      });
    },
  });
}

/* ───────────────────────── Sélecteur de photo ───────────────────────── */
function photoPickerHtml(label) {
  return `
    <div class="photo-picker">
      <div class="photo-preview" hidden>
        <img alt="Aperçu">
        <button type="button" class="photo-remove" aria-label="Retirer la photo" title="Retirer">${ICONS.close}</button>
      </div>
      <div class="photo-status muted" hidden></div>
      <label class="btn btn-ghost photo-btn">
        <input type="file" accept="image/*" hidden>
        ${ICONS.camera}<span>${esc(label)}</span>
      </label>
    </div>`;
}

function bindPhotoPicker(root, { maxSize }) {
  const wrap = root.querySelector('.photo-picker');
  const preview = wrap.querySelector('.photo-preview');
  const img = preview.querySelector('img');
  const status = wrap.querySelector('.photo-status');
  const input = wrap.querySelector('input[type="file"]');
  const btnLabel = wrap.querySelector('.photo-btn span');
  const initialLabel = btnLabel.textContent;
  let value = null;
  let changed = false;
  let busy = false;

  const show = (src) => {
    value = src;
    preview.hidden = !src;
    if (src) img.src = src; else img.removeAttribute('src');
    btnLabel.textContent = src ? 'Changer' : initialLabel;
  };
  const setStatus = (text) => { status.hidden = !text; status.textContent = text || ''; };

  input.addEventListener('change', async () => {
    const file = input.files && input.files[0];
    input.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) { toast('Ce fichier n\'est pas une image.'); return; }
    busy = true;
    setStatus('Préparation de la photo…');
    try {
      const data = await compressImage(file, maxSize);
      show(data);
      changed = true;
      setStatus('');
    } catch (e) {
      console.error(e);
      setStatus('');
      toast('Impossible de lire cette image. Essayez une photo JPG ou PNG.');
    } finally {
      busy = false;
    }
  });

  preview.querySelector('.photo-remove').addEventListener('click', () => {
    show(null);
    changed = true;
  });

  return {
    value: () => value,
    changed: () => changed,
    isBusy: () => busy,
    loading: (on) => setStatus(on ? 'Chargement de la photo…' : ''),
    setInitial: (src) => { setStatus(''); if (!changed) show(src); },
  };
}
// Miniature carrée (recadrée au centre) affichée sur la carte du plat
function makeThumb(src, size = 96) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const s = Math.min(img.naturalWidth, img.naturalHeight);
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      canvas.getContext('2d').drawImage(
        img, (img.naturalWidth - s) / 2, (img.naturalHeight - s) / 2, s, s, 0, 0, size, size,
      );
      resolve(canvas.toDataURL('image/jpeg', 0.7));
    };
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

// Redimensionne + compresse en JPEG pour rester sous la limite Firestore (1 Mo par document)
async function compressImage(file, maxSize) {
  const url = URL.createObjectURL(file);
  try {
    const image = await new Promise((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = reject;
      i.src = url;
    });
    let size = maxSize;
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const scale = Math.min(1, size / Math.max(image.naturalWidth, image.naturalHeight));
      const w = Math.max(1, Math.round(image.naturalWidth * scale));
      const h = Math.max(1, Math.round(image.naturalHeight * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff'; // fond blanc pour les PNG transparents
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(image, 0, 0, w, h);
      for (let q = 0.82; q >= 0.5; q -= 0.08) {
        const data = canvas.toDataURL('image/jpeg', q);
        if (data.length < 700000) return data;
      }
      size = Math.round(size * 0.7);
    }
    throw new Error('Image trop lourde');
  } finally {
    URL.revokeObjectURL(url);
  }
}

/* ───────────────────────── Divers ───────────────────────── */
function setBusy(modal, busy) {
  modal.querySelectorAll('button, input').forEach((el) => {
    if (!el.matches('[data-close]')) el.disabled = busy;
  });
  modal.classList.toggle('is-busy', busy);
}

let toastTimer;
function toast(message) {
  const el = $('#toast');
  el.textContent = message;
  el.hidden = false;
  requestAnimationFrame(() => el.classList.add('show'));
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.classList.remove('show');
    setTimeout(() => { el.hidden = true; }, 250);
  }, 3800);
}

initGate();
