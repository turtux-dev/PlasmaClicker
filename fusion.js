const espace = document.getElementById('espace');
const svg = document.getElementById('liaisons-svg');
const menuGauche = document.getElementById('menu-gauche');
const listePages = document.getElementById('liste-pages');

let recettesAffichees = new Array();
let enfantsAffiches = new Array();
let baieActiveId = null;
let triAlphabetique = false;
let filtreRecherche = '';

document.getElementById('btn-menu').addEventListener('click', () => {
  menuGauche.classList.toggle('ouvert');
});

document.getElementById('btn-fermer').addEventListener('click', fermerInfo);

const inputRecherche = document.getElementById('recherche-baie');
const btnTriMenu = document.getElementById('btn-tri-menu');

if (inputRecherche) {
  inputRecherche.addEventListener('input', (e) => {
    filtreRecherche = e.target.value.toLowerCase().trim();
    construireMenu();
  });
}

if (btnTriMenu) {
  btnTriMenu.addEventListener('click', () => {
    triAlphabetique = !triAlphabetique;
    btnTriMenu.classList.toggle('actif', triAlphabetique);
    construireMenu();
  });
}

function construireMenu() {
  listePages.innerHTML = '';

  let liste = window.MES_BAIES.filter(baie =>
    baie.nom.toLowerCase().includes(filtreRecherche)
  );

  if (triAlphabetique) {
    liste = liste.slice().sort((a, b) => a.nom.localeCompare(b.nom));
  }

  liste.forEach(baie => {
    const btn = document.createElement('button');
    btn.className = baie.id === baieActiveId ? 'menu-item page-active' : 'menu-item';
    btn.dataset.id = baie.id;
    btn.innerHTML = '<img src="' + baie.image + '" alt="" onerror="this.style.visibility=\'hidden\'"><span>' + baie.nom + '</span>';
    btn.addEventListener('click', () => {
      afficherPage(baie.id, false);
      menuGauche.classList.remove('ouvert');
    });
    listePages.appendChild(btn);
  });
}

function normaliserRecettes(baie) {
  if (Array.isArray(baie.recettes) && baie.recettes.length > 0) {
    return baie.recettes;
  }
  if (baie.base && Array.isArray(baie.autres) && baie.autres.length > 0) {
    const autresFiltres = baie.autres.filter(id => id !== baie.base);
    if (autresFiltres.length === 1) {
      return new Array({ parents: new Array(baie.base, autresFiltres.at(0)) });
    }
    if (autresFiltres.length > 1) {
      return new Array({ base: baie.base, autres: autresFiltres });
    }
  }
  if (Array.isArray(baie.faitPar) && baie.faitPar.length > 0) {
    return new Array({ parents: Array.from(new Set(baie.faitPar)) });
  }
  return new Array();
}

