-- Laporan bendahara 4-12-2026: manasuka anggota default-M112 kurang 2 setoran 200.000.
-- BUKU KAS HARIAN TAHUN 2026 (file 28-11-2026) baris 675 (27-07-2026) dan 854 (28-09-2026):
-- "Setoran <nama>" 200.000 lalu ditransfer ke tabungan (di app sudah ada sebagai
-- default-TAB050-676 dan default-TAB050-855, channel TABUNGAN). Bulan lain (Jan, Feb, Apr, Mei,
-- Jun, Okt) setoran 200.000 ini ikut di manasuka DATA SIMPANAN, tetapi Juli dan September tidak,
-- sehingga app (yang mengikuti sheet Simpanan) juga tidak mencatatnya.
-- Dicatat non-kas seperti mutasi simpanan migrasi, karena uangnya sudah tercatat di tabungan.
-- Manasuka November: 2.399.000 -> 2.799.000.
-- Hanya jalan kalau anggota, rekening manasuka, dan kedua baris TAB050 ada, dan id barunya belum ada.

CREATE TEMP TABLE baris057 (id TEXT, business_date TEXT, tab_id TEXT);
INSERT INTO baris057 VALUES
  ('default-SIM057-M112-2026-07-27', '2026-07-27', 'default-TAB050-676'),
  ('default-SIM057-M112-2026-09-28', '2026-09-28', 'default-TAB050-855');

INSERT INTO transactions (
  id, company_id, business_date, member_id, member_name, channel, description, direction, amount,
  created_at
)
SELECT b.id, 'default', b.business_date, m.id, m.name, 'NON_KAS',
       'Setoran manasuka (ditransfer ke tabungan)', 'Masuk', 200000, '2026-12-04 00:00:00'
FROM baris057 b
JOIN members m ON m.company_id = 'default' AND m.id = 'default-M112'
JOIN savings_accounts s ON s.company_id = 'default' AND s.id = 'SA-default-M112-MANASUKA'
JOIN transactions tab ON tab.id = b.tab_id AND tab.channel = 'TABUNGAN' AND tab.amount = 200000
WHERE NOT EXISTS (SELECT 1 FROM transactions t WHERE t.id = b.id);

INSERT INTO transaction_components (
  company_id, transaction_id, component_type, label, amount, savings_account_id
)
SELECT 'default', b.id, 'SAVINGS_DEPOSIT', 'Simpanan manasuka', 200000, 'SA-default-M112-MANASUKA'
FROM baris057 b
WHERE EXISTS (SELECT 1 FROM transactions t WHERE t.id = b.id)
  AND NOT EXISTS (SELECT 1 FROM transaction_components c WHERE c.transaction_id = b.id);

DROP TABLE baris057;
