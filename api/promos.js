// =====================================================================
// GET /api/promos?q=bière&magasins=migros,coop,aldi,denner,lidl
//
// Fonction serveur Vercel : interroge les magasins en parallèle (le
// navigateur ne peut pas le faire lui-même à cause des règles CORS) et
// renvoie une liste triée du moins cher au plus cher, au litre / kilo /
// rouleau quand la contenance est lisible.
// =====================================================================

import { MAGASINS } from './_lib/magasins.js';
import { lireQuantite, prixUnitaire } from './_lib/quantite.js';

const MAX_PAR_MAGASIN = 8;

export default async function handler(req, res) {
  const recherche = String(req.query?.q || '').trim().slice(0, 80);
  if (!recherche) {
    res.status(400).json({ erreur: 'Paramètre q manquant' });
    return;
  }

  const demandes = String(req.query?.magasins || Object.keys(MAGASINS).join(','))
    .split(',')
    .map((m) => m.trim().toLowerCase())
    .filter((m) => MAGASINS[m]);

  const reponses = await Promise.allSettled(demandes.map((m) => MAGASINS[m](recherche, MAX_PAR_MAGASIN)));

  const erreurs = {};
  const articles = [];
  reponses.forEach((r, i) => {
    const magasin = demandes[i];
    if (r.status === 'rejected') {
      erreurs[magasin] = r.reason?.name === 'AbortError' ? 'trop lent à répondre' : String(r.reason?.message || r.reason);
      console.error(`[promos] ${magasin}:`, erreurs[magasin]);
      return;
    }
    for (const a of r.value) {
      if (!(a.prix > 0) || !a.nom) continue;
      const quantite = lireQuantite(a.contenance, a.nom);
      articles.push({ ...a, prixUnitaire: prixUnitaire(a.prix, quantite) });
    }
  });

  // Tri : d'abord par prix unitaire (si connu), sinon par prix.
  articles.sort((a, b) => {
    const ua = a.prixUnitaire, ub = b.prixUnitaire;
    if (ua && ub && ua.unite === ub.unite) return ua.valeur - ub.valeur;
    if (ua && !ub) return -1;
    if (!ua && ub) return 1;
    return a.prix - b.prix;
  });

  // Les prix bougent peu dans la journée : le CDN de Vercel garde la
  // réponse 1 h, et la ressert pendant qu'il en prépare une nouvelle.
  res.setHeader('Cache-Control', 's-maxage=3600, stale-while-revalidate=86400');
  res.status(200).json({ recherche, articles, erreurs, misAJour: new Date().toISOString() });
}