function obtenirTousIdsRecettes(baie) {
  const ids = new Set();
  normaliserRecettes(baie).forEach(r => {
    if (r.base) ids.add(r.base);
    if (Array.isArray(r.autres)) r.autres.forEach(id => ids.add(id));
    if (Array.isArray(r.parents)) r.parents.forEach(id => ids.add(id));
  });
  return Array.from(ids);
}
function afficherPage(baieId, ouvrirPanneau = true) {
  const cible = window.MES_BAIES.find(b => b.id === baieId);
  if (!cible) return;

  baieActiveId = baieId;

  document.querySelectorAll('.menu-item').forEach(item => {
    item.classList.toggle('page-active', item.dataset.id === baieId);
  });

  document.querySelectorAll('.rond').forEach(r => r.remove());
  svg.innerHTML = '';
  recettesAffichees = new Array();
  enfantsAffiches = new Array();

  const w = espace.clientWidth || window.innerWidth;
  const h = espace.clientHeight || window.innerHeight;
  const tailleRond = 115;

  const recettes = normaliserRecettes(cible);
  const enfants = window.MES_BAIES.filter(b => obtenirTousIdsRecettes(b).includes(cible.id));

  let centreX = w / 2;
  let centreY = h / 2;
  if (recettes.length > 0 && enfants.length === 0) centreY = h * 0.68;
  if (recettes.length === 0 && enfants.length > 0) centreY = h * 0.34;

  if (recettes.length > 0) {
    const largeurZoneRecette = (w - 60) / recettes.length;
    const yHaut = Math.max(85, centreY - 230);

    recettes.forEach((rec, indexRec) => {
      const centreBlocX = 30 + largeurZoneRecette * (indexRec + 0.5);

      if (rec.base && Array.isArray(rec.autres) && rec.autres.length > 0) {
        const baieBase = window.MES_BAIES.find(b => b.id === rec.base);
        const baiesAutres = rec.autres
          .filter(id => id !== rec.base)
          .map(id => window.MES_BAIES.find(b => b.id === id))
          .filter(Boolean);

        let tailleGroupe = 82;
        let ecartGroupe = 96;
        let espaceEntre = 55;
        let tailleBase = 100;

        const largeurEstimee = tailleBase + espaceEntre + (baiesAutres.length - 1) * ecartGroupe + tailleGroupe;
        if (largeurEstimee > largeurZoneRecette - 20) {
          const ratio = (largeurZoneRecette - 20) / largeurEstimee;
          tailleGroupe = Math.max(62, Math.floor(tailleGroupe * ratio));
          ecartGroupe = Math.max(72, Math.floor(ecartGroupe * ratio));
          espaceEntre = Math.max(25, Math.floor(espaceEntre * ratio));
          tailleBase = Math.max(75, Math.floor(tailleBase * ratio));
        }

        const largeurTotale = tailleBase + espaceEntre + (baiesAutres.length - 1) * ecartGroupe + tailleGroupe;
        const departX = centreBlocX - largeurTotale / 2;
        const prefixe = 'rec' + indexRec + '-';

        if (baieBase) creerRondDOM(baieBase, departX, yHaut, false, tailleBase, prefixe);

        const debutGroupeX = departX + tailleBase + espaceEntre;
        const decY = (tailleBase - tailleGroupe) / 2;
        baiesAutres.forEach((b, i) => {
          creerRondDOM(b, debutGroupeX + i * ecartGroupe, yHaut + decY, false, tailleGroupe, prefixe);
        });

        recettesAffichees.push({
          type: 'groupe',
          prefixe: prefixe,
          baseId: rec.base,
          autresIds: baiesAutres.map(b => b.id),
          cibleId: cible.id
        });
      } else if (Array.isArray(rec.parents) && rec.parents.length > 0) {
        const parents = rec.parents.map(id => window.MES_BAIES.find(b => b.id === id)).filter(Boolean);
        const tailleP = parents.length > 3 ? 82 : 98;
        const ecartP = Math.min(140, (largeurZoneRecette - 30) / Math.max(1, parents.length));
        const largeurTotale = (parents.length - 1) * ecartP;
        const departX = centreBlocX - largeurTotale / 2 - tailleP / 2;
        const prefixe = 'rec' + indexRec + '-';

        parents.forEach((p, i) => {
          creerRondDOM(p, departX + i * ecartP, yHaut, false, tailleP, prefixe);
        });

        recettesAffichees.push({
          type: 'simple',
          prefixe: prefixe,
          parentsIds: parents.map(p => p.id),
          cibleId: cible.id
        });
      }
    });
  }

  const rondCible = creerRondDOM(cible, centreX - tailleRond / 2, centreY - tailleRond / 2, true, tailleRond, 'cible-');

  if (enfants.length > 0) {
    const espacement = Math.min(180, (w - 100) / Math.max(1, enfants.length));
    const largeurTotale = (enfants.length - 1) * espacement;
    const departX = centreX - largeurTotale / 2 - tailleRond / 2;
    const yBas = Math.min(h - tailleRond - 30, centreY + 160);

    enfants.forEach((enfant, index) => {
      creerRondDOM(enfant, departX + index * espacement, yBas, false, tailleRond, 'enfant-');
      enfantsAffiches.push({ sourceDomId: 'cible-' + cible.id, enfantDomId: 'enfant-' + enfant.id });
    });
  }

  if (ouvrirPanneau) {
    ouvrirInfo(rondCible, cible);
  } else {
    fermerInfo();
  }

  repousserCollisions(null);
  requestAnimationFrame(dessinerLiaisons);
}

