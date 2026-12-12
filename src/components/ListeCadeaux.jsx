import { useState, useEffect, useMemo, useRef } from 'react';
import { db } from '../firebase';
import {
  collection, query, where, onSnapshot, addDoc, updateDoc, deleteDoc, doc, serverTimestamp
} from 'firebase/firestore';
import { IconPlus, IconTrash, IconX, IconChevronDown, IconPencil } from '@tabler/icons-react';

// =====================================================================
// LISTE DE CADEAUX — pour chaque personne, ses cadeaux avec un statut
// simple : à acheter → commandé (pas encore là) → reçu (il est là) → offert.
// Un tap sur le statut le fait avancer d'un cran ; un tap sur le cadeau
// l'ouvre pour le modifier.
//
// Données : cadeaux/{id}
//   uid, personne, nom, prix (nombre | null), statut, createdAt
// =====================================================================

const STATUTS = [
  { id: 'a_acheter', label: 'À acheter', emoji: '🛒', couleur: '#B3453A', fond: '#FEF2F2' },
  { id: 'commande', label: 'Commandé, pas là', emoji: '📦', couleur: '#B8863C', fond: '#FBF3E3' },
  { id: 'recu', label: 'Reçu, il est là', emoji: '🏠', couleur: '#6E8AA6', fond: '#EEF2F0' },
  { id: 'offert', label: 'Offert', emoji: '🎁', couleur: '#16A06B', fond: '#E6F9F1' }
];
const INFO_STATUT = Object.fromEntries(STATUTS.map((s) => [s.id, s]));
const statutSuivant = (id) => {
  const i = STATUTS.findIndex((s) => s.id === id);
  return STATUTS[(i + 1) % STATUTS.length].id;
};

const ACCENT = '#C2707D';
const ACCENT_BG = '#F8EFF2';
const SERIF = "'Playfair Display', Georgia, serif";

const inputStyle = {
  width: '100%', padding: '11px 12px', borderRadius: '12px', border: '1px solid #E8DFCF',
  backgroundColor: '#FFFFFF', color: '#2B2420', fontSize: '15px', outline: 'none',
  boxSizing: 'border-box', fontFamily: 'inherit'
};
const labelStyle = { fontSize: '11px', color: '#8A7B68', fontWeight: '700', display: 'block', marginBottom: '5px' };

