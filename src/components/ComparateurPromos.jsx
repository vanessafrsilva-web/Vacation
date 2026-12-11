import { useState, useEffect } from 'react';
import { IconPlus, IconX, IconSearch, IconExternalLink, IconDiscount2, IconTrophy } from '@tabler/icons-react';

// =====================================================================
// COMPARATEUR DE PROMOS — tu tapes ta liste (bière, papier WC…), l'app
// demande les prix à Migros, Coop, Aldi, Denner et Lidl via /api/promos,
// puis classe les articles du moins cher au plus cher (au litre, au kilo
// ou au rouleau quand c'est possible), avec le lien vers chaque offre.
//
// La liste est gardée sur ce téléphone (localStorage).
// =====================================================================

const MAGASINS = [
  { id: 'migros', nom: 'Migros', couleur: '#E65100', fond: '#FFF3E0' },
  { id: 'coop', nom: 'Coop', couleur: '#D32F2F', fond: '#FDECEA' },
  { id: 'aldi', nom: 'Aldi', couleur: '#1565C0', fond: '#E8F0FB' },
  { id: 'denner', nom: 'Denner', couleur: '#B71C1C', fond: '#FBE9E7' },
  { id: 'lidl', nom: 'Lidl', couleur: '#0050AA', fond: '#FFF8D6' },
  { id: 'ottos', nom: "Otto's", couleur: '#C2185B', fond: '#FCE4EC' },
  { id: 'volg', nom: 'Volg (en ligne)', couleur: '#C62828', fond: '#FFF3E0' },
];
const INFO_MAGASIN = Object.fromEntries(MAGASINS.map((m) => [m.id, m]));

// Magasins sans prix automatiques (sites protégés) : on propose juste un
// lien qui ouvre leur recherche pour l'article.
const LIENS_RECHERCHE = [
  { nom: 'Galaxus', url: (q) => `https://www.galaxus.ch/fr/search?q=${encodeURIComponent(q)}` },
  { nom: 'Landi', url: (q) => `https://duckduckgo.com/?q=${encodeURIComponent(`site:landi.ch ${q}`)}` },
];

const ACCENT = '#B8863C';
const ACCENT_BG = '#F1E8D8';
const ROUGE = '#B3453A';
const VERT = '#16A06B';
const SERIF = "'Playfair Display', Georgia, serif";

const CLE_LISTE = 'promos_liste';
const CLE_MAGASINS = 'promos_magasins';

const carte = { backgroundColor: '#FFFFFF', border: '1px solid #E8DFCF', borderRadius: '16px', padding: '14px', marginBottom: '14px' };
const titreCarte = { margin: '0 0 10px 0', fontSize: '11.5px', fontWeight: '800', color: '#8A7B68', letterSpacing: '1.5px' };

// Ajoute les nouveaux magasins à une sélection enregistrée avant leur arrivée.
const NOUVEAUX_MAGASINS = ['ottos', 'volg'];

const lireLocal = (cle, defaut) => {
  try {
    const v = JSON.parse(localStorage.getItem(cle));
    return Array.isArray(v) ? v : defaut;
  } catch {
    return defaut;
  }
};

const chf = (n) => (typeof n === 'number' ? n.toFixed(2) : '–');

const dateCourte = (iso) => {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d.toLocaleDateString('fr-CH', { day: 'numeric', month: 'short' });
};

function Puce({ actif, couleur, fond, onClick, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      style={{
        padding: '7px 12px', borderRadius: '999px', fontSize: '12px', fontWeight: '700', cursor: 'pointer',
        border: actif ? `1.5px solid ${couleur}` : '1.5px solid #E8DFCF',
        backgroundColor: actif ? fond : '#FFFFFF',
        color: actif ? couleur : '#B5A793'
      }}
    >
      {children}
    </button>
  );
}

