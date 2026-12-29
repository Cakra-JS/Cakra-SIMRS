
# ============================================================
# API ROUTES - DSMARTHEALTH
# ============================================================
from routes.api.secure_api import secure_api
from routes.api.auth.face_auth import face_auth_api

# ============================================================
# PENDAFTARAN API
# ============================================================
from routes.api.pendaftaran.pendaftaran_pasien import pendaftaran_pasien_api
from routes.api.pendaftaran.pendaftaran_rawat_darurat import pendaftaran_rawat_darurat_api
from routes.api.pendaftaran.pendaftaran_rawat_inap import pendaftaran_rawat_inap_api
from routes.api.pendaftaran.kunjungan_pasien import kunjungan_pasien_api
from routes.api.pendaftaran.ambil_antrian import ambil_antrian_api
from routes.api.pendaftaran.display_antrian_pendaftaran import display_antrian_pendaftaran_api
from routes.api.pendaftaran.rencana_kontrol import rencana_kontrol_api
from routes.api.pendaftaran.jadwal_dokter import jadwal_dokter_api
from routes.api.pendaftaran.anjungan_mandiri import anjungan_mandiri_api
from routes.api.pendaftaran.monitoring_mjkn import monitoring_mjkn_api


# ============================================================
# KLINIK API
# ============================================================
from routes.api.klinik.daftar_pasien import daftar_pasien
from routes.api.klinik.display_antrian import display_antrian_api
from routes.api.klinik.tts_antrian import tts_antrian_api
from routes.api.klinik.tarif import tarif
from routes.api.klinik.save_tindakan import save_tindakan_api
from routes.api.klinik.list_tindakan import list_tindakan_api
from routes.api.klinik.inform_consent import inform_consent_bp
from routes.api.klinik.asesmen_awal import asesmen_awal_bp
from routes.api.klinik.pengantar_rawat_inap import pengantar_ri_bp
from routes.api.klinik.batal_periksa import batal_periksa_bp
from routes.api.klinik.rujukan_balik import rujukan_balik_bp
from routes.api.klinik.transfer_intra_rs import transfer_intra_rs_bp
from routes.api.klinik.sep_surat_kontrol import sep_surat_kontrol_bp
from routes.api.klinik.odontogram import odontogram_bp
from routes.api.klinik.periodontal import periodontal_bp
from routes.api.klinik.surat_sehat import surat_sehat_api
from routes.api.klinik.laporan.kunjungan_dokter import kunjungan_dokter_api


# ============================================================
# RAWAT DARURAT API
# ============================================================
from routes.api.rawat_darurat.daftar_pasien_rd import daftar_pasien_rd
from routes.api.rawat_darurat.tarif_rd import tarif_rd
from routes.api.rawat_darurat.save_tindakan_rd import save_tindakan_rd_api
from routes.api.rawat_darurat.list_tindakan_rd import list_tindakan_rd_api
from routes.api.rawat_darurat.troli_emergency import troli_emergency_bp
from routes.api.rawat_darurat.surat_kronologi import surat_kronologi_bp
from routes.api.rawat_darurat.pemberian_obat import pemberian_obat_bp


# ============================================================
# RAWAT INAP API
# ============================================================
from routes.api.rawat_inap.daftar_pasien_inap import daftar_pasien_inap
from routes.api.rawat_inap.tarif_inap import tarif_inap
from routes.api.rawat_inap.order_penunjang_resep import order_penunjang_resep_api
from routes.api.rawat_inap.diagnosa_inap import diagnosa_inap_api
from routes.api.rawat_inap.asuhan_keperawatan import asuhan_keperawatan_api
from routes.api.rawat_inap.transaksi_askep import transaksi_askep_api
from routes.api.rawat_inap.verifikasi_askep import verifikasi_askep_api
from routes.api.rawat_inap.indikator_sirs import indikator_sirs_api
from routes.api.rawat_inap.monitoring_pulang import monitoring_pulang_api
from routes.api.rawat_inap.ketersediaan_bed import ketersediaan_bed_bp


# ============================================================
# ICU API
# ============================================================
from routes.api.icu.daftar_pasien_icu import daftar_pasien_icu


