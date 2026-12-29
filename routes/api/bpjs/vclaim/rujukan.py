# routes/api/bpjs/vclaim/rujukan.py

import requests

from flask import Blueprint, jsonify

from routes.api.bpjs.vclaim.auth import get_vclaim_session
from routes.api.bpjs.vclaim.decrypt import decrypt_response


bpjs_vclaim_rujukan_api = Blueprint(
    "bpjs_vclaim_rujukan_api",
    __name__
)


# =====================================================
# HELPER
# =====================================================
def process_response(response, session):

    result = response.json()

    if (
        result.get("metaData", {}).get("code") == "200"
        and result.get("response")
    ):

        result["response"] = decrypt_response(
            result["response"],
            session["cons_id"],
            session["secret_key"],
            session["timestamp"]
        )

    return jsonify(result), response.status_code


# =====================================================
# CARI RUJUKAN PCARE BERDASARKAN NOMOR RUJUKAN
# =====================================================
@bpjs_vclaim_rujukan_api.route(
    "/api/bpjs/vclaim/rujukan/pcare/<string:no_rujukan>",
    methods=["GET"]
)
def cari_rujukan_pcare(no_rujukan):

    try:

        session = get_vclaim_session()

        url = (
            f"{session['base_url']}"
            f"/vclaim-rest/Rujukan/{no_rujukan}"
        )

        response = requests.get(
            url,
            headers=session["headers"],
            timeout=30
        )

        return process_response(response, session)

    except Exception as e:

        return jsonify({
            "success": False,
            "message": str(e)
        }), 500


# =====================================================
# CARI RUJUKAN PCARE BERDASARKAN NOMOR KARTU
# =====================================================
@bpjs_vclaim_rujukan_api.route(
    "/api/bpjs/vclaim/rujukan/peserta/<string:no_kartu>",
    methods=["GET"]
)
def cari_rujukan_peserta(no_kartu):

    try:

        session = get_vclaim_session()

        url = (
            f"{session['base_url']}"
            f"/vclaim-rest/Rujukan/Peserta/{no_kartu}"
        )

        response = requests.get(
            url,
            headers=session["headers"],
            timeout=30
        )

        return process_response(response, session)

    except Exception as e:

        return jsonify({
            "success": False,
            "message": str(e)
        }), 500


# =====================================================
# CARI RUJUKAN RS BERDASARKAN NOMOR RUJUKAN
# =====================================================
@bpjs_vclaim_rujukan_api.route(
    "/api/bpjs/vclaim/rujukan/rs/<string:no_rujukan>",
    methods=["GET"]
)
def cari_rujukan_rs(no_rujukan):

    try:

        session = get_vclaim_session()

        url = (
            f"{session['base_url']}"
            f"/vclaim-rest/Rujukan/RS/{no_rujukan}"
        )

        response = requests.get(
            url,
            headers=session["headers"],
            timeout=30
        )

        return process_response(response, session)

    except Exception as e:

        return jsonify({
            "success": False,
            "message": str(e)
        }), 500


# =====================================================
# CARI RUJUKAN RS BERDASARKAN NOMOR KARTU
# =====================================================
@bpjs_vclaim_rujukan_api.route(
    "/api/bpjs/vclaim/rujukan/rs/peserta/<string:no_kartu>",
    methods=["GET"]
)
def cari_rujukan_rs_peserta(no_kartu):

    try:

        session = get_vclaim_session()

        url = (
            f"{session['base_url']}"
            f"/vclaim-rest/Rujukan/RS/Peserta/{no_kartu}"
        )

        response = requests.get(
            url,
            headers=session["headers"],
            timeout=30
        )

        return process_response(response, session)

    except Exception as e:

        return jsonify({
            "success": False,
            "message": str(e)
        }), 500
    

# =====================================================
# CARI LIST RUJUKAN PCARE BERDASARKAN NOMOR KARTU
# =====================================================
@bpjs_vclaim_rujukan_api.route(
    "/api/bpjs/vclaim/rujukan/list/peserta/<string:no_kartu>",
    methods=["GET"]
)
def cari_list_rujukan_peserta(no_kartu):

    try:

        session = get_vclaim_session()

        url = (
            f"{session['base_url']}"
            f"/vclaim-rest/Rujukan/List/Peserta/{no_kartu}"
        )

        response = requests.get(
            url,
            headers=session["headers"],
            timeout=30
        )

        return process_response(response, session)

    except Exception as e:

        return jsonify({
            "success": False,
            "message": str(e)
        }), 500
    

# =====================================================
# CARI LIST RUJUKAN RS BERDASARKAN NOMOR KARTU
# =====================================================
@bpjs_vclaim_rujukan_api.route(
    "/api/bpjs/vclaim/rujukan/rs/list/peserta/<string:no_kartu>",
    methods=["GET"]
)
def cari_list_rujukan_rs_peserta(no_kartu):

    try:

        session = get_vclaim_session()

        url = (
            f"{session['base_url']}"
            f"/vclaim-rest/Rujukan/RS/List/Peserta/{no_kartu}"
        )

        response = requests.get(
            url,
            headers=session["headers"],
            timeout=30
        )

        return process_response(response, session)

    except Exception as e:

        return jsonify({
            "success": False,
            "message": str(e)
        }), 500
    

# =====================================================
# REFERENSI DOKTER DPJP PELAYANAN
# =====================================================
@bpjs_vclaim_rujukan_api.route(
    "/api/bpjs/vclaim/referensi/dokter/pelayanan/<string:jenis_pelayanan>/tglPelayanan/<string:tgl_pelayanan>/spesialis/<string:kode_spesialis>",
    methods=["GET"]
)
def referensi_dokter_pelayanan(
    jenis_pelayanan,
    tgl_pelayanan,
    kode_spesialis
):

    try:

        session = get_vclaim_session()

        url = (
            f"{session['base_url']}"
            f"/vclaim-rest/referensi/dokter"
            f"/pelayanan/{jenis_pelayanan}"
            f"/tglPelayanan/{tgl_pelayanan}"
            f"/Spesialis/{kode_spesialis}"
        )

        response = requests.get(
            url,
            headers=session["headers"],
            timeout=30
        )

        return process_response(response, session)

    except Exception as e:

        return jsonify({
            "success": False,
            "message": str(e)
        }), 500