-- Kas Buku Tabungan 2026 disamakan dengan kolom KAS BUKU TABUNGAN / Saldo Bank di
-- BUKU KAS HARIAN TAHUN 2026 (file 28-11-2026), supaya kolom Saldo Tabungan di Buku Kas dan
-- Bank di Neraca mengikuti sheet. Saldo kas (Jumlah Saldo Kas) tidak berubah.
--
-- 1. Baris kas yang sudah ada diberi kategori tabungan (jumlah dan arah kas tetap):
--    TAMBAHAN KAS yang diambil dari tabungan -> Tambahan Kas dari Tabungan, dan setoran
--    manasuka dari SHU yang ditransfer ke tabungan -> Transfer ke Tabungan. Setiap
--    perubahan kategori dicatat di audit_events, seperti 047.
-- 2. Mutasi tabungan yang tidak lewat kas di app ditambahkan sebagai baris TABUNGAN
--    (hanya kolom KAS BUKU TABUNGAN): transfer setoran dan MassDebet ke tabungan (setorannya
--    sudah tercatat non-kas di app), setoran cash bond, bunga, pajak bunga, dan biaya admin.
--
-- Setiap baris hanya jalan kalau transaksinya masih berlaku dengan jumlah itu, atau kalau
-- id barunya belum ada, jadi aman dijalankan di database lain (tidak ada yang berubah).

