-- Potongan 2026 dari skrip data 065 yang di sheet tanpa keterangan diberi nama "Potongan" saja
-- (bukan "Potongan di sheet (tanpa keterangan)"), dan potongan Cadangan Biaya RAT 1.270.000
-- diberi tanggal 19-01-2026 seperti barisnya di kotak NERACA PENYESUAIAN. Jumlah tidak berubah.
-- Hanya jalan untuk rincian dengan nama dan jumlah dari 065.

CREATE TEMP TABLE nama066 AS
SELECT id, item_key, name, amount, loan_date,
  CASE WHEN item_key = 'RAT_RESERVE' THEN '2026-01-19' ELSE loan_date END AS tanggal_baru
FROM balance_sheet_details
WHERE company_id = 'default' AND year = 2026
  AND name = 'Potongan di sheet (tanpa keterangan)'
  AND (item_key, amount) IN (
    VALUES ('EDUCATION_FUND', -433371), ('RAT_RESERVE', -1270000), ('RETAINED_EARNINGS', -500000)
  );

INSERT INTO audit_events (company_id, entity_type, entity_id, action, before_json, after_json, actor)
SELECT
  'default',
  'BALANCE_SHEET',
  '2026',
  'UPDATED',
  json_object('details', json_group_object(item_key, json_array(json_object('name', name, 'amount', amount, 'loanDate', loan_date)))),
  json_object('details', json_group_object(item_key, json_array(json_object('name', 'Potongan', 'amount', amount, 'loanDate', tanggal_baru)))),
  'Data script 066_nama_potongan_neraca_penyesuaian_2026'
FROM nama066
HAVING COUNT(*) > 0;

UPDATE balance_sheet_details
SET name = 'Potongan',
    loan_date = (SELECT tanggal_baru FROM nama066 n WHERE n.id = balance_sheet_details.id)
WHERE id IN (SELECT id FROM nama066);

DROP TABLE nama066;
