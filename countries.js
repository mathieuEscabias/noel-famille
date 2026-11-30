// Liste des pays : noms en français générés par le navigateur (Intl),
// drapeaux servis par flagcdn.com (gratuit, aucune base de données nécessaire).

const CODES = `ad ae af ag al am ao ar at au az ba bb bd be bf bg bh bi bj bn bo br bs bt bw by bz
ca cd cf cg ch ci cl cm cn co cr cu cv cy cz de dj dk dm do dz ec ee eg er es et fi fj fm fr
ga gb gd ge gh gm gn gq gr gt gw gy hn hr ht hu id ie il in iq ir is it jm jo jp ke kg kh ki
km kn kp kr kw kz la lb lc li lk lr ls lt lu lv ly ma mc md me mg mh mk ml mm mn mr mt mu mv
mw mx my mz na ne ng ni nl no np nr nz om pa pe pg ph pk pl ps pt pw py qa ro rs ru rw sa sb
sc sd se sg si sk sl sm sn so sr ss st sv sy sz td tg th tj tl tm tn to tr tt tv tw tz ua ug
us uy uz va vc ve vn vu ws xk ye za zm zw
re gp mq gf yt nc pf pm hk pr gl fo`.split(/\s+/).filter(Boolean);

const EXTRA = {
  'gb-eng': 'Angleterre',
  'gb-sct': 'Écosse',
  'gb-wls': 'Pays de Galles',
  'gb-nir': 'Irlande du Nord',
};

let names;
try {
  names = new Intl.DisplayNames(['fr'], { type: 'region' });
} catch {
  names = null;
}

function nameOf(code) {
  if (EXTRA[code]) return EXTRA[code];
  try { return names ? names.of(code.toUpperCase()) : code.toUpperCase(); }
  catch { return code.toUpperCase(); }
}

export const COUNTRIES = [...CODES, ...Object.keys(EXTRA)]
  .map((code) => ({ code, name: nameOf(code) }))
  .sort((a, b) => a.name.localeCompare(b.name, 'fr'));

export function flagUrl(code, width = 160) {
  return `https://flagcdn.com/w${width}/${code}.png`;
}

export function normalize(text) {
  return String(text || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}
