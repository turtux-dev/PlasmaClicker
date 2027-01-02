import io
import os
import re
import math
import time
import json
import sqlite3
import tempfile
import hmac
from functools import wraps
from flask import Flask, request, jsonify, send_file, send_from_directory, session

BASE_DIR = os.path.dirname(os.path.abspath(__file__))


def charger_config(nom, defaut=None):
    valeur = os.environ.get(nom)
    if valeur:
        return valeur
    try:
        import config
        valeur = getattr(config, nom, None)
        if valeur:
            return valeur
    except ImportError:
        pass
    return defaut


app = Flask(__name__)
app.secret_key = charger_config("SECRET_KEY") or os.urandom(32).hex()
ADMIN_USERNAME = charger_config("ADMIN_USERNAME")
ADMIN_PASSWORD = charger_config("ADMIN_PASSWORD")
app.config.update(
    SESSION_COOKIE_HTTPONLY=True,
    SESSION_COOKIE_SAMESITE="Lax",
    SESSION_COOKIE_SECURE=os.environ.get("SESSION_COOKIE_SECURE", "").lower() in ("1", "true", "yes"),
)

DB_FILE = os.path.join(BASE_DIR, "comptes.db")
DUREE_ACTIVITE = 120

COLS_UNITES = [
    "chenipan", "pikachu", "germignon", "racaillou", "magneton",
    "miaouss", "mackogneur", "alakazam", "dracaufeu", "metalosse",
]

FICHIERS_STATIQUES_AUTORISES = {
    "optimiseur.html", "informations.html", "index_bais.html", "chemin.html",
    "stocks.html", "map.html", "admin.html", "chemin.js", "fusion.js", "stocks.js",
}
DOSSIERS_STATIQUES_AUTORISES = {"image", "bais"}

USERNAME_RE = re.compile(r"^[A-Za-z0-9_.-]{1,32}$")


def get_db():
    conn = sqlite3.connect(DB_FILE, timeout=10)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA busy_timeout = 10000")
    return conn


def init_db():
    conn = get_db()
    try:
        c = conn.cursor()
        c.execute("PRAGMA journal_mode = WAL")
        c.execute('''
            CREATE TABLE IF NOT EXISTS utilisateurs (
                username TEXT PRIMARY KEY,
                argent REAL DEFAULT 0,
                renaissance INTEGER DEFAULT 0,
                expedition REAL DEFAULT 0,
                succes TEXT,
                chenipan INTEGER DEFAULT 0,
                pikachu INTEGER DEFAULT 0,
                germignon INTEGER DEFAULT 0,
                racaillou INTEGER DEFAULT 0,
                magneton INTEGER DEFAULT 0,
                miaouss INTEGER DEFAULT 0,
                mackogneur INTEGER DEFAULT 0,
                alakazam INTEGER DEFAULT 0,
                dracaufeu INTEGER DEFAULT 0,
                metalosse INTEGER DEFAULT 0,
                baies_stocks TEXT DEFAULT '{}',
                derniere_connexion TEXT,
                derniere_activite REAL DEFAULT 0
            )
        ''')
        for col_def in [
            "metalosse INTEGER DEFAULT 0",
            "baies_stocks TEXT DEFAULT '{}'",
            "derniere_activite REAL DEFAULT 0",
        ]:
            try:
                c.execute(f"ALTER TABLE utilisateurs ADD COLUMN {col_def}")
            except sqlite3.OperationalError:
                pass
        conn.commit()
    finally:
        conn.close()


init_db()


def username_valide(username):
    return isinstance(username, str) and bool(USERNAME_RE.fullmatch(username))


def lire_json():
    d = request.get_json(silent=True)
    return d if isinstance(d, dict) else None


def parse_float_non_negatif(valeur, nom):
    if isinstance(valeur, bool) or valeur is None:
        raise ValueError(f"{nom} invalide")
    try:
        f = float(valeur)
    except (TypeError, ValueError):
        raise ValueError(f"{nom} invalide")
    if not math.isfinite(f) or f < 0:
        raise ValueError(f"{nom} invalide")
    return f