# ============================================================
# GUDANG FARMASI API
# ============================================================
from routes.api.gudang_farmasi.penerimaan_obat import penerimaan_obat_api
from routes.api.gudang_farmasi.mutasi_obat import mutasi_obat_api
from routes.api.gudang_farmasi.master_obat import master_obat_api
from routes.api.gudang_farmasi.pemakaian_obat_ruangan import pemakaian_obat_ruangan_api
from routes.api.gudang_farmasi.pemusnahan_obat import pemusnahan_obat_api
from routes.api.gudang_farmasi.konfigurasi_farmasi import konfigurasi_farmasi_api


# ============================================================
# INVENTARIS API
# ============================================================
from routes.api.inventaris.penerimaan_barang import penerimaan_barang_api
from routes.api.inventaris.inv_master_barang import inv_master_barang_api
from routes.api.inventaris.inv_mutasi_barang import inv_mutasi_barang_api
from routes.api.inventaris.inv_pemakaian_barang import inv_pemakaian_barang_api
from routes.api.inventaris.inv_laporan_persediaan import inv_laporan_persediaan_api
from routes.api.inventaris.inv_laporan_kartu_stok import inv_laporan_kartu_stok_api
from routes.api.inventaris.inv_laporan_aset import inv_laporan_aset_api
from routes.api.inventaris.inv_kondisi_aset import inv_kondisi_aset_api

# ============================================================
# BANK DARAH
# ============================================================
from routes.api.bank_darah.bd_penerimaan_darah import bd_penerimaan_darah_api
from routes.api.bank_darah.bd_permintaan_darah import bd_permintaan_darah_api


# ============================================================
# APOTEK API
# ============================================================
from routes.api.apotek.penjualan_resep_bebas import penjualan_resep_bebas_api
from routes.api.apotek.eresep import eresep_api
from routes.api.apotek.eresep_save import eresep_save_api


# ============================================================
# CASEMIX API
# ============================================================
from routes.api.casemix.casemix_daftar_pasien import casemix_daftar_pasien_api
from routes.api.casemix.casemix_inacbg import casemix_inacbg_api
from routes.api.casemix.casemix_inacbg_briding_eklaim import casemix_inacbg_briding_eklaim_api
from routes.api.casemix.kendali_biaya import kendali_biaya_api


# ============================================================
# BEDAH CENTRAL API
# ============================================================
from routes.api.ok.ok_list_pasien import ok_list_pasien_api
from routes.api.ok.ok_asesmen_pra_bedah import ok_asesmen_pra_bedah_api
from routes.api.ok.ok_asesmen_pra_anestesi import ok_asesmen_pra_anestesi_api
from routes.api.ok.ok_pengkajian_pra_induksi import ok_pengkajian_pra_induksi_api
from routes.api.ok.ok_checklist_pre_operasi import ok_checklist_pre_operasi_api


# ============================================================
# SOAP API
# ============================================================
from routes.api.soap.soap import soap_api


# ============================================================
# LABORATORIUM API
# ============================================================
from routes.api.laboratorium.daftar_orderlab import orderlab_api
from routes.api.laboratorium.verifikasi_lab import verifikasi_lab_bp
from routes.api.laboratorium.master_laboratorium import master_lab_api


# ============================================================
# RADIOLOGI API
# ============================================================
from routes.api.radiologi.daftar_order_radiologi import radiologi_order_api
from routes.api.radiologi.verifikasi_radiologi import radiologi_verifikasi_api


# ============================================================
# SATU SEHAT API
# ============================================================
from routes.api.satu_sehat.dokter_satusehat import dokter_satusehat_api
from routes.api.satu_sehat.pasien_satusehat import pasien_satusehat_api
from routes.api.satu_sehat.create_organization import create_organization_api
from routes.api.satu_sehat.create_organization_instalasi import create_location_inst_api
from routes.api.satu_sehat.create_organization_ruangan import create_org_ruangan_api
from routes.api.satu_sehat.dashboard_satu_sehat import dashboard_satu_sehat_api


# ============================================================
# KASIR API
# ============================================================
from routes.api.kasir.pembayaran_tagihan_pasien import pembayaran_tagihan_pasien_api
from routes.api.kasir.pendapatan_pasien import pendapatan_pasien_api
from routes.api.kasir.rincian_tagihan import rincian_tagihan_bp
from routes.api.kasir.print import print_kasir_bp


