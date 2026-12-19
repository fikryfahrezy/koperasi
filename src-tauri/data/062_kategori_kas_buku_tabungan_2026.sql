-- Baris Kas Buku Tabungan untuk bunga bank dan potongannya diberi kategori Kas Buku Tabungan
-- yang baru (sejak 0.52):
--   * "Bunga tabungan" (masuk)        -> Bunga tabungan (BUNGA_TABUNGAN);
--   * "Pajak bunga tabungan" (keluar) -> Pajak bunga tabungan (PAJAK_BUNGA_TABUNGAN);
--   * "Biaya admin tabungan" (keluar) -> Biaya admin tabungan (ADMIN_TABUNGAN).
-- Sebelumnya baris ini tercatat sebagai Tabungan masuk/keluar biasa (skrip data 050), jadi
-- jenisnya hanya terbaca dari uraian. Kategori komponen diubah di tempat seperti skrip 047:
-- jumlah, tanggal, uraian, dan channel tetap, jadi Saldo Kas dan saldo Kas Buku Tabungan tidak
-- berubah. Setiap perubahan dicatat di audit_events. Dicocokkan per uraian dan arah, hanya kalau
-- komponennya masih TABUNGAN_MASUK/TABUNGAN_KELUAR dan barisnya belum dibalik. Database tanpa
-- baris ini (instalasi baru, e2e) tidak berubah.

CREATE TEMP TABLE kategori062 (
  uraian TEXT NOT NULL,
  arah TEXT NOT NULL,
  dari TEXT NOT NULL,
  ke TEXT NOT NULL,
  label TEXT NOT NULL
);

INSERT INTO kategori062 (uraian, arah, dari, ke, label) VALUES
  ('bunga tabungan', 'Masuk', 'TABUNGAN_MASUK', 'BUNGA_TABUNGAN', 'Bunga tabungan'),
  ('pajak bunga tabungan', 'Keluar', 'TABUNGAN_KELUAR', 'PAJAK_BUNGA_TABUNGAN', 'Pajak bunga tabungan'),
  ('biaya admin tabungan', 'Keluar', 'TABUNGAN_KELUAR', 'ADMIN_TABUNGAN', 'Biaya admin tabungan');

CREATE TEMP TABLE ubah062 AS
SELECT c.id, c.company_id, c.transaction_id, c.component_type AS dari, c.label AS label_lama,
       k.ke, k.label
FROM transaction_components c
JOIN transactions t ON t.company_id = c.company_id AND t.id = c.transaction_id
JOIN kategori062 k
  ON k.uraian = LOWER(TRIM(t.description)) AND k.arah = t.direction AND k.dari = c.component_type
WHERE t.channel = 'TABUNGAN'
  AND t.reversed_transaction_id IS NULL
  AND NOT EXISTS (
    SELECT 1 FROM transactions r
    WHERE r.company_id = t.company_id AND r.reversed_transaction_id = t.id
  );

INSERT INTO audit_events (company_id, entity_type, entity_id, action, before_json, after_json, actor)
SELECT
  company_id,
  'TRANSACTION',
  transaction_id,
  'UPDATED',
  json_object('component_id', id, 'component_type', dari, 'label', label_lama),
  json_object('component_id', id, 'component_type', ke, 'label', label),
  'Data script 062_kategori_kas_buku_tabungan_2026'
FROM ubah062;

DROP TRIGGER components_append_only_update;

UPDATE transaction_components
SET
  component_type = (SELECT ke FROM ubah062 u WHERE u.id = transaction_components.id),
  label = (SELECT label FROM ubah062 u WHERE u.id = transaction_components.id)
WHERE id IN (SELECT id FROM ubah062);

CREATE TRIGGER components_append_only_update
BEFORE UPDATE ON transaction_components
BEGIN
  SELECT RAISE(ABORT, 'Komponen transaksi tidak dapat diubah.');
END;

DROP TABLE ubah062;
DROP TABLE kategori062;
