-- Migration: Tambahkan menu Dashboard pada Modul Pendaftaran (modul_id = 2)
-- Idempotent: aman dijalankan berulang kali.

DO $$
DECLARE
    v_menu_id INTEGER;
BEGIN
    SELECT menu_id
    INTO v_menu_id
    FROM menu_mst
    WHERE modul_id = 2
      AND route = 'pendaftaran.pendaftaran'
    LIMIT 1;

    IF v_menu_id IS NULL THEN
        SELECT COALESCE(MAX(menu_id), 0) + 1 INTO v_menu_id FROM menu_mst;

        INSERT INTO menu_mst (
            menu_id,
            modul_id,
            menu_nama,
            route,
            icon,
            menu_group,
            urut
        ) VALUES (
            v_menu_id,
            2,
            'Dashboard',
            'pendaftaran.pendaftaran',
            'pendaftaran.png',
            'DASHBOARD',
            0
        );
    ELSE
        UPDATE menu_mst
        SET menu_nama = 'Dashboard',
            menu_group = 'DASHBOARD',
            urut = 0
        WHERE menu_id = v_menu_id;
    END IF;

    -- Sinkronkan sequence menu_mst jika ada
    PERFORM setval(
        pg_get_serial_sequence('menu_mst', 'menu_id'),
        GREATEST((SELECT COALESCE(MAX(menu_id), 1) FROM menu_mst), 1)
    );

    -- Berikan akses menu ke role yang memiliki akses modul Pendaftaran (modul_id = 2)
    INSERT INTO role_menu_map (role_id, menu_id, can_view, can_add, can_edit, can_delete)
    SELECT rmm.role_id, v_menu_id, TRUE, TRUE, TRUE, TRUE
    FROM role_modul_map rmm
    WHERE rmm.modul_id = 2
      AND NOT EXISTS (
          SELECT 1
          FROM role_menu_map existing
          WHERE existing.role_id = rmm.role_id
            AND existing.menu_id = v_menu_id
      );
END $$;
