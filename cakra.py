
import hmac
import secrets

from flask import Flask, send_from_directory, request, session, jsonify

from config import Config
from extensions.socketio import socketio
from extensions.db import register_db_teardown

from registrations.web_routes import register_web_routes
from registrations.api_routes import register_api_routes


# ============================================================
# MODE APLIKASI
# ============================================================

# True  = MODE DEVELOPER
# False = MODE PRODUKSI
DEVELOPER_MODE = True

# Otomatis mengikuti mode aplikasi
# Developer  : akses API langsung diizinkan (session tetap wajib)
# Produksi   : akses API langsung diblokir
API_BLOCK_DIRECT_ACCESS = not DEVELOPER_MODE


# ============================================================
# GLOBAL API SECURITY
# ============================================================

# Endpoint API publik yang memang dirancang tanpa login.
# Jangan masukkan endpoint data pasien atau data internal.
API_PUBLIC_PATHS = {
    "/api/auth/face/challenge",
    "/api/auth/face/login",
}

# Endpoint server-to-server.
# Setiap endpoint di sini wajib menggunakan decorator HMAC.
API_HMAC_PATHS = {
    "/api/integrasi/akses",
}


def register_global_api_security(app):

    @app.before_request
    def protect_all_api():

        path = request.path.rstrip("/") or "/"

        # Buat token keamanan untuk session login
        if session.get("users_id") and not session.get("_api_csrf_token"):
            session["_api_csrf_token"] = secrets.token_urlsafe(32)

        # Jangan ganggu request preflight CORS
        if request.method == "OPTIONS":
            return None

        # Hanya lindungi endpoint API
        if not (path == "/api" or path.startswith("/api/")):
            return None

        # API publik yang secara eksplisit diizinkan
        if path in API_PUBLIC_PATHS:
            return None

        # HMAC diperiksa oleh decorator pada endpoint terkait
        if path in API_HMAC_PATHS:
            return None

        # API internal wajib memiliki session login
        if not session.get("users_id"):
            return jsonify({
                "success": False,
                "message": "Sesi login tidak ditemukan. Silakan login kembali."
            }), 401

        # =====================================================
        # PENGATURAN BLOKIR AKSES API LANGSUNG
        # =====================================================

        if API_BLOCK_DIRECT_ACCESS:

            request_marker = request.headers.get("X-DSH-REQUEST")
            csrf_token = request.headers.get("X-CSRF-Token")
            session_token = session.get("_api_csrf_token")

            if request_marker != "1":
                return jsonify({
                    "success": False,
                    "message": "Akses API langsung tidak diizinkan."
                }), 403

            if (
                not csrf_token
                or not session_token
                or not hmac.compare_digest(csrf_token, session_token)
            ):
                return jsonify({
                    "success": False,
                    "message": "Token keamanan tidak valid atau kedaluwarsa."
                }), 403

        return None


# ============================================================
# CREATE APPLICATION
# ============================================================

def create_app():

    app = Flask(__name__)

    # Konfigurasi aplikasi
    app.config.from_object(Config)

    # Format JSON agar rapi ketika dibuka langsung di browser
    app.json.compact = False

    # Database teardown
    register_db_teardown(app)

    # Cache static files 30 hari
    app.config["SEND_FILE_MAX_AGE_DEFAULT"] = 60 * 60 * 24 * 30

    # SocketIO
    socketio.init_app(app)

    # Static video
    @app.route("/static/video/<path:filename>")
    def serve_video(filename):
        return send_from_directory("static/video", filename)

    # Registrasi Web Blueprint
    register_web_routes(app)

    # Registrasi API Blueprint
    register_api_routes(app)

    # Pengamanan seluruh endpoint API
    register_global_api_security(app)

    # Home
    @app.route("/")
    def home():
        return "Smart Health API Running"

    return app


# ============================================================
# APPLICATION INSTANCE
# ============================================================

app = create_app()


# ============================================================
# RUN APPLICATION
# ============================================================

if __name__ == "__main__":

    print("=" * 55)
    print("DSmartHealth")
    print("MODE :", "DEVELOPER" if DEVELOPER_MODE else "PRODUCTION")
    print("API DIRECT ACCESS :", "ALLOWED" if DEVELOPER_MODE else "BLOCKED")
    print("SERVER : http://localhost:7000")
    print("Tekan CTRL + C untuk menghentikan aplikasi.")
    print("=" * 55)

    try:

        socketio.run(
            app,
            host="0.0.0.0",
            port=7000,
            debug=DEVELOPER_MODE,
            use_reloader=False
        )

    except KeyboardInterrupt:

        print("\nCTRL + C diterima.")
        print("DSmartHealth sedang dihentikan...")

    finally:

        print("DSmartHealth berhenti.")
