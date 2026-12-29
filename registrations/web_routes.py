
# ============================================================
# WEB ROUTES - DSMARTHEALTH
# ============================================================

# ============================================================
# AUTHENTICATION & ADMIN
# ============================================================
from routes.auth_route import auth_bp
from routes.admin_route import admin_bp


# ============================================================
# PENDAFTARAN
# ============================================================
from routes.pendaftaran_route import pendaftaran_bp

# ============================================================
# KASIR
# ============================================================
from routes.kasir_route import kasir_bp

# ============================================================
# KLINIK
# ============================================================
from routes.klinik_route import klinik_bp

# ============================================================
# HRD
# ============================================================
from routes.hrd_route import hrd_bp

# ============================================================
# RAWAT DARURAT
# ============================================================
from routes.rawat_darurat_route import rawat_darurat_bp

# ============================================================
# RAWAT INAP
# ============================================================
from routes.rawat_inap_route import rawat_inap_bp

# ============================================================
# ICU
# ============================================================
from routes.icu_route import icu_bp

# ============================================================
# GUDANG FARMASI
# ============================================================
from routes.gudang_farmasi_route import gudang_farmasi_bp

# ============================================================
# INVENTARIS
# ============================================================
from routes.inventaris_route import inventaris_bp

# ============================================================
# BANK DARAH
# ============================================================
from routes.bank_darah_route import bank_darah_bp

# ============================================================
# CASEMIX
# ============================================================
from routes.casemix_route import casemix_bp

# ============================================================
# APOTEK
# ============================================================
from routes.apotek_route import apotek_bp

# ============================================================
# LABORATORIUM
# ============================================================
from routes.laboratorium_route import laboratorium_bp

# ============================================================
# RADIOLOGI
# ============================================================
from routes.radiologi_route import radiologi_bp

# ============================================================
# AKUNTANSI
# ============================================================
from routes.akuntansi_route import akuntansi_bp

# ============================================================
# KEUANGAN
# ============================================================
from routes.keuangan_route import keuangan_bp

# ============================================================
# REKAM MEDIS
# ============================================================
from routes.rekam_medis_route import rekam_medis_bp

# ============================================================
# BEDAH CENTRAL
# ============================================================
from routes.ok_route import ok_bp


# ============================================================
# REGISTER ALL WEB BLUEPRINT
# ============================================================
def register_web_routes(app):

    # AUTHENTICATION
    app.register_blueprint(auth_bp)

    # ADMIN
    app.register_blueprint(admin_bp, url_prefix="/admin")

    # PENDAFTARAN
    app.register_blueprint(pendaftaran_bp, url_prefix="/pendaftaran")

    # KASIR
    app.register_blueprint(kasir_bp, url_prefix="/kasir")

    # KLINIK
    app.register_blueprint(klinik_bp, url_prefix="/klinik")

    # HRD
    app.register_blueprint(hrd_bp, url_prefix="/hrd")

    # RAWAT DARURAT
    app.register_blueprint(rawat_darurat_bp, url_prefix="/rawat_darurat")

    # RAWAT INAP
    app.register_blueprint(rawat_inap_bp, url_prefix="/rawat_inap")

    # ICU
    app.register_blueprint(icu_bp, url_prefix="/icu")

    # GUDANG FARMASI
    app.register_blueprint(gudang_farmasi_bp, url_prefix="/gudang_farmasi")

    # INVENTARIS
    app.register_blueprint(inventaris_bp, url_prefix="/inventaris")
 
    # INVENTARIS
    app.register_blueprint(bank_darah_bp, url_prefix="/bank_darah")

    # CASEMIX
    app.register_blueprint(casemix_bp, url_prefix="/casemix")

    # APOTEK
    app.register_blueprint(apotek_bp, url_prefix="/apotek")

    # LABORATORIUM
    app.register_blueprint(laboratorium_bp, url_prefix="/laboratorium")

    # RADIOLOGI
    app.register_blueprint(radiologi_bp, url_prefix="/radiologi")

    # AKUNTANSI
    app.register_blueprint(akuntansi_bp, url_prefix="/akuntansi")

    # KEUANGAN
    app.register_blueprint(keuangan_bp, url_prefix="/keuangan")

    # REKAM MEDIS
    app.register_blueprint(rekam_medis_bp, url_prefix="/rekam_medis")

    # BEDAH CENTRAL
    app.register_blueprint(ok_bp, url_prefix="/ok")
