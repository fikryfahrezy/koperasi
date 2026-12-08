-- 016_sync_sheet_2026_10 mencatat ulang beberapa baris impor yang sudah di-Hapus atau
-- berbeda dengan sheet, tetapi baris penggantinya tidak dimasukkan ke grup impor baris
-- aslinya. Akibatnya Hapus pada satu baris grup tidak ikut membatalkan baris pengganti,
-- dan sebaliknya. (Baris Buku Kas 117 Februari sudah ditangani 058.)
-- Script ini hanya menambahkan baris pengganti ke grup yang sama dengan baris aslinya.
-- Nominal, tanggal, dan saldo tidak berubah.
-- Pasangan grup ditulis satu per satu, karena nomor baris Buku Kas September bergeser
-- satu: SYNC016-KAS-620 (realisasi) menggantikan MIG-KAS-619 dan SYNC016-KAS-621
-- (provisi) menggantikan MIG-KAS-620, keduanya di grup IMPORT-2026-09-default-M035.
-- Tiap baris hanya diproses kalau masih berlaku, nominal dan tanggalnya persis seperti di
-- bawah, belum punya grup, dan grup tujuannya ada. Database lain (instalasi baru, e2e)
-- tidak punya baris ini, jadi tidak ada yang diubah.

CREATE TEMP TABLE fix059_map (transaction_id TEXT, business_date TEXT, amount INTEGER, group_id TEXT);

INSERT INTO fix059_map VALUES
  ('default-SYNC016-PIN-L224-2026-07', '2026-07-01', 220000, 'IMPORT-2026-07-default-L224'),
  ('default-SYNC016-PIN-L229-2026-07', '2026-07-08', 300000, 'IMPORT-2026-07-default-L229'),
  ('default-SYNC016-PIN-L224-2026-08', '2026-08-10', 200000, 'IMPORT-2026-08-default-L224'),
  ('default-SYNC016-PIN-L029-2026-08', '2026-08-31', 1030000, 'IMPORT-2026-08-default-M044'),
  ('default-SYNC016-PIN-L080-2026-09', '2026-09-02', 1515000, 'IMPORT-2026-09-default-M035'),
  ('default-SYNC016-KAS-620', '2026-09-02', 1500000, 'IMPORT-2026-09-default-M035'),
  ('default-SYNC016-KAS-621', '2026-09-02', 15000, 'IMPORT-2026-09-default-M035'),
  ('default-SYNC016-PIN-L083-2026-09', '2026-09-29', 4060000, 'IMPORT-2026-09-default-M068'),
  ('default-SYNC016-SIM-M068-2026-09', '2026-09-29', 3090000, 'IMPORT-2026-09-default-M068');

CREATE TEMP TABLE fix059_ok AS
SELECT m.transaction_id, m.group_id
FROM fix059_map m
JOIN effective_transactions t
  ON t.company_id = 'default' AND t.id = m.transaction_id
  AND t.business_date = m.business_date AND t.amount = m.amount
WHERE NOT EXISTS (SELECT 1 FROM transaction_groups g
                  WHERE g.company_id = 'default' AND g.transaction_id = m.transaction_id)
  AND EXISTS (SELECT 1 FROM transaction_groups g
              WHERE g.company_id = 'default' AND g.group_id = m.group_id);

-- member_id / loan_id ikut grupnya (sama untuk semua baris satu grup).
INSERT INTO transaction_groups (company_id, group_id, member_id, loan_id, transaction_id)
SELECT 'default', o.group_id,
  (SELECT g.member_id FROM transaction_groups g
   WHERE g.company_id = 'default' AND g.group_id = o.group_id LIMIT 1),
  (SELECT g.loan_id FROM transaction_groups g
   WHERE g.company_id = 'default' AND g.group_id = o.group_id LIMIT 1),
  o.transaction_id
FROM fix059_ok o;

INSERT INTO audit_events (company_id, entity_type, entity_id, action, after_json, actor)
SELECT 'default', 'TRANSACTION', o.transaction_id, 'GROUPED',
  json_object('groupId', o.group_id,
    'reason', 'Baris pengganti sync 21-10-2026 masuk ke grup impor baris aslinya'),
  'Data script 059_grup_baris_sync_016'
FROM fix059_ok o;

DROP TABLE fix059_ok;
DROP TABLE fix059_map;
