-- Transaksi Buku Kas 27-11-2026 di BUKU KAS HARIAN TAHUN 2026 (file 28-11-2026, baris 1006-1009)
-- yang belum diinput di app, dicatat seperti input Suplesi dan Pengambilan Manasuka di app:
--   * suplesi anggota default-M100: pinjaman baru 1.600.000, Jk 8 bulan, bunga menurun 24%/th,
--     PG, Bulanan (DATA PINJAMAN TAHUN 2026 no. 86); kas keluar 1.600.000;
--   * provisi 1 % x 200.000 (tambahan pinjaman) = 2.000, kas masuk;
--   * pelunasan pinjaman lama default-L049 sebesar sisa pokoknya 1.400.000 (bunga November sudah
--     dibayar lewat MassDebet 1 Nov), kas masuk;
--   * pengambilan manasuka anggota yang sama 150.000, kas keluar.
-- Kas bersih -348.000, sehingga Jumlah Saldo Kas sama dengan sheet (62.113.664).
-- Nama anggota diambil dari tabel members. Hanya jalan kalau anggota dan pinjaman lamanya ada,
-- sisa pokok pinjaman lama masih 1.400.000, dan id barunya belum ada; database lain tidak berubah.

CREATE TEMP TABLE syarat053 AS
SELECT m.id AS member_id, m.name AS member_name
FROM members m
JOIN loans old ON old.company_id = m.company_id AND old.id = 'default-L049' AND old.member_id = m.id
JOIN loan_balances b ON b.company_id = old.company_id AND b.loan_id = old.id AND b.balance = 1400000
WHERE m.company_id = 'default' AND m.id = 'default-M100'
  AND NOT EXISTS (SELECT 1 FROM loans WHERE id = 'default-SUP053-L')
  AND NOT EXISTS (SELECT 1 FROM transactions WHERE id LIKE 'default-SUP053-%');

INSERT INTO loans (
  id, company_id, loan_group, member_id, member_name, plafond, rate_annual, tenor,
  interest_type, loan_type, guarantee, realization_date, due_date, created_at, recommender
)
SELECT 'default-SUP053-L', 'default', 'Anggota PP BRI', member_id, member_name, 1600000, 24.0, 8,
       'Menurun', 'Bulanan', 'PG', '2026-11-27', '2027-07-27', '2026-11-28 00:00:00', ''
FROM syarat053;

CREATE TEMP TABLE baris053 (
  id TEXT, urutan INTEGER, direction TEXT, amount INTEGER, description TEXT,
  component_type TEXT, label TEXT, loan_id TEXT, savings_account_id TEXT
);

INSERT INTO baris053
SELECT 'default-SUP053-DISB', 1, 'Keluar', 1600000, 'Suplesi ' || member_name || ' Jk 8 bulan',
       'LOAN_DISBURSEMENT', 'Pencairan pokok pinjaman', 'default-SUP053-L', NULL FROM syarat053
UNION ALL
SELECT 'default-SUP053-PROV', 2, 'Masuk', 2000, 'Provisi 1 % x Rp. 200.000',
       'LOAN_PROVISION', 'Pendapatan provisi', 'default-SUP053-L', NULL FROM syarat053
UNION ALL
SELECT 'default-SUP053-PAYOFF', 3, 'Masuk', 1400000, 'Pelunasan Pinjaman Lama ' || member_name,
       'LOAN_PRINCIPAL', 'Pelunasan pokok', 'default-L049', NULL FROM syarat053
UNION ALL
SELECT 'default-SUP053-SAV', 4, 'Keluar', 150000, 'Pengambilan Manasuka ' || member_name,
       'SAVINGS_WITHDRAWAL', 'Manasuka', NULL, 'SA-default-M100-MANASUKA' FROM syarat053;

INSERT INTO transactions (
  id, company_id, business_date, member_id, member_name, channel, description, direction, amount,
  created_at
)
SELECT b.id, 'default', '2026-11-27', s.member_id, s.member_name, 'KAS', b.description, b.direction,
       b.amount, '2026-11-28 00:00:0' || b.urutan
FROM baris053 b CROSS JOIN syarat053 s
ORDER BY b.urutan;

INSERT INTO transaction_components (
  company_id, transaction_id, component_type, label, amount, loan_id, savings_account_id
)
SELECT 'default', b.id, b.component_type, b.label, b.amount, b.loan_id, b.savings_account_id
FROM baris053 b
WHERE EXISTS (SELECT 1 FROM transactions t WHERE t.id = b.id)
ORDER BY b.urutan;

INSERT INTO audit_events (company_id, entity_type, entity_id, action, before_json, after_json, actor)
SELECT 'default', 'LOAN', 'default-SUP053-L', 'DISBURSED', NULL,
       json_object('channel', 'KAS', 'plafond', 1600000, 'tenor', 8, 'provision', 2000,
                   'payoffs', json_array(json_object('loanId', 'default-L049', 'principal', 1400000,
                                                     'interest', 0))),
       'Data script 053_suplesi_27_nov_2026'
FROM syarat053;

DROP TABLE baris053;
DROP TABLE syarat053;
