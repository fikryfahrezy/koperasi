-- Buku Kas baris 117 (2-2-2026, "Pelunasan Pinjaman Lama" 4.000.000) sempat di-Hapus di
-- aplikasi (16-10-2026), lalu dicatat ulang oleh 016_sync_sheet_2026_10 sebagai
-- default-SYNC016-KAS-117. Baris pengganti itu tidak dimasukkan ke grup impor anggotanya
-- (IMPORT-2026-02-default-M053), padahal baris aslinya ada di sana. Akibatnya Hapus pada
-- baris kas ini tidak ikut membatalkan mutasi pinjaman yang diwakilinya, dan baris
-- suplesi/provisi/setoran di grup yang sama tidak ikut membatalkan baris ini.
-- Script ini hanya menambahkan baris pengganti ke grup yang sama dengan baris aslinya.
-- Nominal, tanggal, dan saldo tidak berubah.
-- Hanya jalan kalau baris pengganti masih berlaku dengan isi persis seperti di atas dan
-- belum punya grup. Database lain (instalasi baru, e2e) tidak punya baris ini, jadi tidak
-- ada yang diubah.

CREATE TEMP TABLE fix058_ok AS
SELECT 1 AS ok
FROM effective_transactions t
WHERE t.company_id = 'default'
  AND t.id = 'default-SYNC016-KAS-117'
  AND t.business_date = '2026-02-02'
  AND t.direction = 'Masuk'
  AND t.amount = 4000000
  AND NOT EXISTS (SELECT 1 FROM transaction_groups g
                  WHERE g.company_id = t.company_id AND g.transaction_id = t.id)
  AND EXISTS (SELECT 1 FROM transaction_groups g
              WHERE g.company_id = t.company_id AND g.transaction_id = 'default-MIG-KAS-117'
                AND g.group_id = 'IMPORT-2026-02-default-M053');

INSERT INTO transaction_groups (company_id, group_id, member_id, loan_id, transaction_id)
SELECT company_id, group_id, member_id, loan_id, 'default-SYNC016-KAS-117'
FROM transaction_groups
WHERE company_id = 'default' AND transaction_id = 'default-MIG-KAS-117'
  AND EXISTS (SELECT 1 FROM fix058_ok);

INSERT INTO audit_events (company_id, entity_type, entity_id, action, after_json, actor)
SELECT 'default', 'TRANSACTION', 'default-SYNC016-KAS-117', 'GROUPED',
  json_object('groupId', 'IMPORT-2026-02-default-M053',
    'reason', 'Pengganti Buku Kas baris 117 masuk ke grup impor yang sama dengan baris aslinya',
    'replaces', 'default-MIG-KAS-117'),
  'Data script 058_grup_pelunasan_kas_feb_2026'
WHERE EXISTS (SELECT 1 FROM fix058_ok);

DROP TABLE fix058_ok;
