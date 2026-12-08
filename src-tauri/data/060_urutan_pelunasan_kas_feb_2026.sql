-- Buku Kas 2-2-2026: "Pelunasan Pinjaman Lama" 4.000.000 dicatat ulang oleh
-- 016_sync_sheet_2026_10 (default-SYNC016-KAS-117), sehingga tampil paling bawah di hari
-- itu. Di sheet, baris ini tepat setelah "Provisi 1 %" 10.000 (default-MIG-KAS-116),
-- sebelum TAMBAHAN KAS. Script ini hanya mengatur urutan tampilnya; nominal, tanggal, dan
-- saldo akhir hari tidak berubah.
-- Patokannya id transaksi, jadi hasilnya sama di komputer mana pun. Hanya jalan kalau
-- kedua baris masih berlaku di tanggal yang sama dan urutannya belum diatur. Database lain
-- (instalasi baru, e2e) tidak punya baris ini, jadi tidak ada yang diubah.

INSERT INTO transaction_positions (company_id, transaction_id, after_transaction_id)
SELECT 'default', t.id, a.id
FROM effective_transactions t
JOIN effective_transactions a
  ON a.company_id = t.company_id AND a.id = 'default-MIG-KAS-116'
  AND a.business_date = t.business_date AND a.amount = 10000
WHERE t.company_id = 'default'
  AND t.id = 'default-SYNC016-KAS-117'
  AND t.business_date = '2026-02-02'
  AND t.amount = 4000000
  AND NOT EXISTS (SELECT 1 FROM transaction_positions p
                  WHERE p.company_id = t.company_id AND p.transaction_id = t.id);

INSERT INTO audit_events (company_id, entity_type, entity_id, action, after_json, actor)
SELECT 'default', 'TRANSACTION', 'default-SYNC016-KAS-117', 'POSITIONED',
  json_object('afterTransactionId', 'default-MIG-KAS-116',
    'reason', 'Urutan Buku Kas 2-2-2026 mengikuti sheet: setelah Provisi 10.000'),
  'Data script 060_urutan_pelunasan_kas_feb_2026'
WHERE EXISTS (SELECT 1 FROM transaction_positions
              WHERE company_id = 'default' AND transaction_id = 'default-SYNC016-KAS-117')
  AND NOT EXISTS (SELECT 1 FROM audit_events
                  WHERE entity_id = 'default-SYNC016-KAS-117' AND action = 'POSITIONED');
