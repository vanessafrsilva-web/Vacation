// =====================================================================
// Lecture des contenances ("6 x 50 cl", "24 rouleaux", "1,5 l"…) et calcul
// d'un prix comparable : par litre, par kilo ou par pièce/rouleau.
// =====================================================================

const UNITES = {
  ml: { type: 'l', facteur: 0.001 },
  cl: { type: 'l', facteur: 0.01 },
  dl: { type: 'l', facteur: 0.1 },
  l: { type: 'l', facteur: 1 },
  lt: { type: 'l', facteur: 1 },
  g: { type: 'kg', facteur: 0.001 },
  gr: { type: 'kg', facteur: 0.001 },
  kg: { type: 'kg', facteur: 1 },
  rouleau: { type: 'piece', facteur: 1 },
  rouleaux: { type: 'piece', facteur: 1 },
  rollen: { type: 'piece', facteur: 1 },
  rolle: { type: 'piece', facteur: 1 },
  pieces: { type: 'piece', facteur: 1 },
  piece: { type: 'piece', facteur: 1 },
  pcs: { type: 'piece', facteur: 1 },
  pce: { type: 'piece', facteur: 1 },
  stk: { type: 'piece', facteur: 1 },
  stuck: { type: 'piece', facteur: 1 },
  er: { type: 'piece', facteur: 1 },
};

const nombre = (s) => parseFloat(String(s).replace(',', '.'));

const sansAccents = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

// Renvoie { type: 'l' | 'kg' | 'piece', quantite } ou null.
export function lireQuantite(...textes) {
  for (const brut of textes) {
    if (!brut) continue;
    const t = sansAccents(brut);

    // "6 x 50 cl", "10x33cl", "4 x 1.5 l"
    const multi = t.match(/(\d+)\s*[x×]\s*(\d+(?:[.,]\d+)?)\s*(ml|cl|dl|lt|l|kg|gr|g)\b/);
    if (multi) {
      const u = UNITES[multi[3]];
      return { type: u.type, quantite: nombre(multi[1]) * nombre(multi[2]) * u.facteur };
    }

    // "50 cl", "1,5 l", "500 g", "24 rouleaux", "8 pièces", "6er"
    const simple = t.match(/(\d+(?:[.,]\d+)?)\s*(ml|cl|dl|lt|l|kg|gr|g|rouleaux|rouleau|rollen|rolle|pieces|piece|pcs|pce|stk|stuck|er)\b/);
    if (simple) {
      const u = UNITES[simple[2]];
      const q = nombre(simple[1]) * u.facteur;
      if (q > 0) return { type: u.type, quantite: q };
    }
  }
  return null;
}

const LIBELLES = { l: 'litre', kg: 'kg', piece: 'pièce' };

export function prixUnitaire(prix, quantite) {
  if (!quantite || !(prix > 0) || !(quantite.quantite > 0)) return null;
  return {
    valeur: Math.round((prix / quantite.quantite) * 100) / 100,
    unite: LIBELLES[quantite.type],
  };
}

export { sansAccents };
