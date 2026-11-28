-- Tanggal beberapa baris Buku Kas 2026 disamakan dengan baris yang mengisi kolom KAS BUKU
-- TABUNGAN di BUKU KAS HARIAN TAHUN 2026 (file 28-11-2026), supaya Saldo Tabungan harian di app
-- sama dengan Saldo Bank di sheet (sesudah 050). Yang dipindah adalah transfer ke tabungan
-- bersama setoran pasangannya (jumlahnya saling menutup, jadi saldo kas akhir hari tidak
-- berubah), dan satu TAMBAHAN KAS:
--   * 19-01 -> 18-01: setoran 1.050.000 dan 700.000, Transfer ke Tabungan 1.750.000 (baris 55-57);
--   * 02-03 -> 28-02: setoran 1.050.000 dan 700.000, Transfer ke Tabungan 1.750.000 (baris 237-239);
--   * 06-04 -> 02-04: setoran 500.000, Transfer ke Tabungan 500.000 (baris 329-330);
--   * 13-04 -> 08-04: setoran 1.050.000 dan 700.000, Transfer ke Tabungan 1.750.000 (baris 352-354);
--   * 06-08 -> 10-08: TAMBAHAN KAS 25.000.000 (baris 727).
-- Uraian, jumlah, dan arah tetap; setiap perubahan dicatat di audit_events. Hanya jalan untuk
-- baris yang masih berlaku dengan tanggal, arah, dan jumlah lama itu, jadi database lain tidak
-- berubah.

CREATE TEMP TABLE tanggal052 (id TEXT, dari TEXT, ke TEXT, arah TEXT, jumlah INTEGER);

INSERT INTO tanggal052 VALUES
  ('default-MIG-KAS-60', '2026-01-19', '2026-01-18', 'Masuk', 1050000),
  ('default-MIG-KAS-61', '2026-01-19', '2026-01-18', 'Masuk', 700000),
  ('default-MIG-KAS-62', '2026-01-19', '2026-01-18', 'Keluar', 1750000),
  ('default-MIG-KAS-194', '2026-03-02', '2026-02-28', 'Masuk', 1050000),
  ('default-MIG-KAS-195', '2026-03-02', '2026-02-28', 'Masuk', 700000),
  ('default-MIG-KAS-196', '2026-03-02', '2026-02-28', 'Keluar', 1750000),
  ('default-MIG-KAS-262', '2026-04-06', '2026-04-02', 'Masuk', 500000),
  ('default-MIG-KAS-263', '2026-04-06', '2026-04-02', 'Keluar', 500000),
  ('default-MIG-KAS-277', '2026-04-13', '2026-04-08', 'Masuk', 1050000),
  ('default-MIG-KAS-278', '2026-04-13', '2026-04-08', 'Masuk', 700000),
  ('default-MIG-KAS-279', '2026-04-13', '2026-04-08', 'Keluar', 1750000),
  ('default-MIG-KAS-561', '2026-08-06', '2026-08-10', 'Masuk', 25000000);

CREATE TEMP TABLE ubah052 AS
SELECT t.id, k.dari, k.ke
FROM effective_transactions t
JOIN tanggal052 k
  ON k.id = t.id AND k.dari = t.business_date AND k.arah = t.direction AND k.jumlah = t.amount
WHERE t.company_id = 'default' AND t.channel = 'KAS' AND t.member_id IS NULL;

INSERT INTO audit_events (company_id, entity_type, entity_id, action, before_json, after_json, actor)
SELECT
  'default',
  'TRANSACTION',
  id,
  'UPDATED',
  json_object('business_date', dari),
  json_object('business_date', ke),
  'Data script 052_tanggal_transfer_tabungan_2026'
FROM ubah052;

DROP TRIGGER transactions_append_only_update;

UPDATE transactions
SET business_date = (SELECT ke FROM ubah052 u WHERE u.id = transactions.id)
WHERE id IN (SELECT id FROM ubah052);

CREATE TRIGGER transactions_append_only_update
BEFORE UPDATE ON transactions
BEGIN
  SELECT RAISE(ABORT, 'Transaksi tidak dapat diubah; buat reversal.');
END;

DROP TABLE ubah052;
DROP TABLE tanggal052;
