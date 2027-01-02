const CLE_STOCKS = 'INVENTAIRE_BAIES_V1';
const grilleStocks = document.getElementById('grille-stocks');

function chargerStocks() {
  try {
    return JSON.parse(localStorage.getItem(CLE_STOCKS) || '{}');
  } catch (e) {
    return {};
  }
}

let stocksEnAttente = null;
let sauvegardeEnCours = false;
let timerSauvegarde = null;

function afficherStatutSauvegarde(texte, couleur) {
  const statusEl = document.getElementById("db-status");
  if (statusEl) {
    statusEl.textContent = texte;
    statusEl.style.color = couleur;
  }
}

function sauvegarderStocks(stocks) {
  localStorage.setItem(CLE_STOCKS, JSON.stringify(stocks));
  const pseudo = localStorage.getItem("dernierPseudoMinecraft");
  if (!pseudo) return;

  stocksEnAttente = stocks;
  afficherStatutSauvegarde("● Sauvegarde...", "#facc15");
  clearTimeout(timerSauvegarde);
  timerSauvegarde = setTimeout(envoyerStocksEnAttente, 300);
}

async function envoyerStocksEnAttente() {
  if (sauvegardeEnCours || !stocksEnAttente) return;
  const pseudo = localStorage.getItem("dernierPseudoMinecraft");
  if (!pseudo) {
    stocksEnAttente = null;
    return;
  }

  const stocks = stocksEnAttente;
  stocksEnAttente = null;
  sauvegardeEnCours = true;

  try {
    const res = await fetch("/api/baies/sauvegarder", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: pseudo, stocks: stocks })
    });
    if (!res.ok) throw new Error("Erreur serveur " + res.status);
    if (!stocksEnAttente) afficherStatutSauvegarde("● Stocks sauvegardés", "#4ade80");
  } catch (e) {
    if (!stocksEnAttente) stocksEnAttente = stocks;
    afficherStatutSauvegarde("● Erreur de sauvegarde", "#f87171");
  } finally {
    sauvegardeEnCours = false;
    if (stocksEnAttente) {
      clearTimeout(timerSauvegarde);
      timerSauvegarde = setTimeout(envoyerStocksEnAttente, 100);
    }
  }
}

async function synchroniserDepuisDB() {
  const pseudo = localStorage.getItem("dernierPseudoMinecraft");
  if (!pseudo) {
    afficherStocks();
    return;
  }
  try {
    const res = await fetch("/api/charger/" + encodeURIComponent(pseudo));
    if (res.ok) {
      const data = await res.json();
      if (data.baies_stocks) {
        localStorage.setItem(CLE_STOCKS, JSON.stringify(data.baies_stocks));
      }
    }
  } catch (e) {}
  afficherStocks();
}

function afficherStocks() {
  const stocks = chargerStocks();
  grilleStocks.innerHTML = '';

  window.MES_BAIES.forEach(baie => {
    const qte = Math.max(0, parseInt(stocks[baie.id] || 0, 10));
    const carte = document.createElement('div');
    carte.className = qte > 0 ? 'carte-stock en-stock' : 'carte-stock';

    carte.innerHTML =
      '<img src="' + baie.image + '" alt="" onerror="this.style.visibility=\'hidden\'">' +
      '<span>' + baie.nom + '</span>' +
      '<div class="compteur-stock">' +
        '<button type="button" class="btn-qte btn-moins">-</button>' +
        '<input type="number" class="input-qte" min="0" value="' + qte + '">' +
        '<button type="button" class="btn-qte btn-plus">+</button>' +
      '</div>';

    const input = carte.querySelector('.input-qte');
    const majQuantite = nouvelleQte => {
      const val = Math.max(0, parseInt(nouvelleQte, 10) || 0);
      const s = chargerStocks();
      if (val > 0) s[baie.id] = val;
      else delete s[baie.id];
      sauvegarderStocks(s);
      input.value = val;
      carte.classList.toggle('en-stock', val > 0);
    };

    carte.querySelector('.btn-moins').addEventListener('click', () => majQuantite((parseInt(input.value, 10) || 0) - 1));
    carte.querySelector('.btn-plus').addEventListener('click', () => majQuantite((parseInt(input.value, 10) || 0) + 1));
    input.addEventListener('change', () => majQuantite(input.value));

    grilleStocks.appendChild(carte);
  });
}

document.getElementById('btn-vider-stocks').addEventListener('click', () => {
  sauvegarderStocks({});
  afficherStocks();
});

window.addEventListener('DOMContentLoaded', synchroniserDepuisDB);
