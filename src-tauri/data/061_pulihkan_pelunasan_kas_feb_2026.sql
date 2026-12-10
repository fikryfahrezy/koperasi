-- Buku Kas baris 117 (2-2-2026, "Pelunasan Pinjaman Lama" 4.000.000): baris aslinya
-- (default-MIG-KAS-117) di-Hapus 16-10-2026, pengganti dari 016_sync_sheet_2026_10
-- (default-SYNC016-KAS-117) di-Hapus lagi di aplikasi 30-11-2026. Di sheet baris ini tetap
-- ada dan saldo kas menghitungnya, jadi di database itu Buku Kas 2-2-2026 kurang
-- 4.000.000. Karena 058 dan 060 hanya jalan untuk baris yang masih berlaku, keduanya
-- tidak mengubah apa pun di database itu.
-- Transaksi tidak bisa diubah atau dihapus, jadi baris ini dicatat ulang sebagai
-- default-DATA061-KAS-117 dengan isi yang sama, dimasukkan ke grup impor yang sama dengan
-- baris aslinya (seperti 058), dan diletakkan setelah "Provisi 1 %" 10.000
-- (default-MIG-KAS-116), seperti 060.
-- Hanya jalan kalau default-SYNC016-KAS-117 ada tetapi sudah di-Hapus, Provisi 10.000
-- masih berlaku, dan di 2-2-2026 belum ada pelunasan 4.000.000 yang berlaku. Database
-- yang baris SYNC016-nya masih berlaku, instalasi baru, dan e2e tidak berubah.

CREATE TEMP TABLE fix061_ok AS
SELECT 1 AS ok
FROM transactions t
WHERE t.company_id = 'default'
  AND t.id = 'default-SYNC016-KAS-117'
  AND t.business_date = '2026-02-02'
  AND t.direction = 'Masuk'
  AND t.amount = 4000000
  AND NOT EXISTS (SELECT 1 FROM effective_transactions e
                  WHERE e.company_id = t.company_id AND e.id = t.id)
  AND EXISTS (SELECT 1 FROM effective_transactions a
              WHERE a.company_id = t.company_id AND a.id = 'default-MIG-KAS-116'
                AND a.business_date = t.business_date AND a.amount = 10000)
  AND NOT EXISTS (SELECT 1 FROM effective_transactions e
                  WHERE e.company_id = t.company_id
                    AND e.business_date = t.business_date
                    AND e.channel = 'KAS' AND e.direction = 'Masuk'
                    AND e.amount = 4000000
                    AND e.description = 'Pelunasan Pinjaman Lama')
  AND NOT EXISTS (SELECT 1 FROM transactions n
                  WHERE n.company_id = t.company_id AND n.id = 'default-DATA061-KAS-117');

INSERT INTO transactions (id, company_id, business_date, member_id, member_name, channel,
  description, direction, amount)
SELECT 'default-DATA061-KAS-117', company_id, business_date, member_id, member_name, channel,
  description, direction, amount
FROM transactions
WHERE company_id = 'default' AND id = 'default-SYNC016-KAS-117'
  AND EXISTS (SELECT 1 FROM fix061_ok);

INSERT INTO transaction_components (company_id, transaction_id, component_type, label,
  amount, loan_id, savings_account_id)
SELECT company_id, 'default-DATA061-KAS-117', component_type, label, amount, loan_id,
  savings_account_id
FROM transaction_components
WHERE company_id = 'default' AND transaction_id = 'default-SYNC016-KAS-117'
  AND EXISTS (SELECT 1 FROM fix061_ok);

INSERT INTO transaction_groups (company_id, group_id, member_id, loan_id, transaction_id)
SELECT company_id, group_id, member_id, loan_id, 'default-DATA061-KAS-117'
FROM transaction_groups
WHERE company_id = 'default' AND transaction_id = 'default-MIG-KAS-117'
  AND group_id = 'IMPORT-2026-02-default-M053'
  AND EXISTS (SELECT 1 FROM fix061_ok);

INSERT INTO transaction_positions (company_id, transaction_id, after_transaction_id)
SELECT 'default', 'default-DATA061-KAS-117', 'default-MIG-KAS-116'
WHERE EXISTS (SELECT 1 FROM fix061_ok);

INSERT INTO audit_events (company_id, entity_type, entity_id, action, after_json, actor)
SELECT 'default', 'TRANSACTION', 'default-DATA061-KAS-117', 'CREATED',
  json_object('replaces', 'default-SYNC016-KAS-117',
    'groupId', 'IMPORT-2026-02-default-M053',
    'afterTransactionId', 'default-MIG-KAS-116',
    'reason', 'Buku Kas baris 117 dicatat ulang; rumus saldo sheet menghitungnya (Hapus 30-11-2026 dibatalkan)'),
  'Data script 061_pulihkan_pelunasan_kas_feb_2026'
WHERE EXISTS (SELECT 1 FROM fix061_ok);

DROP TABLE fix061_ok;