def parse_int_non_negatif(valeur, nom, maximum=10**9):
    if isinstance(valeur, bool) or valeur is None:
        raise ValueError(f"{nom} invalide")
    try:
        if isinstance(valeur, float):
            if not math.isfinite(valeur) or not valeur.is_integer():
                raise ValueError
            i = int(valeur)
        elif isinstance(valeur, str):
            i = int(valeur)
        else:
            i = int(valeur)
    except (TypeError, ValueError):
        raise ValueError(f"{nom} invalide")
    if i < 0 or i > maximum:
        raise ValueError(f"{nom} invalide")
    return i


def parse_succes(valeur):
    if valeur is None:
        valeur = []
    if not isinstance(valeur, list):
        raise ValueError("succes invalide")
    resultat = [bool(x) for x in valeur[:17]]
    resultat.extend([False] * (17 - len(resultat)))
    return resultat


def parse_niveaux(valeur):
    if valeur is None:
        valeur = []
    if not isinstance(valeur, list):
        raise ValueError("niveaux invalides")
    niveaux = [parse_int_non_negatif(x, "niveau") for x in valeur[:10]]
    niveaux.extend([0] * (10 - len(niveaux)))
    return niveaux


def parse_stocks(valeur):
    if valeur is None:
        return {}
    if not isinstance(valeur, dict):
        raise ValueError("stocks invalides")
    resultat = {}
    for cle, quantite in valeur.items():
        if not isinstance(cle, str) or not cle or len(cle) > 64:
            raise ValueError("stocks invalides")
        q = parse_int_non_negatif(quantite, "quantite", maximum=10**9)
        if q > 0:
            resultat[cle] = q
    return resultat


def parse_json_colonne(valeur, defaut):
    if not valeur:
        return defaut
    try:
        resultat = json.loads(valeur)
    except (TypeError, ValueError):
        return defaut
    return resultat if isinstance(resultat, type(defaut)) else defaut


def normaliser_succes(valeur):
    if not isinstance(valeur, list):
        return [False] * 17
    resultat = [bool(x) for x in valeur[:17]]
    resultat.extend([False] * (17 - len(resultat)))
    return resultat


def float_sur(valeur):
    try:
        f = float(valeur)
        return f if math.isfinite(f) else 0.0
    except (TypeError, ValueError):
        return 0.0


def int_sur(valeur):
    try:
        if isinstance(valeur, bool):
            return int(valeur)
        f = float(valeur)
        return int(f) if math.isfinite(f) else 0
    except (TypeError, ValueError):
        return 0


def get_utilisateurs_actifs(conn=None):
    propre = conn is None
    if propre:
        conn = get_db()
    try:
        seuil = time.time() - DUREE_ACTIVITE
        rows = conn.execute(
            "SELECT username FROM utilisateurs WHERE derniere_activite >= ? ORDER BY username",
            (seuil,),
        ).fetchall()
        return [r["username"] for r in rows]
    finally:
        if propre:
            conn.close()


def marquer_actif(username, conn=None):
    if not username:
        return
    propre = conn is None
    if propre:
        conn = get_db()
    try:
        conn.execute(
            "UPDATE utilisateurs SET derniere_activite = ? WHERE LOWER(username) = LOWER(?)",
            (time.time(), username),
        )
        conn.commit()
    finally:
        if propre:
            conn.close()


def admin_required(f):
    @wraps(f)
    def decorated(*args, **kwargs):
        if not session.get("is_admin"):
            return jsonify({"error": "Accès refusé"}), 401
        return f(*args, **kwargs)
    return decorated


@app.route("/")
def index():
    return send_file(os.path.join(BASE_DIR, "optimiseur.html"))


@app.route("/informations")
def informations_page():
    return send_file(os.path.join(BASE_DIR, "informations.html"))


@app.route("/index_bais")
@app.route("/index_bais.html")
def index_bais_page():
    return send_file(os.path.join(BASE_DIR, "index_bais.html"))


@app.route("/chemin.html")
def chemin_page():
    return send_file(os.path.join(BASE_DIR, "chemin.html"))


@app.route("/stocks.html")
def stocks_page():
    return send_file(os.path.join(BASE_DIR, "stocks.html"))


