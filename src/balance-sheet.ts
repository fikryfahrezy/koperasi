// Neraca as in NERACA of BUKU KAS HARIAN: the ledger lines come from the
// monthly ledger and the cash book, the rest are typed per book year
// (`balance_sheet_items`). See notes/rules-and-formulas.md (Neraca).
import {
  type BalanceSheetDetail,
  balanceSheetCategories,
  CashCategory,
  cashCategories,
  type CashBook,
  type CashBookRow,
  formatPeriod,
  type Loan,
  LoanGroup,
  type MonthlyLedger,
  SavingsBookCategory,
  savingsBookCategories,
  TransactionStatus,
} from "./store/koperasi";

/** Parts of the Neraca, as headed in the RAT report. */
export const BalanceSheetGroup = {
  CurrentAssets: "Aktiva Lancar",
  FixedAssets: "Aktiva Tetap",
  CurrentLiabilities: "Kewajiban Jangka Pendek",
  LongTermLiabilities: "Kewajiban Jangka Panjang",
  Equity: "Modal Sendiri",
} as const;

export type BalanceSheetGroup =
  (typeof BalanceSheetGroup)[keyof typeof BalanceSheetGroup];

/** Keys of the Neraca lines typed per book year (`balance_sheet_items`; the
 * same list as `BALANCE_SHEET_ITEMS` in the backend, except the typed LABA
 * RUGI keys, which only data scripts write). */
export const BalanceSheetItem = {
  BankBalance: "BANK_BALANCE",
  CashAdjustment: "CASH_ADJUSTMENT",
  OtherLoans: "OTHER_LOANS",
  UnclaimedReceivables: "UNCLAIMED_RECEIVABLES",
  AccruedExpenses: "ACCRUED_EXPENSES",
  FixedAssets: "FIXED_ASSETS",
  DebtPpbri: "DEBT_PPBRI",
  NonMemberSavings: "NON_MEMBER_SAVINGS",
  CapitalReserve: "CAPITAL_RESERVE",
  EducationFund: "EDUCATION_FUND",
  SocialFund: "SOCIAL_FUND",
  PmdkFund: "PMDK_FUND",
  /** PPh of the SHU, held until it is paid (box PPh of NERACA PENYESUAIAN). */
  TaxPayable: "TAX_PAYABLE",
  RatReserve: "RAT_RESERVE",
  LoanWriteOffReserve: "LOAN_WRITE_OFF_RESERVE",
  RetainedEarnings: "RETAINED_EARNINGS",
  /** Laba of a book year whose transactions are not all in the app (2025:
   * pinjaman migrated as one lump in December), typed from the sheet. */
  NetIncome: "NET_INCOME",
  /** LABA RUGI of such a year, typed from the sheet: Pendapatan Bunga and
   * Provisi, and each Biaya as `EXPENSE_<Buku Kas category>`
   * (`typedExpenseKey`). Used only where the year has none counted. */
  IncomeInterest: "INCOME_INTEREST",
  IncomeProvision: "INCOME_PROVISION",
  /** Added to the derived Piutang and Simpanan Manasuka lines, for a book
   * year whose transactions are not in the app (2025): its Neraca as in the
   * sheet. */
  MemberLoansAdjustment: "MEMBER_LOANS_ADJUSTMENT",
  NonMemberLoansAdjustment: "NON_MEMBER_LOANS_ADJUSTMENT",
  VoluntarySavingsAdjustment: "VOLUNTARY_SAVINGS_ADJUSTMENT",
  // Pos added by hand to a group, beside its fixed lines (a list each).
  ExtraCurrentAssets: "EXTRA_CURRENT_ASSETS",
  ExtraCurrentLiabilities: "EXTRA_CURRENT_LIABILITIES",
  ExtraLongTermLiabilities: "EXTRA_LONG_TERM_LIABILITIES",
  ExtraEquity: "EXTRA_EQUITY",
} as const;

export type BalanceSheetItem =
  (typeof BalanceSheetItem)[keyof typeof BalanceSheetItem];

/** The typed Biaya of a book year whose transactions are not in the app. */
export const typedExpenseKey = (category: CashCategory | SavingsBookCategory) =>
  `EXPENSE_${category}`;

/** Key of the bank adjustment typed for the end of `period` ("YYYY-MM"):
 * `BANK_BALANCE` at 31 Desember and `BANK_BALANCE_MM` at the end of the other
 * months. It is added to the Kas Buku Tabungan of that month, as Penyesuaian
 * kas is added to the Buku Kas saldo. */
export const bankBalanceKey = (period: string) => {
  const month = period.slice(5, 7);

  return (
    month === "12"
      ? BalanceSheetItem.BankBalance
      : `${BalanceSheetItem.BankBalance}_${month}`
  ) as BalanceSheetItem;
};

