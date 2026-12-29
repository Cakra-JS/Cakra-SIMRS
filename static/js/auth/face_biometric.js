/* =========================================================
   DSMARTHEALTH — FACE RECOGNITION & LIVENESS ENGINE (LOCAL/OFFLINE)
   Menggunakan @vladmandic/face-api lokal di /static/vendor/face-api/
   Hanya menyimpan vektor 128-D (tanpa menyimpan foto wajah mentah).
   ========================================================= */
(function (global) {
    "use strict";

    const MODEL_URL = "/static/vendor/face-api/model";
    let modelsLoaded = false;
    let loadingPromise = null;

    function dist2D(p1, p2) {
        const dx = p1.x - p2.x;
        const dy = p1.y - p2.y;
        return Math.hypot(dx, dy);
    }

    // Eye Aspect Ratio (EAR) untuk deteksi kedipan nyata (anti foto statis)
    function eyeAspectRatio(pts) {
        const v1 = dist2D(pts[1], pts[5]);
        const v2 = dist2D(pts[2], pts[4]);
        const h = dist2D(pts[0], pts[3]) || 1;
        return (v1 + v2) / (2.0 * h);
    }

    function computeLivenessMetrics(landmarks) {
        const leftEye = landmarks.getLeftEye();
        const rightEye = landmarks.getRightEye();
        const nose = landmarks.getNose();
        const jaw = landmarks.getJawOutline();

        const earLeft = eyeAspectRatio(leftEye);
        const earRight = eyeAspectRatio(rightEye);
        const ear = (earLeft + earRight) / 2.0;

        // Rasio posisi horizontal hidung terhadap tepi rahang kiri & kanan
        // ~0.50 saat menghadap lurus; bergeser <0.38 atau >0.62 saat menengok
        const noseTip = nose[3] || nose[0];
        const leftCheek = jaw[0];
        const rightCheek = jaw[16];
        const faceWidth = Math.max(1, rightCheek.x - leftCheek.x);
        const yawRatio = (noseTip.x - leftCheek.x) / faceWidth;

        return { ear, yawRatio };
    }

    async function ensureModelsLoaded(statusCb) {
        if (modelsLoaded) return true;
        if (loadingPromise) return loadingPromise;

        loadingPromise = (async () => {
            if (typeof faceapi === "undefined") {
                throw new Error("Library face-api.js gagal dimuat.");
            }
            if (statusCb) statusCb("Memuat model deteksi wajah lokal...");
            await Promise.all([
                faceapi.nets.tinyFaceDetector.loadFromUri(MODEL_URL),
                faceapi.nets.faceLandmark68TinyNet.loadFromUri(MODEL_URL),
                faceapi.nets.faceRecognitionNet.loadFromUri(MODEL_URL),
            ]);
            modelsLoaded = true;
            return true;
        })();

        try {
            return await loadingPromise;
        } catch (err) {
            loadingPromise = null;
            throw err;
        }
    }

    function checkSecureCameraSupport() {
        if (!window.isSecureContext && location.hostname !== "localhost" && location.hostname !== "127.0.0.1") {
            return "Akses kamera pada browser memerlukan koneksi HTTPS (atau akses via localhost). Pastikan domain SIMRS sudah memakai SSL/HTTPS.";
        }
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
            return "Browser ini tidak mendukung akses kamera (WebRTC getUserMedia).";
        }
        return null;
    }

    async function startCamera(videoEl) {
        const errMsg = checkSecureCameraSupport();
        if (errMsg) throw new Error(errMsg);
        const stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } },
            audio: false,
        });
        videoEl.srcObject = stream;
        await new Promise((resolve) => {
            videoEl.onloadedmetadata = () => {
                videoEl.play().catch(() => {});
                resolve();
            };
        });
        return stream;
    }

    function stopStream(stream, videoEl) {
        if (stream) {
            stream.getTracks().forEach((t) => {
                try { t.stop(); } catch (_) {}
            });
        }
        if (videoEl) {
            videoEl.srcObject = null;
        }
    }

    function averageAndNormalizeVectors(vectors) {
        const dim = 128;
        const avg = new Array(dim).fill(0);
        vectors.forEach((v) => {
            for (let i = 0; i < dim; i++) avg[i] += Number(v[i] || 0);
        });
        for (let i = 0; i < dim; i++) avg[i] /= vectors.length;
        let norm = 0;
        for (let i = 0; i < dim; i++) norm += avg[i] * avg[i];
        norm = Math.sqrt(norm) || 1;
        return avg.map((x) => Number((x / norm).toFixed(7)));
    }

    async function detectSingleFaceWithDescriptor(videoEl) {
        const opts = new faceapi.TinyFaceDetectorOptions({ inputSize: 224, scoreThreshold: 0.45 });
        return faceapi
            .detectSingleFace(videoEl, opts)
            .withFaceLandmarks(true)
            .withFaceDescriptor();
    }

    // =========================================================
    // PUBLIC API: LOGIN DENGAN WAJAH + LIVENESS CHALLENGE
    // =========================================================
    function initLoginModal() {
        const modal = document.getElementById("faceLoginModal");
        if (!modal) return;

        const videoEl = document.getElementById("faceLoginVideo");
        const ringEl = document.getElementById("faceLoginRing");
        const stepEl = document.getElementById("faceLoginStepText");
        const hintEl = document.getElementById("faceLoginHintText");
        const userInp = document.getElementById("faceLoginUsernameHint");
        const retryBtn = document.getElementById("btnFaceLoginRetry");

        let activeStream = null;
        let cancelled = false;

        function setUiState(mode, stepText, hintText) {
            if (ringEl) {
                ringEl.classList.remove("is-scanning", "is-challenge", "is-success", "is-error");
                if (mode) ringEl.classList.add(mode);
            }
            if (stepEl && stepText !== undefined) stepEl.textContent = stepText;
            if (hintEl && hintText !== undefined) hintEl.textContent = hintText;
        }

        function closeModal() {
            cancelled = true;
            stopStream(activeStream, videoEl);
            activeStream = null;
            modal.classList.add("hidden");
        }

        async function runScanFlow() {
            cancelled = false;
            if (retryBtn) retryBtn.classList.add("hidden");
            stopStream(activeStream, videoEl);

            try {
                setUiState("is-scanning", "Menyiapkan Kamera & Model AI...", "Mohon tunggu sebentar");
                await ensureModelsLoaded((msg) => setUiState("is-scanning", msg, ""));
                if (cancelled) return;

                activeStream = await startCamera(videoEl);
                if (cancelled) {
                    stopStream(activeStream, videoEl);
                    return;
                }

                // Ambil tantangan Liveness acak dari server
                const chRes = await fetch("/api/auth/face/challenge");
                const chJson = await chRes.json();
                if (!chRes.ok || !chJson.success) {
                    throw new Error("Gagal mengambil tantangan verifikasi wajah.");
                }
                const challengeToken = chJson.token;
                const challengeType = chJson.challenge;
                const challengeInstruction = chJson.instruction;

                setUiState("is-scanning", "Posisikan Wajah di Tengah Lingkaran", "Pastikan pencahayaan cukup & tidak memakai masker");

                let faceDetectedStable = 0;
                let baselineEar = [];
                let baselineYaw = [];
                let sawEyeClosed = false;
                let livenessPassed = false;
                let bestDescriptor = null;
                const startedAt = Date.now();

                while (!cancelled && Date.now() - startedAt < 28000) {
                    const det = await detectSingleFaceWithDescriptor(videoEl);
                    if (cancelled) return;

                    if (!det) {
                        faceDetectedStable = Math.max(0, faceDetectedStable - 1);
                        if (faceDetectedStable === 0) {
                            setUiState("is-scanning", "Wajah Belum Terdeteksi", "Arahkan wajah ke dalam lingkaran kamera");
                        }
                        await new Promise((r) => setTimeout(r, 140));
                        continue;
                    }

                    const { ear, yawRatio } = computeLivenessMetrics(det.landmarks);
                    faceDetectedStable++;

                    if (faceDetectedStable < 3) {
                        baselineEar.push(ear);
                        baselineYaw.push(yawRatio);
                        setUiState("is-scanning", "Wajah Terdeteksi...", "Tetap tenang sejenak");
                        await new Promise((r) => setTimeout(r, 120));
                        continue;
                    }

                    const avgBaseEar = baselineEar.reduce((a, b) => a + b, 0) / Math.max(1, baselineEar.length);
                    const avgBaseYaw = baselineYaw.reduce((a, b) => a + b, 0) / Math.max(1, baselineYaw.length);

                    setUiState("is-challenge", challengeInstruction, "Liveness Check (Anti-Spoofing)");

                    if (challengeType === "BLINK") {
                        // Deteksi kedipan: EAR turun signifikan dibanding baseline lalu membuka kembali
                        if (ear < Math.min(0.24, avgBaseEar * 0.82)) {
                            sawEyeClosed = true;
                        } else if (sawEyeClosed && ear >= Math.max(0.22, avgBaseEar * 0.90)) {
                            livenessPassed = true;
                            bestDescriptor = Array.from(det.descriptor);
                            break;
                        }
                    } else if (challengeType === "TURN_LEFT") {
                        // Kamera front-facing (mirror): menengok kiri atau kanan menggeser yawRatio jelas dari baseline
                        if (Math.abs(yawRatio - avgBaseYaw) >= 0.085 && (yawRatio > 0.56 || yawRatio < 0.44)) {
                            livenessPassed = true;
                            // Tunggu 1 frame stabil berikutnya atau langsung ambil descriptor
                            bestDescriptor = Array.from(det.descriptor);
                            break;
                        }
                    } else if (challengeType === "TURN_RIGHT") {
                        if (Math.abs(yawRatio - avgBaseYaw) >= 0.085 && (yawRatio < 0.44 || yawRatio > 0.56)) {
                            livenessPassed = true;
                            bestDescriptor = Array.from(det.descriptor);
                            break;
                        }
                    }

                    // Simpan descriptor saat wajah menghadap cukup lurus sebagai cadangan jika challenge selesai pas menengok
                    if (Math.abs(yawRatio - 0.5) < 0.08) {
                        bestDescriptor = Array.from(det.descriptor);
                    }

                    await new Promise((r) => setTimeout(r, 110));
                }

                if (cancelled) return;

                if (!livenessPassed || !bestDescriptor) {
                    setUiState("is-error", "Waktu Verifikasi Liveness Habis", "Klik Coba Lagi atau gunakan Password/SSO.");
                    if (retryBtn) retryBtn.classList.remove("hidden");
                    stopStream(activeStream, videoEl);
                    activeStream = null;
                    return;
                }

                setUiState("is-scanning", "Mencocokkan Identitas Pegawai...", "Memverifikasi vektor biometrik di server");

                const mainUsernameVal = document.getElementById("username")?.value?.trim() || "";
                const usernameHint = (userInp?.value?.trim() || mainUsernameVal || "");

                const loginRes = await fetch("/api/auth/face/login", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        token: challengeToken,
                        descriptor: bestDescriptor,
                        liveness_verified: true,
                        liveness_type: challengeType,
                        username: usernameHint,
                    }),
                });
                const loginJson = await loginRes.json();

                if (!loginRes.ok || !loginJson.success) {
                    setUiState("is-error", loginJson.msg || "Wajah tidak cocok", "Silakan Coba Lagi atau login dengan Password.");
                    if (retryBtn) retryBtn.classList.remove("hidden");
                    stopStream(activeStream, videoEl);
                    activeStream = null;
                    return;
                }

                setUiState("is-success", `Terverifikasi ✓ (${loginJson.confidence || 90}%)`, `Masuk sebagai ${loginJson.user_nama}...`);
                stopStream(activeStream, videoEl);
                activeStream = null;
                setTimeout(() => {
                    window.location.href = loginJson.redirect_url || "/base_modul";
                }, 650);
            } catch (err) {
                console.error("Face login error:", err);
                setUiState("is-error", err.message || "Gagal mengakses kamera", "Pastikan izin kamera diberikan dan menggunakan HTTPS/localhost.");
                if (retryBtn) retryBtn.classList.remove("hidden");
                stopStream(activeStream, videoEl);
                activeStream = null;
            }
        }

        document.getElementById("btnOpenFaceLogin")?.addEventListener("click", () => {
            const mainU = document.getElementById("username")?.value?.trim() || "";
            if (userInp) userInp.value = mainU;
            modal.classList.remove("hidden");
            runScanFlow();
        });

        document.getElementById("btnFaceLoginClose")?.addEventListener("click", closeModal);
        document.getElementById("btnFaceLoginCancel")?.addEventListener("click", closeModal);
        retryBtn?.addEventListener("click", runScanFlow);
    }

    // =========================================================
    // PUBLIC API: PENDAFTARAN WAJAH + CONSENT (ADMIN / PROFIL)
    // =========================================================
    function initEnrollModal() {
        const modal = document.getElementById("faceEnrollModal");
        if (!modal) return;

        const videoEl = document.getElementById("faceEnrollVideo");
        const statusEl = document.getElementById("faceEnrollStatusText");
        const badgeEl = document.getElementById("faceEnrollCurrentBadge");
        const consentChk = document.getElementById("faceEnrollConsentChk");
        const captureBtn = document.getElementById("btnFaceEnrollCapture");
        const revokeBtn = document.getElementById("btnFaceEnrollRevoke");
        const targetLabelEl = document.getElementById("faceEnrollTargetLabel");

        let activeStream = null;
        let currentTargetUid = null;
        let currentOnSaved = null;

        async function refreshStatus() {
            const qs = currentTargetUid ? `?users_id=${encodeURIComponent(currentTargetUid)}` : "";
            const res = await fetch(`/api/auth/face/status${qs}`);
            const json = await res.json();
            if (!res.ok || !json.success) return;

            if (targetLabelEl) {
                targetLabelEl.textContent = `${json.nama || json.username} (@${json.username})`;
            }
            if (badgeEl) {
                if (json.enrolled) {
                    badgeEl.textContent = `✓ Face ID Aktif (Terdaftar: ${json.updated_at || "-"})`;
                    badgeEl.className = "face-enroll-pill is-active";
                } else {
                    badgeEl.textContent = "Belum Terdaftar Face ID";
                    badgeEl.className = "face-enroll-pill is-empty";
                }
            }
            if (revokeBtn) {
                revokeBtn.classList.toggle("hidden", !json.enrolled);
            }
        }

        function closeEnrollModal() {
            stopStream(activeStream, videoEl);
            activeStream = null;
            modal.classList.add("hidden");
        }

        async function openEnrollModal(opts = {}) {
            currentTargetUid = opts.targetUsersId || null;
            currentOnSaved = opts.onSaved || null;
            if (consentChk) consentChk.checked = false;
            if (statusEl) statusEl.textContent = "Menyiapkan kamera...";
            modal.classList.remove("hidden");

            await refreshStatus();
            try {
                await ensureModelsLoaded((msg) => {
                    if (statusEl) statusEl.textContent = msg;
                });
                activeStream = await startCamera(videoEl);
                if (statusEl) {
                    statusEl.textContent = "Kamera siap. Centang persetujuan lalu klik Ambil Sampel Wajah (3 frame).";
                }
            } catch (err) {
                if (statusEl) statusEl.textContent = err.message || "Gagal membuka kamera.";
            }
        }

        captureBtn?.addEventListener("click", async () => {
            if (!consentChk?.checked) {
                alert("Silakan centang persetujuan pendaftaran vektor biometrik terlebih dahulu.");
                return;
            }
            captureBtn.disabled = true;
            try {
                await ensureModelsLoaded();
                if (!activeStream) {
                    activeStream = await startCamera(videoEl);
                }

                const samples = [];
                for (let round = 1; round <= 3; round++) {
                    if (statusEl) statusEl.textContent = `Mengambil sampel wajah ${round}/3... Harap lihat lurus ke kamera.`;
                    let det = null;
                    for (let attempt = 0; attempt < 25; attempt++) {
                        det = await detectSingleFaceWithDescriptor(videoEl);
                        if (det) break;
                        await new Promise((r) => setTimeout(r, 150));
                    }
                    if (!det) {
                        throw new Error(`Wajah tidak terdeteksi jelas pada sampel ke-${round}. Pastikan pencahayaan cukup.`);
                    }
                    samples.push(Array.from(det.descriptor));
                    await new Promise((r) => setTimeout(r, 300));
                }

                const averaged = averageAndNormalizeVectors(samples);
                if (statusEl) statusEl.textContent = "Menyimpan vektor biometrik (tanpa foto mentah)...";

                const res = await fetch("/api/auth/face/enroll", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        target_users_id: currentTargetUid,
                        descriptor: averaged,
                        consent_accepted: true,
                    }),
                });
                const json = await res.json();
                if (!res.ok || !json.success) {
                    throw new Error(json.msg || "Gagal menyimpan Face ID.");
                }

                await refreshStatus();
                if (statusEl) statusEl.textContent = "✔ " + json.msg;
                if (typeof currentOnSaved === "function") currentOnSaved();
                if (typeof Swal !== "undefined") {
                    Swal.fire({ icon: "success", title: "Face ID Tersimpan", text: json.msg, timer: 1800, showConfirmButton: false });
                }
            } catch (err) {
                if (statusEl) statusEl.textContent = "✖ " + (err.message || "Gagal mendaftarkan wajah.");
            } finally {
                captureBtn.disabled = false;
            }
        });

        revokeBtn?.addEventListener("click", async () => {
            if (!confirm("Hapus vektor biometrik Face ID untuk akun ini?")) return;
            const qs = currentTargetUid ? `?users_id=${encodeURIComponent(currentTargetUid)}` : "";
            const res = await fetch(`/api/auth/face/enroll${qs}`, { method: "DELETE" });
            const json = await res.json();
            if (res.ok && json.success) {
                await refreshStatus();
                if (statusEl) statusEl.textContent = "Data Face ID berhasil dihapus.";
                if (typeof currentOnSaved === "function") currentOnSaved();
            } else {
                alert(json.msg || "Gagal menghapus Face ID.");
            }
        });

        document.getElementById("btnFaceEnrollClose")?.addEventListener("click", closeEnrollModal);
        document.getElementById("btnFaceEnrollCancel")?.addEventListener("click", closeEnrollModal);

        global.FaceBiometric = {
            ...(global.FaceBiometric || {}),
            openEnrollModal,
            closeEnrollModal,
        };
    }

    document.addEventListener("DOMContentLoaded", () => {
        initLoginModal();
        initEnrollModal();
    });
})(window);