@app.route("/map.html")
def map_page():
    return send_file(os.path.join(BASE_DIR, "map.html"))


@app.route("/api/baies/scripts")
def lister_scripts_baies():
    dossier_bais = os.path.join(BASE_DIR, "bais")
    if not os.path.isdir(dossier_bais):
        return jsonify([])
    fichiers = sorted([f for f in os.listdir(dossier_bais) if f.endswith(".js")])
    return jsonify(fichiers)


@app.route("/arthus63.png")
def avatar_turtux():
    chemin_img = os.path.join(BASE_DIR, "image", "arthus63.png")
    if os.path.isfile(chemin_img):
        return send_file(chemin_img)
    return send_file(os.path.join(BASE_DIR, "arthus63.png"))


@app.route("/api/charger/<username>", methods=["GET"])
def charger_compte(username):
    if not username_valide(username):
        return jsonify({"error": "Pseudo invalide"}), 400

    is_inspect = request.args.get("inspect") == "1"
    date_str = time.strftime("%d/%m/%Y %H:%M:%S")
    conn = get_db()
    try:
        conn.execute("BEGIN IMMEDIATE")
        c = conn.execute("SELECT * FROM utilisateurs WHERE LOWER(username) = LOWER(?)", (username,))
        row = c.fetchone()

        if not row:
            if is_inspect:
                conn.rollback()
                return jsonify({"error": "Compte introuvable"}), 404
            succes_init = json.dumps([False] * 17)
            maintenant = time.time()
            c.execute('''
                INSERT OR IGNORE INTO utilisateurs
                    (username, succes, baies_stocks, derniere_connexion, derniere_activite)
                VALUES (?, ?, '{}', ?, ?)
            ''', (username, succes_init, date_str, maintenant))
            c.execute("SELECT * FROM utilisateurs WHERE LOWER(username) = LOWER(?)", (username,))
            row = c.fetchone()
            if row is None:
                conn.rollback()
                return jsonify({"error": "Compte introuvable"}), 404
            conn.commit()
        elif is_inspect:
            conn.rollback()
        else:
            c.execute(
                "UPDATE utilisateurs SET derniere_connexion = ?, derniere_activite = ? WHERE username = ?",
                (date_str, time.time(), row["username"]),
            )
            conn.commit()
            c.execute("SELECT * FROM utilisateurs WHERE username = ?", (row["username"],))
            row = c.fetchone()

        data = dict(row)
    except sqlite3.OperationalError:
        conn.rollback()
        return jsonify({"error": "Base de données occupée, réessaie"}), 503
    finally:
        conn.close()

    data["succes"] = normaliser_succes(parse_json_colonne(data.get("succes"), []))
    stocks = parse_json_colonne(data.get("baies_stocks"), {})
    data["baies_stocks"] = stocks if isinstance(stocks, dict) else {}
    return jsonify(data)


