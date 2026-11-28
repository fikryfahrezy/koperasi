-- Angsuran pokok per bulan (loans.principal_installment, migrasi 011) untuk pinjaman yang
-- Pokok "Kewajiban setor tiap bulan"-nya di DATA PINJAMAN TAHUN 2026 (file 28-11-2026, sheet
-- PINJAMAN BULANAN) bukan plafond / jangka waktu dibulatkan ke atas ke ribuan:
--   * default-L061 (78.195.000, 60 bulan): 1.303.250, tidak dibulatkan;
--   * default-L203 (1.600.000, 18 bulan): 88.900;
--   * default-L212 (4.100.000, 15 bulan): 270.000;
--   * default-L092 (20.000.000) dan default-L144 (7.000.000): 0, tiap bulan hanya bunga.
-- Pinjaman default-L093 (1.000.000, 2 bulan) di sheet ditagih pokoknya sekaligus di bulan
-- jatuh tempo, seperti pinjaman Sementara, jadi jenisnya diganti ke Sementara.
-- Transaksi tidak berubah; setiap perubahan dicatat di audit_events. Hanya jalan untuk
-- pinjaman dengan plafond, tenor, dan isian lama itu, jadi database lain tidak berubah.

CREATE TEMP TABLE angsuran056 (id TEXT, plafond INTEGER, tenor INTEGER, angsuran INTEGER);

INSERT INTO angsuran056 VALUES
  ('default-L061', 78195000, 60, 1303250),
  ('default-L203', 1600000, 18, 88900),
  ('default-L212', 4100000, 15, 270000),
  ('default-L092', 20000000, 20, 0),
  ('default-L144', 7000000, 20, 0);

CREATE TEMP TABLE ubah056 AS
SELECT l.id, a.angsuran
FROM loans l
JOIN angsuran056 a ON a.id = l.id AND a.plafond = l.plafond AND a.tenor = l.tenor
WHERE l.company_id = 'default' AND l.principal_installment IS NULL;

INSERT INTO audit_events (company_id, entity_type, entity_id, action, before_json, after_json, actor)
SELECT
  'default',
  'LOAN',
  id,
  'UPDATED',
  json_object('principalInstallment', NULL),
  json_object('principalInstallment', angsuran),
  'Data script 056_angsuran_pokok_dari_sheet_2026'
FROM ubah056;

UPDATE loans
SET principal_installment = (SELECT angsuran FROM ubah056 u WHERE u.id = loans.id)
WHERE id IN (SELECT id FROM ubah056);

CREATE TEMP TABLE sementara056 AS
SELECT id FROM loans
WHERE company_id = 'default' AND id = 'default-L093'
  AND plafond = 1000000 AND tenor = 2 AND loan_type = 'Bulanan'
  AND realization_date = '2026-04-14';

INSERT INTO audit_events (company_id, entity_type, entity_id, action, before_json, after_json, actor)
SELECT
  'default',
  'LOAN',
  id,
  'UPDATED',
  json_object('loanType', 'Bulanan'),
  json_object('loanType', 'Sementara'),
  'Data script 056_angsuran_pokok_dari_sheet_2026'
FROM sementara056;

UPDATE loans SET loan_type = 'Sementara' WHERE id IN (SELECT id FROM sementara056);

DROP TABLE sementara056;
DROP TABLE ubah056;
DROP TABLE angsuran056;
