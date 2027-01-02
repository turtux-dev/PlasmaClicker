const possedees = new Set();
let objectifId = null;
let liaisonsActuelles = new Array();

const grillePossedees = document.getElementById('grille-possedees');
const grilleObjectif = document.getElementById('grille-objectif');
const zoneResultat = document.getElementById('zone-resultat');
const checkLierStocks = document.getElementById('check-lier-stocks');

if (checkLierStocks) {
  checkLierStocks.addEventListener('change', () => {
    if (checkLierStocks.checked) {
      try {
        const stocks = JSON.parse(localStorage.getItem('INVENTAIRE_BAIES_V1') || '{}');
        possedees.clear();
        Object.keys(stocks).forEach(id => {
          if (parseInt(stocks[id], 10) > 0) {
            possedees.add(id);
          }
        });
      } catch (e) {}
    } else {
      possedees.clear();
    }
    afficherGrilles();
    calculerItineraire();
  });
}

document.getElementById('btn-tout-cocher').addEventListener('click', () => {
  if (checkLierStocks) checkLierStocks.checked = false;
  window.MES_BAIES.forEach(b => possedees.add(b.id));
  afficherGrilles();
  calculerItineraire();
});

document.getElementById('btn-tout-vider').addEventListener('click', () => {
  if (checkLierStocks) checkLierStocks.checked = false;
  possedees.clear();
  afficherGrilles();
  calculerItineraire();
});

function obtenirPairesRecettes(baie) {
  const paires = new Array();
  if (Array.isArray(baie.recettes)) {
    baie.recettes.forEach(rec => {
      if (rec.base && Array.isArray(rec.autres)) {
        rec.autres.filter(id => id !== rec.base).forEach(id => paires.push(new Array(rec.base, id)));
      } else if (Array.isArray(rec.parents) && rec.parents.length >= 2) {
        paires.push(new Array(rec.parents.at(0), rec.parents.at(1)));
      }
    });
  }
  if (baie.base && Array.isArray(baie.autres)) {
    baie.autres.filter(id => id !== baie.base).forEach(id => paires.push(new Array(baie.base, id)));
  }
  if (Array.isArray(baie.faitPar) && baie.faitPar.length >= 2) {
    paires.push(new Array(baie.faitPar.at(0), baie.faitPar.at(1)));
  }
  return paires;
}

function afficherGrilles() {
  grillePossedees.innerHTML = '';
  grilleObjectif.innerHTML = '';

  window.MES_BAIES.forEach(baie => {
    const c1 = document.createElement('div');
    c1.className = possedees.has(baie.id) ? 'rond-choix possedee' : 'rond-choix';
    c1.innerHTML = '<img src="' + baie.image + '" alt="" onerror="this.style.visibility=\'hidden\'"><span>' + baie.nom + '</span>';
    c1.addEventListener('click', () => {
      if (checkLierStocks) checkLierStocks.checked = false;
      if (possedees.has(baie.id)) possedees.delete(baie.id);
      else possedees.add(baie.id);
      afficherGrilles();
      calculerItineraire();
    });
    grillePossedees.appendChild(c1);

    const c2 = document.createElement('div');
    c2.className = objectifId === baie.id ? 'rond-choix objectif' : 'rond-choix';
    c2.innerHTML = '<img src="' + baie.image + '" alt="" onerror="this.style.visibility=\'hidden\'"><span>' + baie.nom + '</span>';
    c2.addEventListener('click', () => {
      objectifId = baie.id;
      afficherGrilles();
      calculerItineraire();
    });
    grilleObjectif.appendChild(c2);
  });
}