export const balanceSheetItems = [
  {
    key: BalanceSheetItem.BankBalance,
    label: "Penyesuaian bank",
    hint: "Ditambahkan ke Kas Buku Tabungan akhir bulan",
  },
  {
    key: BalanceSheetItem.CashAdjustment,
    label: "Penyesuaian kas",
    hint: "Ditambahkan ke saldo Buku Kas",
  },
  {
    key: BalanceSheetItem.OtherLoans,
    label: "Piutang Lainnya",
    // A list (Bon Sementara: a bon per row); the line is its total.
    detailed: {
      dateLabel: "Tanggal pinjam",
      addLabel: "Tambah bon",
    },
  },
  {
    key: BalanceSheetItem.UnclaimedReceivables,
    label: "Piutang Tidak Bertuan",
  },
  {
    key: BalanceSheetItem.AccruedExpenses,
    label: "Beban yang harus dibayar",
  },
  {
    key: BalanceSheetItem.FixedAssets,
    label: "Aktiva Tetap",
    // A list of pos per book year (Perlengkapan Kantor, Peralatan Kantor,
    // Akum. Penyusutan as a Pengurang, …); each is a Neraca line.
    detailed: {
      dateLabel: "Tanggal perolehan",
      addLabel: "Tambah pos",
    },
  },
  {
    key: BalanceSheetItem.DebtPpbri,
    label: "Hutang ke KOWABRI / PP",
    hint: "Saldo 1 Januari dari Neraca 31 Desember tahun lalu. Isian = hutang baru di luar Buku Kas. Bertambah dengan kategori Kas Pinjaman Modal KOWABRI / PP, berkurang dengan Cicil Hutang",
  },
  {
    key: BalanceSheetItem.NonMemberSavings,
    label: "Simpanan Non Anggota",
    hint: "Manasuka penabung non anggota (bagian bawah halaman Simpanan), dihitung otomatis",
  },
  {
    key: BalanceSheetItem.CapitalReserve,
    label: "Cadangan Modal",
    hint: "Saldo 1 Januari dari Neraca 31 Desember tahun lalu. Isian = tambahan saat RAT (bagian SHU)",
  },
  {
    key: BalanceSheetItem.EducationFund,
    label: "Dana Pendidikan",
    hint: "Saldo 1 Januari dari Neraca 31 Desember tahun lalu. Isian = tambahan saat RAT (bagian SHU). Berkurang dengan kategori Kas Pakai Dana Pendidikan",
  },
  {
    key: BalanceSheetItem.SocialFund,
    label: "Dana Sosial",
    hint: "Saldo 1 Januari dari Neraca 31 Desember tahun lalu. Isian = tambahan saat RAT (bagian SHU). Berkurang dengan kategori Kas Dansos",
  },
  {
    key: BalanceSheetItem.PmdkFund,
    label: "Dana PMDK (Pembangunan Daerah Kerja)",
    hint: "Saldo 1 Januari dari Neraca 31 Desember tahun lalu. Isian = tambahan saat RAT (bagian SHU). Berkurang dengan kategori Kas Pakai Dana PMDK dan Dekopinda",
  },
  {
    key: BalanceSheetItem.TaxPayable,
    label: "Titipan Pajak",
    hint: "Saldo 1 Januari dari Neraca 31 Desember tahun lalu. Isian = PPh dari SHU tahun ini (kotak Titipan Pajak di NERACA PENYESUAIAN). Berkurang dengan kategori Kas Bayar Titipan Pajak",
  },
  {
    key: BalanceSheetItem.RatReserve,
    label: "Cadangan RAT",
    hint: "Saldo 1 Januari dari Neraca 31 Desember tahun lalu. Isian = tambahan saat RAT (bagian SHU). Berkurang dengan kategori Kas Pakai Cadangan RAT",
  },
  {
    key: BalanceSheetItem.LoanWriteOffReserve,
    label: "Cadangan Penghapusan",
    hint: "Saldo 1 Januari dari Neraca 31 Desember tahun lalu. Isian = tambahan saat RAT (bagian SHU)",
  },
  {
    key: BalanceSheetItem.RetainedEarnings,
    label: "Laba ditahan tahun lalu",
    hint: "Saldo 1 Januari dari Neraca 31 Desember tahun lalu. Isian = tambahan saat RAT (laba tahun lalu yang ditahan). Berkurang dengan kategori Kas Pakai Laba Ditahan",
  },
  ...(
    [
      [BalanceSheetItem.MemberLoansAdjustment, "Penyesuaian Piutang Anggota"],
      [
        BalanceSheetItem.NonMemberLoansAdjustment,
        "Penyesuaian Piutang Non Anggota",
      ],
      [
        BalanceSheetItem.VoluntarySavingsAdjustment,
        "Penyesuaian Simpanan Manasuka",
      ],
    ] as const
  ).map(([key, label]) => ({
    key,
    label,
    hint: "Ditambahkan ke angka dari pinjaman/simpanan; hanya untuk tahun yang transaksinya tidak ada di aplikasi (2025)",
  })),
  {
    key: BalanceSheetItem.NetIncome,
    label: "Laba tahun (isian)",
    hint: "Hanya untuk tahun yang transaksinya tidak lengkap di aplikasi (2025). Kosong: Bunga + Provisi − Biaya",
  },
  ...(
    [
      [BalanceSheetItem.ExtraCurrentAssets, "Aktiva Lancar lainnya"],
      [
        BalanceSheetItem.ExtraCurrentLiabilities,
        "Kewajiban Jangka Pendek lainnya",
      ],
      [
        BalanceSheetItem.ExtraLongTermLiabilities,
        "Kewajiban Jangka Panjang lainnya",
      ],
      [BalanceSheetItem.ExtraEquity, "Modal Sendiri lainnya"],
    ] as const
  ).map(([key, label]) => ({
    key,
    label,
    detailed: { dateLabel: "Tanggal", addLabel: "Tambah pos" },
  })),
] as const;

/** The list of pos of each Neraca group: added, renamed and removed in the
 * Neraca itself (the empty row of the group fills it). */
export const groupListKey: Record<BalanceSheetGroup, BalanceSheetItem> = {
  [BalanceSheetGroup.CurrentAssets]: BalanceSheetItem.ExtraCurrentAssets,
  [BalanceSheetGroup.FixedAssets]: BalanceSheetItem.FixedAssets,
  [BalanceSheetGroup.CurrentLiabilities]:
    BalanceSheetItem.ExtraCurrentLiabilities,
  [BalanceSheetGroup.LongTermLiabilities]:
    BalanceSheetItem.ExtraLongTermLiabilities,
  [BalanceSheetGroup.Equity]: BalanceSheetItem.ExtraEquity,
};

export type BalanceSheetItemKey = (typeof balanceSheetItems)[number]["key"];

/** Biaya columns of Buku Kas (L–W), subtracted from income for Laba Bersih.
 * Dansos and Dekopinda are not: as in Neraca Penyesuaian, they are paid from
 * Dana Sosial and Dana PMDK (see `fundUses`). */
export const expenseCategories = cashCategories.filter(
  (category) =>
    ![
      CashCategory.CashTopUp,
      CashCategory.CashTopUpFromSavingsBook,
      CashCategory.TransferToSavingsBook,
      CashCategory.SocialFund,
      CashCategory.Dekopinda,
    ].includes(category.value as never),
);

/** Categories of Pendapatan lainnya in Laba Rugi; a new kind of other
 * income is added here. */
export const otherIncomeCategories: readonly (
  | CashCategory
  | SavingsBookCategory
)[] = [SavingsBookCategory.Interest];

/** What the bank deducts from Kas Buku Tabungan (pajak bunga tabungan and
 * biaya admin tabungan): Biaya Lainnya of Laba Rugi. Bunga tabungan is
 * Pendapatan lainnya. */
export const savingsBookExpenseCategories = savingsBookCategories.filter(
  (category) => category.value !== SavingsBookCategory.Interest,
);

/** Neraca lines carried from the Neraca of last year: their 1 January
 * balance is every earlier book year's typed amount and Buku Kas movement
 * (`prior`), and the typed amount of the year is what the RAT adds (bagian
 * SHU). The first book year's typed amount is its whole balance. */
export const carriedItems: readonly BalanceSheetItem[] = [
  BalanceSheetItem.DebtPpbri,
  BalanceSheetItem.CapitalReserve,
  BalanceSheetItem.EducationFund,
  BalanceSheetItem.SocialFund,
  BalanceSheetItem.PmdkFund,
  BalanceSheetItem.TaxPayable,
  BalanceSheetItem.RatReserve,
  BalanceSheetItem.LoanWriteOffReserve,
  BalanceSheetItem.RetainedEarnings,
];

