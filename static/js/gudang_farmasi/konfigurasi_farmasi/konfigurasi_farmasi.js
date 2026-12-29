document.addEventListener("DOMContentLoaded", function () {

    const form = document.getElementById("formKonfigurasiFarmasi");
    const loadingOverlay = document.getElementById("loadingOverlay");

    // =====================================================
    // LOAD DATA
    // =====================================================
    fetch("/api/gudang_farmasi/konfigurasi_farmasi/get")
        .then(res => res.json())
        .then(res => {

            if (!res.success || !res.data) return;

            const data = res.data;

            // =========================
            // RAWAT JALAN
            // =========================
            form.markup_rj_persen.value = data.markup_persen ?? 0;
            form.ppn_rj_persen.value = data.ppn_persen ?? 0;

            form.tuslah_rj_racikan.value = data.tuslah_rj_racikan ?? 0;
            form.tuslah_rj_non_racikan.value = data.tuslah_rj_non_racikan ?? 0;

            form.embalase_rj_racikan.value = data.embalase_rj_racikan ?? 0;
            form.embalase_rj_non_racikan.value = data.embalase_rj_non_racikan ?? 0;


            // =========================
            // RAWAT INAP
            // =========================
            form.markup_ri_persen.value = data.markup_persen_ri ?? 0;
            form.ppn_ri_persen.value = data.ppn_persen_ri ?? 0;

            form.tuslah_ri_racikan.value = data.tuslah_ri_racikan ?? 0;
            form.tuslah_ri_non_racikan.value = data.tuslah_ri_non_racikan ?? 0;

            form.embalase_ri_racikan.value = data.embalase_ri_racikan ?? 0;
            form.embalase_ri_non_racikan.value = data.embalase_ri_non_racikan ?? 0;

        })
        .catch(err => {
            console.error(err);

            Swal.fire({
                icon: "error",
                title: "Error",
                text: "Gagal memuat konfigurasi farmasi."
            });
        });


    // =====================================================
    // SUBMIT
    // =====================================================
    form.addEventListener("submit", function (e) {
    
        e.preventDefault();
    
        const formData = new FormData();
    
        // =========================
        // RAWAT JALAN
        // =========================
        formData.append("markup_persen", form.markup_rj_persen.value);
        formData.append("ppn_persen", form.ppn_rj_persen.value);
    
        formData.append("tuslah_rj_racikan", form.tuslah_rj_racikan.value);
        formData.append("tuslah_rj_non_racikan", form.tuslah_rj_non_racikan.value);
    
        formData.append("embalase_rj_racikan", form.embalase_rj_racikan.value);
        formData.append("embalase_rj_non_racikan", form.embalase_rj_non_racikan.value);
    
        // =========================
        // RAWAT INAP
        // =========================
        formData.append("markup_persen_ri", form.markup_ri_persen.value);
        formData.append("ppn_persen_ri", form.ppn_ri_persen.value);
    
        formData.append("tuslah_ri_racikan", form.tuslah_ri_racikan.value);
        formData.append("tuslah_ri_non_racikan", form.tuslah_ri_non_racikan.value);
    
        formData.append("embalase_ri_racikan", form.embalase_ri_racikan.value);
        formData.append("embalase_ri_non_racikan", form.embalase_ri_non_racikan.value);
    
        loadingOverlay.style.display = "flex";
    
        fetch("/api/gudang_farmasi/konfigurasi_farmasi/update", {
            method: "POST",
            body: formData
        })
        .then(res => res.json())
        .then(res => {
        
            loadingOverlay.style.display = "none";
        
            if (res.success) {
                Swal.fire({
                    icon: "success",
                    title: "Berhasil",
                    text: res.message
                });
            } else {
                Swal.fire({
                    icon: "error",
                    title: "Gagal",
                    text: res.message || "Terjadi kesalahan."
                });
            }
        
        })
        .catch(err => {
        
            loadingOverlay.style.display = "none";
            console.error(err);
        
            Swal.fire({
                icon: "error",
                title: "Error",
                text: "Tidak dapat terhubung ke server."
            });
        
        });
    
    });


});