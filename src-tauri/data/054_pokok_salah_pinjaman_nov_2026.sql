-- Setoran angsuran 1 November 2026 (transaksi TRX-1794275021399-11) mencatat pokok 150.000
-- ke pinjaman default-L070, padahal di DATA PINJAMAN TAHUN 2026 (file 28-11-2026, sheet
-- PINJAMAN BULANAN) setoran itu seluruhnya untuk pinjaman default-L069: pokok 450.000 dan
-- bunga 90.000, saldo November 4.050.000, sedangkan saldo default-L070 tetap 10.300.000.
-- Komponen pokok 150.000 itu dipindah ke default-L069. Jumlah, jenis, dan kas tidak berubah;
-- perubahannya dicatat di audit_events. Hanya jalan bila komponen itu masih berlaku dengan
-- pinjaman, jenis, dan jumlah lama, jadi database lain tidak berubah.

CREATE TEMP TABLE ubah054 AS
SELECT c.id, c.transaction_id
FROM transaction_components c
JOIN effective_transactions t ON t.company_id = c.company_id AND t.id = c.transaction_id
WHERE c.company_id = 'default'
  AND c.transaction_id = 'TRX-1794275021399-11'
  AND t.business_date = '2026-11-01'
  AND c.component_type = 'LOAN_PRINCIPAL'
  AND c.amount = 150000
  AND c.loan_id = 'default-L070'
  AND EXISTS (
    SELECT 1 FROM transaction_components o
    WHERE o.company_id = c.company_id AND o.transaction_id = c.transaction_id
      AND o.loan_id = 'default-L069' AND o.component_type = 'LOAN_INTEREST'
  );

INSERT INTO audit_events (company_id, entity_type, entity_id, action, before_json, after_json, actor)
SELECT
  'default',
  'TRANSACTION',
  transaction_id,
  'UPDATED',
  json_object('component_id', id, 'loan_id', 'default-L070'),
  json_object('component_id', id, 'loan_id', 'default-L069'),
  'Data script 054_pokok_salah_pinjaman_nov_2026'
FROM ubah054;

DROP TRIGGER components_append_only_update;

UPDATE transaction_components
SET loan_id = 'default-L069'
WHERE id IN (SELECT id FROM ubah054);

CREATE TRIGGER components_append_only_update
BEFORE UPDATE ON transaction_components
BEGIN
  SELECT RAISE(ABORT, 'Komponen transaksi tidak dapat diubah.');
END;

DROP TABLE ubah054;