/** The boxes of NERACA PENYESUAIAN of BUKU KAS HARIAN, in its order: the
 * carried lines, each its 1 January saldo, what the RAT adds, and each Buku
 * Kas row that spends it. Hutang ke KOWABRI / PP is not one: the sheet
 * keeps it on its own tab, HUTANG KOPERASI. */
const adjustmentOrder: readonly BalanceSheetItem[] = [
  BalanceSheetItem.CapitalReserve,
  BalanceSheetItem.EducationFund,
  BalanceSheetItem.SocialFund,
  BalanceSheetItem.PmdkFund,
  BalanceSheetItem.LoanWriteOffReserve,
  BalanceSheetItem.RatReserve,
  BalanceSheetItem.RetainedEarnings,
  BalanceSheetItem.TaxPayable,
];

/** The box titles of NERACA PENYESUAIAN in BUKU KAS HARIAN. */
const adjustmentTitles: Partial<Record<BalanceSheetItem, string>> = {
  [BalanceSheetItem.CapitalReserve]: "Cadangan Modal",
  [BalanceSheetItem.EducationFund]: "Dana Pendidikan",
  [BalanceSheetItem.SocialFund]: "Dana Sosial",
  [BalanceSheetItem.PmdkFund]: "Dana PMDK",
  [BalanceSheetItem.LoanWriteOffReserve]: "Cadangan PH",
  [BalanceSheetItem.RatReserve]: "Cadangan Biaya RAT",
  [BalanceSheetItem.RetainedEarnings]: "Laba Ditahan",
  [BalanceSheetItem.TaxPayable]: "PPh",
};

/** Tab Neraca Penyesuaian: the lines of `adjustmentOrder` of a Neraca of
 * book year `year`, with their parts (as in tab Rincian), worded as the
 * sheet: its box titles, the saldo as "s.d. <last year>" and what the RAT
 * adds as "Tahun <last year>" (the SHU it comes from). */
export function adjustmentLines(
  sheet: { liabilities: readonly { lines: readonly BalanceSheetLine[] }[] },
  year: number,
): BalanceSheetLine[] {
  const lines = sheet.liabilities.flatMap((section) => section.lines);
  const partLabels: Record<string, string> = {
    "Saldo 1 Januari": `s.d. ${year - 1}`,
    "Tambahan saat RAT": `Tahun ${year - 1}`,
    "PPh dari SHU": `Tahun ${year - 1}`,
  };

  return adjustmentOrder.flatMap((key) =>
    lines
      .filter((line) => line.id === key)
      .map((line) => ({
        ...line,
        label: adjustmentTitles[key] ?? line.label,
        parts: line.parts?.map((part) =>
          part.date || !partLabels[part.label]
            ? part
            : { ...part, label: partLabels[part.label] },
        ),
      })),
  );
}

/** Bagan Laba / Rugi (SHU) atop NERACA PENYESUAIAN: the SHU of last year
 * (Laba Tahun on its Neraca) on the right, and how the RAT splits it on the
 * left, by the sheet's formulas: Laba ditahan 10% of the SHU, PPh 1% of the
 * rest, then the funds' shares of what is left. Amounts are left unrounded,
 * as in the sheet, so both sides add up to the SHU. */
export function shuDistribution(shu: number, year: number): BalanceSheetLine {
  const retained = shu * 0.1;
  const tax = (shu - retained) * 0.01;
  const rest = shu - retained - tax;
  const shares: [string, number][] = [
    ["Dana Anggota (SHU) 60%", 0.6],
    ["Cadangan Modal 10%", 0.1],
    ["Dana Pengurus 10%", 0.1],
    ["Dana Pengawas 5%", 0.05],
    ["Dana Pendidikan 5%", 0.05],
    ["Dana Sosial 5%", 0.05],
    ["Dana PMDK 5%", 0.05],
  ];

  return {
    id: "shu",
    label: "Laba / Rugi ( SHU )",
    amount: 0,
    parts: [
      { label: "Laba ditahan 10%", amount: -retained },
      { label: "PPh 1%", amount: -tax },
      ...shares.map(([label, share]) => ({ label, amount: -rest * share })),
      { label: `31 Des ${year - 1}`, amount: shu },
    ],
  };
}

/** Earlier book years added up (`get_balance_sheet`): typed amounts by key
 * and Buku Kas components by type. */
export type BalanceSheetPrior = {
  items: Record<string, number>;
  categories: Record<string, number>;
};

/** Neraca lines typed as their balance on 1 January (`balance_sheet_items`)
 * that the Buku Kas categories move during the year: the typed balance plus
 * `adds` less `uses` (Neraca Penyesuaian: saldo, then each pemakaian). */
export const fundUses: Partial<
  Record<BalanceSheetItem, { adds?: CashCategory[]; uses: CashCategory[] }>
> = {
  [BalanceSheetItem.DebtPpbri]: {
    adds: [CashCategory.DebtReceived],
    uses: [CashCategory.DebtRepayment],
  },
  [BalanceSheetItem.EducationFund]: { uses: [CashCategory.EducationFundUse] },
  [BalanceSheetItem.SocialFund]: { uses: [CashCategory.SocialFund] },
  [BalanceSheetItem.PmdkFund]: {
    uses: [CashCategory.PmdkFundUse, CashCategory.Dekopinda],
  },
  [BalanceSheetItem.RatReserve]: { uses: [CashCategory.RatReserveUse] },
  [BalanceSheetItem.RetainedEarnings]: {
    uses: [CashCategory.RetainedEarningsUse],
  },
  [BalanceSheetItem.TaxPayable]: { uses: [CashCategory.TaxPayment] },
};

export const LineEditKind = {
  /** A typed line of the book year (`balance_sheet_items`). */
  Item: "item",
  /** One pos of a list (`balance_sheet_details`), by its name. */
  Detail: "detail",
} as const;

/** How a Neraca cell is edited in place: a typed line of the book year, or
 * one pos of a list (Aktiva Tetap) by its name. */
export type LineEdit =
  /** Saves the typed amount less `offset` (Kas: Penyesuaian kas = the Kas
   * typed − the Buku Kas saldo). */
  | { kind: typeof LineEditKind.Item; key: BalanceSheetItem; offset?: number }
  | { kind: typeof LineEditKind.Detail; key: BalanceSheetItem; name: string };

/** One amount that makes up a Neraca line (tab Rincian): a saldo, a typed
 * amount, or a Buku Kas row. The parts of a line add up to its amount. */
export type LinePart = {
  label: string;
  amount: number;
  /** "YYYY-MM-DD" for a Buku Kas row or a dated pos. */
  date?: string;
  /** The Buku Kas category of the row. */
  category?: string;
  /** A potongan of a fund: its place in the fund's list, to edit it. */
  deduction?: number;
};