function creerRondDOM(baie, x, y, estActif, taille = 115, prefixe = '') {
  const div = document.createElement('div');
  div.className = estActif ? 'rond actif' : 'rond';
  div.id = prefixe + baie.id;
  div.style.width = taille + 'px';
  div.style.height = taille + 'px';
  div.style.left = Math.max(10, Math.min(x, (espace.clientWidth || window.innerWidth) - taille - 10)) + 'px';
  div.style.top = Math.max(10, Math.min(y, (espace.clientHeight || window.innerHeight) - taille - 10)) + 'px';
  div.innerHTML = '<img src="' + baie.image + '" alt="" onerror="this.style.visibility=\'hidden\'"><span>' + baie.nom + '</span>';
  activerDeplacementEtClic(div, baie);
  espace.appendChild(div);
  return div;
}

function creerPathSVG(ns, d) {
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', d);
  svg.appendChild(path);
}
function repousserCollisions(rondDeplace) {
  const tousRonds = Array.from(document.querySelectorAll('.rond'));
  const margeSecurite = 14;
  const maxW = espace.clientWidth || window.innerWidth;
  const maxH = espace.clientHeight || window.innerHeight;

  for (let passe = 0; passe < 4; passe++) {
    for (let i = 0; i < tousRonds.length; i++) {
      for (let j = i + 1; j < tousRonds.length; j++) {
        const a = tousRonds.at(i);
        const b = tousRonds.at(j);

        const rA = a.offsetWidth / 2;
        const rB = b.offsetWidth / 2;
        const ax = a.offsetLeft + rA;
        const ay = a.offsetTop + rA;
        const bx = b.offsetLeft + rB;
        const by = b.offsetTop + rB;

        let dx = bx - ax;
        let dy = by - ay;
        let dist = Math.hypot(dx, dy);
        const minDist = rA + rB + margeSecurite;

        if (dist < minDist) {
          if (dist === 0) { dx = 1; dy = 0; dist = 1; }
          const chevauchement = minDist - dist;
          const nx = dx / dist;
          const ny = dy / dist;

          if (a === rondDeplace) {
            b.style.left = Math.max(10, Math.min(b.offsetLeft + nx * chevauchement, maxW - b.offsetWidth - 10)) + 'px';
            b.style.top = Math.max(10, Math.min(b.offsetTop + ny * chevauchement, maxH - b.offsetHeight - 10)) + 'px';
          } else if (b === rondDeplace) {
            a.style.left = Math.max(10, Math.min(a.offsetLeft - nx * chevauchement, maxW - a.offsetWidth - 10)) + 'px';
            a.style.top = Math.max(10, Math.min(a.offsetTop - ny * chevauchement, maxH - a.offsetHeight - 10)) + 'px';
          } else {
            const demi = chevauchement / 2;
            a.style.left = Math.max(10, Math.min(a.offsetLeft - nx * demi, maxW - a.offsetWidth - 10)) + 'px';
            a.style.top = Math.max(10, Math.min(a.offsetTop - ny * demi, maxH - a.offsetHeight - 10)) + 'px';
            b.style.left = Math.max(10, Math.min(b.offsetLeft + nx * demi, maxW - b.offsetWidth - 10)) + 'px';
            b.style.top = Math.max(10, Math.min(b.offsetTop + ny * demi, maxH - b.offsetHeight - 10)) + 'px';
          }
        }
      }
    }
  }
}

