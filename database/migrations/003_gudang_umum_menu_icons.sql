BEGIN;
SELECT pg_advisory_xact_lock(729001);

-- Reuse the application's existing icon set for both SINGLE and MULTIPLE menus.
UPDATE public.menu_mst AS menu
SET icon = icons.filename
FROM (VALUES
    ('dashboard', 'home.png'),
    ('barang', 'master_obat.png'),
    ('referensi', 'menu.png'),
    ('supplier', 'user.png'),
    ('rencana', 'rencana_kontrol.png'),
    ('penawaran', 'surat_sehat.png'),
    ('permintaan_pembelian', 'resep.png'),
    ('pembelian', 'bayar.png'),
    ('penerimaan', 'penerimaan_obat.png'),
    ('pesanan', 'order_lab.png'),
    ('mutasi', 'mutasi_obat.png'),
    ('pemakaian', 'pemakaian_obat.png'),
    ('retur', 'pemusnahan_obat.png'),
    ('form_inventarisasi', 'pencil.png'),
    ('inventarisasi', 'persediaan_obat.png'),
    ('stok', 'persediaan_obat.png'),
    ('kartu_stok', 'kartu_stok.png'),
    ('stok_minimum', 'warning.png'),
    ('laporan', 'laporan.png'),
    ('fast_slow', 'jurnal.png'),
    ('konfigurasi', 'admin.png'),
    ('laporan_stok', 'laporan.png')
) AS icons(slug, filename)
WHERE menu.route = 'gudang_umum.' || icons.slug;

INSERT INTO gu.migrasi(versi) VALUES ('003') ON CONFLICT DO NOTHING;
COMMIT;
