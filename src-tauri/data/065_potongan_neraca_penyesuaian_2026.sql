-- Potongan di kotak NERACA PENYESUAIAN 2026 (BUKU KAS HARIAN 19-12-2026) dulu dilipat ke isian
-- pos dana, mis. Laba ditahan diisi 7.091.369 = 7.591.369 − 500.000. Sekarang pos dana bisa punya
-- rincian potongan sendiri (tab Neraca Penyesuaian), jadi isiannya dikembalikan ke angka sheet dan
-- potongannya dicatat sebagai rincian:
--   * Dana Pendidikan: potongan 433.371 (tanpa keterangan di sheet);
--   * Dana Sosial: Iuran Anggt di sheet 270.000, di Buku Kas 170.000 (selisih 100.000);
--   * Dana PMDK: HUT Koperasi di sheet 1.200.000, di Buku Kas 1.100.000 (selisih 100.000);
--   * Cadangan Biaya RAT: potongan 1.270.000 (tanpa keterangan di sheet);
--   * Laba ditahan: isian 7.591.369 (10% × 75.913.690), potongan 500.000 (tanpa keterangan).
-- Saldo setiap pos dan total Neraca tidak berubah. Hanya jalan kalau kelima isian masih persis
-- angka lama dan pos-pos itu belum punya rincian, jadi database lain tidak berubah.

CREATE TEMP TABLE potongan065 (item_key TEXT, isian_lama INTEGER, isian_baru INTEGER, nama TEXT, jumlah INTEGER);

INSERT INTO potongan065 VALUES
  ('EDUCATION_FUND', -433371, 0, 'Potongan di sheet (tanpa keterangan)', -433371),
  ('SOCIAL_FUND', -100000, 0, 'Selisih Iuran Anggt (sheet 270.000, Buku Kas 170.000)', -100000),
  ('PMDK_FUND', -100000, 0, 'Selisih HUT Koperasi (sheet 1.200.000, Buku Kas 1.100.000)', -100000),
  ('RAT_RESERVE', -1270000, 0, 'Potongan di sheet (tanpa keterangan)', -1270000),
  ('RETAINED_EARNINGS', 7091369, 7591369, 'Potongan di sheet (tanpa keterangan)', -500000);

CREATE TEMP TABLE jalan065 AS
SELECT 1 AS ok
WHERE (
    SELECT COUNT(*)
    FROM potongan065 p
    JOIN balance_sheet_items i
      ON i.company_id = 'default' AND i.year = 2026 AND i.item_key = p.item_key
     AND i.amount = p.isian_lama
  ) = 5
  AND NOT EXISTS (
    SELECT 1 FROM balance_sheet_details d
    WHERE d.company_id = 'default' AND d.year = 2026
      AND d.item_key IN (SELECT item_key FROM potongan065)
  );

INSERT INTO audit_events (company_id, entity_type, entity_id, action, before_json, after_json, actor)
SELECT
  'default',
  'BALANCE_SHEET',
  '2026',
  'UPDATED',
  json_object(
    'details', (SELECT json_group_object(item_key, json_array()) FROM potongan065),
    'items', (SELECT json_group_object(item_key, isian_lama) FROM potongan065)
  ),
  json_object(
    'details', (
      SELECT json_group_object(item_key, json_array(json_object('name', nama, 'amount', jumlah)))
      FROM potongan065
    ),
    'items', (SELECT json_group_object(item_key, isian_baru) FROM potongan065)
  ),
  'Data script 065_potongan_neraca_penyesuaian_2026'
FROM jalan065;

UPDATE balance_sheet_items
SET amount = (SELECT isian_baru FROM potongan065 p WHERE p.item_key = balance_sheet_items.item_key)
WHERE company_id = 'default' AND year = 2026
  AND item_key IN (SELECT item_key FROM potongan065)
  AND EXISTS (SELECT 1 FROM jalan065);

INSERT INTO balance_sheet_details (company_id, year, item_key, position, name, amount, note)
SELECT 'default', 2026, item_key, 0, nama, jumlah, ''
FROM potongan065
WHERE EXISTS (SELECT 1 FROM jalan065);

DROP TABLE jalan065;
DROP TABLE potongan065;
