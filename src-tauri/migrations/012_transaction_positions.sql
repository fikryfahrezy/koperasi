-- Where a transaction goes in Buku Kas when its save order is not the sheet's order,
-- e.g. a row recorded again by a sync script, which is saved after every other row of
-- its day. The transaction is listed right after `after_transaction_id` (a transaction
-- of the same day); transactions without a row here keep their save order.
-- The anchor is named by id, not by save order, so the same row places it on every
-- computer, whatever order that database saved its rows in.
CREATE TABLE IF NOT EXISTS transaction_positions (
  company_id TEXT NOT NULL REFERENCES companies(id),
  transaction_id TEXT NOT NULL REFERENCES transactions(id),
  after_transaction_id TEXT NOT NULL REFERENCES transactions(id),
  PRIMARY KEY (company_id, transaction_id),
  CHECK (transaction_id <> after_transaction_id)
);