export type BalanceSheetLine = {
  /** Matches the line across columns (labels can carry the year). */
  id: string;
  label: string;
  amount: number;
  parts?: LinePart[];
  /** Derived where the sheet types it (Bank without a typed balance). */
  estimated?: boolean;
  /** Set where the amount is typed, not derived. */
  edit?: LineEdit;
};

export type BalanceSheetSection = {
  title: string;
  /** Its list of pos added by hand. */
  listKey: BalanceSheetItem;
  lines: BalanceSheetLine[];
  /** The lines that close the group, after its pos (Modal Sendiri: the Laba
   * lines): a new pos goes above them. */
  lastLineCount: number;
  totalLabel: string;
  total: number;
};

const sum = (values: number[]) =>
  values.reduce((total, value) => total + value, 0);

/** Kas (Buku Kas saldo) and Bank (Kas Buku Tabungan) at the end of `period`,
 * before the typed adjustments, and the Buku Kas rows counted. */
export function cashAndBankAt(period: string, cashBook: CashBook | undefined) {
  // Rows are in date order.
  const cashRows = (cashBook?.rows ?? []).filter(
    (row) => row.businessDate.slice(0, 7) <= period,
  );

  const lastCashRow = cashRows[cashRows.length - 1];
  const cash = lastCashRow?.balance ?? cashBook?.openingBalance ?? 0;

  // Deleted rows and their reversals are left out, as on Buku Kas.
  const postedRows = cashRows.filter(
    (row) => row.status !== TransactionStatus.Reversed && !row.isReversal,
  );

  const bankOpening = cashBook?.savingsBookOpeningBalance ?? 0;
  const bankIn = sum(postedRows.map((row) => row.savingsBookIn));
  const bankOut = sum(postedRows.map((row) => row.savingsBookOut));
  const bank = bankOpening + bankIn - bankOut;

  return { cash, bank, bankOpening, bankIn, bankOut, postedRows };
}

/** Neraca at the end of `period` ("YYYY-MM"). `items` are the typed lines of
 * that book year. Bank is Kas Buku Tabungan, which misses money moved only at
 * the bank, plus the adjustment typed for the month end. */