@app.route("/api/sauvegarder", methods=["POST"])
def sauvegarder_compte():
    d = lire_json()
    if d is None:
        return jsonify({"error": "Requête invalide"}), 400

    username = d.get("username", "")
    if isinstance(username, str):
        username = username.strip()
    if not username_valide(username):
        return jsonify({"error": "Nom invalide"}), 400

    try:
        argent = parse_float_non_negatif(d.get("argent", 0), "argent")
        renaissance = parse_int_non_negatif(d.get("renaissance", 0), "renaissance")
        expedition = parse_float_non_negatif(d.get("expedition", 0), "expedition")
        succes = parse_succes(d.get("succes"))
        b = parse_niveaux(d.get("niveaux", []))
    except ValueError as e:
        return jsonify({"error": str(e)}), 400

    date_str = time.strftime("%d/%m/%Y %H:%M:%S")
    conn = get_db()
    try:
        conn.execute("BEGIN IMMEDIATE")
        c = conn.execute("SELECT username FROM utilisateurs WHERE LOWER(username) = LOWER(?)", (username,))
        existing = c.fetchone()
        target_user = existing["username"] if existing else username

        c.execute('''
            INSERT INTO utilisateurs (
                username, argent, renaissance, expedition, succes,
                chenipan, pikachu, germignon, racaillou, magneton,
                miaouss, mackogneur, alakazam, dracaufeu, metalosse,
                derniere_connexion, derniere_activite
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(username) DO UPDATE SET
                argent=excluded.argent,
                renaissance=excluded.renaissance,
                expedition=excluded.expedition,
                succes=excluded.succes,
                chenipan=excluded.chenipan,
                pikachu=excluded.pikachu,
                germignon=excluded.germignon,
                racaillou=excluded.racaillou,
                magneton=excluded.magneton,
                miaouss=excluded.miaouss,
                mackogneur=excluded.mackogneur,
                alakazam=excluded.alakazam,
                dracaufeu=excluded.dracaufeu,
                metalosse=excluded.metalosse,
                derniere_connexion=excluded.derniere_connexion,
                derniere_activite=excluded.derniere_activite
        ''', (
            target_user, argent, renaissance, expedition, json.dumps(succes),
            b[0], b[1], b[2], b[3], b[4], b[5], b[6], b[7], b[8], b[9],
            date_str, time.time(),
        ))
        conn.commit()
    except sqlite3.OperationalError:
        conn.rollback()
        return jsonify({"error": "Base de données occupée, réessaie"}), 503
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()
    return jsonify({"status": "ok"})


@app.route("/api/baies/sauvegarder", methods=["POST"])
def sauvegarder_baies():
    d = lire_json()
    if d is None:
        return jsonify({"error": "Requête invalide"}), 400

    username = d.get("username", "")
    if isinstance(username, str):
        username = username.strip()
    if not username_valide(username):
        return jsonify({"error": "Pseudo invalide"}), 400

    try:
        stocks = parse_stocks(d.get("stocks", {}))
    except ValueError as e:
        return jsonify({"error": str(e)}), 400

    conn = get_db()
    try:
        c = conn.execute(
            "UPDATE utilisateurs SET baies_stocks = ? WHERE LOWER(username) = LOWER(?)",
            (json.dumps(stocks), username),
        )
        if c.rowcount == 0:
            conn.rollback()
            return jsonify({"error": "Compte introuvable"}), 404
        conn.commit()
    finally:
        conn.close()
    return jsonify({"status": "ok"})


@app.route("/admin")
def admin_page():
    return send_file(os.path.join(BASE_DIR, "admin.html"))


@app.route("/api/admin/login", methods=["POST"])
def admin_login():
    data = lire_json()
    if (
        data
        and ADMIN_USERNAME
        and ADMIN_PASSWORD
        and hmac.compare_digest(str(data.get("username", "")), ADMIN_USERNAME)
        and hmac.compare_digest(str(data.get("password", "")), ADMIN_PASSWORD)
    ):
        session["is_admin"] = True
        return jsonify({"status": "ok"})
    return jsonify({"error": "Identifiant ou mot de passe incorrect"}), 401


@app.route("/api/admin/logout", methods=["POST"])
def admin_logout():
    session.pop("is_admin", None)
    return jsonify({"status": "ok"})


@app.route("/api/admin/status", methods=["GET"])
def admin_status():
    return jsonify({"authenticated": bool(session.get("is_admin"))})


@app.route("/api/admin/data", methods=["GET"])
@admin_required
def admin_data():
    conn = get_db()
    try:
        rows = [dict(r) for r in conn.execute("SELECT * FROM utilisateurs ORDER BY argent DESC").fetchall()]
        actifs = get_utilisateurs_actifs(conn)
    finally:
        conn.close()

    for r in rows:
        r["argent"] = float_sur(r.get("argent"))
        r["renaissance"] = int_sur(r.get("renaissance"))
        r["expedition"] = float_sur(r.get("expedition"))
        for col in COLS_UNITES:
            r[col] = int_sur(r.get(col))
        succes_list = parse_json_colonne(r.get("succes"), [])
        if not isinstance(succes_list, list):
            succes_list = []
        r["nb_succes"] = sum(1 for s in succes_list if s)
        r["est_en_ligne"] = r["username"] in actifs

    total_coins = sum(r["argent"] for r in rows)
    total_prestiges = sum(r["renaissance"] for r in rows)
    total_unites = sum(sum(r[col] for col in COLS_UNITES) for r in rows)

    return jsonify({
        "stats": {
            "total_users": len(rows),
            "active_users_count": len(actifs),
            "active_users_list": actifs,
            "total_coins": total_coins,
            "total_prestiges": total_prestiges,
            "total_unites": total_unites,
        },
        "utilisateurs": rows,
    })