function LigneArticle({ a, meilleur }) {
  const m = INFO_MAGASIN[a.magasin] || { nom: a.magasin, couleur: '#8A7B68', fond: '#F1E8D8' };
  const fin = dateCourte(a.finPromo);
  return (
    <a
      href={a.lien}
      target="_blank"
      rel="noopener noreferrer"
      style={{
        display: 'flex', gap: '11px', alignItems: 'center', padding: '10px', borderRadius: '13px', textDecoration: 'none',
        border: meilleur ? `1.5px solid ${VERT}` : '1px solid #F1E8D8', backgroundColor: meilleur ? '#F0FAF5' : '#FFFFFF', marginBottom: '8px'
      }}
    >
      <div style={{ flexShrink: 0, width: '52px', height: '52px', borderRadius: '10px', backgroundColor: '#FAF6EF', overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        {a.image
          ? <img src={a.image} alt="" loading="lazy" style={{ width: '100%', height: '100%', objectFit: 'contain' }} onError={(e) => { e.currentTarget.style.display = 'none'; }} />
          : <IconDiscount2 size={20} color="#D8CCB8" />}
      </div>

      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: 'flex', gap: '5px', alignItems: 'center', flexWrap: 'wrap', marginBottom: '3px' }}>
          <span style={{ fontSize: '10.5px', fontWeight: '800', color: m.couleur, backgroundColor: m.fond, padding: '2px 7px', borderRadius: '6px' }}>{m.nom}</span>
          {a.promo && <span style={{ fontSize: '10.5px', fontWeight: '800', color: '#FFFFFF', backgroundColor: ROUGE, padding: '2px 7px', borderRadius: '6px' }}>{a.promoTexte || 'Promo'}</span>}
          {meilleur && <span style={{ fontSize: '10.5px', fontWeight: '800', color: VERT, display: 'inline-flex', alignItems: 'center', gap: '3px' }}><IconTrophy size={12} /> Meilleur prix</span>}
        </div>
        <p style={{ margin: 0, fontSize: '13.5px', fontWeight: '700', color: '#2B2420', lineHeight: '1.3', overflow: 'hidden', textOverflow: 'ellipsis', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' }}>
          {a.nom}
        </p>
        <p style={{ margin: '2px 0 0 0', fontSize: '11.5px', color: '#8A7B68' }}>
          {[a.marque, a.contenance].filter(Boolean).join(' · ')}
          {fin ? ` · jusqu'au ${fin}` : ''}
        </p>
      </div>

      <div style={{ flexShrink: 0, textAlign: 'right' }}>
        <p style={{ margin: 0, fontSize: '16px', fontWeight: '800', color: a.promo ? ROUGE : '#2B2420' }}>{chf(a.prix)}</p>
        {a.prixAvant && <p style={{ margin: 0, fontSize: '11.5px', color: '#B5A793', textDecoration: 'line-through' }}>{chf(a.prixAvant)}</p>}
        {a.prixUnitaire && <p style={{ margin: '1px 0 0 0', fontSize: '11px', color: '#8A7B68' }}>{chf(a.prixUnitaire.valeur)}/{a.prixUnitaire.unite}</p>}
        <IconExternalLink size={13} color="#B5A793" style={{ marginTop: '3px' }} />
      </div>
    </a>
  );
}

function ResultatsArticle({ terme, etat, promosSeulement }) {
  const [toutVoir, setToutVoir] = useState(false);

  if (!etat || etat.chargement) {
    return (
      <div style={carte}>
        <p style={titreCarte}>{terme.toUpperCase()}</p>
        <p style={{ margin: 0, fontSize: '13px', color: '#B5A793' }}>Recherche dans les magasins…</p>
      </div>
    );
  }

  if (etat.erreur) {
    return (
      <div style={carte}>
        <p style={titreCarte}>{terme.toUpperCase()}</p>
        <p style={{ margin: 0, fontSize: '13px', color: ROUGE }}>{etat.erreur}</p>
      </div>
    );
  }

  const articles = (etat.articles || []).filter((a) => !promosSeulement || a.promo);
  const affiches = toutVoir ? articles : articles.slice(0, 6);
  const enPanne = Object.keys(etat.erreurs || {});

  return (
    <div style={carte}>
      <p style={titreCarte}>{terme.toUpperCase()} · {articles.length} RÉSULTAT{articles.length > 1 ? 'S' : ''}</p>

      {articles.length === 0 && (
        <p style={{ margin: '0 0 6px 0', fontSize: '13px', color: '#B5A793' }}>
          {promosSeulement ? 'Aucune promo trouvée pour cet article cette semaine.' : 'Rien trouvé. Essaie un mot plus simple (ex. « bière » plutôt que « bière blonde 50 cl »).'}
        </p>
      )}

      {affiches.map((a, i) => <LigneArticle key={`${a.magasin}-${a.lien}-${i}`} a={a} meilleur={i === 0} />)}

      {articles.length > 6 && (
        <button
          type="button"
          onClick={() => setToutVoir(!toutVoir)}
          style={{ width: '100%', padding: '9px', border: 'none', background: 'none', color: ACCENT, fontWeight: '700', fontSize: '12.5px', cursor: 'pointer' }}
        >
          {toutVoir ? 'Voir moins' : `Voir les ${articles.length - 6} autres`}
        </button>
      )}

      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '6px', marginTop: '8px' }}>
        <span style={{ fontSize: '11px', color: '#8A7B68', fontWeight: '700' }}>Chercher aussi sur</span>
        {LIENS_RECHERCHE.map((l) => (
          <a
            key={l.nom}
            href={l.url(terme)}
            target="_blank"
            rel="noopener noreferrer"
            style={{ display: 'inline-flex', alignItems: 'center', gap: '3px', padding: '4px 9px', borderRadius: '999px', border: '1px solid #E8DFCF', color: '#2B2420', fontSize: '11.5px', fontWeight: '700', textDecoration: 'none' }}
          >
            {l.nom} <IconExternalLink size={11} color="#B5A793" />
          </a>
        ))}
      </div>

      {enPanne.length > 0 && (
        <p style={{ margin: '6px 0 0 0', fontSize: '11px', color: '#B5A793' }}>
          Pas de réponse de : {enPanne.map((m) => INFO_MAGASIN[m]?.nom || m).join(', ')}
        </p>
      )}
    </div>
  );
}