export function balanceSheetAt(
  period: string,
  ledger: MonthlyLedger,
  cashBook: CashBook | undefined,
  loans: Loan[],
  items: Record<string, number>,
  details: Record<string, BalanceSheetDetail[]> = {},
  prior: BalanceSheetPrior = { items: {}, categories: {} },
) {
  const item = (key: BalanceSheetItemKey) => items[key] ?? 0;

  // One line per pos of a group's list (Aktiva Tetap is only its list).
  const listLines = (group: BalanceSheetGroup): BalanceSheetLine[] => {
    const key = groupListKey[group];

    return (details[key] ?? []).map((detail) => ({
      id: `${key}:${detail.name}`,
      label: detail.name,
      amount: detail.amount,
      parts: [
        {
          label: detail.note || detail.name,
          amount: detail.amount,
          date: detail.loanDate ?? undefined,
        },
      ],
      edit: { kind: LineEditKind.Detail, key, name: detail.name },
    }));
  };

  const year = Number(period.slice(0, 4));
  const groupOf = new Map(loans.map((loan) => [loan.id, loan.loanGroup]));
  const loanRows = ledger.loans.filter((row) => row.period === period);
  const monthRows = ledger.savings.filter((row) => row.period === period);
  // Simpanan Pokok, Wajib, Manasuka are the members'; penabung Non Anggota
  // are Simpanan Non Anggota.
  const savingsRows = monthRows.filter((row) => !row.nonMember);
  const nonMemberSavings = sum(
    monthRows.filter((row) => row.nonMember).map((row) => row.voluntaryClosing),
  );

  const loanBalance = (group: LoanGroup) =>
    sum(
      loanRows
        .filter((row) => groupOf.get(row.loanId) === group)
        .map((row) => row.closingBalance),
    );

  const openLoans = (group: LoanGroup) =>
    loanRows.filter(
      (row) => groupOf.get(row.loanId) === group && row.closingBalance !== 0,
    ).length;

  // A derived line plus its typed adjustment (only typed for 2025), which is
  // edited in place like Kas once it is set.
  const adjusted = (
    id: string,
    label: string,
    amount: number,
    key: BalanceSheetItem,
    amountLabel: string,
  ): BalanceSheetLine => ({
    id,
    label,
    amount: amount + item(key),
    parts: [
      { label: amountLabel, amount },
      ...(item(key)
        ? [
            {
              label: balanceSheetItems.find((entry) => entry.key === key)!
                .label,
              amount: item(key),
            },
          ]
        : []),
    ],
    edit: items[key]
      ? { kind: LineEditKind.Item, key, offset: amount }
      : undefined,
  });

  // Catatan of the RAT Neraca: Piutang Non Anggota per Rekomendasi.
  const recommenderOf = new Map(
    loans.map((loan) => [loan.id, loan.recommender.trim()]),
  );

  const nonMemberByRecommender = [
    ...loanRows
      .filter((row) => groupOf.get(row.loanId) === LoanGroup.NonMember)
      .reduce((totals, row) => {
        const name = recommenderOf.get(row.loanId) ?? "";
        return totals.set(name, (totals.get(name) ?? 0) + row.closingBalance);
      }, new Map<string, number>()),
  ]
    .map(([recommender, amount]) => ({ recommender, amount }))
    .filter((entry) => entry.amount !== 0)
    // Named recommenders first, as in the sheet; the unnamed rest last.
    .sort(
      (a, b) =>
        Number(!a.recommender) - Number(!b.recommender) ||
        a.recommender.localeCompare(b.recommender),
    );

  const { cash, bank, bankOpening, bankIn, bankOut, postedRows } =
    cashAndBankAt(period, cashBook);

  const categoryLabel = new Map(
    [
      ...cashCategories,
      ...balanceSheetCategories,
      ...savingsBookCategories,
    ].map((option) => [option.value as string, option.label]),
  );

  // Each Buku Kas row of the categories, from January to `period`; `sign`
  // −1 for those that lower the line.
  const categoryParts = (
    categories: readonly (CashCategory | SavingsBookCategory)[],
    sign: 1 | -1,
  ): LinePart[] =>
    postedRows.flatMap((row) =>
      row.components
        .filter((part) =>
          categories.includes(
            part.componentType as CashCategory | SavingsBookCategory,
          ),
        )
        .map((part) => ({
          label: row.description || "Tanpa uraian",
          amount: sign * part.amount,
          date: row.businessDate,
          category: categoryLabel.get(part.componentType),
        })),
    );

  // The bank adjustment typed for the end of this month: the saldo typed less
  // Kas Buku Tabungan, so the saldo still moves with later Buku Kas rows.
  const bankKey = bankBalanceKey(period);
  const bankAdjustment = items[bankKey] ?? 0;

  // Laba Bersih: Bunga + Provisi + Pendapatan lainnya from January, less the
  // Buku Kas expenses.
  const monthsSoFar = ledger.loans.filter((row) => row.period <= period);
  const countedInterest = sum(monthsSoFar.map((row) => row.interestPaid));
  const countedProvision = sum(monthsSoFar.map((row) => row.provision));

  // Pendapatan lainnya: each row of `otherIncomeCategories`.
  const otherIncomeParts = categoryParts(otherIncomeCategories, 1);
  const countedOtherIncome = sum(otherIncomeParts.map((part) => part.amount));

  // The Buku Kas expense columns, then what the bank deducts from Kas Buku
  // Tabungan (pajak bunga and admin), which Laba Rugi shows in Biaya Lainnya.
  const countedExpenses = [
    ...expenseCategories,
    ...savingsBookExpenseCategories,
  ].map((category) => {
    const parts = categoryParts([category.value], 1);

    return {
      category: category.value as CashCategory | SavingsBookCategory,
      label: category.label,
      amount: sum(parts.map((part) => part.amount)),
      /** Each Buku Kas row of the category (tab Rincian of Laba Rugi). */
      parts,
    };
  });

  // Bunga or Provisi of each month from January (tab Rincian of Laba Rugi).
  const monthParts = (pick: (row: (typeof monthsSoFar)[number]) => number) =>
    [...new Set(monthsSoFar.map((row) => row.period))]
      .sort()
      .map((month) => ({
        label: formatPeriod(month),
        amount: sum(
          monthsSoFar.filter((row) => row.period === month).map(pick),
        ),
      }))
      .filter((part) => part.amount !== 0);

  // A year without its income in the app (2025) takes the LABA RUGI typed
  // from the sheet, where there is one.
  const typedIncome =
    countedInterest === 0 &&
    countedProvision === 0 &&
    countedOtherIncome === 0 &&
    countedExpenses.every((expense) => expense.amount === 0) &&
    Object.keys(items).some(
      (key) => key.startsWith("INCOME_") || key.startsWith("EXPENSE_"),
    );

  const interest = typedIncome
    ? (items[BalanceSheetItem.IncomeInterest] ?? 0)
    : countedInterest;
  const provision = typedIncome
    ? (items[BalanceSheetItem.IncomeProvision] ?? 0)
    : countedProvision;
  const otherIncome = typedIncome ? 0 : countedOtherIncome;
  const expenses = typedIncome
    ? countedExpenses.map((expense) => {
        const amount = items[typedExpenseKey(expense.category)] ?? 0;
        return { ...expense, amount, parts: [{ label: "Dari sheet", amount }] };
      })
    : countedExpenses;

  const expenseTotal = sum(expenses.map((expense) => expense.amount));

  // Buku Kas total of categories from January to `period`.
  const categoryTotal = (categories: readonly CashCategory[]) =>
    sum(
      postedRows.flatMap((row) =>
        row.components
          .filter((part) =>
            categories.includes(part.componentType as CashCategory),
          )
          .map((part) => part.amount),
      ),
    );

  const cashBondLent = categoryTotal([CashCategory.CashBond]);
  const cashBondRepaid = categoryTotal([CashCategory.CashBondRepayment]);
  const netIncome = interest + provision + otherIncome - expenseTotal;
  // 0 means not typed.
  const typedNetIncome = items[BalanceSheetItem.NetIncome] || undefined;

  // The group's added pos go last, or before `lastLines` (Modal Sendiri:
  // before the Laba lines).
  const section = (
    title: BalanceSheetGroup,
    totalLabel: string,
    fixedLines: BalanceSheetLine[],
    lastLines: BalanceSheetLine[] = [],
  ): BalanceSheetSection => {
    const lines = [...fixedLines, ...listLines(title), ...lastLines];

    return {
      title,
      listKey: groupListKey[title],
      lines,
      lastLineCount: lastLines.length,
      totalLabel,
      total: sum(lines.map((line) => line.amount)),
    };
  };

  // A typed line; one in `carriedItems` starts from the Neraca of last year,
  // one in `fundUses` moves with the Buku Kas categories, and typing it saves
  // the amount that gives it.
  const typed = (
    key: BalanceSheetItem,
    label?: string,
    editable = true,
  ): BalanceSheetLine => {
    const rule = fundUses[key];
    const priorTotal = (categories: readonly CashCategory[]) =>
      sum(categories.map((category) => prior.categories[category] ?? 0));
    const opening = carriedItems.includes(key)
      ? (prior.items[key] ?? 0) +
        (rule ? priorTotal(rule.adds ?? []) - priorTotal(rule.uses) : 0)
      : 0;
    const carried = carriedItems.includes(key);
    // Potongan typed under a fund (tab Neraca Penyesuaian), each a part of
    // its own as in the sheet; they carry to the next year like the line.
    const deductions = carried ? (details[key] ?? []) : [];
    const movement =
      opening +
      sum(deductions.map((deduction) => deduction.amount)) +
      (rule ? categoryTotal(rule.adds ?? []) - categoryTotal(rule.uses) : 0);

    // The first book year has no Neraca before it: its typed amount is the
    // 1 January balance itself.
    const firstYear =
      !Object.keys(prior.items).length && !Object.keys(prior.categories).length;
    const parts: LinePart[] = [
      ...(carried && !firstYear
        ? [{ label: "Saldo 1 Januari", amount: opening }]
        : []),
      ...(item(key) || !carried || firstYear
        ? [
            {
              label: !carried
                ? "Diisi manual"
                : firstYear
                  ? "Saldo 1 Januari"
                  : key === BalanceSheetItem.TaxPayable
                    ? "PPh dari SHU"
                    : "Tambahan saat RAT",
              amount: item(key),
            },
          ]
        : []),
      ...(rule
        ? [
            ...categoryParts(rule.adds ?? [], 1),
            ...categoryParts(rule.uses, -1),
          ]
        : []),
      // Last, as the sheet writes a potongan under the box's rows.
      ...deductions.map((deduction, index) => ({
        label: deduction.name,
        amount: deduction.amount,
        date: deduction.loanDate ?? undefined,
        deduction: index,
      })),
    ];

    return {
      id: key,
      label:
        label ?? balanceSheetItems.find((entry) => entry.key === key)!.label,
      amount: item(key) + movement,
      parts,
      edit: editable
        ? movement
          ? { kind: LineEditKind.Item, key, offset: movement }
          : { kind: LineEditKind.Item, key }
        : undefined,
    };
  };

  // Labels and order as in the Neraca of the RAT report.
  const assets = [
    section(BalanceSheetGroup.CurrentAssets, "Jumlah Aktiva Lancar", [
      {
        id: "cash",
        label: "Kas",
        amount: cash + item(BalanceSheetItem.CashAdjustment),
        parts: [
          { label: "Saldo Buku Kas", amount: cash },
          ...(item(BalanceSheetItem.CashAdjustment)
            ? [
                {
                  label: "Penyesuaian kas",
                  amount: item(BalanceSheetItem.CashAdjustment),
                },
              ]
            : []),
        ],
        edit: {
          kind: LineEditKind.Item,
          key: BalanceSheetItem.CashAdjustment,
          offset: cash,
        },
      },
      {
        id: "bank",
        label: "Bank",
        amount: bank + bankAdjustment,
        // Not checked against the buku tabungan this month.
        ...(bankAdjustment ? {} : { estimated: true }),
        parts: [
          { label: "Kas Buku Tabungan 1 Januari", amount: bankOpening },
          { label: "Masuk Kas Buku Tabungan", amount: bankIn },
          { label: "Keluar Kas Buku Tabungan", amount: 0 - bankOut },
          ...(bankAdjustment
            ? [{ label: "Penyesuaian bank", amount: bankAdjustment }]
            : []),
        ],
        // Typed per month: the saldo of the buku tabungan at the month end,
        // saved less Kas Buku Tabungan.
        edit: { kind: LineEditKind.Item, key: bankKey, offset: bank },
      },
      adjusted(
        "member-loans",
        "Piutang Anggota",
        loanBalance(LoanGroup.Member),
        BalanceSheetItem.MemberLoansAdjustment,
        `Sisa ${openLoans(LoanGroup.Member)} pinjaman anggota`,
      ),
      adjusted(
        "non-member-loans",
        "Piutang Non Anggota",
        loanBalance(LoanGroup.NonMember),
        BalanceSheetItem.NonMemberLoansAdjustment,
        `Sisa ${openLoans(LoanGroup.NonMember)} pinjaman non anggota`,
      ),
      // The total of its list (Bon Sementara on 1 January), edited under
      // Catatan, with this year's Kas Bon and Bayar Kas Bon of Buku Kas.
      {
        id: BalanceSheetItem.OtherLoans,
        label: balanceSheetItems.find(
          (entry) => entry.key === BalanceSheetItem.OtherLoans,
        )!.label,
        amount:
          sum(
            (details[BalanceSheetItem.OtherLoans] ?? []).map(
              (detail) => detail.amount,
            ),
          ) +
          cashBondLent -
          cashBondRepaid,
        parts: [
          ...(details[BalanceSheetItem.OtherLoans] ?? []).map((detail) => ({
            label: `Bon Sementara ${detail.name}`,
            amount: detail.amount,
            date: detail.loanDate ?? undefined,
          })),
          ...categoryParts([CashCategory.CashBond], 1),
          ...categoryParts([CashCategory.CashBondRepayment], -1),
        ],
      },
      typed(BalanceSheetItem.UnclaimedReceivables),
      typed(BalanceSheetItem.AccruedExpenses),
    ]),
    section(BalanceSheetGroup.FixedAssets, "Jumlah Aktiva Tetap", []),
  ];

  const liabilities = [
    section(
      BalanceSheetGroup.CurrentLiabilities,
      "Jumlah Kewajiban Jangka Pendek",
      [
        // Members only: Simpanan Non Anggota is its own line below.
        adjusted(
          "voluntary-savings",
          "Simpanan Manasuka",
          sum(savingsRows.map((row) => row.voluntaryClosing)),
          BalanceSheetItem.VoluntarySavingsAdjustment,
          `Manasuka ${savingsRows.length} anggota`,
        ),
        typed(BalanceSheetItem.DebtPpbri),
        {
          id: BalanceSheetItem.NonMemberSavings,
          label: "Simpanan Non Anggota",
          amount: nonMemberSavings,
          parts: [
            {
              label: `Manasuka ${monthRows.length - savingsRows.length} penabung non anggota`,
              amount: nonMemberSavings,
            },
          ],
        },
        typed(BalanceSheetItem.CapitalReserve),
        typed(BalanceSheetItem.EducationFund),
        typed(BalanceSheetItem.SocialFund),
        typed(BalanceSheetItem.PmdkFund),
        typed(BalanceSheetItem.TaxPayable),
      ],
    ),
    section(
      BalanceSheetGroup.LongTermLiabilities,
      "Jumlah Kewajiban Jangka Panjang",
      [],
    ),
    section(
      BalanceSheetGroup.Equity,
      "Jumlah Modal Sendiri",
      [
        {
          id: "principal-savings",
          label: "Simpanan Pokok",
          amount: sum(savingsRows.map((row) => row.principalClosing)),
          parts: [
            {
              label: `Simpanan Pokok ${savingsRows.length} anggota`,
              amount: sum(savingsRows.map((row) => row.principalClosing)),
            },
          ],
        },
        {
          id: "mandatory-savings",
          label: "Simpanan Wajib",
          amount: sum(savingsRows.map((row) => row.mandatoryClosing)),
          parts: [
            {
              label: `Simpanan Wajib ${savingsRows.length} anggota`,
              amount: sum(savingsRows.map((row) => row.mandatoryClosing)),
            },
          ],
        },
        typed(BalanceSheetItem.RatReserve),
        typed(BalanceSheetItem.LoanWriteOffReserve),
      ],
      [
        typed(
          BalanceSheetItem.RetainedEarnings,
          `Laba ditahan tahun ${year - 1}`,
        ),
        typedNetIncome === undefined
          ? {
              id: "net-income",
              label: `Laba Tahun ${year}`,
              amount: netIncome,
              parts: [
                { label: "Pendapatan Bunga", amount: interest },
                { label: "Pendapatan Provisi", amount: provision },
                ...(otherIncome !== 0
                  ? [{ label: "Pendapatan Lainnya", amount: otherIncome }]
                  : []),
                ...expenses
                  .filter((expense) => expense.amount !== 0)
                  .map((expense) => ({
                    label: expense.label,
                    amount: -expense.amount,
                  })),
              ],
            }
          : {
              id: "net-income",
              label: `Laba Tahun ${year}`,
              amount: typedNetIncome,
              parts: [{ label: "Laba dari sheet", amount: typedNetIncome }],
              edit: {
                kind: LineEditKind.Item,
                key: BalanceSheetItem.NetIncome,
              },
            },
      ],
    ),
  ];

  const totalAssets = sum(assets.map((part) => part.total));
  const totalLiabilities = sum(liabilities.map((part) => part.total));

  return {
    assets,
    liabilities,
    totalAssets,
    totalLiabilities,
    difference: totalAssets - totalLiabilities,
    income: {
      interest,
      provision,
      /** Taken from the LABA RUGI of the sheet (2025), not counted. */
      typedIncome,
      interestParts: typedIncome
        ? [{ label: "Dari sheet", amount: interest }]
        : monthParts((row) => row.interestPaid),
      provisionParts: typedIncome
        ? [{ label: "Dari sheet", amount: provision }]
        : monthParts((row) => row.provision),
      /** Pendapatan lainnya from January (`otherIncomeCategories`). */
      otherIncome,
      otherIncomeParts: typedIncome ? [] : otherIncomeParts,
      expenses,
      expenseTotal,
      netIncome,
      /** The typed Laba of the year (NET_INCOME), shown on the Neraca. */
      typedNetIncome,
    },
    /** Kas Bon and Bayar Kas Bon of Buku Kas this year (Piutang Lainnya). */
    nonMemberByRecommender,
    cashBonds: {
      lent: cashBondLent,
      repaid: cashBondRepaid,
    },
  };
}

