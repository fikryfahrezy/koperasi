-- Tanggal dua baris Buku Kas 2026 disamakan dengan BUKU KAS HARIAN TAHUN 2026 (file 19-12-2026):
--   * Setoran 700.000 (default-MIG-KAS-255): 01-04 -> 02-04 (baris 328 sheet, baris pertama tanggal itu; urutan
--     simpannya sudah sebelum baris 02-04 lainnya);
--   * Biaya rapat membahas RAT 400.000: 08-12 -> 09-12 (baris 1037 sheet, "Biaya Humas Bahas
--     RAT", baris pertama tanggal itu). Baris ini dicatat di app setelah baris Suplesi tanggal itu,
--     jadi urutannya ditaruh tepat setelah Biaya Rapat RAT 308.000 yang sudah dihapus di tanggal
--     yang sama, supaya tampil sebelum baris Suplesi seperti di sheet.
-- Uraian, jumlah, arah, dan kategori tetap; setiap perubahan dicatat di audit_events. Hanya jalan
-- untuk baris yang masih berlaku dengan tanggal, arah, dan jumlah lama itu, jadi database lain
-- (instalasi baru, e2e) tidak berubah.

CREATE TEMP TABLE tanggal063 (id TEXT, dari TEXT, ke TEXT, arah TEXT, jumlah INTEGER);

INSERT INTO tanggal063 VALUES
  ('default-MIG-KAS-255', '2026-04-01', '2026-04-02', 'Masuk', 700000),
  ('CASH-1796825332121-1', '2026-12-08', '2026-12-09', 'Keluar', 400000);

CREATE TEMP TABLE ubah063 AS
SELECT t.id, k.dari, k.ke
FROM effective_transactions t
JOIN tanggal063 k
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
  'Data script 063_tanggal_ikut_sheet_19_des_2026'
FROM ubah063;

DROP TRIGGER transactions_append_only_update;

UPDATE transactions
SET business_date = (SELECT ke FROM ubah063 u WHERE u.id = transactions.id)
WHERE id IN (SELECT id FROM ubah063);

CREATE TRIGGER transactions_append_only_update
BEFORE UPDATE ON transactions
BEGIN
  SELECT RAISE(ABORT, 'Transaksi tidak dapat diubah; buat reversal.');
END;

-- Urutan Biaya rapat membahas RAT di 09-12: setelah Biaya Rapat RAT 308.000 (sudah dihapus).
INSERT INTO transaction_positions (company_id, transaction_id, after_transaction_id)
SELECT 'default', t.id, a.id
FROM transactions t
JOIN transactions a
  ON a.company_id = t.company_id AND a.id = 'CASH-1796786887757-1'
  AND a.business_date = t.business_date
WHERE t.company_id = 'default'
  AND t.id = 'CASH-1796825332121-1'
  AND t.id IN (SELECT id FROM ubah063)
  AND NOT EXISTS (SELECT 1 FROM transaction_positions p
                  WHERE p.company_id = t.company_id AND p.transaction_id = t.id);

INSERT INTO audit_events (company_id, entity_type, entity_id, action, after_json, actor)
SELECT 'default', 'TRANSACTION', 'CASH-1796825332121-1', 'POSITIONED',
  json_object('afterTransactionId', 'CASH-1796786887757-1',
    'reason', 'Urutan Buku Kas 9-12-2026 mengikuti sheet: baris pertama tanggal itu'),
  'Data script 063_tanggal_ikut_sheet_19_des_2026'
WHERE EXISTS (SELECT 1 FROM transaction_positions
              WHERE company_id = 'default' AND transaction_id = 'CASH-1796825332121-1')
  AND EXISTS (SELECT 1 FROM ubah063 WHERE id = 'CASH-1796825332121-1');

DROP TABLE ubah063;
DROP TABLE tanggal063;
