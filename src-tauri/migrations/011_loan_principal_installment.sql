-- Angsuran pokok per bulan typed for a loan, as the Pokok of "Kewajiban setor
-- tiap bulan" in PINJAMAN BULANAN: a loan that pays only interest each month
-- (0), or whose installment is not plafond / tenor rounded up to thousands.
-- Empty (NULL) keeps that rule.
ALTER TABLE loans ADD COLUMN principal_installment INTEGER
  CHECK (principal_installment IS NULL OR principal_installment >= 0);
