-- Pinjaman default-L026 (12.000.000, realisasi 21-07-2026) tercatat bunga Menurun dan jaminan
-- PG, padahal di DATA PINJAMAN TAHUN 2026 (file 28-11-2026, sheet PINJAMAN BULANAN) Plat dan TN.
-- Setorannya juga dihitung Plat: bunga Oktober 240.000 = 2% x 12.000.000, padahal saldo
-- awal Oktober 11.000.000 (Menurun akan 220.000). Hanya jenis bunga dan jaminan yang diubah;
-- transaksinya tetap. Perubahan dicatat di audit_events. Hanya jalan bila pinjaman itu masih
-- dengan plafond, tanggal, jenis bunga, dan jaminan lama, jadi database lain tidak berubah.

CREATE TEMP TABLE ubah055 AS
SELECT id FROM loans
WHERE company_id = 'default' AND id = 'default-L026'
  AND plafond = 12000000 AND realization_date = '2026-07-21'
  AND interest_type = 'Menurun' AND guarantee = 'PG';

INSERT INTO audit_events (company_id, entity_type, entity_id, action, before_json, after_json, actor)
SELECT
  'default',
  'LOAN',
  id,
  'UPDATED',
  json_object('interestType', 'Menurun', 'guarantee', 'PG'),
  json_object('interestType', 'Plat', 'guarantee', 'TN'),
  'Data script 055_jenis_bunga_jaminan_l026'
FROM ubah055;

UPDATE loans
SET interest_type = 'Plat', guarantee = 'TN'
WHERE id IN (SELECT id FROM ubah055);

DROP TABLE ubah055;
