// =====================================================================
// Un "adaptateur" par magasin. Chacun prend une recherche ("bière") et
// renvoie une liste d'articles au même format :
//   { magasin, nom, marque, contenance, prix, prixAvant, promo, promoTexte,
//     finPromo, image, lien }
//
// Aucun magasin suisse n'a d'API publique officielle : on passe par les
// accès que leurs sites et applis utilisent eux-mêmes. Ça peut casser si
// un magasin change son site ; dans ce cas, seul ce magasin est en erreur
// et les autres continuent de répondre.
// =====================================================================

import { sansAccents } from './quantite.js';

const NAVIGATEUR = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.7 Mobile/15E148 Safari/604.1';

async function json(url, init = {}, delaiMs = 8000) {
  const ctrl = new AbortController();
  const minuteur = setTimeout(() => ctrl.abort(), delaiMs);
  try {
    const res = await fetch(url, { ...init, signal: ctrl.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return { data: await res.json(), headers: res.headers };
  } finally {
    clearTimeout(minuteur);
  }
}

// Petit dictionnaire français → allemand pour les magasins dont les
// fiches sont surtout en allemand (Aldi, Lidl, Denner).
const TRADUCTIONS = {
  biere: ['bier'],
  'papier wc': ['toilettenpapier', 'wc-papier', 'papier toilette'],
  'papier toilette': ['toilettenpapier', 'wc-papier'],
  'papier hygienique': ['toilettenpapier', 'papier toilette'],
  lait: ['milch'],
  cafe: ['kaffee'],
  fromage: ['käse'],
  beurre: ['butter'],
  oeufs: ['eier'],
  pain: ['brot'],
  eau: ['wasser', 'mineralwasser'],
  vin: ['wein'],
  'vin rouge': ['rotwein'],
  'vin blanc': ['weisswein'],
  poulet: ['poulet', 'huhn'],
  lessive: ['waschmittel'],
  'essuie-tout': ['haushaltpapier', 'haushaltspapier'],
  mouchoirs: ['taschentücher'],
  pates: ['pasta', 'teigwaren'],
  riz: ['reis'],
  chocolat: ['schokolade'],
  yogourt: ['joghurt'],
  yaourt: ['joghurt'],
  jambon: ['schinken'],
  pommes: ['äpfel'],
  bananes: ['bananen'],
  tomates: ['tomaten'],
  'liquide vaisselle': ['abwaschmittel', 'spülmittel'],
  dentifrice: ['zahnpasta'],
  'gel douche': ['duschgel'],
  shampoing: ['shampoo'],
  couches: ['windeln'],
  'nourriture chat': ['katzenfutter'],
  croquettes: ['katzenfutter', 'hundefutter'],
};

export function variantes(recherche) {
  const cle = sansAccents(recherche).trim();
  return [recherche.trim(), ...(TRADUCTIONS[cle] || [])];
}

// Tous les mots d'au moins une variante doivent être présents dans le texte.
function correspond(texte, recherche) {
  const t = sansAccents(texte);
  return variantes(recherche).some((v) =>
    sansAccents(v).split(/\s+/).filter(Boolean).every((mot) => t.includes(mot))
  );
}

const arrondi = (n) => (typeof n === 'number' && Number.isFinite(n) ? Math.round(n * 100) / 100 : null);

// ---------------------------------------------------------------- MIGROS
let jetonMigros = null;
async function jetonInviteMigros(forcer = false) {
  if (jetonMigros && !forcer) return jetonMigros;
  const { headers } = await json('https://www.migros.ch/authentication/public/v1/api/guest', {
    headers: { accept: 'application/json, text/plain, */*', 'user-agent': NAVIGATEUR },
  });
  jetonMigros = headers.get('leshopch');
  if (!jetonMigros) throw new Error('jeton invité Migros introuvable');
  return jetonMigros;
}

async function migros(recherche, max) {
  const appel = async (forcer) => {
    const jeton = await jetonInviteMigros(forcer);
    const entetes = { accept: 'application/json, text/plain, */*', 'content-type': 'application/json', leshopch: jeton, 'user-agent': NAVIGATEUR };
    const { data: trouve } = await json('https://www.migros.ch/onesearch-oc-seaapi/public/v5/search', {
      method: 'POST',
      headers: entetes,
      body: JSON.stringify({ regionId: 'national', language: 'fr', productIds: [], query: recherche, sortFields: [], sortOrder: 'asc', algorithm: 'DEFAULT' }),
    });
    const ids = (trouve.productIds || []).slice(0, max);
    if (ids.length === 0) return [];
    const params = new URLSearchParams({ uids: ids.join(','), warehouseId: '1', storeType: 'OFFLINE', region: 'national', language: 'fr' });
    const { data: details } = await json(`https://www.migros.ch/product-display/public/v2/product-detail?${params}`, { headers: entetes });
    return Array.isArray(details) ? details : Object.values(details || {});
  };

  let produits;
  try {
    produits = await appel(false);
  } catch (e) {
    if (!/HTTP 40[13]/.test(e.message)) throw e;
    produits = await appel(true); // jeton expiré : on en redemande un
  }

  return produits.map((p) => {
    const offre = p.offer || {};
    const promoPrix = offre.promotionPrice?.effectiveValue;
    const normal = offre.price?.effectiveValue;
    const enPromo = typeof promoPrix === 'number' && promoPrix > 0;
    const badge = (offre.badges || []).find((b) => b.type === 'PERCENTAGE_PROMOTION');
    return {
      magasin: 'migros',
      nom: p.name || p.title || '',
      marque: p.productInformation?.mainInformation?.brand?.name || null,
      contenance: offre.quantity || null,
      prix: arrondi(enPromo ? promoPrix : normal),
      prixAvant: enPromo && normal > promoPrix ? arrondi(normal) : null,
      promo: enPromo,
      promoTexte: badge?.description || null,
      finPromo: offre.promotionDateRange?.endDate || null,
      image: p.images?.[0]?.url ? p.images[0].url.replace(/\{stack\}/g, 'original') : null,
      lien: p.migrosId ? `https://www.migros.ch/fr/product/${p.migrosId}` : `https://www.migros.ch/fr/search?query=${encodeURIComponent(recherche)}`,
    };
  });
}

// ------------------------------------------------------------------ COOP
async function coop(recherche, max) {
  const params = new URLSearchParams({ currentPage: '0', pageSize: String(max), query: 'availableOnline:false', language: 'fr' });
  const { data } = await json(`https://www.coop.ch/rest/v2/coopathome/products/search/${encodeURIComponent(recherche)}?${params}`, {
    headers: { 'user-agent': NAVIGATEUR, accept: 'application/json, text/plain, */*', 'accept-language': 'fr-CH,fr;q=0.9' },
  });
  return (data.products || []).slice(0, max).map((p) => {
    const prix = p.price?.value;
    const avant = p.originalPrice?.value;
    const enPromo = !!(p.hasPromotion || p.weekPromotion) || (avant > prix);
    return {
      magasin: 'coop',
      nom: p.title || p.name || '',
      marque: p.brand || null,
      contenance: p.content && p.contentUnit ? `${p.content} ${p.contentUnit}` : (p.quantity || null),
      prix: arrondi(prix),
      prixAvant: avant > prix ? arrondi(avant) : null,
      promo: enPromo,
      promoTexte: p.selectedPromotion?.text || null,
      finPromo: null,
      image: p.images?.[0]?.url ? (p.images[0].url.startsWith('//') ? `https:${p.images[0].url}` : p.images[0].url) : null,
      lien: p.url
        ? `https://www.coop.ch${p.url.startsWith('/') ? '' : '/'}${p.url}`
        : `https://www.coop.ch/fr/search/?text=${encodeURIComponent(recherche)}`,
    };
  });
}

// ------------------------------------------------------------------ ALDI
async function aldi(recherche, max) {
  const resultats = [];
  const vus = new Set();
  for (const v of variantes(recherche)) {
    const params = new URLSearchParams({ q: v, servicePoint: 'E172', serviceType: 'walk-in', offset: '0', limit: '16' });
    const { data } = await json(`https://api.aldi-suisse.ch/v3/product-search?${params}`, {
      headers: { 'user-agent': 'ALDI iOS App CH 9.2614.1 8', accept: '*/*', 'accept-language': 'fr_CH' },
    });
    for (const p of data.data || data.products || []) {
      if (!p.sku || vus.has(p.sku)) continue;
      vus.add(p.sku);
      resultats.push(p);
    }
    if (resultats.length >= max) break;
  }
  return resultats.slice(0, max).map((p) => {
    const avantTexte = p.price?.wasPriceDisplay;
    const avant = avantTexte ? parseFloat(String(avantTexte).replace(/[^\d.,]/g, '').replace(',', '.')) : null;
    const prix = typeof p.price?.amount === 'number' ? p.price.amount / 100 : null;
    return {
      magasin: 'aldi',
      nom: p.name || '',
      marque: p.brandName || null,
      contenance: p.sellingSize || null,
      prix: arrondi(prix),
      prixAvant: avant && prix && avant > prix ? arrondi(avant) : null,
      promo: !!avantTexte,
      promoTexte: null,
      finPromo: null,
      image: p.assets?.[0]?.url ? p.assets[0].url.replace('{width}', '400').replace('{slug}', p.sku) : null,
      lien: `https://www.aldi-suisse.ch/fr/results?q=${encodeURIComponent(p.name || recherche)}`,
    };
  });
}

// ---------------------------------------------------------------- DENNER
// Denner ne publie que ses actions en cours (pas tout l'assortiment).
const DENNER = 'https://app-api.denner.ch';
const APPLI_DENNER = 'ch.denner.mobile.Denner';
const UA_DENNER = 'DennerApp/6.1.00 (ch.denner.mobile.Denner; iOS 26.3.1) Alamofire/5.10.2';
let jetonDenner = null;
let cacheDenner = null;

async function connexionDenner() {
  if (jetonDenner) return jetonDenner;
  const entetes = { 'content-type': 'application/json', 'user-agent': UA_DENNER, accept: '*/*' };
  const { data: inscription } = await json(`${DENNER}/api/auth/m/signup`, { method: 'POST', headers: entetes, body: JSON.stringify({ appId: APPLI_DENNER }) });
  const { data: session } = await json(`${DENNER}/api/auth/m/signin`, { method: 'POST', headers: entetes, body: JSON.stringify({ appId: APPLI_DENNER, clientId: inscription.clientId }) });
  jetonDenner = session.accessToken;
  return jetonDenner;
}

async function produitsDenner() {
  if (cacheDenner && cacheDenner.expire > Date.now()) return cacheDenner.produits;
  const lire = async () => {
    const jeton = await connexionDenner();
    return json(`${DENNER}/api/m/content/v2?v=0`, { headers: { authorization: `Bearer ${jeton}`, 'user-agent': UA_DENNER, accept: '*/*', 'accept-language': 'fr' } });
  };
  let res;
  try {
    res = await lire();
  } catch (e) {
    if (!/HTTP 40[13]/.test(e.message)) throw e;
    jetonDenner = null;
    res = await lire();
  }
  const produits = res.data.products || [];
  cacheDenner = { produits, expire: Date.now() + 30 * 60 * 1000 };
  return produits;
}

const langue = (v) => (typeof v === 'string' ? v : (v?.fr || v?.de || v?.it || ''));

async function denner(recherche, max) {
  const produits = await produitsDenner();
  return produits
    .filter((p) => correspond(`${langue(p.title)} ${langue(p.description)}`, recherche))
    .slice(0, max)
    .map((p) => {
      const prix = p.priceOverride ?? p.priceDiscount;
      const avant = p.priceOrigin > 0 ? p.priceOrigin : null;
      return {
        magasin: 'denner',
        nom: langue(p.title),
        marque: null,
        contenance: langue(p.description) || null,
        prix: arrondi(prix),
        prixAvant: avant && avant > prix ? arrondi(avant) : null,
        promo: true,
        promoTexte: null,
        finPromo: p.validTo || null,
        image: typeof p.imageUrl === 'string' ? p.imageUrl : null,
        lien: 'https://www.denner.ch/fr/actions-et-assortiment/',
      };
    });
}

// ------------------------------------------------------------------ LIDL
// Lidl : seulement le prospectus de la semaine (les promos).
const LIDL = 'https://digital-leaflet.lidlplus.com/api/v1/CH';
const ENTETES_LIDL = {
  'user-agent': 'LidlSocialInternacional/16.47.15 (com.lidl.eci.lidl.plus; iOS 26.3.1) Alamofire/5.10.2',
  brand: 'Apple', app: 'com.lidl.eci.lidl.plus', 'operating-system': 'iOS', 'app-version': '16.47.15',
  'accept-language': 'FR', accept: '*/*',
};
let cacheLidl = null;

async function produitsLidl() {
  if (cacheLidl && cacheLidl.expire > Date.now()) return cacheLidl.produits;
  const { data: groupes } = await json(`${LIDL}/campaignGroups`, { headers: ENTETES_LIDL });
  const ids = (groupes.groups || []).flatMap((g) => g.campaigns || []).map((c) => c.id || c.campaignId).filter(Boolean).slice(0, 5);
  const campagnes = await Promise.all(ids.map((id) => json(`${LIDL}/campaigns/${id}`, { headers: ENTETES_LIDL }).then((r) => r.data).catch(() => null)));
  const produits = campagnes.filter(Boolean).flatMap((c) => c.products || c.items || []);
  cacheLidl = { produits, expire: Date.now() + 30 * 60 * 1000 };
  return produits;
}

async function lidl(recherche, max) {
  const produits = await produitsLidl();
  return produits
    .filter((p) => correspond(`${p.title || ''} ${p.subtitle || ''} ${p.description || ''}`, recherche))
    .slice(0, max)
    .map((p) => {
      const prix = p.mainPrice?.price ?? p.price?.price;
      const avant = p.mainPrice?.oldPrice ?? p.price?.oldPrice;
      return {
        magasin: 'lidl',
        nom: p.title || '',
        marque: p.brand || null,
        contenance: p.subtitle || p.additionalInfo || null,
        prix: arrondi(prix),
        prixAvant: avant > prix ? arrondi(avant) : null,
        promo: true,
        promoTexte: null,
        finPromo: p.validUntil || null,
        image: p.imageUrl || p.imageUrls?.[0] || null,
        lien: `https://www.lidl.ch/q/fr-CH/search?q=${encodeURIComponent(p.title || recherche)}`,
      };
    });
}

// ---------------------------------------------------------------- OTTO'S
// Otto's : tout l'assortiment (alimentation, ménage…), prix du shop en ligne.
const CHAMPS_OTTOS = 'products(code,name,brand,url,unitName,price(FULL),insteadOfPrice(FULL),images(DEFAULT)),pagination(DEFAULT)';

async function ottos(recherche, max) {
  const params = new URLSearchParams({ query: `${recherche}:relevance`, pageSize: String(max), currentPage: '0', lang: 'fr', curr: 'CHF', fields: CHAMPS_OTTOS });
  const { data } = await json(`https://api.ottos.ch/occ/v2/ottos/products/search?${params}`, {
    headers: { 'user-agent': NAVIGATEUR, accept: 'application/json, text/plain, */*', 'accept-language': 'fr-CH,fr;q=0.9' },
  });
  return (data.products || []).slice(0, max).map((p) => {
    const prix = p.price?.value;
    const avant = p.insteadOfPrice?.value;
    const enPromo = avant > prix;
    const image = (p.images || []).find((i) => i.imageType === 'PRIMARY') || (p.images || [])[0];
    return {
      magasin: 'ottos',
      nom: String(p.name || '').replace(/<[^>]+>/g, '').trim(),
      marque: p.brand || null,
      contenance: p.unitName || null,
      prix: arrondi(prix),
      prixAvant: enPromo ? arrondi(avant) : null,
      promo: enPromo,
      promoTexte: null,
      finPromo: null,
      image: image?.url ? (image.url.startsWith('http') ? image.url : `https://api.ottos.ch${image.url}`) : null,
      lien: p.url
        ? `https://www.ottos.ch${p.url.startsWith('/') ? '' : '/'}${p.url}`
        : `https://www.ottos.ch/fr/search/?text=${encodeURIComponent(recherche)}`,
    };
  });
}

// ------------------------------------------------------------- VOLG SHOP
// Volg shop en ligne (boutique WooCommerce, API publique standard).
const attribut = (attrs, motif) => (attrs || []).find((a) => a.name && motif.test(a.name))?.terms?.[0]?.name || null;

async function volg(recherche, max) {
  const resultats = [];
  const vus = new Set();
  for (const v of variantes(recherche)) {
    const params = new URLSearchParams({ search: v, per_page: String(max), page: '1' });
    const { data } = await json(`https://www.volgshop.ch/wp-json/wc/store/v1/products?${params}`, {
      headers: { 'user-agent': NAVIGATEUR, accept: 'application/json' },
    });
    for (const p of Array.isArray(data) ? data : []) {
      if (vus.has(p.id)) continue;
      vus.add(p.id);
      resultats.push(p);
    }
    if (resultats.length >= max) break;
  }
  return resultats.slice(0, max).map((p) => {
    const div = Math.pow(10, p.prices?.currency_minor_unit ?? 2);
    const prix = parseFloat(p.prices?.price) / div;
    const avant = parseFloat(p.prices?.regular_price) / div;
    const enPromo = p.on_sale === true && avant > prix;
    return {
      magasin: 'volg',
      nom: String(p.name || '').replace(/&amp;/g, '&').replace(/&#8217;/g, '’'),
      marque: p.brands?.[0]?.name || null,
      contenance: attribut(p.attributes, /menge|gr[oö]sse|inhalt|contenu/i),
      prix: arrondi(prix),
      prixAvant: enPromo ? arrondi(avant) : null,
      promo: enPromo,
      promoTexte: null,
      finPromo: null,
      image: p.images?.[0]?.src || null,
      lien: p.permalink || `https://www.volgshop.ch/?s=${encodeURIComponent(recherche)}`,
    };
  });
}

export const MAGASINS = { migros, coop, aldi, denner, lidl, ottos, volg };