-- 1. Kategori tabungan untuk baris kas yang sudah ada (no. baris = baris di sheet).
CREATE TEMP TABLE kategori050 (transaction_id TEXT, dari TEXT, ke TEXT, label TEXT, jumlah INTEGER);
INSERT INTO kategori050 VALUES
  ('default-MIG-KAS-35', 'TAMBAHAN_KAS', 'TAMBAHAN_KAS_TABUNGAN', 'Tambahan Kas dari Tabungan', 50000000),
  ('default-MIG-KAS-36', 'TAMBAHAN_KAS', 'TAMBAHAN_KAS_TABUNGAN', 'Tambahan Kas dari Tabungan', 25000000),
  ('default-MIG-KAS-86', 'CASH', 'TRANSFER_KE_TABUNGAN', 'Transfer ke Tabungan', 11210000),
  ('default-MIG-KAS-118', 'TAMBAHAN_KAS', 'TAMBAHAN_KAS_TABUNGAN', 'Tambahan Kas dari Tabungan', 30000000),
  ('default-MIG-KAS-145', 'TAMBAHAN_KAS', 'TAMBAHAN_KAS_TABUNGAN', 'Tambahan Kas dari Tabungan', 30000000),
  ('default-MIG-KAS-181', 'TAMBAHAN_KAS', 'TAMBAHAN_KAS_TABUNGAN', 'Tambahan Kas dari Tabungan', 10000000),
  ('default-MIG-KAS-217', 'TAMBAHAN_KAS', 'TAMBAHAN_KAS_TABUNGAN', 'Tambahan Kas dari Tabungan', 10000000),
  ('default-MIG-KAS-226', 'TAMBAHAN_KAS', 'TAMBAHAN_KAS_TABUNGAN', 'Tambahan Kas dari Tabungan', 10000000),
  ('default-MIG-KAS-250', 'TAMBAHAN_KAS', 'TAMBAHAN_KAS_TABUNGAN', 'Tambahan Kas dari Tabungan', 20000000),
  ('default-MIG-KAS-300', 'TAMBAHAN_KAS', 'TAMBAHAN_KAS_TABUNGAN', 'Tambahan Kas dari Tabungan', 25000000),
  ('default-MIG-KAS-306', 'TAMBAHAN_KAS', 'TAMBAHAN_KAS_TABUNGAN', 'Tambahan Kas dari Tabungan', 15000000),
  ('default-MIG-KAS-312', 'TAMBAHAN_KAS', 'TAMBAHAN_KAS_TABUNGAN', 'Tambahan Kas dari Tabungan', 20000000),
  ('default-MIG-KAS-321', 'TAMBAHAN_KAS', 'TAMBAHAN_KAS_TABUNGAN', 'Tambahan Kas dari Tabungan', 30000000),
  ('default-MIG-KAS-345', 'TAMBAHAN_KAS', 'TAMBAHAN_KAS_TABUNGAN', 'Tambahan Kas dari Tabungan', 30000000),
  ('default-MIG-KAS-388', 'TAMBAHAN_KAS', 'TAMBAHAN_KAS_TABUNGAN', 'Tambahan Kas dari Tabungan', 40000000),
  ('default-MIG-KAS-424', 'TAMBAHAN_KAS', 'TAMBAHAN_KAS_TABUNGAN', 'Tambahan Kas dari Tabungan', 15000000),
  ('default-MIG-KAS-438', 'TAMBAHAN_KAS', 'TAMBAHAN_KAS_TABUNGAN', 'Tambahan Kas dari Tabungan', 25000000),
  ('default-MIG-KAS-459', 'TAMBAHAN_KAS', 'TAMBAHAN_KAS_TABUNGAN', 'Tambahan Kas dari Tabungan', 15000000),
  ('default-MIG-KAS-500', 'TAMBAHAN_KAS', 'TAMBAHAN_KAS_TABUNGAN', 'Tambahan Kas dari Tabungan', 20000000),
  ('default-MIG-KAS-515', 'TAMBAHAN_KAS', 'TAMBAHAN_KAS_TABUNGAN', 'Tambahan Kas dari Tabungan', 25000000),
  ('default-MIG-KAS-535', 'TAMBAHAN_KAS', 'TAMBAHAN_KAS_TABUNGAN', 'Tambahan Kas dari Tabungan', 25000000),
  ('default-MIG-KAS-561', 'TAMBAHAN_KAS', 'TAMBAHAN_KAS_TABUNGAN', 'Tambahan Kas dari Tabungan', 25000000),
  ('default-MIG-KAS-591', 'TAMBAHAN_KAS', 'TAMBAHAN_KAS_TABUNGAN', 'Tambahan Kas dari Tabungan', 15000000),
  ('default-MIG-KAS-628', 'TAMBAHAN_KAS', 'TAMBAHAN_KAS_TABUNGAN', 'Tambahan Kas dari Tabungan', 20000000),
  ('default-SYNC016-KAS-688', 'TAMBAHAN_KAS', 'TAMBAHAN_KAS_TABUNGAN', 'Tambahan Kas dari Tabungan', 25000000);

CREATE TEMP TABLE ubah050 AS
SELECT c.id, c.transaction_id, c.component_type AS dari, c.label AS label_lama, k.ke, k.label
FROM transaction_components c
JOIN effective_transactions t ON t.company_id = c.company_id AND t.id = c.transaction_id
JOIN kategori050 k
  ON k.transaction_id = t.id AND k.dari = c.component_type
 AND k.jumlah = t.amount AND k.jumlah = c.amount
WHERE t.company_id = 'default' AND t.channel = 'KAS';

INSERT INTO audit_events (company_id, entity_type, entity_id, action, before_json, after_json, actor)
SELECT
  'default',
  'TRANSACTION',
  transaction_id,
  'UPDATED',
  json_object('component_id', id, 'component_type', dari, 'label', label_lama),
  json_object('component_id', id, 'component_type', ke, 'label', label),
  'Data script 050_kas_buku_tabungan_2026'
FROM ubah050;

DROP TRIGGER components_append_only_update;

UPDATE transaction_components
SET
  component_type = (SELECT ke FROM ubah050 u WHERE u.id = transaction_components.id),
  label = (SELECT label FROM ubah050 u WHERE u.id = transaction_components.id)
WHERE id IN (SELECT id FROM ubah050);

