-- Dua baris Buku Kas 2026 yang ada di BUKU KAS HARIAN TAHUN 2026 (file 28-11-2026) tetapi belum
-- ada di app. Keduanya mengubah saldo kas, jadi dipisah dari 050 supaya bisa dicek sendiri:
-- - 18-02-2026 TAMBAHAN KAS 20.000.000 dari tabungan (baris 209). Di file sebelumnya baris ini
--   ada tetapi tidak dihitung kolom saldo; di file 28-11 sudah dihitung. Kas +20.000.000,
--   tabungan -20.000.000.
-- - 22-09-2026 Transfer ke Tabungan 500.000 (baris 852), setelah setoran pinjaman 500.000 yang
--   di app sudah tercatat masuk kas. Kas -500.000, tabungan +500.000.
-- Hanya jalan kalau id-nya belum ada dan saldo awal tabungan 2026 sudah ada.

CREATE TEMP TABLE kas_051 (id TEXT, business_date TEXT, direction TEXT, amount INTEGER, description TEXT, component_type TEXT, label TEXT);
INSERT INTO kas_051 VALUES
  ('default-KAS051-209', '2026-02-18', 'Masuk', 20000000, 'TAMBAHAN KAS', 'TAMBAHAN_KAS_TABUNGAN', 'Tambahan Kas dari Tabungan'),
  ('default-KAS051-852', '2026-09-22', 'Keluar', 500000, 'Transfer ke Tabungan', 'TRANSFER_KE_TABUNGAN', 'Transfer ke Tabungan');

INSERT INTO transactions (
  id, company_id, business_date, member_id, member_name, channel, description, direction, amount, created_at
)
SELECT n.id, 'default', n.business_date, NULL, 'Koperasi', 'KAS', n.description, n.direction, n.amount,
       '2026-11-28 00:00:00'
FROM kas_051 n
WHERE EXISTS (SELECT 1 FROM companies WHERE id = 'default')
  AND EXISTS (
    SELECT 1 FROM transaction_components c
    WHERE c.company_id = 'default' AND c.component_type = 'SAVINGS_BOOK_OPENING'
  )
  AND NOT EXISTS (SELECT 1 FROM transactions t WHERE t.id = n.id);

INSERT INTO transaction_components (company_id, transaction_id, component_type, label, amount)
SELECT 'default', n.id, n.component_type, n.label, n.amount
FROM kas_051 n
WHERE EXISTS (SELECT 1 FROM transactions t WHERE t.id = n.id AND t.channel = 'KAS')
  AND NOT EXISTS (SELECT 1 FROM transaction_components c WHERE c.transaction_id = n.id);

DROP TABLE kas_051;