# ============================================================
# LAPORAN API
# ============================================================
from routes.api.laporan.persediaan import laporan_persediaan_api


# ============================================================
# DASHBOARD API
# ============================================================
from routes.api.dashboard.pendaftaran_dashboard import dashboard_pendaftaran_api
from routes.api.dashboard.executive_dashboard import executive_dashboard_api


# ============================================================
# AKUNTANSI API
# ============================================================
from routes.api.akuntansi.jurnal_piutang import jurnal_piutang_bp
from routes.api.akuntansi.jurnal_rekening import jurnal_rekening_bp
from routes.api.akuntansi.mapping_jurnal import mapping_jurnal_api
from routes.api.akuntansi.buku_besar import buku_besar_bp
from routes.api.akuntansi.neraca_saldo import neraca_saldo_bp
from routes.api.akuntansi.laba_rugi import laba_rugi_bp
from routes.api.akuntansi.neraca import neraca_bp
from routes.api.akuntansi.arus_kas import arus_kas_bp
from routes.api.akuntansi.calk import calk_api_bp
from routes.api.akuntansi.master_coa import master_coa_api_bp
from routes.api.akuntansi.perubahan_ekuitas import perubahan_ekuitas_bp


# ============================================================
# REKAM MEDIS API
# ============================================================
from routes.api.rekam_medis.resume_medis import resume_medis_bp
from routes.api.rekam_medis.master_diagnosa import master_diagnosa_bp
from routes.api.rekam_medis.riwayat_pasien import riwayat_pasien_bp


# ============================================================
# ADMIN API
# ============================================================
from routes.api.admin.users import users_api
from routes.api.admin.profil_rs import profil_rs_api
from routes.api.admin.master_tarif import master_tarif_api
from routes.api.admin.master_paket import master_paket_bp
from routes.api.admin.monitoring_bpjs import monitoring_bpjs_bp
from routes.api.admin.konfigurasi_satu_sehat import konfigurasi_satu_sehat_api
from routes.api.admin.master_ruangan import master_ruangan_api
from routes.api.admin.master_dokter import master_dokter_api
from routes.api.admin.master_kesadaran import master_kesadaran_bp
from routes.api.admin.konfigurasi_bpjs import konfigurasi_bpjs_api
from routes.api.admin.master_kondisi_umum import master_kondisi_umum_bp


# ============================================================
# HRD API
# ============================================================
from routes.api.hrd.master_pegawai import master_pegawai_api
from routes.api.hrd.jadwal_presensi import jadwal_presensi_api
from routes.api.hrd.pengajuan_jasa_dokter import pengajuan_jasa_dokter_api
from routes.api.hrd.pengajuan_gaji import pengajuan_gaji_api


# ============================================================
# BPJS API
# ============================================================
from routes.api.bpjs.vclaim.rujukan import bpjs_vclaim_rujukan_api


# ============================================================
# KEUANGAN API
# ============================================================
from routes.api.keuangan.pembayaran_supplier import pembayaran_supplier_bp


# ============================================================
# REGISTER ALL API BLUEPRINT
# ============================================================