/** One payment of a bon: (the part of) a Bayar Kas Bon of Buku Kas that
 * pays it. */
export type BonPayment = {
  label: string;
  amount: number;
  /** "YYYY-MM-DD". */
  date: string;
};

/** A bon of Piutang Lainnya with what is paid of it so far. */
export type BonStatus = {
  amount: number;
  /** The bon less its payments; 0 or less once Lunas. */
  left: number;
  payments: BonPayment[];
  /** The date of the payment that settled it; set once Lunas. */
  paidOffOn?: string;
};

/**
 * Each bon of a Piutang Lainnya list (by its key) with what the Bayar Kas Bon
 * of `cashRows` pay of it, in date order. Buku Kas rows of Kas Bon, and what a
 * Bayar Kas Bon pays of no bon of the list, are `unlinked`. A Pengurang row (e.g.
 * "Bayar dari SHU") does not say which bon it paid, so it pays none: it is in
 * `unapplied` (negative, by the row) and only lowers its person's total.
 */
export function bonStatuses(
  details: BalanceSheetDetail[],
  cashRows: CashBookRow[],
) {
  const statuses = new Map<string, BonStatus>();

  for (const bon of details)
    if (bon.amount > 0 && bon.bonKey)
      statuses.set(bon.bonKey, {
        amount: bon.amount,
        left: bon.amount,
        payments: [],
      });

  const unapplied = new Map<BalanceSheetDetail, number>();

  for (const deduction of details)
    if (deduction.amount < 0) unapplied.set(deduction, deduction.amount);

  const unlinked: LinePart[] = [];

  // Buku Kas rows are in date order.
  for (const row of cashRows)
    for (const part of row.components) {
      const label = row.description || "Tanpa uraian";

      if (part.componentType === CashCategory.CashBond) {
        unlinked.push({
          label,
          amount: part.amount,
          date: row.businessDate,
          category: "Kas Bon",
        });
        continue;
      }

      if (part.componentType !== CashCategory.CashBondRepayment) continue;

      // What the row pays of each bon; the rest names no bon of the list.
      let rest = part.amount;

      for (const paid of row.bonPayments ?? []) {
        const status = statuses.get(paid.bonKey);
        if (!status) continue;

        rest -= paid.amount;
        status.left -= paid.amount;
        status.payments.push({
          label,
          amount: paid.amount,
          date: row.businessDate,
        });
        if (status.left <= 0 && !status.paidOffOn)
          status.paidOffOn = row.businessDate;
      }

      if (rest > 0)
        unlinked.push({
          label,
          amount: -rest,
          date: row.businessDate,
          category: "Bayar Kas Bon",
        });
    }

  return { statuses, unlinked, unapplied };
}

