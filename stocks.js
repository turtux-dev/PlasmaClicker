const CLE_STOCKS = 'INVENTAIRE_BAIES_V1';
const grilleStocks = document.getElementById('grille-stocks');

function chargerStocks() {
  try {
    return JSON.parse(localStorage.getItem(CLE_STOCKS) || '{}');
  } catch (e) {
    return {};
  }
}

async function sauvegarderStocks(stocks) {
  localStorage.setItem(CLE_STOCKS, JSON.stringify(stocks));
  const pseudo = localStorage.getItem("dernierPseudoMinecraft");
  if (!pseudo) return;

  const statusEl = document.getElementById("db-status");
  if (statusEl) {
    statusEl.textContent = "● Sauvegarde...";
    statusEl.style.color = "#facc15";
  }

  try {
    await fetch("/api/baies/sauvegarder", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: pseudo, stocks: stocks })
    });
    if (statusEl) {
      statusEl.textContent = "● Stocks sauvegardés";
      statusEl.style.color = "#4ade80";
    }
  } catch (e) {}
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
