-- Keterangan potongan dana kini boleh kosong. Tiga potongan 2026 yang di sheet NERACA PENYESUAIAN
-- tanpa keterangan (Dana Pendidikan 433.371, Cadangan Biaya RAT 1.270.000, Laba Ditahan 500.000)
-- dikosongkan lagi namanya, seperti di sheet; skrip 065 dan 066 sempat menamainya "Potongan".
-- Jumlah dan tanggal tidak berubah. Hanya jalan untuk rincian dengan nama dan jumlah itu.

CREATE TEMP TABLE nama067 AS
SELECT id, item_key, amount, loan_date
FROM balance_sheet_details
WHERE company_id = 'default' AND year = 2026
  AND name = 'Potongan'
  AND (item_key, amount) IN (
    VALUES ('EDUCATION_FUND', -433371), ('RAT_RESERVE', -1270000), ('RETAINED_EARNINGS', -500000)
  );

INSERT INTO audit_events (company_id, entity_type, entity_id, action, before_json, after_json, actor)
SELECT
  'default',
  'BALANCE_SHEET',
  '2026',
  'UPDATED',
  json_object('details', json_group_object(item_key, json_array(json_object('name', 'Potongan', 'amount', amount, 'loanDate', loan_date)))),
  json_object('details', json_group_object(item_key, json_array(json_object('name', '', 'amount', amount, 'loanDate', loan_date)))),
  'Data script 067_potongan_tanpa_nama_2026'
FROM nama067
HAVING COUNT(*) > 0;

UPDATE balance_sheet_details SET name = '' WHERE id IN (SELECT id FROM nama067);

DROP TABLE nama067;