@app.route("/api/admin/update/<username>", methods=["POST"])
@admin_required
def admin_update_user(username):
    if not username_valide(username):
        return jsonify({"error": "Pseudo invalide"}), 400
    d = lire_json()
    if d is None:
        return jsonify({"error": "Requête invalide"}), 400
    try:
        argent = parse_float_non_negatif(d.get("argent", 0), "argent")
        renaissance = parse_int_non_negatif(d.get("renaissance", 0), "renaissance")
        expedition = parse_float_non_negatif(d.get("expedition", 0), "expedition")
        b = parse_niveaux(d.get("niveaux", []))
    except ValueError as e:
        return jsonify({"error": str(e)}), 400

    conn = get_db()
    try:
        c = conn.execute('''
            UPDATE utilisateurs SET
                argent = ?, renaissance = ?, expedition = ?,
                chenipan = ?, pikachu = ?, germignon = ?,
                racaillou = ?, magneton = ?, miaouss = ?,
                mackogneur = ?, alakazam = ?, dracaufeu = ?, metalosse = ?
            WHERE LOWER(username) = LOWER(?)
        ''', (
            argent, renaissance, expedition,
            b[0], b[1], b[2], b[3], b[4], b[5], b[6], b[7], b[8], b[9],
            username,
        ))
        if c.rowcount == 0:
            conn.rollback()
            return jsonify({"error": "Compte introuvable"}), 404
        conn.commit()
    finally:
        conn.close()
    return jsonify({"status": "updated"})


@app.route("/api/admin/delete/<username>", methods=["DELETE"])
@admin_required
def admin_delete_user(username):
    if not username_valide(username):
        return jsonify({"error": "Pseudo invalide"}), 400
    conn = get_db()
    try:
        c = conn.execute("DELETE FROM utilisateurs WHERE LOWER(username) = LOWER(?)", (username,))
        if c.rowcount == 0:
            conn.rollback()
            return jsonify({"error": "Compte introuvable"}), 404
        conn.commit()
    finally:
        conn.close()
    return jsonify({"status": "deleted"})


@app.route("/api/admin/download-db", methods=["GET"])
@admin_required
def admin_download_db():
    fd, chemin_tmp = tempfile.mkstemp(suffix=".db")
    os.close(fd)
    try:
        src = get_db()
        dst = sqlite3.connect(chemin_tmp)
        try:
            src.backup(dst)
        finally:
            dst.close()
            src.close()
        with open(chemin_tmp, "rb") as f:
            contenu = io.BytesIO(f.read())
    finally:
        try:
            os.remove(chemin_tmp)
        except OSError:
            pass
    return send_file(contenu, as_attachment=True, download_name="comptes.db", mimetype="application/octet-stream")


@app.route("/<path:filename>")
def fichiers_statiques(filename):
    if "\\" in filename or "\x00" in filename or os.path.isabs(filename):
        return "Fichier introuvable", 404
    morceaux = filename.split("/")
    if any(m in ("", ".", "..") for m in morceaux):
        return "Fichier introuvable", 404
    autorise = (
        (len(morceaux) == 1 and morceaux[0] in FICHIERS_STATIQUES_AUTORISES)
        or (len(morceaux) == 2 and morceaux[0] in DOSSIERS_STATIQUES_AUTORISES)
    )
    if not autorise or filename.endswith((".py", ".db")):
        return "Fichier introuvable", 404
    try:
        return send_from_directory(BASE_DIR, filename)
    except Exception:
        return "Fichier introuvable", 404


if __name__ == "__main__":
    port = int(os.environ.get("PORT", 5000))
    app.run(host="0.0.0.0", port=port)
