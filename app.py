import os
import time
import sqlite3
import json
import urllib.request
from functools import wraps
from flask import Flask, request, jsonify, send_file, session, Response

app = Flask(__name__)

BASE_DIR = os.path.dirname(os.path.abspath(__file__))

app.secret_key = os.environ.get("SECRET_KEY", "arthur1004")
ADMIN_USERNAME = os.environ.get("ADMIN_USERNAME", "arthur1004")
ADMIN_PASSWORD = os.environ.get("ADMIN_PASSWORD", "admin123")

DB_FILE = os.path.join(BASE_DIR, "comptes.db")
ACTIVE_USERS = {}

def init_db():
    conn = sqlite3.connect(DB_FILE)
    c = conn.cursor()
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
            derniere_connexion TEXT
        )
    ''')
    for col_def in [
        "metalosse INTEGER DEFAULT 0",
        "baies_stocks TEXT DEFAULT '{}'"
    ]:
        try:
            c.execute(f"ALTER TABLE utilisateurs ADD COLUMN {col_def}")
        except sqlite3.OperationalError:
            pass
    conn.commit()
    conn.close()

init_db()

def marquer_actif(username):
    if username:
        ACTIVE_USERS[username] = time.time()

def get_utilisateurs_actifs():
    maintenant = time.time()
    return [u for u, ts in ACTIVE_USERS.items() if (maintenant - ts) <= 120]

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
    is_inspect = request.args.get("inspect") == "1"
    conn = sqlite3.connect(DB_FILE)
    conn.row_factory = sqlite3.Row
    c = conn.cursor()
    c.execute("SELECT * FROM utilisateurs WHERE LOWER(username) = LOWER(?)", (username,))
    row = c.fetchone()
    
    date_str = time.strftime("%d/%m/%Y %H:%M:%S")
    if not row:
        if not is_inspect:
            marquer_actif(username)
        succes_init = json.dumps([False] * 17)
        c.execute('''
            INSERT INTO utilisateurs (username, succes, baies_stocks, derniere_connexion) VALUES (?, ?, '{}', ?)
        ''', (username, succes_init, date_str))
        conn.commit()
        c.execute("SELECT * FROM utilisateurs WHERE LOWER(username) = LOWER(?)", (username,))
        row = c.fetchone()
    else:
        real_username = row["username"]
        if not is_inspect:
            marquer_actif(real_username)
            c.execute("UPDATE utilisateurs SET derniere_connexion = ? WHERE username = ?", (date_str, real_username))
            conn.commit()
        
    conn.close()
    data = dict(row)
    data["succes"] = json.loads(data["succes"]) if data["succes"] else [False] * 17
    data["baies_stocks"] = json.loads(data["baies_stocks"]) if data.get("baies_stocks") else {}
    return jsonify(data)

@app.route("/api/sauvegarder", methods=["POST"])
def sauvegarder_compte():
    d = request.json
    username = d.get("username", "").strip()
    if not username:
        return jsonify({"error": "Nom invalide"}), 400
        
    date_str = time.strftime("%d/%m/%Y %H:%M:%S")
    b = d.get("niveaux", [0]*10)
    if len(b) < 10:
        b = b + [0] * (10 - len(b))
    
    conn = sqlite3.connect(DB_FILE)
    conn.row_factory = sqlite3.Row
    c = conn.cursor()
    c.execute("SELECT username FROM utilisateurs WHERE LOWER(username) = LOWER(?)", (username,))
    existing = c.fetchone()
    target_user = existing["username"] if existing else username

    marquer_actif(target_user)
    
    c.execute('''
        INSERT INTO utilisateurs (
            username, argent, renaissance, expedition, succes,
            chenipan, pikachu, germignon, racaillou, magneton,
            miaouss, mackogneur, alakazam, dracaufeu, metalosse, derniere_connexion
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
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
            derniere_connexion=excluded.derniere_connexion
    ''', (
        target_user, d["argent"], d["renaissance"], d["expedition"], json.dumps(d["succes"]),
        b[0], b[1], b[2], b[3], b[4], b[5], b[6], b[7], b[8], b[9], date_str
    ))
    conn.commit()
    conn.close()
    return jsonify({"status": "ok"})

@app.route("/api/baies/sauvegarder", methods=["POST"])
def sauvegarder_baies():
    d = request.json
    username = d.get("username", "").strip()
    if not username:
        return jsonify({"error": "Non connecté"}), 400
    stocks_json = json.dumps(d.get("stocks", {}))
    conn = sqlite3.connect(DB_FILE)
    c = conn.cursor()
    c.execute("UPDATE utilisateurs SET baies_stocks = ? WHERE LOWER(username) = LOWER(?)", (stocks_json, username))
    conn.commit()
    conn.close()
    return jsonify({"status": "ok"})

@app.route("/admin")
def admin_page():
    return send_file(os.path.join(BASE_DIR, "admin.html"))

@app.route("/api/admin/login", methods=["POST"])
def admin_login():
    data = request.json
    if data and data.get("username") == ADMIN_USERNAME and data.get("password") == ADMIN_PASSWORD:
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
    conn = sqlite3.connect(DB_FILE)
    conn.row_factory = sqlite3.Row
    c = conn.cursor()
    c.execute("SELECT * FROM utilisateurs ORDER BY argent DESC")
    rows = [dict(r) for r in c.fetchall()]
    conn.close()

    actifs = get_utilisateurs_actifs()
    total_coins = sum(r["argent"] for r in rows)
    total_prestiges = sum(r["renaissance"] for r in rows)
    total_unites = sum(
        r["chenipan"] + r["pikachu"] + r["germignon"] + r["racaillou"] +
        r["magneton"] + r["miaouss"] + r["mackogneur"] + r["alakazam"] +
        r["dracaufeu"] + (r.get("metalosse") or 0)
        for r in rows
    )

    for r in rows:
        succes_list = json.loads(r["succes"]) if r["succes"] else []
        r["nb_succes"] = sum(1 for s in succes_list if s)
        r["est_en_ligne"] = r["username"] in actifs

    return jsonify({
        "stats": {
            "total_users": len(rows),
            "active_users_count": len(actifs),
            "active_users_list": actifs,
            "total_coins": total_coins,
            "total_prestiges": total_prestiges,
            "total_unites": total_unites
        },
        "utilisateurs": rows
    })

@app.route("/api/admin/update/<username>", methods=["POST"])
@admin_required
def admin_update_user(username):
    d = request.json
    b = d.get("niveaux", [0]*10)
    if len(b) < 10:
        b = b + [0] * (10 - len(b))
    conn = sqlite3.connect(DB_FILE)
    c = conn.cursor()
    c.execute('''
        UPDATE utilisateurs SET
            argent = ?, renaissance = ?, expedition = ?,
            chenipan = ?, pikachu = ?, germignon = ?,
            racaillou = ?, magneton = ?, miaouss = ?,
            mackogneur = ?, alakazam = ?, dracaufeu = ?, metalosse = ?
        WHERE username = ?
    ''', (
        float(d.get("argent", 0)), int(d.get("renaissance", 0)), float(d.get("expedition", 0)),
        int(b[0]), int(b[1]), int(b[2]), int(b[3]), int(b[4]), int(b[5]), int(b[6]), int(b[7]), int(b[8]), int(b[9]),
        username
    ))
    conn.commit()
    conn.close()
    return jsonify({"status": "updated"})

@app.route("/api/admin/delete/<username>", methods=["DELETE"])
@admin_required
def admin_delete_user(username):
    conn = sqlite3.connect(DB_FILE)
    c = conn.cursor()
    c.execute("DELETE FROM utilisateurs WHERE username = ?", (username,))
    conn.commit()
    conn.close()
    ACTIVE_USERS.pop(username, None)
    return jsonify({"status": "deleted"})

@app.route("/api/admin/download-db", methods=["GET"])
@admin_required
def admin_download_db():
    return send_file(DB_FILE, as_attachment=True, download_name="comptes.db")

@app.route("/<path:filename>")
def fichiers_statiques(filename):
    chemin_fichier = os.path.join(BASE_DIR, filename)
    if os.path.isfile(chemin_fichier) and not filename.endswith((".py", ".db")):
        return send_file(chemin_fichier)
    return "Fichier introuvable", 404

if __name__ == "__main__":
    port = int(os.environ.get("PORT", 5000))
    app.run(host="0.0.0.0", port=port)