/** Whether a bon is paid off (Lunas). */
/** Key of a new bon, e.g. `BON-1b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed`. Not
 * crypto.randomUUID: the Windows 7 WebView2 runtime is Chromium 88, which
 * only has crypto.getRandomValues. */
export function newBonKey() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40; // version 4
  bytes[8] = (bytes[8] & 0x3f) | 0x80; // RFC 4122 variant
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0"));

  return `BON-${hex.slice(0, 4).join("")}-${hex.slice(4, 6).join("")}-${hex
    .slice(6, 8)
    .join("")}-${hex.slice(8, 10).join("")}-${hex.slice(10).join("")}`;
}

export const isPaidOff = (status: BonStatus | undefined) =>
  !!status && status.left <= 0;

/**
 * Catatan "Piutang Lainnya (Bon Sementara) terdiri": what is left per person
 * of the list. A bon counts what is left of it, so a person whose bons are all
 * Lunas drops out; a Pengurang lowers its person's total. Buku Kas rows without a bon of the list stay in `unlinked`. The
 * totals and `unlinked` add up to Piutang Lainnya.
 */
export function otherLoansPerPerson(
  details: BalanceSheetDetail[],
  cashRows: CashBookRow[],
) {
  const { statuses, unlinked, unapplied } = bonStatuses(details, cashRows);
  const totals = new Map<string, number>();

  for (const detail of details) {
    const status = detail.bonKey ? statuses.get(detail.bonKey) : undefined;
    const amount = status
      ? status.left
      : detail.amount < 0
        ? (unapplied.get(detail) ?? 0)
        : detail.amount;

    totals.set(detail.name, (totals.get(detail.name) ?? 0) + amount);
  }

  return {
    byName: [...totals.entries()].filter(([, amount]) => amount !== 0),
    unlinked,
    statuses,
    unapplied,
  };
}

/** The list as it stands: each bon at what is left of it (none once Lunas),
 * and each Pengurang. */
export function openOtherLoans(
  details: BalanceSheetDetail[],
  statuses: Map<string, BonStatus>,
  unapplied: Map<BalanceSheetDetail, number>,
): BalanceSheetDetail[] {
  return details.flatMap((detail) => {
    const status = detail.bonKey ? statuses.get(detail.bonKey) : undefined;
    if (status)
      return status.left > 0 ? [{ ...detail, amount: status.left }] : [];
    if (detail.amount < 0) {
      const rest = unapplied.get(detail);
      return rest ? [{ ...detail, amount: rest }] : [];
    }
    return [detail];
  });
}

export type BalanceSheet = ReturnType<typeof balanceSheetAt>;

/** The ledger of `period` (31 Desember of last year) when last year has no
 * transactions in the app (2025 was removed, its balances kept as the
 * openings of 1 January): each loan and member at the opening of `ledger`'s
 * first month, with no income. */