function dessinerLiaisons() {
  svg.innerHTML = '';
  const ns = ['http:', '', 'www.w3.org', '2000', 'svg'].join('/');

  recettesAffichees.forEach(rec => {
    const elCible = document.getElementById('cible-' + rec.cibleId);
    if (!elCible) return;

    const cxCible = elCible.offsetLeft + elCible.offsetWidth / 2;
    const hautCibleY = elCible.offsetTop;

    if (rec.type === 'groupe') {
      const elBase = document.getElementById(rec.prefixe + rec.baseId);
      const elsAutres = rec.autresIds
        .filter(id => id !== rec.baseId)
        .map(id => document.getElementById(rec.prefixe + id))
        .filter(Boolean);

      if (!elBase || elsAutres.length === 0) return;

      const elsTries = elsAutres.slice().sort((a, b) => (a.offsetLeft + a.offsetWidth / 2) - (b.offsetLeft + b.offsetWidth / 2));

      const xBase = elBase.offsetLeft + elBase.offsetWidth / 2;
      const basBaseY = elBase.offsetTop + elBase.offsetHeight;

      const premierEl = elsTries.at(0);
      const dernierEl = elsTries.at(-1);
      const minX = premierEl.offsetLeft + premierEl.offsetWidth / 2;
      const maxX = dernierEl.offsetLeft + dernierEl.offsetWidth / 2;

      let maxBasGroupeY = -Infinity;
      elsTries.forEach(el => {
        const basY = el.offsetTop + el.offsetHeight;
        if (basY > maxBasGroupeY) maxBasGroupeY = basY;
      });

      const barreY = maxBasGroupeY + 20;
      const milieuGroupeX = (minX + maxX) / 2;
      const rayonCoin = Math.min(14, Math.max(0, (maxX - minX) / 4));

      elsTries.forEach((el, idx) => {
        const cx = el.offsetLeft + el.offsetWidth / 2;
        const basY = el.offsetTop + el.offsetHeight;
        const estExtremite = elsTries.length > 1 && (idx === 0 || idx === elsTries.length - 1);
        const finY = estExtremite ? barreY - rayonCoin : barreY;
        if (finY > basY) {
          creerPathSVG(ns, 'M ' + cx + ' ' + basY + ' L ' + cx + ' ' + finY);
        }
      });

      if (elsTries.length > 1) {
        creerPathSVG(ns, 'M ' + minX + ' ' + (barreY - rayonCoin) + ' Q ' + minX + ' ' + barreY + ', ' + (minX + rayonCoin) + ' ' + barreY + ' L ' + (maxX - rayonCoin) + ' ' + barreY + ' Q ' + maxX + ' ' + barreY + ', ' + maxX + ' ' + (barreY - rayonCoin));
      }

      const plafondY = Math.max(basBaseY, barreY);
      const jonctionX = cxCible;
      const jonctionY = Math.min(hautCibleY - 12, Math.max(plafondY + 20, (plafondY + hautCibleY) / 2));

      const t1 = Math.max(15, Math.abs(jonctionY - basBaseY) * 0.55);
      creerPathSVG(ns, 'M ' + xBase + ' ' + basBaseY + ' C ' + xBase + ' ' + (basBaseY + t1) + ', ' + jonctionX + ' ' + (jonctionY - t1) + ', ' + jonctionX + ' ' + jonctionY);

      const t2 = Math.max(15, Math.abs(jonctionY - barreY) * 0.55);
      creerPathSVG(ns, 'M ' + milieuGroupeX + ' ' + barreY + ' C ' + milieuGroupeX + ' ' + (barreY + t2) + ', ' + jonctionX + ' ' + (jonctionY - t2) + ', ' + jonctionX + ' ' + jonctionY);

      if (hautCibleY > jonctionY) {
        creerPathSVG(ns, 'M ' + jonctionX + ' ' + jonctionY + ' L ' + cxCible + ' ' + hautCibleY);
      }

    } else if (rec.type === 'simple') {
      const elsParents = rec.parentsIds.map(id => document.getElementById(rec.prefixe + id)).filter(Boolean);
      if (elsParents.length === 0) return;

      let maxBasY = -Infinity;
      elsParents.forEach(el => {
        const basY = el.offsetTop + el.offsetHeight;
        if (basY > maxBasY) maxBasY = basY;
      });

      const jonctionX = cxCible;
      const jonctionY = Math.min(hautCibleY - 12, Math.max(maxBasY + 20, (maxBasY + hautCibleY) / 2));

      elsParents.forEach(el => {
        const px = el.offsetLeft + el.offsetWidth / 2;
        const basY = el.offsetTop + el.offsetHeight;
        const t = Math.max(15, Math.abs(jonctionY - basY) * 0.55);
        creerPathSVG(ns, 'M ' + px + ' ' + basY + ' C ' + px + ' ' + (basY + t) + ', ' + jonctionX + ' ' + (jonctionY - t) + ', ' + jonctionX + ' ' + jonctionY);
      });

      if (hautCibleY > jonctionY) {
        creerPathSVG(ns, 'M ' + jonctionX + ' ' + jonctionY + ' L ' + cxCible + ' ' + hautCibleY);
      }
    }
  });

  enfantsAffiches.forEach(({ sourceDomId, enfantDomId }) => {
    const elA = document.getElementById(sourceDomId);
    const elB = document.getElementById(enfantDomId);
    if (!elA || !elB) return;

    const x1 = elA.offsetLeft + elA.offsetWidth / 2;
    const y1 = elA.offsetTop + elA.offsetHeight;
    const x2 = elB.offsetLeft + elB.offsetWidth / 2;
    const y2 = elB.offsetTop;
    const tension = Math.abs(y2 - y1) * 0.5;

    creerPathSVG(ns, 'M ' + x1 + ' ' + y1 + ' C ' + x1 + ' ' + (y1 + tension) + ', ' + x2 + ' ' + (y2 - tension) + ', ' + x2 + ' ' + y2);
  });
}