function resoudreBaie(id, vus = new Set()) {
  const baie = window.MES_BAIES.find(b => b.id === id);
  if (!baie) return new Array();
  if (possedees.has(id)) {
    return new Array({ cout: 0, etapes: new Array(), nature: new Set() });
  }
  if (vus.has(id)) return new Array();

  const paires = obtenirPairesRecettes(baie);
  if (paires.length === 0) {
    const setNature = new Set();
    setNature.add(id);
    return new Array({ cout: 1, etapes: new Array(), nature: setNature });
  }

  const solutions = new Array();
  const nouveauxVus = new Set(vus);
  nouveauxVus.add(id);

  for (const paire of paires) {
    const ing1 = paire.at(0);
    const ing2 = paire.at(1);
    const liste1 = resoudreBaie(ing1, nouveauxVus);
    const liste2 = resoudreBaie(ing2, nouveauxVus);

    for (const r1 of liste1) {
      for (const r2 of liste2) {
        const natureTotal = new Set(r1.nature);
        r2.nature.forEach(item => natureTotal.add(item));

        const etapesTotal = r1.etapes.concat(r2.etapes);
        if (!etapesTotal.some(e => e.resultat === id)) {
          etapesTotal.push({ ing1: ing1, ing2: ing2, resultat: id });
        }
        const coutTotal = natureTotal.size * 10 + etapesTotal.length;
        solutions.push({ cout: coutTotal, etapes: etapesTotal, nature: natureTotal });
      }
    }
  }

  if (solutions.length === 0) return new Array();
  const minCout = Math.min(...solutions.map(s => s.cout));
  return solutions.filter(s => s.cout === minCout);
}
function calculerItineraire() {
  liaisonsActuelles = new Array();
  if (!objectifId) {
    zoneResultat.innerHTML = '';
    return;
  }

  const cible = window.MES_BAIES.find(b => b.id === objectifId);
  if (possedees.has(objectifId)) {
    zoneResultat.innerHTML = '<div class="bloc-selection" style="text-align:center;"><h2>Tu possèdes déjà ' + cible.nom + ' !</h2></div>';
    return;
  }

  const meilleuresSolutions = resoudreBaie(objectifId);
  if (meilleuresSolutions.length === 0) {
    zoneResultat.innerHTML = '<div class="bloc-selection" style="text-align:center;"><h2>Aucun chemin connu pour obtenir ' + cible.nom + '.</h2></div>';
    return;
  }

  const rondMini = id => {
    const b = window.MES_BAIES.find(x => x.id === id);
    return b ? '<div class="rond-mini"><img src="' + b.image + '" onerror="this.style.visibility=\'hidden\'"><span>' + b.nom + '</span></div>' : id;
  };

  const formaterListeOu = liste => {
    if (liste.length === 0) return '';
    if (liste.length === 1) return liste.at(0);
    return liste.slice(0, -1).join('<span>, </span>') + ' <span style="color:#fbbf24;font-weight:700;margin:0 4px;">ou</span> ' + liste.at(-1);
  };

  const creerBoiteChoix = (titre, ids) => {
    const principale = ids.at(0);
    const remplacantes = ids.slice(1);

    let contenu = rondMini(principale);

    if (remplacantes.length > 0) {
      contenu += '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;justify-content:center;padding-left:12px;margin-left:4px;border-left:1px dashed #854d0e;">' +
        '<span style="font-size:0.78rem;color:#a1a1aa;font-style:italic;">ou remplaçable par :</span>' +
        formaterListeOu(remplacantes.map(rondMini)) +
        '</div>';
    }

    return '<div style="display:flex;flex-direction:column;align-items:center;gap:10px;background:rgba(0,0,0,0.35);padding:14px 18px;border-radius:14px;border:1px solid #854d0e;">' +
      '<span style="font-size:0.75rem;text-transform:uppercase;letter-spacing:0.08em;color:#fbbf24;font-weight:700;">' + titre + '</span>' +
      '<div style="display:flex;align-items:center;justify-content:center;flex-wrap:wrap;gap:10px;">' +
      contenu +
      '</div>' +
      '</div>';
  };

  const groupesUniques = new Array();
  const signaturesVues = new Set();
  meilleuresSolutions.forEach(sol => {
    const ids = Array.from(sol.nature).sort();
    const sig = ids.join(',');
    if (!signaturesVues.has(sig)) {
      signaturesVues.add(sig);
      groupesUniques.push(ids);
    }
  });

  let html = '';
  if (groupesUniques.some(g => g.length > 0)) {
    const premierGroupe = groupesUniques.at(0);
    const communes = premierGroupe.filter(id => groupesUniques.every(g => g.includes(id)));
    const alternatives = groupesUniques
      .map(g => g.filter(id => !communes.includes(id)))
      .filter(alt => alt.length > 0);

    let contenuNature = '';

    if (communes.length > 0) {
      contenuNature += communes.map(rondMini).join(' <span style="font-size:1.3rem;font-weight:700;color:#fbbf24;">+</span> ');
    }

    if (alternatives.length > 0) {
      if (communes.length > 0) {
        contenuNature += ' <span style="font-size:1.4rem;font-weight:800;color:#fbbf24;margin:0 6px;">+</span> ';
      }

      const pairesBrutes = new Array();
      meilleuresSolutions.forEach(sol => {
        const reste = Array.from(sol.nature).filter(id => !communes.includes(id));
        if (reste.length === 2) {
          pairesBrutes.push(reste);
        }
      });

      const setGauche = new Set(pairesBrutes.map(p => p.at(0)));
      const setDroite = new Set(pairesBrutes.map(p => p.at(1)));

      const sontDisjoints = Array.from(setGauche).every(id => !setDroite.has(id));
      const pairesUniques = new Set(pairesBrutes.map(p => p.slice().sort().join(',')));

      if (sontDisjoints && setGauche.size > 1 && setDroite.size > 1 && pairesUniques.size === setGauche.size * setDroite.size) {
        contenuNature +=
          creerBoiteChoix('1 baie au choix parmi :', Array.from(setGauche)) +
          ' <span style="font-size:1.6rem;font-weight:800;color:#fbbf24;margin:0 8px;">+</span> ' +
          creerBoiteChoix('1 baie au choix parmi :', Array.from(setDroite));
      } else if (alternatives.every(alt => alt.length === 1)) {
        contenuNature += creerBoiteChoix('1 baie au choix parmi :', alternatives.map(alt => alt.at(0)));
      } else {
        const blocs = alternatives.map(alt => {
          return '<div style="display:inline-flex;align-items:center;gap:8px;background:rgba(0,0,0,0.3);padding:8px 12px;border-radius:12px;border:1px solid #854d0e;">' +
            alt.map(rondMini).join(' <span style="color:#fbbf24;font-weight:700;">+</span> ') +
            '</div>';
        });
        contenuNature += formaterListeOu(blocs);
      }
    }

    html += '<div class="carte-nature">' +
      '<h3>🌿 Il manque à aller chercher dans la nature :</h3>' +
      '<div style="display:flex;align-items:center;justify-content:center;flex-wrap:wrap;gap:12px;">' + contenuNature + '</div>' +
      '</div>';
  }

  const sol = meilleuresSolutions.at(0);
  if (sol.etapes.length > 0) {
    const hauteurGraphe = (sol.etapes.length + 1) * 165 + 40;
    const pluriel = sol.etapes.length > 1 ? 's' : '';
    html += '<div class="bloc-selection" style="text-align:center;">' +
      '<h2>Arbre du chemin vers ' + cible.nom + ' (' + sol.etapes.length + ' étape' + pluriel + ')</h2>' +
      '<p class="sous-titre" style="margin-bottom:8px;">Tu peux déplacer les ronds librement sur le schéma.</p>' +
      '<div class="zone-graphe-chemin" id="zone-graphe-chemin" style="height:' + hauteurGraphe + 'px;">' +
      '<svg id="svg-chemin"></svg>' +
      '</div>' +
      '<div class="legende-graphe">' +
      '<span><i class="point-legende" style="background:#10b981;"></i>Dans ton sac</span>' +
      '<span><i class="point-legende" style="background:#d97706;"></i>À récolter en nature</span>' +
      '<span><i class="point-legende" style="background:#6366f1;"></i>Objectif final</span>' +
      '</div>' +
      '<a href="/index_bais?baie=' + cible.id + '" class="btn-action-outil" style="display:inline-block;margin-top:20px;text-decoration:none;">Ouvrir ' + cible.nom + ' dans Fusion →</a>' +
      '</div>';
    zoneResultat.innerHTML = html;
    construireArbreUnifie(sol);
  } else {
    html += '<div class="bloc-selection" style="text-align:center;">' +
      '<h2>' + cible.nom + ' est une baie sauvage</h2>' +
      '<p class="sous-titre" style="margin-bottom:0;">Elle ne se fabrique pas par fusion : il faut aller la chercher directement dans la nature.</p>' +
      '</div>';
    zoneResultat.innerHTML = html;
  }
}
function construireArbreUnifie(sol) {
  const canevas = document.getElementById('zone-graphe-chemin');
  if (!canevas) return;

  const w = canevas.clientWidth || 900;
  const taille = 106;
  const niveaux = new Map();

  function calculerNiveau(id) {
    if (niveaux.has(id)) return niveaux.get(id);
    const etape = sol.etapes.find(e => e.resultat === id);
    if (!etape) {
      niveaux.set(id, 0);
      return 0;
    }
    const niv = Math.max(calculerNiveau(etape.ing1), calculerNiveau(etape.ing2)) + 1;
    niveaux.set(id, niv);
    return niv;
  }

  sol.etapes.forEach(e => {
    calculerNiveau(e.ing1);
    calculerNiveau(e.ing2);
    calculerNiveau(e.resultat);
  });

  const posX = new Map();
  const feuillesOrdonnees = new Array();

  function ordonnerFeuilles(id) {
    const etape = sol.etapes.find(e => e.resultat === id);
    if (!etape) {
      if (!feuillesOrdonnees.includes(id)) {
        feuillesOrdonnees.push(id);
      }
      return;
    }
    const niv1 = niveaux.get(etape.ing1) || 0;
    const niv2 = niveaux.get(etape.ing2) || 0;
    if (niv1 >= niv2) {
      ordonnerFeuilles(etape.ing1);
      ordonnerFeuilles(etape.ing2);
    } else {
      ordonnerFeuilles(etape.ing2);
      ordonnerFeuilles(etape.ing1);
    }
  }

  ordonnerFeuilles(objectifId);

  const nbFeuilles = feuillesOrdonnees.length;
  const ecartFeuilles = Math.min(200, (w - 80) / Math.max(1, nbFeuilles));
  const largeurTotale = (nbFeuilles - 1) * ecartFeuilles;
  const departX = (w / 2) - (largeurTotale / 2) - (taille / 2);

  feuillesOrdonnees.forEach((id, idx) => {
    posX.set(id, departX + idx * ecartFeuilles);
  });

  function calculerPositionResultat(id) {
    if (posX.has(id)) return posX.get(id);
    const etape = sol.etapes.find(e => e.resultat === id);
    if (!etape) return (w / 2) - (taille / 2);

    const x1 = calculerPositionResultat(etape.ing1);
    const x2 = calculerPositionResultat(etape.ing2);
    const milieu = (x1 + x2) / 2;
    posX.set(id, milieu);
    return milieu;
  }

  calculerPositionResultat(objectifId);

  niveaux.forEach((niv, id) => {
    const baie = window.MES_BAIES.find(b => b.id === id);
    if (!baie) return;

    const div = document.createElement('div');
    div.className = 'noeud-chemin';
    if (id === objectifId) div.classList.add('est-cible');
    else if (possedees.has(id)) div.classList.add('est-possede');
    else if (sol.nature.has(id)) div.classList.add('est-nature');

    const x = posX.get(id) ?? ((w / 2) - (taille / 2));
    const y = 30 + niv * 165;

    div.id = 'graphe-' + id;
    div.style.left = Math.max(12, Math.min(x, w - taille - 12)) + 'px';
    div.style.top = y + 'px';
    div.innerHTML = '<img src="' + baie.image + '" alt="" onerror="this.style.visibility=\'hidden\'"><span>' + baie.nom + '</span>';

    activerDragNoeud(div, canevas);
    canevas.appendChild(div);
  });

  liaisonsActuelles = sol.etapes;
  requestAnimationFrame(dessinerLiaisonsGraphe);
}