CREATE TRIGGER components_append_only_update
BEFORE UPDATE ON transaction_components
BEGIN
  SELECT RAISE(ABORT, 'Komponen transaksi tidak dapat diubah.');
END;

DROP TABLE ubah050;
DROP TABLE kategori050;

-- 2. Mutasi tabungan di luar kas (channel TABUNGAN), satu per baris sheet.
CREATE TEMP TABLE tabungan_050 (id TEXT, business_date TEXT, direction TEXT, amount INTEGER, description TEXT);
INSERT INTO tabungan_050 VALUES
  ('default-TAB050-5', '2026-01-01', 'Masuk', 1235000, 'Transfer ke Tabungan'),
  ('default-TAB050-30', '2026-01-07', 'Masuk', 37950084, 'Transfer ke Tabungan'),
  ('default-TAB050-32', '2026-01-09', 'Masuk', 114000, 'Transfer ke Tabungan'),
  ('default-TAB050-34', '2026-01-10', 'Masuk', 975000, 'Transfer ke Tabungan'),
  ('default-TAB050-44', '2026-01-15', 'Masuk', 1131, 'Bunga tabungan'),
  ('default-TAB050-45', '2026-01-15', 'Keluar', 226, 'Pajak bunga tabungan'),
  ('default-TAB050-46', '2026-01-16', 'Masuk', 10000000, 'Setoran cash bond'),
  ('default-TAB050-47', '2026-01-16', 'Masuk', 10000000, 'Setoran cash bond'),
  ('default-TAB050-48', '2026-01-16', 'Masuk', 10000000, 'Setoran cash bond'),
  ('default-TAB050-52', '2026-01-16', 'Keluar', 6000, 'Biaya admin tabungan'),
  ('default-TAB050-54', '2026-01-17', 'Masuk', 400000, 'Transfer ke Tabungan'),
  ('default-TAB050-103', '2026-01-23', 'Masuk', 26000000, 'Transfer ke Tabungan'),
  ('default-TAB050-112', '2026-01-26', 'Masuk', 1234000, 'Transfer ke Tabungan'),
  ('default-TAB050-121', '2026-01-27', 'Masuk', 200000, 'Transfer ke Tabungan'),
  ('default-TAB050-134', '2026-01-28', 'Masuk', 288000, 'Transfer ke Tabungan'),
  ('default-TAB050-139', '2026-01-31', 'Masuk', 1100000, 'Transfer ke Tabungan'),
  ('default-TAB050-143', '2026-02-02', 'Masuk', 1235000, 'Transfer ke Tabungan'),
  ('default-TAB050-170', '2026-02-04', 'Masuk', 35345172, 'Transfer ke Tabungan'),
  ('default-TAB050-199', '2026-02-10', 'Masuk', 114000, 'Transfer ke Tabungan'),
  ('default-TAB050-206', '2026-02-11', 'Masuk', 975000, 'Transfer ke Tabungan'),
  ('default-TAB050-208', '2026-02-16', 'Keluar', 6000, 'Biaya admin tabungan'),
  ('default-TAB050-223', '2026-02-24', 'Masuk', 200000, 'Transfer ke Tabungan'),
  ('default-TAB050-225', '2026-02-24', 'Masuk', 4620000, 'Transfer ke Tabungan'),
  ('default-TAB050-227', '2026-02-24', 'Masuk', 440000, 'Transfer ke Tabungan'),
  ('default-TAB050-243', '2026-03-01', 'Masuk', 1235000, 'Transfer ke Tabungan'),
  ('default-TAB050-261', '2026-03-04', 'Masuk', 220000, 'Transfer ke Tabungan'),
  ('default-TAB050-267', '2026-03-06', 'Masuk', 38410193, 'Transfer ke Tabungan'),
  ('default-TAB050-279', '2026-03-10', 'Masuk', 1000000, 'Transfer ke Tabungan'),
  ('default-TAB050-285', '2026-03-11', 'Masuk', 975000, 'Transfer ke Tabungan'),
  ('default-TAB050-287', '2026-03-11', 'Masuk', 1100000, 'Transfer ke Tabungan'),
  ('default-TAB050-291', '2026-03-16', 'Masuk', 996, 'Bunga tabungan'),
  ('default-TAB050-292', '2026-03-16', 'Keluar', 199, 'Pajak bunga tabungan'),
  ('default-TAB050-293', '2026-03-16', 'Keluar', 6000, 'Biaya admin tabungan'),
  ('default-TAB050-299', '2026-03-17', 'Masuk', 114000, 'Transfer ke Tabungan'),
  ('default-TAB050-310', '2026-03-30', 'Masuk', 1099000, 'Transfer ke Tabungan'),
  ('default-TAB050-312', '2026-03-30', 'Masuk', 340000, 'Transfer ke Tabungan'),
  ('default-TAB050-325', '2026-04-01', 'Masuk', 1235000, 'Transfer ke Tabungan'),
  ('default-TAB050-356', '2026-04-11', 'Masuk', 975000, 'Transfer ke Tabungan'),
  ('default-TAB050-358', '2026-04-14', 'Masuk', 39594812, 'Transfer ke Tabungan'),
  ('default-TAB050-377', '2026-04-15', 'Masuk', 114000, 'Transfer ke Tabungan'),
  ('default-TAB050-378', '2026-04-15', 'Masuk', 4289, 'Bunga tabungan'),
  ('default-TAB050-379', '2026-04-15', 'Keluar', 858, 'Pajak bunga tabungan'),
  ('default-TAB050-380', '2026-04-16', 'Keluar', 6000, 'Biaya admin tabungan'),
  ('default-TAB050-404', '2026-04-24', 'Masuk', 350000, 'Transfer ke Tabungan'),
  ('default-TAB050-406', '2026-04-25', 'Masuk', 300000, 'Transfer ke Tabungan'),
  ('default-TAB050-408', '2026-04-26', 'Masuk', 150000, 'Transfer ke Tabungan'),
  ('default-TAB050-412', '2026-04-27', 'Masuk', 200000, 'Transfer ke Tabungan'),
  ('default-TAB050-414', '2026-04-27', 'Masuk', 1150000, 'Transfer ke Tabungan'),
  ('default-TAB050-416', '2026-04-30', 'Masuk', 1149900, 'Transfer ke Tabungan'),
  ('default-TAB050-418', '2026-05-01', 'Masuk', 1235000, 'Transfer ke Tabungan'),
  ('default-TAB050-450', '2026-05-06', 'Masuk', 37404397, 'Transfer ke Tabungan'),
  ('default-TAB050-458', '2026-05-08', 'Masuk', 114000, 'Transfer ke Tabungan'),
  ('default-TAB050-474', '2026-05-11', 'Masuk', 975000, 'Transfer ke Tabungan'),
  ('default-TAB050-489', '2026-05-15', 'Masuk', 4576, 'Bunga tabungan'),
  ('default-TAB050-490', '2026-05-15', 'Keluar', 915, 'Pajak bunga tabungan'),
  ('default-TAB050-491', '2026-05-16', 'Keluar', 6500, 'Biaya admin tabungan'),
  ('default-TAB050-515', '2026-05-25', 'Masuk', 200000, 'Transfer ke Tabungan'),
  ('default-TAB050-519', '2026-06-01', 'Masuk', 1235000, 'Transfer ke Tabungan'),
  ('default-TAB050-534', '2026-06-02', 'Masuk', 1100000, 'Transfer ke Tabungan'),
  ('default-TAB050-549', '2026-06-05', 'Masuk', 36720750, 'Transfer ke Tabungan'),
  ('default-TAB050-554', '2026-06-09', 'Masuk', 1070000, 'Transfer ke Tabungan'),
  ('default-TAB050-566', '2026-06-10', 'Masuk', 114000, 'Transfer ke Tabungan'),
  ('default-TAB050-574', '2026-06-11', 'Masuk', 350000, 'Transfer ke Tabungan'),
  ('default-TAB050-576', '2026-06-11', 'Masuk', 1200000, 'Transfer ke Tabungan'),
  ('default-TAB050-578', '2026-06-12', 'Masuk', 1083000, 'Transfer ke Tabungan'),
  ('default-TAB050-588', '2026-06-15', 'Masuk', 442, 'Bunga tabungan'),
  ('default-TAB050-589', '2026-06-15', 'Keluar', 88, 'Pajak bunga tabungan'),
  ('default-TAB050-590', '2026-06-16', 'Keluar', 6500, 'Biaya admin tabungan'),
  ('default-TAB050-602', '2026-06-24', 'Masuk', 200000, 'Transfer ke Tabungan'),
  ('default-TAB050-604', '2026-06-24', 'Masuk', 3000000, 'Transfer ke Tabungan'),
  ('default-TAB050-606', '2026-06-29', 'Masuk', 200000, 'Transfer ke Tabungan'),
  ('default-TAB050-611', '2026-07-01', 'Masuk', 1235000, 'Transfer ke Tabungan'),
  ('default-TAB050-634', '2026-07-08', 'Masuk', 42220930, 'Transfer ke Tabungan'),
  ('default-TAB050-636', '2026-07-10', 'Masuk', 1070000, 'Transfer ke Tabungan'),
  ('default-TAB050-638', '2026-07-10', 'Masuk', 114000, 'Transfer ke Tabungan'),
  ('default-TAB050-645', '2026-07-13', 'Masuk', 20000000, 'Transfer ke Tabungan'),
  ('default-TAB050-650', '2026-07-14', 'Masuk', 150000, 'Transfer ke Tabungan'),
  ('default-TAB050-653', '2026-07-15', 'Masuk', 839, 'Bunga tabungan'),
  ('default-TAB050-654', '2026-07-15', 'Keluar', 168, 'Pajak bunga tabungan'),
  ('default-TAB050-655', '2026-07-15', 'Keluar', 6500, 'Biaya admin tabungan'),
  ('default-TAB050-674', '2026-07-23', 'Masuk', 1200000, 'Transfer ke Tabungan'),
  ('default-TAB050-676', '2026-07-27', 'Masuk', 200000, 'Transfer ke Tabungan'),
  ('default-TAB050-679', '2026-07-31', 'Masuk', 1240000, 'Transfer ke Tabungan'),
  ('default-TAB050-697', '2026-08-03', 'Masuk', 500000, 'Transfer ke Tabungan'),
  ('default-TAB050-726', '2026-08-07', 'Masuk', 38694230, 'Transfer ke Tabungan'),
  ('default-TAB050-740', '2026-08-11', 'Masuk', 114000, 'Transfer ke Tabungan'),
  ('default-TAB050-742', '2026-08-11', 'Masuk', 1070000, 'Transfer ke Tabungan'),
  ('default-TAB050-746', '2026-08-15', 'Masuk', 699, 'Bunga tabungan'),
  ('default-TAB050-747', '2026-08-15', 'Keluar', 140, 'Pajak bunga tabungan'),
  ('default-TAB050-748', '2026-08-15', 'Keluar', 6500, 'Biaya admin tabungan'),
  ('default-TAB050-767', '2026-08-26', 'Masuk', 740000, 'Transfer ke Tabungan'),
  ('default-TAB050-769', '2026-08-27', 'Masuk', 1195000, 'Transfer ke Tabungan'),
  ('default-TAB050-775', '2026-09-01', 'Masuk', 1340000, 'Transfer ke Tabungan'),
  ('default-TAB050-780', '2026-09-01', 'Masuk', 1235000, 'Transfer ke Tabungan'),
  ('default-TAB050-792', '2026-09-02', 'Masuk', 250000, 'Transfer ke Tabungan'),
  ('default-TAB050-802', '2026-09-07', 'Masuk', 43640970, 'Transfer ke Tabungan'),
  ('default-TAB050-822', '2026-09-10', 'Masuk', 114000, 'Transfer ke Tabungan'),
  ('default-TAB050-824', '2026-09-12', 'Masuk', 1070000, 'Transfer ke Tabungan'),
  ('default-TAB050-838', '2026-09-15', 'Masuk', 701, 'Bunga tabungan'),
  ('default-TAB050-839', '2026-09-15', 'Keluar', 140, 'Pajak bunga tabungan'),
  ('default-TAB050-840', '2026-09-15', 'Keluar', 8000, 'Biaya admin tabungan'),
  ('default-TAB050-855', '2026-09-28', 'Masuk', 200000, 'Transfer ke Tabungan'),
  ('default-TAB050-862', '2026-09-30', 'Masuk', 1300000, 'Transfer ke Tabungan'),
  ('default-TAB050-866', '2026-10-01', 'Masuk', 1235000, 'Transfer ke Tabungan'),
  ('default-TAB050-873', '2026-10-02', 'Masuk', 29500000, 'Transfer ke Tabungan'),
  ('default-TAB050-901', '2026-10-09', 'Masuk', 44231870, 'Transfer ke Tabungan'),
  ('default-TAB050-903', '2026-10-09', 'Masuk', 114000, 'Transfer ke Tabungan'),
  ('default-TAB050-907', '2026-10-13', 'Masuk', 375000, 'Transfer ke Tabungan'),
  ('default-TAB050-914', '2026-10-15', 'Masuk', 1921, 'Bunga tabungan'),
  ('default-TAB050-915', '2026-10-15', 'Keluar', 384, 'Pajak bunga tabungan'),
  ('default-TAB050-916', '2026-10-15', 'Keluar', 8000, 'Biaya admin tabungan'),
  ('default-TAB050-959', '2026-11-03', 'Masuk', 50000, 'Transfer ke Tabungan'),
  ('default-TAB050-988', '2026-11-15', 'Masuk', 6673, 'Bunga tabungan'),
  ('default-TAB050-989', '2026-11-15', 'Keluar', 1335, 'Pajak bunga tabungan'),
  ('default-TAB050-990', '2026-11-16', 'Keluar', 8000, 'Biaya admin tabungan');

