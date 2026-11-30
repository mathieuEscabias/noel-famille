// Couche de données : Firebase (partagé) ou mode démo (localStorage)
import { firebaseConfig } from './firebase-config.js';

const FIREBASE_VERSION = '13.4.0';

export function isFirebaseConfigured() {
  const c = firebaseConfig || {};
  return typeof c.apiKey === 'string' && c.apiKey.length > 0 && !c.apiKey.includes('AIzaSyCK-0yP8L3ntIfqrAI_QIEd0foa8yVl8A4')
    && typeof c.projectId === 'string' && c.projectId.length > 0 && !c.projectId.includes('noel-famille-bf86a');
}

export async function createStore(onError) {
  return isFirebaseConfigured() ? createFirebaseStore(onError) : createDemoStore();
}

/* ───────────────────────── Firebase ───────────────────────── */
async function createFirebaseStore(onError) {
  const base = `https://www.gstatic.com/firebasejs/${FIREBASE_VERSION}`;
  const [{ initializeApp }, fs] = await Promise.all([
    import(`${base}/firebase-app.js`),
    import(`${base}/firebase-firestore.js`),
  ]);
  const {
    getFirestore, collection, doc, onSnapshot, writeBatch,
    updateDoc, getDoc, getDocs, query, where,
  } = fs;

  const app = initializeApp(firebaseConfig);
  const db = getFirestore(app);
  const peopleCol = collection(db, 'people');
  const dishesCol = collection(db, 'dishes');
  const photosCol = collection(db, 'photos'); // photos séparées : chargées seulement au clic

  let state = { people: [], dishes: [] };
  const loaded = { people: false, dishes: false };
  const listeners = new Set();
  const photoCache = new Map();

  const emit = () => {
    if (loaded.people && loaded.dishes) listeners.forEach((fn) => fn(state));
  };
  const docsOf = (snap) => snap.docs.map((d) => ({ id: d.id, ...d.data() }));

  onSnapshot(peopleCol, (snap) => {
    state = { ...state, people: docsOf(snap) };
    loaded.people = true;
    emit();
  }, onError);

  onSnapshot(dishesCol, (snap) => {
    state = { ...state, dishes: docsOf(snap) };
    // si la photo d'un plat a changé ailleurs, on vide le cache correspondant
    snap.docChanges().forEach((ch) => { if (ch.type !== 'added') photoCache.delete(ch.doc.id); });
    loaded.dishes = true;
    emit();
  }, onError);

  return {
    mode: 'firebase',

    subscribe(fn) {
      listeners.add(fn);
      if (loaded.people && loaded.dishes) fn(state);
      return () => listeners.delete(fn);
    },

    async addPerson(name) {
      const ref = doc(peopleCol);
      const b = writeBatch(db);
      b.set(ref, { name, country: null, order: Date.now(), createdAt: Date.now() });
      await b.commit();
      return ref.id;
    },

    async updatePerson(id, patch) {
      await updateDoc(doc(peopleCol, id), patch);
    },

    async deletePerson(id) {
      const snap = await getDocs(query(dishesCol, where('personId', '==', id)));
      const b = writeBatch(db);
      snap.forEach((d) => {
        b.delete(d.ref);
        b.delete(doc(photosCol, d.id));
      });
      b.delete(doc(peopleCol, id));
      await b.commit();
    },

    async reorderPeople(ids) {
      const b = writeBatch(db);
      ids.forEach((id, i) => b.update(doc(peopleCol, id), { order: i }));
      await b.commit();
    },

    async addDish({ personId, day, type, name }, photo) {
      const ref = doc(dishesCol);
      const b = writeBatch(db);
      b.set(ref, { personId, day, type, name, hasPhoto: !!photo, order: Date.now(), createdAt: Date.now() });
      if (photo) b.set(doc(photosCol, ref.id), { data: photo });
      await b.commit();
      if (photo) photoCache.set(ref.id, photo);
    },

    // photo : undefined = inchangée, null = supprimée, string = nouvelle photo
    async updateDish(id, patch, photo) {
      const b = writeBatch(db);
      const data = { ...patch };
      if (photo !== undefined) {
        data.hasPhoto = !!photo;
        if (photo) b.set(doc(photosCol, id), { data: photo });
        else b.delete(doc(photosCol, id));
      }
      b.update(doc(dishesCol, id), data);
      await b.commit();
      photoCache.delete(id);
      if (photo) photoCache.set(id, photo);
    },

    async deleteDish(id) {
      const b = writeBatch(db);
      b.delete(doc(dishesCol, id));
      b.delete(doc(photosCol, id));
      await b.commit();
      photoCache.delete(id);
    },

    async moveDishes(updates) {
      const b = writeBatch(db);
      updates.forEach(({ id, ...rest }) => b.update(doc(dishesCol, id), rest));
      await b.commit();
    },

    async getPhoto(id) {
      if (photoCache.has(id)) return photoCache.get(id);
      const snap = await getDoc(doc(photosCol, id));
      const data = snap.exists() ? snap.data().data : null;
      if (data) photoCache.set(id, data);
      return data;
    },
  };
}