export function ListeCadeaux({ utilisateur }) {
  const [cadeaux, setCadeaux] = useState([]);
  const [showForm, setShowForm] = useState(false);
  const [idEnEdition, setIdEnEdition] = useState(null);
  const formRef = useRef(null);
  const [personne, setPersonne] = useState('');
  const [nom, setNom] = useState('');
  const [prix, setPrix] = useState('');
  const [statut, setStatut] = useState('a_acheter');
  const [filtre, setFiltre] = useState('tous');
  const [fermees, setFermees] = useState({}); // personnes repliées

  useEffect(() => {
    if (!utilisateur?.uid) return;
    const q = query(collection(db, 'cadeaux'), where('uid', '==', utilisateur.uid));
    const unsub = onSnapshot(q, (snap) => {
      setCadeaux(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    }, (error) => console.error('Erreur de lecture des cadeaux :', error));
    return () => unsub();
  }, [utilisateur?.uid]);

  const personnes = useMemo(
    () => [...new Set(cadeaux.map((c) => c.personne).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'fr')),
    [cadeaux]
  );

  const groupes = useMemo(() => {
    const visibles = filtre === 'tous' ? cadeaux : cadeaux.filter((c) => c.statut === filtre);
    const parPersonne = {};
    visibles.forEach((c) => {
      (parPersonne[c.personne] = parPersonne[c.personne] || []).push(c);
    });
    const ordre = (c) => STATUTS.findIndex((s) => s.id === c.statut);
    return Object.keys(parPersonne)
      .sort((a, b) => a.localeCompare(b, 'fr'))
      .map((p) => ({ personne: p, items: parPersonne[p].sort((a, b) => ordre(a) - ordre(b)) }));
  }, [cadeaux, filtre]);

  const compteurs = useMemo(() => {
    const c = Object.fromEntries(STATUTS.map((s) => [s.id, 0]));
    cadeaux.forEach((x) => { if (c[x.statut] !== undefined) c[x.statut] += 1; });
    return c;
  }, [cadeaux]);

  const total = useMemo(() => cadeaux.reduce((s, c) => s + (c.prix || 0), 0), [cadeaux]);

  const montrerForm = () => {
    setShowForm(true);
    setTimeout(() => formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
  };

  const ouvrirForm = (pourPersonne = '') => {
    setIdEnEdition(null);
    setPersonne(pourPersonne); setNom(''); setPrix(''); setStatut('a_acheter');
    montrerForm();
  };

  const commencerEdition = (c) => {
    setIdEnEdition(c.id);
    setPersonne(c.personne || ''); setNom(c.nom || '');
    setPrix(c.prix != null ? String(c.prix) : ''); setStatut(c.statut || 'a_acheter');
    montrerForm();
  };

  const fermerForm = () => { setShowForm(false); setIdEnEdition(null); };

  const enregistrer = async (e) => {
    e.preventDefault();
    if (!personne.trim()) return;
    const donnees = {
      personne: personne.trim(),
      nom: nom.trim(),
      prix: prix ? parseFloat(prix) : null,
      statut
    };
    try {
      if (idEnEdition) {
        await updateDoc(doc(db, 'cadeaux', idEnEdition), donnees);
        fermerForm();
      } else {
        await addDoc(collection(db, 'cadeaux'), { ...donnees, uid: utilisateur.uid, createdAt: serverTimestamp() });
        setPersonne(''); setNom(''); setPrix(''); setStatut('a_acheter');
      }
    } catch (error) {
      console.error("Erreur d'ajout :", error);
      alert("Le cadeau n'a pas pu être enregistré.");
    }
  };

  const avancer = async (c) => {
    try {
      await updateDoc(doc(db, 'cadeaux', c.id), { statut: statutSuivant(c.statut) });
    } catch (error) {
      console.error('Erreur de mise à jour :', error);
    }
  };

  const supprimer = async (c) => {
    if (!window.confirm(`Supprimer « ${c.nom || `l’idée pour ${c.personne}`} » ?`)) return;
    try {
      await deleteDoc(doc(db, 'cadeaux', c.id));
      if (idEnEdition === c.id) fermerForm();
    } catch (error) {
      console.error('Erreur de suppression :', error);
    }
  };

  return (
    <div>
      {/* Résumé + filtre par statut */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '6px', marginBottom: '14px' }}>
        {STATUTS.map((s) => {
          const actif = filtre === s.id;
          return (
            <button
              key={s.id}
              onClick={() => setFiltre(actif ? 'tous' : s.id)}
              style={{
                padding: '9px 4px', borderRadius: '13px', cursor: 'pointer', textAlign: 'center',
                border: actif ? `1.5px solid ${s.couleur}` : '1.5px solid #E8DFCF',
                backgroundColor: actif ? s.fond : '#FFFFFF'
              }}
            >
              <div style={{ fontSize: '17px', fontWeight: '800', color: s.couleur }}>{compteurs[s.id]}</div>
              <div style={{ fontSize: '10.5px', fontWeight: '700', color: '#8A7B68', lineHeight: '1.25' }}>{s.emoji} {s.label}</div>
            </button>
          );
        })}
      </div>

      {total > 0 && (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 16px', borderRadius: '14px', backgroundColor: '#2B2420', marginBottom: '14px' }}>
          <span style={{ fontSize: '13px', color: '#D9CDB8', fontWeight: '700' }}>Budget cadeaux</span>
          <span style={{ fontSize: '16px', color: '#FFFFFF', fontWeight: '800' }}>{total.toFixed(2)} CHF</span>
        </div>
      )}

      {showForm ? (
        <form ref={formRef} onSubmit={enregistrer} style={{ scrollMarginTop: '90px',  backgroundColor: '#FFFFFF', padding: '16px', borderRadius: '18px', border: '1px solid #E8DFCF', marginBottom: '16px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
            <span style={{ fontSize: '15px', fontWeight: '800', color: '#2B2420' }}>{idEnEdition ? 'Modifier le cadeau' : 'Nouveau cadeau'}</span>
            <button type="button" onClick={fermerForm} aria-label="Fermer" style={{ border: 'none', background: 'none', color: '#8A7B68', cursor: 'pointer' }}><IconX size={18} /></button>
          </div>

          <label style={labelStyle}>Pour qui <span style={{ color: '#B3453A' }}>*</span></label>
          <input type="text" list="cadeaux-personnes" placeholder="ex: Maman" value={personne} onChange={(e) => setPersonne(e.target.value)} style={{ ...inputStyle, marginBottom: '10px' }} required />
          <datalist id="cadeaux-personnes">
            {personnes.map((p) => <option key={p} value={p} />)}
          </datalist>

          <label style={labelStyle}>Cadeau (optionnel, si tu ne sais pas encore)</label>
          <input type="text" placeholder="ex: Écharpe en laine" value={nom} onChange={(e) => setNom(e.target.value)} style={{ ...inputStyle, marginBottom: '10px' }} />

          <label style={labelStyle}>Prix (optionnel)</label>
          <input type="number" step="0.05" inputMode="decimal" placeholder="CHF" value={prix} onChange={(e) => setPrix(e.target.value)} style={{ ...inputStyle, marginBottom: '10px' }} />

          <label style={labelStyle}>Statut</label>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '7px', marginBottom: '14px' }}>
            {STATUTS.map((s) => (
              <button key={s.id} type="button" onClick={() => setStatut(s.id)} style={{
                padding: '9px 6px', borderRadius: '11px', fontSize: '12px', fontWeight: '700', cursor: 'pointer',
                border: statut === s.id ? `1.5px solid ${s.couleur}` : '1.5px solid #E8DFCF',
                backgroundColor: statut === s.id ? s.fond : '#F7F1E8', color: statut === s.id ? s.couleur : '#8A7B68'
              }}>
                {s.emoji} {s.label}
              </button>
            ))}
          </div>

          <button type="submit" style={{ width: '100%', padding: '13px', borderRadius: '12px', border: 'none', backgroundColor: '#2B2420', color: '#FFF', fontWeight: '800', fontSize: '14px', cursor: 'pointer' }}>
            {idEnEdition ? 'Enregistrer' : 'Ajouter'}
          </button>
          {idEnEdition && (
            <button type="button" onClick={fermerForm} style={{ width: '100%', marginTop: '8px', padding: '11px', borderRadius: '12px', border: '1px solid #E8DFCF', backgroundColor: '#FFFFFF', color: '#8A7B68', fontWeight: '700', fontSize: '13.5px', cursor: 'pointer' }}>
              Annuler
            </button>
          )}
        </form>
      ) : (
        <button onClick={() => ouvrirForm()} style={{ width: '100%', padding: '14px', backgroundColor: ACCENT, color: '#FFF', border: 'none', borderRadius: '16px', fontWeight: '800', cursor: 'pointer', fontSize: '14.5px', display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '8px', marginBottom: '16px' }}>
          <IconPlus size={18} /> Ajouter un cadeau
        </button>
      )}

      {groupes.length === 0 ? (
        <div style={{ padding: '40px 20px', textAlign: 'center', backgroundColor: '#FFFFFF', borderRadius: '20px', border: '1px dashed #E8DFCF', color: '#B5A793', fontSize: '13.5px' }}>
          {cadeaux.length === 0 ? 'Aucun cadeau pour l’instant. Ajoute une personne et une idée !' : 'Aucun cadeau avec ce statut.'}
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {groupes.map(({ personne: p, items }) => {
            const ferme = !!fermees[p];
            const restants = items.filter((c) => c.statut !== 'offert').length;
            return (
              <div key={p} style={{ backgroundColor: '#FFFFFF', border: '1px solid #E8DFCF', borderRadius: '16px', padding: '12px 14px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <div
                    onClick={() => setFermees({ ...fermees, [p]: !ferme })}
                    style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer' }}
                  >
                    <div style={{ width: '34px', height: '34px', borderRadius: '11px', backgroundColor: ACCENT_BG, color: ACCENT, display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: '800', fontSize: '15px', flexShrink: 0 }}>
                      {p.charAt(0).toUpperCase()}
                    </div>
                    <div style={{ minWidth: 0 }}>
                      <p style={{ margin: 0, fontSize: '15.5px', fontWeight: '800', color: '#2B2420', fontFamily: SERIF }}>{p}</p>
                      <p style={{ margin: 0, fontSize: '11.5px', color: '#8A7B68' }}>
                        {items.length} cadeau{items.length > 1 ? 'x' : ''}{restants > 0 && restants < items.length ? ` · ${restants} en cours` : ''}
                      </p>
                    </div>
                    <IconChevronDown size={16} color="#B5A793" style={{ transform: ferme ? 'rotate(-90deg)' : 'none', transition: 'transform 0.15s' }} />
                  </div>
                  <button onClick={() => ouvrirForm(p)} aria-label={`Ajouter un cadeau pour ${p}`} style={{ width: '32px', height: '32px', border: 'none', backgroundColor: ACCENT_BG, color: ACCENT, borderRadius: '10px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                    <IconPlus size={16} />
                  </button>
                </div>

                {!ferme && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '7px', marginTop: '10px' }}>
                    {items.map((c) => {
                      const s = INFO_STATUT[c.statut] || STATUTS[0];
                      return (
                        <div key={c.id} style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '8px 10px', backgroundColor: '#F7F1E8', borderRadius: '11px' }}>
                          <div onClick={() => commencerEdition(c)} style={{ flex: 1, minWidth: 0, cursor: 'pointer' }}>
                            {c.nom ? (
                              <span style={{ fontSize: '13.5px', fontWeight: '600', color: c.statut === 'offert' ? '#B5A793' : '#2B2420', textDecoration: c.statut === 'offert' ? 'line-through' : 'none' }}>
                                {c.nom}
                              </span>
                            ) : (
                              <span style={{ fontSize: '13.5px', fontStyle: 'italic', color: '#B5A793' }}>🤔 Pas encore d’idée</span>
                            )}
                            {c.prix ? <span style={{ fontSize: '11.5px', color: '#8A7B68', marginLeft: '6px' }}>{c.prix.toFixed(2)} CHF</span> : null}
                          </div>
                          <button
                            onClick={() => avancer(c)}
                            title="Changer le statut"
                            style={{ flexShrink: 0, padding: '5px 9px', borderRadius: '9px', border: `1px solid ${s.couleur}33`, backgroundColor: s.fond, color: s.couleur, fontSize: '11px', fontWeight: '800', cursor: 'pointer', whiteSpace: 'nowrap' }}
                          >
                            {s.emoji} {s.label}
                          </button>
                          <button onClick={() => commencerEdition(c)} aria-label="Modifier" style={{ border: 'none', background: 'none', color: '#B5A793', cursor: 'pointer', padding: '3px', flexShrink: 0 }}><IconPencil size={15} /></button>
                          <button onClick={() => supprimer(c)} aria-label="Supprimer" style={{ border: 'none', background: 'none', color: '#B5A793', cursor: 'pointer', padding: '3px', flexShrink: 0 }}><IconTrash size={15} /></button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <p style={{ margin: '14px 0 0 0', fontSize: '11.5px', color: '#B5A793', textAlign: 'center' }}>
        Astuce : touche le statut pour le faire avancer, ou le cadeau (✏️) pour le modifier.
      </p>
    </div>
  );
}