INSERT INTO transactions (
  id, company_id, business_date, member_id, member_name, channel, description, direction, amount, created_at
)
SELECT n.id, 'default', n.business_date, NULL, 'Koperasi', 'TABUNGAN', n.description, n.direction, n.amount,
       '2026-11-28 00:00:00'
FROM tabungan_050 n
WHERE EXISTS (SELECT 1 FROM companies WHERE id = 'default')
  AND EXISTS (
    SELECT 1 FROM transaction_components c
    WHERE c.company_id = 'default' AND c.component_type = 'SAVINGS_BOOK_OPENING'
  )
  AND NOT EXISTS (SELECT 1 FROM transactions t WHERE t.id = n.id);

INSERT INTO transaction_components (company_id, transaction_id, component_type, label, amount)
SELECT 'default', n.id,
       CASE n.direction WHEN 'Masuk' THEN 'TABUNGAN_MASUK' ELSE 'TABUNGAN_KELUAR' END,
       CASE n.direction WHEN 'Masuk' THEN 'Tabungan masuk' ELSE 'Tabungan keluar' END,
       n.amount
FROM tabungan_050 n
WHERE EXISTS (SELECT 1 FROM transactions t WHERE t.id = n.id AND t.channel = 'TABUNGAN')
  AND NOT EXISTS (SELECT 1 FROM transaction_components c WHERE c.transaction_id = n.id);

DROP TABLE tabungan_050;