def register_api_routes(app):
    # --------------------------------------------------------
    # INTEGRASI EKSTERNAL
    # --------------------------------------------------------
    app.register_blueprint(secure_api)
    app.register_blueprint(face_auth_api)

    # --------------------------------------------------------
    # ADMIN
    # --------------------------------------------------------
    app.register_blueprint(users_api)
    app.register_blueprint(profil_rs_api)
    app.register_blueprint(master_tarif_api)
    app.register_blueprint(master_paket_bp)
    app.register_blueprint(monitoring_bpjs_bp)
    app.register_blueprint(konfigurasi_satu_sehat_api)
    app.register_blueprint(master_ruangan_api)
    app.register_blueprint(master_dokter_api)
    app.register_blueprint(master_kesadaran_bp)
    app.register_blueprint(konfigurasi_bpjs_api)
    app.register_blueprint(master_kondisi_umum_bp)

    # --------------------------------------------------------
    # PENDAFTARAN
    # --------------------------------------------------------
    app.register_blueprint(pendaftaran_pasien_api)
    app.register_blueprint(pendaftaran_rawat_darurat_api)
    app.register_blueprint(pendaftaran_rawat_inap_api)
    app.register_blueprint(kunjungan_pasien_api)
    app.register_blueprint(ambil_antrian_api)
    app.register_blueprint(display_antrian_pendaftaran_api)
    app.register_blueprint(rencana_kontrol_api)
    app.register_blueprint(jadwal_dokter_api)
    app.register_blueprint(anjungan_mandiri_api)
    app.register_blueprint(monitoring_mjkn_api)

    # --------------------------------------------------------
    # KLINIK
    # --------------------------------------------------------
    app.register_blueprint(daftar_pasien)
    app.register_blueprint(display_antrian_api)
    app.register_blueprint(tts_antrian_api)
    app.register_blueprint(tarif)
    app.register_blueprint(save_tindakan_api)
    app.register_blueprint(list_tindakan_api)
    app.register_blueprint(inform_consent_bp)
    app.register_blueprint(asesmen_awal_bp)
    app.register_blueprint(pengantar_ri_bp)
    app.register_blueprint(batal_periksa_bp)
    app.register_blueprint(rujukan_balik_bp)
    app.register_blueprint(transfer_intra_rs_bp)
    app.register_blueprint(sep_surat_kontrol_bp)
    app.register_blueprint(odontogram_bp)
    app.register_blueprint(periodontal_bp)
    app.register_blueprint(surat_sehat_api)
    app.register_blueprint(kunjungan_dokter_api)

    # --------------------------------------------------------
    # RAWAT DARURAT
    # --------------------------------------------------------
    app.register_blueprint(daftar_pasien_rd)
    app.register_blueprint(tarif_rd)
    app.register_blueprint(save_tindakan_rd_api)
    app.register_blueprint(list_tindakan_rd_api)
    app.register_blueprint(troli_emergency_bp)
    app.register_blueprint(surat_kronologi_bp)
    app.register_blueprint(pemberian_obat_bp)

    # --------------------------------------------------------
    # RAWAT INAP
    # --------------------------------------------------------
    app.register_blueprint(daftar_pasien_inap)
    app.register_blueprint(tarif_inap)
    app.register_blueprint(order_penunjang_resep_api)
    app.register_blueprint(diagnosa_inap_api)
    app.register_blueprint(asuhan_keperawatan_api)
    app.register_blueprint(transaksi_askep_api)
    app.register_blueprint(verifikasi_askep_api)
    app.register_blueprint(indikator_sirs_api)
    app.register_blueprint(monitoring_pulang_api)
    app.register_blueprint(ketersediaan_bed_bp)

    # --------------------------------------------------------
    # ICU
    # --------------------------------------------------------
    app.register_blueprint(daftar_pasien_icu)

    # --------------------------------------------------------
    # GUDANG FARMASI
    # --------------------------------------------------------
    app.register_blueprint(penerimaan_obat_api)
    app.register_blueprint(mutasi_obat_api)
    app.register_blueprint(master_obat_api)
    app.register_blueprint(pemakaian_obat_ruangan_api)
    app.register_blueprint(pemusnahan_obat_api)
    app.register_blueprint(konfigurasi_farmasi_api)

    # --------------------------------------------------------
    # INVENTARIS
    # --------------------------------------------------------
    app.register_blueprint(penerimaan_barang_api)
    app.register_blueprint(inv_master_barang_api)
    app.register_blueprint(inv_mutasi_barang_api)
    app.register_blueprint(inv_pemakaian_barang_api)
    app.register_blueprint(inv_laporan_persediaan_api)
    app.register_blueprint(inv_laporan_kartu_stok_api)
    app.register_blueprint(inv_laporan_aset_api)
    app.register_blueprint(inv_kondisi_aset_api)

    # --------------------------------------------------------
    # BANK DARAH
    # --------------------------------------------------------
    app.register_blueprint(bd_penerimaan_darah_api)
    app.register_blueprint(bd_permintaan_darah_api)

    # --------------------------------------------------------
    # CASEMIX
    # --------------------------------------------------------
    app.register_blueprint(casemix_daftar_pasien_api)
    app.register_blueprint(casemix_inacbg_api)
    app.register_blueprint(casemix_inacbg_briding_eklaim_api)
    app.register_blueprint(kendali_biaya_api)

    # --------------------------------------------------------
    # BEDAH CENTRAL
    # --------------------------------------------------------
    app.register_blueprint(ok_list_pasien_api)
    app.register_blueprint(ok_asesmen_pra_bedah_api)
    app.register_blueprint(ok_asesmen_pra_anestesi_api)
    app.register_blueprint(ok_pengkajian_pra_induksi_api)
    app.register_blueprint(ok_checklist_pre_operasi_api)
    # --------------------------------------------------------
    # SOAP
    # --------------------------------------------------------
    app.register_blueprint(soap_api)

    # --------------------------------------------------------
    # APOTEK
    # --------------------------------------------------------
    app.register_blueprint(penjualan_resep_bebas_api)
    app.register_blueprint(eresep_api)
    app.register_blueprint(eresep_save_api)

    # --------------------------------------------------------
    # LABORATORIUM
    # --------------------------------------------------------
    app.register_blueprint(orderlab_api)
    app.register_blueprint(verifikasi_lab_bp)
    app.register_blueprint(master_lab_api)

    # --------------------------------------------------------
    # RADIOLOGI
    # --------------------------------------------------------
    app.register_blueprint(radiologi_order_api)
    app.register_blueprint(radiologi_verifikasi_api)

    # --------------------------------------------------------
    # SATU SEHAT
    # --------------------------------------------------------
    app.register_blueprint(dokter_satusehat_api)
    app.register_blueprint(pasien_satusehat_api)
    app.register_blueprint(create_organization_api)
    app.register_blueprint(create_location_inst_api)
    app.register_blueprint(create_org_ruangan_api)
    app.register_blueprint(dashboard_satu_sehat_api)

    # --------------------------------------------------------
    # KASIR
    # --------------------------------------------------------
    app.register_blueprint(pembayaran_tagihan_pasien_api)
    app.register_blueprint(pendapatan_pasien_api)
    app.register_blueprint(rincian_tagihan_bp)
    app.register_blueprint(print_kasir_bp)

    # --------------------------------------------------------
    # LAPORAN
    # --------------------------------------------------------
    app.register_blueprint(laporan_persediaan_api)

    # --------------------------------------------------------
    # DASHBOARD
    # --------------------------------------------------------
    app.register_blueprint(dashboard_pendaftaran_api)
    app.register_blueprint(executive_dashboard_api)

    # --------------------------------------------------------
    # AKUNTANSI
    # --------------------------------------------------------
    app.register_blueprint(jurnal_piutang_bp)
    app.register_blueprint(jurnal_rekening_bp)
    app.register_blueprint(mapping_jurnal_api)
    app.register_blueprint(buku_besar_bp)
    app.register_blueprint(neraca_saldo_bp)
    app.register_blueprint(laba_rugi_bp)
    app.register_blueprint(neraca_bp)
    app.register_blueprint(arus_kas_bp)
    app.register_blueprint(calk_api_bp)
    app.register_blueprint(master_coa_api_bp)
    app.register_blueprint(perubahan_ekuitas_bp)

    # --------------------------------------------------------
    # REKAM MEDIS
    # --------------------------------------------------------
    app.register_blueprint(resume_medis_bp)
    app.register_blueprint(master_diagnosa_bp)
    app.register_blueprint(riwayat_pasien_bp)

    # --------------------------------------------------------
    # HRD
    # --------------------------------------------------------
    app.register_blueprint(master_pegawai_api)
    app.register_blueprint(jadwal_presensi_api)
    app.register_blueprint(pengajuan_jasa_dokter_api)
    app.register_blueprint(pengajuan_gaji_api)

    # --------------------------------------------------------
    # BPJS
    # --------------------------------------------------------
    app.register_blueprint(bpjs_vclaim_rujukan_api)

    # --------------------------------------------------------
    # KEUANGAN
    # --------------------------------------------------------
    app.register_blueprint(pembayaran_supplier_bp)