function dessinerLiaisonsGraphe() {
  const svg = document.getElementById('svg-chemin');
  if (!svg) return;
  svg.innerHTML = '';
  const ns = ['http:', '', 'www.w3.org', '2000', 'svg'].join('/');

  liaisonsActuelles.forEach(({ ing1, ing2, resultat }) => {
    const el1 = document.getElementById('graphe-' + ing1);
    const el2 = document.getElementById('graphe-' + ing2);
    const elRes = document.getElementById('graphe-' + resultat);
    if (!el1 || !el2 || !elRes) return;

    const x1 = el1.offsetLeft + el1.offsetWidth / 2;
    const y1 = el1.offsetTop + el1.offsetHeight;
    const x2 = el2.offsetLeft + el2.offsetWidth / 2;
    const y2 = el2.offsetTop + el2.offsetHeight;
    const xRes = elRes.offsetLeft + elRes.offsetWidth / 2;
    const yRes = elRes.offsetTop;

    const plafondY = Math.max(y1, y2);
    const jonctionY = Math.min(yRes - 12, Math.max(plafondY + 18, (plafondY + yRes) / 2));

    const t1 = Math.max(14, Math.abs(jonctionY - y1) * 0.55);
    const t2 = Math.max(14, Math.abs(jonctionY - y2) * 0.55);

    const chemins = new Array(
      'M ' + x1 + ' ' + y1 + ' C ' + x1 + ' ' + (y1 + t1) + ', ' + xRes + ' ' + (jonctionY - t1) + ', ' + xRes + ' ' + jonctionY,
      'M ' + x2 + ' ' + y2 + ' C ' + x2 + ' ' + (y2 + t2) + ', ' + xRes + ' ' + (jonctionY - t2) + ', ' + xRes + ' ' + jonctionY
    );
    if (yRes > jonctionY) {
      chemins.push('M ' + xRes + ' ' + jonctionY + ' L ' + xRes + ' ' + yRes);
    }

    chemins.forEach(d => {
      const path = document.createElementNS(ns, 'path');
      path.setAttribute('d', d);
      svg.appendChild(path);
    });
  });
}

function activerDragNoeud(el, canevas) {
  let drag = false, ox = 0, oy = 0;
  el.addEventListener('pointerdown', e => {
    drag = true;
    ox = e.clientX - el.offsetLeft;
    oy = e.clientY - el.offsetTop;
    el.setPointerCapture(e.pointerId);
  });
  el.addEventListener('pointermove', e => {
    if (!drag) return;
    const x = Math.max(8, Math.min(e.clientX - ox, canevas.clientWidth - el.offsetWidth - 8));
    const y = Math.max(8, Math.min(e.clientY - oy, canevas.clientHeight - el.offsetHeight - 8));
    el.style.left = x + 'px';
    el.style.top = y + 'px';
    dessinerLiaisonsGraphe();
  });
  el.addEventListener('pointerup', e => {
    drag = false;
    el.releasePointerCapture(e.pointerId);
  });
}

afficherGrilles();
window.addEventListener('resize', () => {
  if (objectifId) calculerItineraire();
});