export function openingLedger(
  ledger: MonthlyLedger,
  period: string,
): MonthlyLedger {
  const first = [...ledger.periods].sort()[0];

  return {
    ...ledger,
    periods: [period],
    loans: ledger.loans
      .filter((row) => row.period === first)
      .map((row) => ({
        ...row,
        period,
        disbursed: 0,
        principalPaid: 0,
        interestPaid: 0,
        provision: 0,
        closingBalance: row.openingBalance,
      })),
    savings: ledger.savings
      .filter((row) => row.period === first)
      .map((row) => ({
        ...row,
        period,
        principalClosing: row.principalOpening,
        mandatoryClosing: row.mandatoryOpening,
        voluntaryClosing: row.voluntaryOpening,
      })),
  };
}

/** The ledger of 31 Desember of last year (`period`): last year's own, or,
 * when last year has no transactions in the app (2025 was removed), this
 * year's openings (`openingLedger`). */
export function previousYearLedger(
  previous: MonthlyLedger,
  ledger: MonthlyLedger,
  period: string,
): MonthlyLedger {
  const hasRows =
    previous.loans.some((row) => row.period === period) ||
    previous.savings.some((row) => row.period === period);

  return hasRows ? previous : openingLedger(ledger, period);
}

type SheetCell =
  | { kind: "heading"; label: string; listKey: BalanceSheetItem }
  | {
      kind: "line";
      label: string;
      /** 1-based position in its section. */
      number: number;
      /** The label without the number. */
      name: string;
      /** Set where the line is a pos of a group's list: it can be
       * renamed and removed in place. */
      listKey?: BalanceSheetItem;
      /** The empty row of the group (`newRows`): typing its name or an
       * amount adds a pos to `listKey`. */
      newPos?: boolean;
      amounts: number[];
      estimated: boolean[];
      /** Per column; undefined where the amount is derived. */
      edits: (LineEdit | undefined)[];
    }
  | { kind: "total"; label: string; amounts: number[] }
  | { kind: "blank" };

export type SheetRow = { left: SheetCell; right: SheetCell };

/** The NERACA layout: Aktiva and Pasiva side by side, one column per sheet
 * compared (e.g. 31 Desember last year, then the month shown). Aktiva Lancar
 * faces Hutang Lancar; Aktiva Tetap faces Hutang Jangka Panjang and Modal.
 * With `newRows` (the page, not the export), each group ends its pos with an
 * empty row that adds one. */
export function sheetRows(
  sheets: BalanceSheet[],
  { newRows = false } = {},
): SheetRow[] {
  const cells = (
    pick: (sheet: BalanceSheet) => BalanceSheetSection[],
    indexes: number[],
  ) =>
    indexes.flatMap((index): SheetCell[] => {
      const parts = sheets.map((sheet) => pick(sheet)[index]);
      const [first] = parts;

      // Columns can list different lines (the pos of a group are a list per
      // book year), so lines are matched by id; the label is the last
      // column's. A line only a later column has goes right before the next
      // line both have, so a pos added in one year stays above the lines
      // that close the group (Laba ditahan, Laba Tahun) instead of trailing
      // them.
      const ids: string[] = [];
      for (const part of parts) {
        const lineIds = part.lines.map((line) => line.id);
        lineIds.forEach((id, index) => {
          if (ids.includes(id)) return;
          const next = lineIds
            .slice(index + 1)
            .find((later) => ids.includes(later));
          ids.splice(
            next === undefined ? ids.length : ids.indexOf(next),
            0,
            id,
          );
        });
      }

      const lineOf = (part: BalanceSheetSection, id: string) =>
        part.lines.find((line) => line.id === id);

      // The empty row goes where a new pos lands: above the lines that close
      // the group in the last column.
      const last = parts[parts.length - 1];
      const before = last.lines[last.lines.length - last.lastLineCount]?.id;
      const newAt = before === undefined ? ids.length : ids.indexOf(before);
      const order: (string | null)[] = newRows
        ? [...ids.slice(0, newAt), null, ...ids.slice(newAt)]
        : ids;

      return [
        { kind: "heading", label: first.title, listKey: first.listKey },
        ...order.map((id, lineIndex): SheetCell => {
          if (id === null) {
            return {
              kind: "line",
              label: `${lineIndex + 1}.`,
              number: lineIndex + 1,
              name: "",
              listKey: first.listKey,
              newPos: true,
              amounts: parts.map(() => 0),
              estimated: parts.map(() => false),
              edits: parts.map(() => undefined),
            };
          }

          // No Array.prototype.at: the Windows 7 WebView2 runtime is Chromium 88.
          const labels = parts
            .map((part) => lineOf(part, id)?.label)
            .filter((value) => value !== undefined);

          const label = labels[labels.length - 1];

          // A pos of a list missing in one year can be typed there too:
          // saving adds it to that year's list.
          const listEdit = parts
            .map((part) => lineOf(part, id)?.edit)
            .find((edit) => edit?.kind === LineEditKind.Detail);

          return {
            kind: "line",
            label: `${lineIndex + 1}. ${label}`,
            number: lineIndex + 1,
            name: label ?? "",
            listKey: listEdit?.key,
            amounts: parts.map((part) => lineOf(part, id)?.amount ?? 0),
            estimated: parts.map((part) => !!lineOf(part, id)?.estimated),
            edits: parts.map((part) => lineOf(part, id)?.edit ?? listEdit),
          };
        }),
        // A group with no pos yet keeps an empty "1." row, as in the RAT
        // report; on the page it is the empty row.
        ...(ids.length || newRows
          ? []
          : [
              {
                kind: "line" as const,
                label: "1.",
                number: 1,
                name: "",
                amounts: parts.map(() => 0),
                estimated: parts.map(() => false),
                edits: parts.map(() => undefined),
              },
            ]),
        {
          kind: "total",
          label: first.totalLabel,
          amounts: parts.map((part) => part.total),
        },
        { kind: "blank" },
      ];
    });

  const zip = (left: SheetCell[], right: SheetCell[]) =>
    Array.from({ length: Math.max(left.length, right.length) }, (_, index) => ({
      left: left[index] ?? { kind: "blank" as const },
      right: right[index] ?? { kind: "blank" as const },
    }));

  return [
    ...zip(
      cells((sheet) => sheet.assets, [0]),
      cells((sheet) => sheet.liabilities, [0]),
    ),
    ...zip(
      cells((sheet) => sheet.assets, [1]),
      cells((sheet) => sheet.liabilities, [1, 2]),
    ),
    {
      left: {
        kind: "total",
        label: "TOTAL AKTIVA",
        amounts: sheets.map((sheet) => sheet.totalAssets),
      },
      right: {
        kind: "total",
        label: "TOTAL PASIVA",
        amounts: sheets.map((sheet) => sheet.totalLiabilities),
      },
    },
  ];
}