function activerDeplacementEtClic(rond, baie) {
  let enDeplacement = false;
  let aBouge = false;
  let offsetX = 0;
  let offsetY = 0;

  rond.addEventListener('pointerdown', (e) => {
    enDeplacement = true;
    aBouge = false;
    offsetX = e.clientX - rond.offsetLeft;
    offsetY = e.clientY - rond.offsetTop;
    rond.setPointerCapture(e.pointerId);
  });

  rond.addEventListener('pointermove', (e) => {
    if (!enDeplacement) return;
    aBouge = true;
    let x = e.clientX - offsetX;
    let y = e.clientY - offsetY;
    x = Math.max(10, Math.min(x, espace.clientWidth - rond.offsetWidth - 10));
    y = Math.max(10, Math.min(y, espace.clientHeight - rond.offsetHeight - 10));
    rond.style.left = x + 'px';
    rond.style.top = y + 'px';

    repousserCollisions(rond);
    dessinerLiaisons();
  });

  rond.addEventListener('pointerup', (e) => {
    enDeplacement = false;
    rond.releasePointerCapture(e.pointerId);
    if (!aBouge) {
      if (baie.id !== baieActiveId) {
        afficherPage(baie.id, true);
      } else {
        ouvrirInfo(rond, baie);
      }
    }
  });
}

function ouvrirInfo(element, baie) {
  document.querySelectorAll('.rond').forEach(r => r.classList.remove('actif'));
  element.classList.add('actif');
  document.getElementById('titre-info').textContent = baie.titre;
  document.getElementById('texte-info').textContent = baie.info;

  const imgArbre = document.getElementById('image-arbre-info');
  if (imgArbre) {
    if (baie.imageArbre) {
      imgArbre.src = baie.imageArbre;
      imgArbre.style.display = 'block';
      imgArbre.onerror = () => { imgArbre.style.display = 'none'; };
    } else {
      imgArbre.style.display = 'none';
    }
  }

  document.getElementById('panneau').classList.add('ouvert');
  setTimeout(() => {
    if (baieActiveId && document.getElementById('panneau').classList.contains('ouvert')) {
      replacerSansFermer();
    }
  }, 50);
}

function replacerSansFermer() {
  const cible = window.MES_BAIES.find(b => b.id === baieActiveId);
  if (!cible) return;
  afficherPage(cible.id, false);
  document.getElementById('panneau').classList.add('ouvert');
  const rondActif = document.getElementById('cible-' + cible.id);
  if (rondActif) rondActif.classList.add('actif');
  repousserCollisions(null);
  requestAnimationFrame(dessinerLiaisons);
}

function fermerInfo() {
  document.getElementById('panneau').classList.remove('ouvert');
  setTimeout(() => {
    repousserCollisions(null);
    dessinerLiaisons();
  }, 50);
}

construireMenu();
const paramUrl = new URLSearchParams(window.location.search).get('baie');
const baieDepart = window.MES_BAIES.find(b => b.id === paramUrl)
  || window.MES_BAIES.find(b => b.id === 'lum-berry')
  || window.MES_BAIES.at(0);
if (baieDepart) {
  afficherPage(baieDepart.id, false);
}

window.addEventListener('resize', () => {
  if (baieActiveId) {
    const etaitOuvert = document.getElementById('panneau').classList.contains('ouvert');
    afficherPage(baieActiveId, etaitOuvert);
  }
});