/* ───────────────────────── Mode démo ───────────────────────── */
function createDemoStore() {
  const KEY = 'noel-famille-demo-v1';
  const PHOTO_KEY = 'noel-famille-demo-photos-v1';
  const empty = () => ({ people: [], dishes: [] });

  const load = () => {
    try { return JSON.parse(localStorage.getItem(KEY)) || empty(); } catch { return empty(); }
  };
  const loadPhotos = () => {
    try { return JSON.parse(localStorage.getItem(PHOTO_KEY)) || {}; } catch { return {}; }
  };
  const savePhotos = (photos) => {
    try { localStorage.setItem(PHOTO_KEY, JSON.stringify(photos)); }
    catch { throw new Error('Stockage local plein : impossible d\'enregistrer la photo en mode démo.'); }
  };

  let state = load();
  const listeners = new Set();
  const clone = () => JSON.parse(JSON.stringify(state));
  const emit = () => { const s = clone(); listeners.forEach((fn) => fn(s)); };
  const save = () => {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { console.warn(e); }
    emit();
  };
  const uid = () => (crypto.randomUUID ? crypto.randomUUID()
    : Date.now().toString(36) + Math.random().toString(36).slice(2));

  // synchro entre onglets
  window.addEventListener('storage', (e) => {
    if (e.key === KEY) { state = load(); emit(); }
  });

  return {
    mode: 'demo',

    subscribe(fn) {
      listeners.add(fn);
      fn(clone());
      return () => listeners.delete(fn);
    },

    async addPerson(name) {
      const id = uid();
      state.people.push({ id, name, country: null, order: Date.now(), createdAt: Date.now() });
      save();
      return id;
    },

    async updatePerson(id, patch) {
      const p = state.people.find((x) => x.id === id);
      if (p) Object.assign(p, patch);
      save();
    },

    async deletePerson(id) {
      const photos = loadPhotos();
      state.dishes.filter((d) => d.personId === id).forEach((d) => delete photos[d.id]);
      savePhotos(photos);
      state.dishes = state.dishes.filter((d) => d.personId !== id);
      state.people = state.people.filter((p) => p.id !== id);
      save();
    },

    async reorderPeople(ids) {
      ids.forEach((id, i) => {
        const p = state.people.find((x) => x.id === id);
        if (p) p.order = i;
      });
      save();
    },

    async addDish({ personId, day, type, name }, photo) {
      const id = uid();
      if (photo) { const photos = loadPhotos(); photos[id] = photo; savePhotos(photos); }
      state.dishes.push({ id, personId, day, type, name, hasPhoto: !!photo, order: Date.now(), createdAt: Date.now() });
      save();
    },

    async updateDish(id, patch, photo) {
      const d = state.dishes.find((x) => x.id === id);
      if (!d) return;
      if (photo !== undefined) {
        const photos = loadPhotos();
        if (photo) photos[id] = photo; else delete photos[id];
        savePhotos(photos);
        d.hasPhoto = !!photo;
      }
      Object.assign(d, patch);
      save();
    },

    async deleteDish(id) {
      const photos = loadPhotos();
      delete photos[id];
      savePhotos(photos);
      state.dishes = state.dishes.filter((d) => d.id !== id);
      save();
    },

    async moveDishes(updates) {
      updates.forEach(({ id, ...rest }) => {
        const d = state.dishes.find((x) => x.id === id);
        if (d) Object.assign(d, rest);
      });
      save();
    },

    async getPhoto(id) {
      return loadPhotos()[id] || null;
    },
  };
}