export function ComparateurPromos() {
  const [liste, setListe] = useState(() => lireLocal(CLE_LISTE, []));
  const [magasins, setMagasins] = useState(() => {
    const enregistres = lireLocal(CLE_MAGASINS, MAGASINS.map((m) => m.id));
    if (localStorage.getItem('promos_magasins_v2')) return enregistres;
    localStorage.setItem('promos_magasins_v2', '1');
    return [...new Set([...enregistres, ...NOUVEAUX_MAGASINS])];
  });
  const [saisie, setSaisie] = useState('');
  const [promosSeulement, setPromosSeulement] = useState(false);
  const [resultats, setResultats] = useState({}); // { terme: { chargement, articles, erreurs, erreur } }

  useEffect(() => { localStorage.setItem(CLE_LISTE, JSON.stringify(liste)); }, [liste]);
  useEffect(() => { localStorage.setItem(CLE_MAGASINS, JSON.stringify(magasins)); }, [magasins]);

  const ajouter = (e) => {
    e.preventDefault();
    // On accepte aussi plusieurs articles d'un coup : "bière, papier WC"
    const nouveaux = saisie.split(/[,;\n]/).map((s) => s.trim()).filter(Boolean);
    if (nouveaux.length === 0) return;
    setListe((prev) => [...prev, ...nouveaux.filter((n) => !prev.some((p) => p.toLowerCase() === n.toLowerCase()))]);
    setSaisie('');
  };

  const retirer = (terme) => {
    setListe((prev) => prev.filter((t) => t !== terme));
    setResultats((prev) => {
      const copie = { ...prev };
      delete copie[terme];
      return copie;
    });
  };

  const basculerMagasin = (id) => {
    setMagasins((prev) => (prev.includes(id) ? prev.filter((m) => m !== id) : [...prev, id]));
  };

  const comparer = () => {
    if (magasins.length === 0) return;
    setResultats(Object.fromEntries(liste.map((t) => [t, { chargement: true }])));
    liste.forEach(async (terme) => {
      try {
        const params = new URLSearchParams({ q: terme, magasins: magasins.join(',') });
        const res = await fetch(`/api/promos?${params}`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        setResultats((prev) => ({ ...prev, [terme]: { articles: data.articles, erreurs: data.erreurs } }));
      } catch {
        setResultats((prev) => ({ ...prev, [terme]: { erreur: 'Impossible de joindre le comparateur. Réessaie dans un moment.' } }));
      }
    });
  };

  const enCours = Object.values(resultats).some((r) => r.chargement);

  return (
    <div>
      <div style={carte}>
        <p style={titreCarte}>MA LISTE</p>
        <form onSubmit={ajouter} style={{ display: 'flex', gap: '8px', marginBottom: liste.length ? '12px' : 0 }}>
          <input
            value={saisie}
            onChange={(e) => setSaisie(e.target.value)}
            placeholder="ex. bière, papier WC"
            style={{ flex: 1, padding: '11px 12px', borderRadius: '12px', border: '1px solid #E8DFCF', backgroundColor: '#FFFFFF', color: '#2B2420', fontSize: '16px', outline: 'none', fontFamily: 'inherit', minWidth: 0 }}
          />
          <button type="submit" aria-label="Ajouter" style={{ flexShrink: 0, width: '44px', borderRadius: '12px', border: 'none', backgroundColor: ACCENT, color: '#FFFFFF', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <IconPlus size={20} />
          </button>
        </form>

        {liste.length > 0 && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '7px' }}>
            {liste.map((t) => (
              <span key={t} style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', padding: '6px 6px 6px 11px', borderRadius: '999px', backgroundColor: ACCENT_BG, color: '#2B2420', fontSize: '13px', fontWeight: '600' }}>
                {t}
                <button type="button" onClick={() => retirer(t)} aria-label={`Retirer ${t}`} style={{ border: 'none', background: 'none', color: '#8A7B68', cursor: 'pointer', padding: '1px', display: 'flex' }}>
                  <IconX size={14} />
                </button>
              </span>
            ))}
          </div>
        )}
      </div>

      <div style={carte}>
        <p style={titreCarte}>MAGASINS</p>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '7px', marginBottom: '10px' }}>
          {MAGASINS.map((m) => (
            <Puce key={m.id} actif={magasins.includes(m.id)} couleur={m.couleur} fond={m.fond} onClick={() => basculerMagasin(m.id)}>
              {m.nom}
            </Puce>
          ))}
        </div>
        <Puce actif={promosSeulement} couleur={ROUGE} fond="#FEF2F2" onClick={() => setPromosSeulement(!promosSeulement)}>
          {promosSeulement ? '✓ ' : ''}Promos seulement
        </Puce>
        <p style={{ margin: '10px 0 0 0', fontSize: '11px', color: '#B5A793', lineHeight: '1.4' }}>
          Denner et Lidl ne montrent que leurs actions de la semaine. Migros, Coop, Otto's et Volg : prix de leur shop en ligne, ils peuvent varier un peu en magasin.
        </p>
      </div>

      <button
        type="button"
        onClick={comparer}
        disabled={liste.length === 0 || magasins.length === 0 || enCours}
        style={{
          width: '100%', padding: '14px', borderRadius: '14px', border: 'none', marginBottom: '16px',
          backgroundColor: liste.length === 0 || magasins.length === 0 ? '#E8DFCF' : '#2B2420', color: '#FFFFFF',
          fontSize: '15px', fontWeight: '800', cursor: liste.length === 0 ? 'default' : 'pointer',
          display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', fontFamily: SERIF
        }}
      >
        <IconSearch size={18} /> {enCours ? 'Recherche…' : 'Comparer les prix'}
      </button>

      {liste.filter((t) => resultats[t]).map((t) => (
        <ResultatsArticle key={t} terme={t} etat={resultats[t]} promosSeulement={promosSeulement} />
      ))}
    </div>
  );
}
