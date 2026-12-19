-- Titipan Pajak 2026 (683.223 = PPh 1% dari SHU, kotak NERACA PENYESUAIAN di sheet) sebelumnya
-- diketik sebagai rincian "+ Pos" Utang Lancar Lainnya. Sekarang Titipan Pajak punya pos Neraca
-- sendiri (TAX_PAYABLE) yang dibawa ke tahun berikutnya dan berkurang dengan kategori Kas
-- "Bayar Titipan Pajak", jadi angkanya dipindah ke pos itu dan rinciannya dihapus. Total Neraca
-- tidak berubah. Hanya jalan kalau rincian itu masih ada dengan jumlah yang sama dan pos
-- TAX_PAYABLE 2026 belum diisi, jadi database lain (instalasi baru, e2e) tidak berubah.

CREATE TEMP TABLE pindah064 AS
SELECT d.id, d.company_id, d.year, d.amount
FROM balance_sheet_details d
WHERE d.company_id = 'default'
  AND d.year = 2026
  AND d.item_key = 'EXTRA_CURRENT_LIABILITIES'
  AND d.name = 'Titipan Pajak'
  AND d.amount = 683223
  AND NOT EXISTS (
    SELECT 1 FROM balance_sheet_items i
    WHERE i.company_id = d.company_id AND i.year = d.year AND i.item_key = 'TAX_PAYABLE'
  )
LIMIT 1;

INSERT INTO audit_events (company_id, entity_type, entity_id, action, before_json, after_json, actor)
SELECT
  company_id,
  'BALANCE_SHEET',
  CAST(year AS TEXT),
  'UPDATED',
  json_object(
    'details', json_object('EXTRA_CURRENT_LIABILITIES', json_array(json_object('name', 'Titipan Pajak', 'amount', amount))),
    'items', json_object()
  ),
  json_object(
    'details', json_object('EXTRA_CURRENT_LIABILITIES', json_array()),
    'items', json_object('TAX_PAYABLE', amount)
  ),
  'Data script 064_titipan_pajak_2026'
FROM pindah064;

INSERT INTO balance_sheet_items (company_id, year, item_key, amount)
SELECT company_id, year, 'TAX_PAYABLE', amount FROM pindah064;

DELETE FROM balance_sheet_details WHERE id IN (SELECT id FROM pindah064);

DROP TABLE pindah064;
