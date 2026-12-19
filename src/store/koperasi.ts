import { invoke } from "@tauri-apps/api/core";
import { revealItemInDir } from "@tauri-apps/plugin-opener";
import { useQuery } from "@tanstack/vue-query";
import { computed, reactive, ref, watch } from "vue";
import { queryClient, queryKeys } from "../query-client";
import { DEFAULT_LOCALE, translate } from "../i18n";
import type { SheetSpec } from "../xlsx-sheet";

export const TransactionStatus = {
  Posted: "Terposting",
  Reversed: "Dibalik",
} as const;

export type TransactionStatus =
  (typeof TransactionStatus)[keyof typeof TransactionStatus];

// Sections of PINJAMAN BULANAN.
export const LoanGroup = {
  Member: "Anggota PP BRI",
  NonMember: "Non Anggota PP BRI",
} as const;

export type LoanGroup = (typeof LoanGroup)[keyof typeof LoanGroup];

// Jenis Pinjaman column of PINJAMAN BULANAN.
export const LoanType = {
  Monthly: "Bulanan",
  Temporary: "Sementara",
} as const;

export type LoanType = (typeof LoanType)[keyof typeof LoanType];

export const TransactionDirection = {
  In: "Masuk",
  Out: "Keluar",
} as const;

export type TransactionDirection =
  (typeof TransactionDirection)[keyof typeof TransactionDirection];

export const SavingsAccountType = {
  Principal: "POKOK",
  Mandatory: "WAJIB",
  Voluntary: "MANASUKA",
} as const;

export type SavingsAccountType =
  (typeof SavingsAccountType)[keyof typeof SavingsAccountType];

export const SavingsMovement = {
  Deposit: "Setoran",
  Withdrawal: "Penarikan",
} as const;

export type SavingsMovement =
  (typeof SavingsMovement)[keyof typeof SavingsMovement];

// KAS = recorded in the daily cash ledger; NON_KAS = savings/loans only.
export const Channel = {
  Cash: "KAS",
  NonCash: "NON_KAS",
  // Kas Buku Tabungan in/out that does not touch cash.
  SavingsBook: "TABUNGAN",
} as const;

export type Channel = (typeof Channel)[keyof typeof Channel];

// Spelled as in PINJAMAN BULANAN.
// PG/TN column of PINJAMAN BULANAN; empty for most Non Anggota loans.
export const Guarantee = {
  Pg: "PG",
  Tn: "TN",
  None: "",
} as const;

export type Guarantee = (typeof Guarantee)[keyof typeof Guarantee];

export const InterestType = {
  Declining: "Menurun",
  Flat: "Plat",
} as const;

export type InterestType = (typeof InterestType)[keyof typeof InterestType];

// Buku Kas category codes (the backend's component types).
export const CashCategory = {
  CashTopUp: "TAMBAHAN_KAS",
  CashTopUpFromSavingsBook: "TAMBAHAN_KAS_TABUNGAN",
  TransferToSavingsBook: "TRANSFER_KE_TABUNGAN",
  BoardExpense: "BIAYA_PENGURUS",
  StationeryExpense: "BIAYA_ATK",
  Transport: "TRANSFORTASI",
  InterestExpense: "BIAYA_BUNGA",
  PublicRelations: "HUMAS",
  AssetMaintenance: "PEMELIHARAAN_AT",
  AnnualMeetingExpense: "BIAYA_RAT",
  OfficeRent: "SEWA_KANTOR",
  SocialFund: "DANSOS",
  Other: "LAINNYA",
  Dekopinda: "DEKOPINDA",
  Parcel: "PARCEL",
  // Neraca categories: they move a Neraca line, not Laba Rugi.
  EducationFundUse: "PAKAI_DANA_PENDIDIKAN",
  PmdkFundUse: "PAKAI_DANA_PMDK",
  RatReserveUse: "PAKAI_CADANGAN_RAT",
  RetainedEarningsUse: "PAKAI_LABA_DITAHAN",
  ShuPayout: "BAGI_SHU",
  CashBond: "KAS_BON",
  CashBondRepayment: "BAYAR_KAS_BON",
  DebtReceived: "TERIMA_HUTANG",
  DebtRepayment: "CICIL_HUTANG",
  TaxPayment: "BAYAR_TITIPAN_PAJAK",
} as const;

export type CashCategory = (typeof CashCategory)[keyof typeof CashCategory];

// Kas Buku Tabungan category codes (TABUNGAN channel): the bank's interest on
// the savings book and what it deducts. Same list as `SAVINGS_BOOK_CATEGORIES`
// in the backend.
export const SavingsBookCategory = {
  Interest: "BUNGA_TABUNGAN",
  InterestTax: "PAJAK_BUNGA_TABUNGAN",
  AdminFee: "ADMIN_TABUNGAN",
} as const;

export type SavingsBookCategory =
  (typeof SavingsBookCategory)[keyof typeof SavingsBookCategory];

// Each for one direction, with the Uraian of the bank savings book rows.
export const savingsBookCategories: readonly {
  value: SavingsBookCategory;
  label: string;
  direction: TransactionDirection;
  description: string;
}[] = [
  {
    value: SavingsBookCategory.Interest,
    label: "Bunga tabungan",
    direction: TransactionDirection.In,
    description: "Bunga tabungan",
  },
  {
    value: SavingsBookCategory.InterestTax,
    label: "Pajak bunga tabungan",
    direction: TransactionDirection.Out,
    description: "Pajak bunga tabungan",
  },
  {
    value: SavingsBookCategory.AdminFee,
    label: "Biaya admin tabungan",
    direction: TransactionDirection.Out,
    description: "Biaya admin tabungan",
  },
];

// Buku Kas categories: the cash transfers (each for one direction, with the
// sheet's Uraian text), then the expense columns of Buku Kas TAHUN 2026 in sheet order,
// which on the sheet are only ever cash out (Debet).
export const cashCategories: readonly {
  value: CashCategory;
  label: string;
  direction?: TransactionDirection;
  description?: string;
}[] = [
  {
    value: CashCategory.CashTopUp,
    label: "Tambahan Kas",
    direction: TransactionDirection.In,
    description: "TAMBAHAN KAS",
  },
  {
    value: CashCategory.CashTopUpFromSavingsBook,
    label: "Tambahan Kas dari Tabungan",
    direction: TransactionDirection.In,
    description: "TAMBAHAN KAS",
  },
  {
    value: CashCategory.TransferToSavingsBook,
    label: "Transfer ke Tabungan",
    direction: TransactionDirection.Out,
    description: "Transfer ke Tabungan",
  },
  {
    value: CashCategory.BoardExpense,
    label: "Biaya Pengurus",
    direction: TransactionDirection.Out,
  },
  {
    value: CashCategory.StationeryExpense,
    label: "Biaya ATK",
    direction: TransactionDirection.Out,
  },
  {
    value: CashCategory.Transport,
    label: "Transfortasi",
    direction: TransactionDirection.Out,
  },
  {
    value: CashCategory.InterestExpense,
    label: "Biaya Bunga",
    direction: TransactionDirection.Out,
  },
  {
    value: CashCategory.PublicRelations,
    label: "Humas",
    direction: TransactionDirection.Out,
  },
  {
    value: CashCategory.AssetMaintenance,
    label: "Pemeliharaan AT",
    direction: TransactionDirection.Out,
  },
  {
    value: CashCategory.AnnualMeetingExpense,
    label: "Biaya RAT",
    direction: TransactionDirection.Out,
  },
  {
    value: CashCategory.OfficeRent,
    label: "Sewa Kantor",
    direction: TransactionDirection.Out,
  },
  {
    value: CashCategory.SocialFund,
    label: "Dansos",
    direction: TransactionDirection.Out,
  },
  {
    value: CashCategory.Other,
    label: "Lainnya",
    direction: TransactionDirection.Out,
  },
  {
    value: CashCategory.Dekopinda,
    label: "Dekopinda",
    direction: TransactionDirection.Out,
  },
  {
    value: CashCategory.Parcel,
    label: "Parcel",
    direction: TransactionDirection.Out,
  },
];

// Buku Kas categories that move a Neraca line instead of being an expense
// (Neraca Penyesuaian of BUKU KAS HARIAN), each for one direction. Same list
// as `BALANCE_SHEET_CATEGORIES` in the backend.
export const balanceSheetCategories: readonly {
  value: CashCategory;
  label: string;
  direction: TransactionDirection;
}[] = [
  {
    value: CashCategory.EducationFundUse,
    label: "Pakai Dana Pendidikan",
    direction: TransactionDirection.Out,
  },
  {
    value: CashCategory.PmdkFundUse,
    label: "Pakai Dana PMDK",
    direction: TransactionDirection.Out,
  },
  {
    value: CashCategory.RatReserveUse,
    label: "Pakai Cadangan RAT",
    direction: TransactionDirection.Out,
  },
  {
    value: CashCategory.RetainedEarningsUse,
    label: "Pakai Laba Ditahan",
    direction: TransactionDirection.Out,
  },
  {
    value: CashCategory.ShuPayout,
    label: "Bagi SHU",
    direction: TransactionDirection.Out,
  },
  {
    value: CashCategory.CashBondRepayment,
    label: "Bayar Kas Bon",
    direction: TransactionDirection.In,
  },
  {
    value: CashCategory.DebtReceived,
    label: "Pinjaman Modal KOWABRI / PP",
    direction: TransactionDirection.In,
  },
  {
    value: CashCategory.DebtRepayment,
    label: "Cicil Hutang KOWABRI / PP",
    direction: TransactionDirection.Out,
  },
  {
    value: CashCategory.TaxPayment,
    label: "Bayar Titipan Pajak",
    direction: TransactionDirection.Out,
  },
];

export interface Company {
  id: string;
  name: string;
}

export interface Member {
  id: string;
  /** ID Anggota; empty for members registered before it was recorded. */
  memberNumber: string;
  name: string;
  joinedAt: string;
  principalSavings: number;
}

export interface SavingsBalance {
  memberId: string;
  accountType: SavingsAccountType;
  balance: number;
}

/** A penabung Non Anggota: a Manasuka account with a name and no member
 * (SIMPANAN nomor 137 dst.), as Non Anggota borrowers on loans. */
export interface NonMemberSaver {
  /** The savings account id; it identifies the saver. */
  id: string;
  name: string;
  balance: number;
}

export interface Loan {
  id: string;
  loanGroup: LoanGroup;
  /** Empty for Non Anggota PP BRI. */
  memberId: string;
  memberName: string;
  plafond: number;
  balance: number;
  rate: number;
  tenor: number;
  interestType: InterestType;
  /** Empty where the sheet leaves Jenis Pinjaman blank. */
  loanType: LoanType | null;
  realizationDate: string;
  dueDate: string;
  guarantee: string;
  /** Rekomendasi; empty when nobody is recorded. */
  recommender: string;
  /** Angsuran pokok / bulan typed for the loan; null uses plafond / tenor
   * rounded up to thousands (`principalInstallmentOf`). */
  principalInstallment: number | null;
}

export interface SavingsMonth {
  /** The member, or for a penabung Non Anggota their savings account id. */
  memberId: string;
  /** A penabung Non Anggota: no SHU or Insentif Simpanan. */
  nonMember: boolean;
  period: string;
  transactionDate: string;
  principalOpening: number;
  mandatoryOpening: number;
  voluntaryOpening: number;
  principalIn: number;
  principalOut: number;
  mandatoryIn: number;
  mandatoryOut: number;
  voluntaryIn: number;
  voluntaryOut: number;
  shu: number;
  principalClosing: number;
  mandatoryClosing: number;
  voluntaryClosing: number;
  /** Ratas Simpanan from January to this month and its Insentif Simpanan
   * 3,65% (exact and rounded up to the thousand). */
  savingsAverage: number;
  savingsIncentiveRaw: number;
  savingsIncentive: number;
}

export interface LoanMonth {
  loanId: string;
  period: string;
  transactionDate: string;
  openingBalance: number;
  disbursed: number;
  principalPaid: number;
  interestPaid: number;
  provision: number;
  scheduledPrincipal: number;
  scheduledInterest: number;
  /** Tunggakan s/d bulan lalu, so Kewajiban s/d = this + the installment. */
  priorArrearsPrincipal: number;
  priorArrearsInterest: number;
  arrearsPrincipal: number;
  arrearsInterest: number;
  closingBalance: number;
  /** Kewajiban s/d bulan depan: arrears plus next month's installment. */
  nextDuePrincipal: number;
  nextDueInterest: number;
  /** False for a paid-off loan whose borrower has another loan running. */
  shown: boolean;
  /** Interest and provisi paid from January to this month, per quarter,
   * including those of the borrower's hidden paid-off loans. */
  incomeInterest: number[];
  incomeProvision: number[];
  /** Insentif Pinjaman 10,1%: exact and rounded up to the thousand. */
  incentiveRaw: number;
  incentive: number;
}

export interface MonthlyLedger {
  /** Insentif Pinjaman and Insentif Simpanan rates of the year (0.101 = 10,1%). */
  loanIncentiveRate: number;
  savingsIncentiveRate: number;
  /** Uang duduk + uang makan per anggota in the Daftar SHU of the year. */
  sittingAllowance: number;
  periods: string[];
  savings: SavingsMonth[];
  loans: LoanMonth[];
}

export interface Transaction {
  id: string;
  /** The transaction's date, "2026-08-06". */
  businessDate: string;
  /** When the row was saved, UTC ("2026-08-06 03:15:00"). */
  createdAt: string;
  memberName: string;
  /** Current ID Anggota of the transaction's member, if any. */
  memberNumber: string;
  channel: Channel;
  description: string;
  direction: TransactionDirection;
  amount: number;
  status: TransactionStatus;
  /** The row that cancels another row (Dibalik). */
  isReversal: boolean;
  /** For a reversal, the id of the row it cancels; empty otherwise. */
  reversedTransactionId: string;
  /** Imported month this row belongs to; Hapus may cancel more of it. */
  groupId: string;
  components: {
    componentType: string;
    label: string;
    amount: number;
    /** The loan this item pays or disburses; empty otherwise. */
    loanId: string;
    /** The savings type this item moves; empty otherwise. */
    accountType: SavingsAccountType | "";
  }[];
}

/** What Hapus of a transaction cancels: the transaction, or for an imported row
 * the rows and member movements paired with it. */
export interface TransactionGroup {
  label: string;
  transactions: Transaction[];
}

export interface CashBookRow extends Transaction {
  balance: number;
  /** KAS BUKU TABUNGAN: Tambahan Kas dari Tabungan leaves the bank book (keluar). */
  savingsBookOut: number;
  /** KAS BUKU TABUNGAN: Transfer ke Tabungan enters the bank book (masuk). */
  savingsBookIn: number;
  /** Bayar Kas Bon: how much of it pays each bon of Piutang Lainnya; empty
   * when it names none. */
  bonPayments: BonPayment[];
}

/** The part of a Bayar Kas Bon that pays one bon of Piutang Lainnya. */
export interface BonPayment {
  bonKey: string;
  amount: number;
}

export interface CashBook {
  channel: Channel;
  year: number;
  openingBalance: number;
  totalIn: number;
  totalOut: number;
  closingBalance: number;
  /** Kas Buku Tabungan on the opening row; null for years without one. */
  savingsBookOpeningBalance: number | null;
  rows: CashBookRow[];
}

/** Optional date and channel for each cash ledger posting. */
export interface PostingOptions {
  channel?: Channel;
  businessDate?: string;
}

export interface CashEntryInput {
  direction: TransactionDirection;
  /** Empty when no Buku Kas category column applies. A Kas Buku Tabungan
   * category goes with the TABUNGAN channel. */
  category: CashCategory | SavingsBookCategory | "";
  description: string;
  amount: number;
  /** Bayar Kas Bon: how much of it pays each bon of Piutang Lainnya; they
   * add up to `amount`. */
  bonPayments?: BonPayment[];
}

export interface LoanPreview {
  principalInstallment: number;
  firstInterest: number;
  provision: number;
  firstTotal: number;
  annualRate: number;
}

export interface FinancialParameters {
  principalSavings: number;
  mandatorySavings: number;
  provisionRate: number;
  annualRate: number;
  /** Batas sisa pinjaman per peminjam; 0 when not set. */
  maxLoanOutstanding: number;
  effectiveDate: string;
}

/** New parameter values from `effectiveDate`; a value left out is kept. */
export interface SetFinancialParametersInput {
  effectiveDate: string;
  principalSavings?: number;
  mandatorySavings?: number;
  /** Percent: 1 = 1%. */
  provisionRate?: number;
  annualRate?: number;
  maxLoanOutstanding?: number;
}

interface AddMemberInput {
  memberNumber: string;
  name: string;
  joinedAt: string;
  openingSavings: {
    accountType: SavingsAccountType;
    amount: number;
  }[];
}

interface CreateLoanInput {
  loanGroup: LoanGroup;
  memberId: string;
  /** Borrower name for Non Anggota PP BRI. */
  borrowerName: string;
  plafond: number;
  tenor: number;
  interestType: InterestType;
  loanType: LoanType;
  guarantee: Guarantee;
  /** Rekomendasi: who recommended the loan; empty when nobody. */
  recommender: string;
  /** Typed Bunga per tahun in percent; null uses the Bunga parameter. */
  annualRate?: number | null;
  /** Typed provision fee; omitted uses the Provisi parameter rate. */
  provision?: number;
  /** Typed Angsuran pokok / bulan (0 pays only interest); null or omitted
   * uses plafond / tenor rounded up to thousands. */
  principalInstallment?: number | null;
  /** Suplesi: old loans paid off from this loan (full principal + interest). */
  payoffs?: { loanId: string; principal: number; interest: number }[];
  /** Uraian typed by the user; empty uses the generated text. */
  description?: string;
}

type ChannelInput = { channel: Channel };

interface SavingsTransactionInput {
  memberId: string;
  /** Penabung Non Anggota (memberId empty): the saver's name; Manasuka only. */
  saverName?: string;
  movement: SavingsMovement;
  /** One row for every savings type moved together, e.g. Wajib & Manasuka. */
  amounts: { accountType: SavingsAccountType; amount: number }[];
  /** Uraian typed by the user; empty uses the generated text. */
  description?: string;
}

interface PaymentInput {
  memberId: string;
  /** Penabung Non Anggota (memberId empty): the saver's name. A new name opens
   * their Manasuka account. */
  saverName?: string;
  /** Set to pay one loan directly (Non Anggota borrowers have no member). */
  loanId?: string;
  principal: number;
  interest: number;
  /** Anggota: principal and interest per loan, instead of the two above. */
  loans?: { loanId: string; principal: number; interest: number }[];
  /** Simpanan pokok; Anggota only. */
  pokok?: number;
  wajib: number;
  voluntary: number;
  /** Uraian typed by the user; empty uses the generated text. */
  description?: string;
}

type OperationalTimestamp = ReturnType<typeof operationalTimestamp>;

interface AppSnapshot {
  members: Member[];
  savingsBalances: SavingsBalance[];
  nonMemberSavers: NonMemberSaver[];
  loans: Loan[];
  transactions: Transaction[];
  totals: {
    cash: number;
    savings: number;
    loanPortfolio: number;
    members: number;
  };
}

export interface ToastMessage {
  id: number;
  title: string;
  message: string;
  tone: "success" | "info" | "warning";
  exportPath?: string;
  openingFolder?: boolean;
}

const members = reactive<Member[]>([]);
const loans = reactive<Loan[]>([]);
/** Wajib and Manasuka balances; Pokok is on each member. */
const savingsBalances = reactive<SavingsBalance[]>([]);
const nonMemberSavers = reactive<NonMemberSaver[]>([]);
const transactions = reactive<Transaction[]>([]);

const totals = {
  cash: ref(0),
  savings: ref(0),
  loanPortfolio: ref(0),
  members: ref(0),
};

const loading = ref(true);
const refreshing = ref(false);
const backendError = ref<string | null>(null);

const financialParameters = reactive<FinancialParameters>({
  principalSavings: 0,
  mandatorySavings: 0,
  provisionRate: 0,
  annualRate: 0,
  maxLoanOutstanding: 0,
  effectiveDate: "",
});

const toasts = ref<ToastMessage[]>([]);
const snapshotVersion = ref(0);
const companies = ref<Company[]>([]);
const configuredCompanyId = import.meta.env.VITE_COMPANY_ID?.trim() || "";
const selectedCompanyId = ref(configuredCompanyId || "default");

const command = {
  listCompanies: "list_companies",
  getAppSnapshot: "get_app_snapshot",
  getMonthlyLedger: "get_monthly_ledger",
  getCashBook: "get_cash_book",
  postCashEntry: "post_cash_entry",
  addMember: "add_member",
  updateMember: "update_member",
  previewLoan: "preview_loan",
  createLoan: "create_loan",
  postSavingsWithdrawal: "post_savings_withdrawal",
  postPayment: "post_payment",
  reverseTransaction: "reverse_transaction",
  getTransactionGroup: "get_transaction_group",
  getFinancialParameters: "get_financial_parameters",
  setIncentiveRates: "set_incentive_rates",
  setFinancialParameters: "set_financial_parameters",
  getBalanceSheet: "get_balance_sheet",
  setBalanceSheet: "set_balance_sheet",
  exportXlsx: "export_xlsx",
  exportSheet: "export_sheet",
  databaseLocation: "database_location",
  exportDatabase: "export_database",
  importDatabase: "import_database",
} as const;

/** Pages that can be exported to .xlsx, in the layout of their workbook. */
export type ExportKind = "cash-book" | "savings" | "loans";

/** The page's filters, so the exported file holds what the page shows. */
export interface ExportFilter {
  /** Bulan (`YYYY-MM`); empty exports every month of the year. */
  period?: string;
  /** Search results: transaction, member or loan ids; absent keeps every row. */
  ids?: string[];
  /** Kelompok on Pinjaman; empty keeps both sections. */
  loanGroup?: LoanGroup | "";
}

const backend = {
  exportSheet: (input: SheetSpec) =>
    invoke<string | null>(command.exportSheet, { input }),
  databaseLocation: () => invoke<string>(command.databaseLocation),
  exportDatabase: () => invoke<string | null>(command.exportDatabase),
  // Restarts the app once the picked file replaces the database.
  importDatabase: () => invoke<void>(command.importDatabase),
  exportXlsx: (
    kind: ExportKind,
    year: number,
    through?: string,
    filter: ExportFilter = {},
  ) =>
    invoke<string | null>(command.exportXlsx, {
      kind,
      companyId: selectedCompanyId.value,
      year,
      through: through || null,
      period: filter.period || null,
      ids: filter.ids ?? null,
      loanGroup: filter.loanGroup || null,
    }),
  listCompanies: () => invoke<Company[]>(command.listCompanies),
  getAppSnapshot: (companyId = selectedCompanyId.value) =>
    invoke<AppSnapshot>(command.getAppSnapshot, {
      companyId,
    }),
  getMonthlyLedger: (
    year: number,
    companyId = selectedCompanyId.value,
    through?: string,
  ) =>
    invoke<MonthlyLedger>(command.getMonthlyLedger, {
      companyId,
      year,
      through: through || null,
    }),
  getCashBook: (
    year: number,
    channel: Channel,
    companyId = selectedCompanyId.value,
  ) =>
    invoke<CashBook>(command.getCashBook, {
      companyId,
      year,
      channel,
    }),
  postCashEntry: (
    input: CashEntryInput & ChannelInput & OperationalTimestamp,
  ) =>
    invoke<AppSnapshot>(command.postCashEntry, {
      input,
      companyId: selectedCompanyId.value,
    }),
  addMember: (input: AddMemberInput & ChannelInput & OperationalTimestamp) =>
    invoke<AppSnapshot>(command.addMember, {
      input,
      companyId: selectedCompanyId.value,
    }),
  updateMember: (input: {
    memberId: string;
    name: string;
    memberNumber: string;
    joinedAt: string;
  }) =>
    invoke<AppSnapshot>(command.updateMember, {
      input,
      companyId: selectedCompanyId.value,
    }),
  previewLoan: (input: CreateLoanInput) =>
    invoke<LoanPreview>(command.previewLoan, {
      input,
      companyId: selectedCompanyId.value,
    }),
  createLoan: (
    input: CreateLoanInput & {
      disbursement: ChannelInput & OperationalTimestamp;
    },
  ) =>
    invoke<AppSnapshot>(command.createLoan, {
      input,
      companyId: selectedCompanyId.value,
    }),
  postSavingsWithdrawal: (
    input: SavingsTransactionInput & ChannelInput & OperationalTimestamp,
  ) =>
    invoke<AppSnapshot>(command.postSavingsWithdrawal, {
      input,
      companyId: selectedCompanyId.value,
    }),
  postPayment: (input: PaymentInput & ChannelInput & OperationalTimestamp) =>
    invoke<AppSnapshot>(command.postPayment, {
      input,
      companyId: selectedCompanyId.value,
    }),
  reverseTransaction: (input: { id: string } & OperationalTimestamp) =>
    invoke<AppSnapshot>(command.reverseTransaction, {
      input,
      companyId: selectedCompanyId.value,
    }),
  getTransactionGroup: (id: string) =>
    invoke<TransactionGroup>(command.getTransactionGroup, {
      id,
      companyId: selectedCompanyId.value,
    }),
  getFinancialParameters: (companyId = selectedCompanyId.value) =>
    invoke<FinancialParameters>(command.getFinancialParameters, {
      companyId,
    }),
  setIncentiveRates: (input: {
    year: number;
    loanIncentiveRate?: number;
    savingsIncentiveRate?: number;
    sittingAllowance?: number;
  }) =>
    invoke<void>(command.setIncentiveRates, {
      input,
      companyId: selectedCompanyId.value,
    }),
  setFinancialParameters: (input: SetFinancialParametersInput) =>
    invoke<void>(command.setFinancialParameters, {
      input,
      companyId: selectedCompanyId.value,
    }),
  getBalanceSheet: (year: number, companyId = selectedCompanyId.value) =>
    invoke<BalanceSheetData>(command.getBalanceSheet, { companyId, year }),
  setBalanceSheet: (input: {
    year: number;
    items: Record<string, number>;
    details: Record<string, BalanceSheetDetail[]>;
  }) =>
    invoke<void>(command.setBalanceSheet, {
      input,
      companyId: selectedCompanyId.value,
    }),
};

const FIRST_REPORTING_YEAR = 2025;
const currentYear = new Date().getFullYear();
const selectedYear = ref(currentYear);

const yearOptions = computed(() =>
  Array.from(
    { length: Math.max(1, currentYear - FIRST_REPORTING_YEAR + 1) },
    (_, index) => currentYear - index,
  ),
);

let toastId = 0;
let initializePromise: Promise<void> | null = null;
let refreshPromise: Promise<boolean> | null = null;

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

/** Saves the year's page as .xlsx where the user picks; false when it failed.
 * A page that lays out its sheet itself (SHU, Neraca) passes it as `sheet`. */
async function exportXlsx(
  kind: ExportKind | SheetSpec,
  filter: ExportFilter = {},
) {
  try {
    const path =
      typeof kind === "string"
        ? await backend.exportXlsx(
            kind,
            selectedYear.value,
            currentPeriod(),
            filter,
          )
        : await backend.exportSheet(kind);

    if (path)
      notify(translate("notifications.exported"), path, "success", path);

    return true;
  } catch (error) {
    notify(
      translate("notifications.exportFailed"),
      errorMessage(error),
      "warning",
    );

    return false;
  }
}

/** Saves a copy of the whole database where the user picks. */
async function exportDatabase() {
  try {
    const path = await backend.exportDatabase();

    if (path)
      notify(
        translate("notifications.databaseExported"),
        path,
        "success",
        path,
      );
  } catch (error) {
    notify(
      translate("notifications.databaseExportFailed"),
      errorMessage(error),
      "warning",
    );
  }
}

/** Replaces the database with a file the user picks; the app then restarts. */
async function importDatabase() {
  try {
    await backend.importDatabase();
  } catch (error) {
    notify(
      translate("notifications.databaseImportFailed"),
      errorMessage(error),
      "warning",
    );
  }
}

async function openExportFolder(toast: ToastMessage) {
  if (!toast.exportPath || toast.openingFolder) return;
  toast.openingFolder = true;

  try {
    await revealItemInDir(toast.exportPath);
  } catch (error) {
    notify(
      translate("notifications.openFolderFailed"),
      errorMessage(error),
      "warning",
    );
  } finally {
    toast.openingFolder = false;
  }
}

function notify(
  title: string,
  message: string,
  tone: ToastMessage["tone"] = "success",
  exportPath?: string,
) {
  const id = ++toastId;
  toasts.value.push({ id, title, message, tone, exportPath });

  window.setTimeout(
    () => {
      toasts.value = toasts.value.filter((item) => item.id !== id);
    },
    exportPath ? 12000 : 4200,
  );
}

function applySnapshot(
  snapshot: AppSnapshot,
  companyId = selectedCompanyId.value,
) {
  if (companyId !== selectedCompanyId.value) return;
  members.splice(0, members.length, ...snapshot.members);
  loans.splice(0, loans.length, ...snapshot.loans);

  savingsBalances.splice(
    0,
    savingsBalances.length,
    ...snapshot.savingsBalances,
  );

  nonMemberSavers.splice(
    0,
    nonMemberSavers.length,
    ...(snapshot.nonMemberSavers ?? []),
  );

  transactions.splice(0, transactions.length, ...snapshot.transactions);
  totals.cash.value = snapshot.totals.cash;
  totals.savings.value = snapshot.totals.savings;
  totals.loanPortfolio.value = snapshot.totals.loanPortfolio;
  totals.members.value = snapshot.totals.members;
  backendError.value = null;
  snapshotVersion.value += 1;
}

function applyMutationSnapshot(snapshot: AppSnapshot, companyId: string) {
  void queryClient.cancelQueries({
    queryKey: queryKeys.snapshot(companyId),
    exact: true,
  });

  queryClient.setQueryData(queryKeys.snapshot(companyId), snapshot);

  void queryClient.invalidateQueries({
    queryKey: queryKeys.company(companyId),
    predicate: (query) =>
      query.queryKey[2] === "monthly-ledger" ||
      query.queryKey[2] === "cash-book" ||
      // Buku Kas of earlier years opens the carried Neraca lines.
      query.queryKey[2] === "balance-sheet",
  });

  applySnapshot(snapshot, companyId);
}

function fetchSnapshot(companyId: string) {
  return queryClient.fetchQuery({
    queryKey: queryKeys.snapshot(companyId),
    queryFn: () => backend.getAppSnapshot(companyId),
  });
}

async function initialize() {
  if (initializePromise) return initializePromise;

  initializePromise = (async () => {
    loading.value = true;

    try {
      companies.value = await queryClient.fetchQuery({
        queryKey: queryKeys.companies,
        queryFn: backend.listCompanies,
      });

      if (
        configuredCompanyId &&
        !companies.value.some((company) => company.id === configuredCompanyId)
      ) {
        throw new Error(
          `VITE_COMPANY_ID "${configuredCompanyId}" tidak ditemukan dalam daftar perusahaan.`,
        );
      }

      if (
        !companies.value.some(
          (company) => company.id === selectedCompanyId.value,
        )
      ) {
        selectedCompanyId.value = companies.value[0]?.id ?? "default";
      }

      const companyId = selectedCompanyId.value;
      applySnapshot(await fetchSnapshot(companyId), companyId);
    } catch (error) {
      backendError.value = errorMessage(error);

      notify(
        translate("notifications.backendUnavailable"),
        translate("notifications.backendHint"),
        "warning",
      );
    } finally {
      loading.value = false;
      initializePromise = null;
    }
  })();

  return initializePromise;
}

async function refresh() {
  if (refreshPromise) return refreshPromise;

  refreshPromise = (async () => {
    refreshing.value = true;

    try {
      const companyId = selectedCompanyId.value;

      await queryClient.invalidateQueries({
        queryKey: queryKeys.company(companyId),
        refetchType: "none",
      });

      applySnapshot(await fetchSnapshot(companyId), companyId);

      await queryClient.refetchQueries({
        queryKey: queryKeys.company(companyId),
        type: "active",
      });

      return true;
    } catch (error) {
      notify(
        translate("notifications.refreshFailed"),
        errorMessage(error),
        "warning",
      );

      return false;
    } finally {
      refreshing.value = false;
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

async function selectCompany(companyId: string) {
  if (configuredCompanyId && companyId !== configuredCompanyId) return false;
  if (companyId === selectedCompanyId.value) return true;
  selectedCompanyId.value = companyId;

  const cached = queryClient.getQueryData<AppSnapshot>(
    queryKeys.snapshot(companyId),
  );

  loading.value = !cached;
  backendError.value = null;
  if (cached) applySnapshot(cached, companyId);

  try {
    applySnapshot(await fetchSnapshot(companyId), companyId);
    if (companyId !== selectedCompanyId.value) return false;
    await loadFinancialParameters();
    return true;
  } catch (error) {
    if (companyId !== selectedCompanyId.value) return false;
    if (!cached) backendError.value = errorMessage(error);

    notify(
      translate("notifications.refreshFailed"),
      errorMessage(error),
      "warning",
    );

    return false;
  } finally {
    if (companyId === selectedCompanyId.value) loading.value = false;
  }
}

async function addMember(input: AddMemberInput, options: PostingOptions = {}) {
  const companyId = selectedCompanyId.value;

  try {
    applyMutationSnapshot(
      await backend.addMember({
        ...input,
        channel: options.channel ?? Channel.Cash,
        ...operationalTimestamp(options.businessDate),
      }),
      companyId,
    );

    notify(
      translate("notifications.memberAdded"),
      translate("notifications.memberAddedMessage", { name: input.name }),
    );

    return true;
  } catch (error) {
    notify(
      translate("notifications.memberSaveFailed"),
      errorMessage(error),
      "warning",
    );

    return false;
  }
}

/** The member already using an ID Anggota (case-insensitive), other than `exceptId`. */
/**
 * The ID Anggota suggested for a new member: the highest "A" + digits number
 * plus one, padded to four digits (A0144 → A0145). Other formats are ignored.
 */
function nextMemberNumber() {
  let highest = 0;

  for (const member of members) {
    const match = /^A(\d+)$/i.exec(member.memberNumber.trim());
    if (match) highest = Math.max(highest, Number(match[1]));
  }

  return `A${String(highest + 1).padStart(4, "0")}`;
}

function memberNumberOwner(memberNumber: string, exceptId = "") {
  const value = memberNumber.trim().toLocaleLowerCase(DEFAULT_LOCALE);
  if (!value) return undefined;

  return members.find(
    (member) =>
      member.id !== exceptId &&
      member.memberNumber.toLocaleLowerCase(DEFAULT_LOCALE) === value,
  );
}

async function updateMember(
  memberId: string,
  name: string,
  memberNumber: string,
  joinedAt: string,
) {
  const companyId = selectedCompanyId.value;

  try {
    applyMutationSnapshot(
      await backend.updateMember({ memberId, name, memberNumber, joinedAt }),
      companyId,
    );

    notify(
      translate("notifications.memberSaved"),
      translate("notifications.memberSavedMessage", {
        name: name.trim(),
        memberNumber: memberNumber.trim(),
      }),
    );

    return true;
  } catch (error) {
    notify(
      translate("notifications.memberSaveFailed"),
      errorMessage(error),
      "warning",
    );

    return false;
  }
}

/** Search text matched against a member's name and ID Anggota. */
export function matchesMember(search: string, name: string, memberNumber = "") {
  const value = search.trim().toLocaleLowerCase(DEFAULT_LOCALE);

  return (
    !value ||
    name.toLocaleLowerCase(DEFAULT_LOCALE).includes(value) ||
    memberNumber.toLocaleLowerCase(DEFAULT_LOCALE).includes(value)
  );
}

async function previewLoan(input: CreateLoanInput) {
  return backend.previewLoan(input);
}

/** Loans are recorded when they are realised (disbursed through the cash ledger). */
async function createLoan(
  input: CreateLoanInput,
  disburse: PostingOptions = {},
) {
  const companyId = selectedCompanyId.value;

  try {
    applyMutationSnapshot(
      await backend.createLoan({
        ...input,
        disbursement: {
          channel: disburse.channel ?? Channel.Cash,
          ...operationalTimestamp(disburse.businessDate),
        },
      }),
      companyId,
    );

    notify(
      translate("notifications.loanDisbursed"),
      translate("notifications.loanDisbursedMessage"),
    );

    return true;
  } catch (error) {
    notify(
      translate("notifications.loanSaveFailed"),
      errorMessage(error),
      "warning",
    );

    return false;
  }
}

/** Today's date (local time zone) in YYYY-MM-DD format. */
export function todayIso() {
  const now = new Date();
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

// Written by hand rather than with Intl: some WebViews have no Indonesian
// locale data and would store "06 Aug 2026" instead.
const indonesianShortMonths = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "Mei",
  "Jun",
  "Jul",
  "Agu",
  "Sep",
  "Okt",
  "Nov",
  "Des",
];

/** "2026-08-06" -> "06 Agu 2026"; anything else is returned as it is. */
export function formatDate(businessDate: string) {
  const match = businessDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return businessDate;
  const month = indonesianShortMonths[Number(match[2]) - 1];
  return month ? `${match[3]} ${month} ${match[1]}` : businessDate;
}

/** "2026-08-06 03:15:00" (UTC, as SQLite saves it) -> "06 Agu 2026 10.15" in local time. */
export function formatSavedAt(createdAt: string) {
  const saved = new Date(`${createdAt.replace(" ", "T")}Z`);
  if (Number.isNaN(saved.getTime())) return createdAt;
  const pad = (value: number) => String(value).padStart(2, "0");
  const date = `${saved.getFullYear()}-${pad(saved.getMonth() + 1)}-${pad(saved.getDate())}`;
  return `${formatDate(date)} ${pad(saved.getHours())}.${pad(saved.getMinutes())}`;
}

function operationalTimestamp(businessDate = todayIso()) {
  return { businessDate };
}

/** Pengambilan simpanan; setoran simpanan goes through postPayment. */
async function postSavingsWithdrawal(
  savings: Omit<SavingsTransactionInput, "movement">,
  options: PostingOptions = {},
) {
  const input = { ...savings, movement: SavingsMovement.Withdrawal };
  const companyId = selectedCompanyId.value;

  try {
    applyMutationSnapshot(
      await backend.postSavingsWithdrawal({
        ...input,
        channel: options.channel ?? Channel.Cash,
        ...operationalTimestamp(options.businessDate),
      }),
      companyId,
    );

    notify(
      translate("notifications.movementPosted", { movement: input.movement }),
      translate("notifications.movementPostedMessage"),
    );

    return true;
  } catch (error) {
    notify(
      translate("notifications.movementFailed", { movement: input.movement }),
      errorMessage(error),
      "warning",
    );

    return false;
  }
}

async function postPayment(input: PaymentInput, options: PostingOptions = {}) {
  const backendInput = {
    ...input,
    channel: options.channel ?? Channel.Cash,
    ...operationalTimestamp(options.businessDate),
  };

  const companyId = selectedCompanyId.value;

  try {
    applyMutationSnapshot(await backend.postPayment(backendInput), companyId);

    notify(
      translate("notifications.paymentPosted"),
      translate("notifications.paymentPostedMessage", {
        amount: formatCurrency(
          input.principal +
            input.interest +
            (input.loans ?? []).reduce(
              (sum, line) => sum + line.principal + line.interest,
              0,
            ) +
            (input.pokok ?? 0) +
            input.wajib +
            input.voluntary,
        ),
      }),
    );

    return true;
  } catch (error) {
    notify(
      translate("notifications.paymentFailed"),
      errorMessage(error),
      "warning",
    );

    return false;
  }
}

async function loadFinancialParameters() {
  try {
    const companyId = selectedCompanyId.value;

    const parameters = await queryClient.fetchQuery({
      queryKey: queryKeys.parameters(companyId),
      queryFn: () => backend.getFinancialParameters(companyId),
    });

    if (companyId === selectedCompanyId.value) {
      Object.assign(financialParameters, parameters);
    }

    return true;
  } catch (error) {
    notify(
      translate("notifications.parametersLoadFailed"),
      errorMessage(error),
      "warning",
    );

    return false;
  }
}

async function postCashEntry(
  input: CashEntryInput,
  options: PostingOptions = {},
) {
  const companyId = selectedCompanyId.value;

  try {
    applyMutationSnapshot(
      await backend.postCashEntry({
        ...input,
        channel: options.channel ?? Channel.Cash,
        ...operationalTimestamp(options.businessDate),
      }),
      companyId,
    );

    notify(
      translate("notifications.paymentPosted"),
      `${input.description} · ${formatCurrency(input.amount)}`,
    );

    return true;
  } catch (error) {
    notify(
      translate("notifications.paymentFailed"),
      errorMessage(error),
      "warning",
    );

    return false;
  }
}

async function getCashBook(year: number, channel: Channel) {
  const companyId = selectedCompanyId.value;

  return queryClient.fetchQuery({
    queryKey: queryKeys.cashBook(companyId, year, channel),
    queryFn: () => backend.getCashBook(year, channel, companyId),
  });
}

async function reverseTransaction(
  transaction: Pick<Transaction, "id" | "date" | "description" | "amount">,
) {
  const companyId = selectedCompanyId.value;

  try {
    applyMutationSnapshot(
      await backend.reverseTransaction({
        id: transaction.id,
        ...operationalTimestamp(),
      }),
      companyId,
    );

    notify(
      translate("notifications.reversalPosted"),
      translate("notifications.reversalPostedMessage", {
        date: formatDate(transaction.businessDate),
        description: transaction.description,
        amount: formatCurrency(transaction.amount),
      }),
      "warning",
    );

    return true;
  } catch (error) {
    notify(
      translate("notifications.reversalFailed"),
      errorMessage(error),
      "warning",
    );

    return false;
  }
}

/** What Hapus of `id` cancels; null if it cannot be loaded. */
async function getTransactionGroup(id: string) {
  try {
    return await backend.getTransactionGroup(id);
  } catch (error) {
    notify(
      translate("notifications.reversalFailed"),
      errorMessage(error),
      "warning",
    );

    return null;
  }
}

const emptyMonthlyLedger: MonthlyLedger = {
  loanIncentiveRate: 0,
  savingsIncentiveRate: 0,
  sittingAllowance: 0,
  periods: [],
  savings: [],
  loans: [],
};

/** This month as `YYYY-MM`. */
export function currentPeriod(today = new Date()) {
  return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}`;
}

/** Shared reports are cached separately for each company and reporting year.
 * The months run through the current one, even before its transactions are
 * recorded, so its installments count toward arrears. */
export function useMonthlyLedger(yearOffset = 0) {
  const through = currentPeriod();

  const query = useQuery(
    computed(() => {
      const companyId = selectedCompanyId.value;
      const year = selectedYear.value + yearOffset;

      return {
        queryKey: queryKeys.monthlyLedger(companyId, year, through),
        queryFn: () => backend.getMonthlyLedger(year, companyId, through),
      };
    }),
  );

  watch(query.error, (error) => {
    if (error)
      notify(
        translate("notifications.refreshFailed"),
        errorMessage(error),
        "warning",
      );
  });

  return {
    monthlyLedger: computed(() => query.data.value ?? emptyMonthlyLedger),
    monthlyLedgerLoading: query.isPending,
  };
}

/** Typed Neraca lines of a book year and the rincian behind them, by key. */
interface BalanceSheetData {
  items: Record<string, number>;
  details: Record<string, BalanceSheetDetail[]>;
  /** Earlier book years added up: typed lines by key. */
  priorItems: Record<string, number>;
  /** Buku Kas (KAS) components before the book year, by type. */
  priorCategories: Record<string, number>;
}

/** The typed Neraca of the selected book year (or the one `yearOffset` from
 * it): lines and rincian come from one query. */
function useBalanceSheet(yearOffset: number) {
  return useBalanceSheetOf(() => selectedYear.value + yearOffset);
}

/** The typed Neraca lines and rincian of book year `year`. */
export function useBalanceSheetOf(year: () => number) {
  const query = useQuery(
    computed(() => {
      const companyId = selectedCompanyId.value;
      const bookYear = year();

      return {
        queryKey: queryKeys.balanceSheet(companyId, bookYear),
        queryFn: () => backend.getBalanceSheet(bookYear, companyId),
      };
    }),
  );

  watch(query.error, (error) => {
    if (error)
      notify("Pos neraca gagal dimuat", errorMessage(error), "warning");
  });

  return query;
}

/** Neraca lines typed for the selected book year (or the one `yearOffset`
 * from it), by key. */
export function useBalanceSheetItems(yearOffset = 0) {
  const query = useBalanceSheet(yearOffset);

  return {
    balanceSheetItems: computed(() => query.data.value?.items ?? {}),
  };
}

/** Earlier book years of the selected one (or the one `yearOffset` from it)
 * added up, for the lines carried from the Neraca of last year. */
export function useBalanceSheetPrior(yearOffset = 0) {
  const query = useBalanceSheet(yearOffset);

  return {
    balanceSheetPrior: computed(() => ({
      items: query.data.value?.priorItems ?? {},
      categories: query.data.value?.priorCategories ?? {},
    })),
  };
}

/** One row of the rincian of a typed Neraca line (Piutang Lainnya: a Bon
 * Sementara and the date it was borrowed). */
export interface BalanceSheetDetail {
  name: string;
  /** Negative for a deduction, e.g. "Bayar dari SHU". */
  amount: number;
  /** "YYYY-MM-DD", or null when unknown. */
  loanDate: string | null;
  note: string;
  /** Piutang Lainnya: the key of a bon, kept so its payments stay linked. */
  bonKey?: string | null;
}

/** Rincian of the typed Neraca lines of the selected book year, by key. */
export function useBalanceSheetDetails(yearOffset = 0) {
  const query = useBalanceSheet(yearOffset);

  return {
    balanceSheetDetails: computed(() => query.data.value?.details ?? {}),
  };
}

/** Saves the typed Neraca lines of a book year and the lists behind lines
 * such as Piutang Lainnya and Aktiva Tetap (each line becomes its total). */
/** Saves the typed lines and lists of `year`; returns why it failed, or
 * undefined once saved. */
async function setBalanceSheetItems(
  year: number,
  items: Record<string, number>,
  details: Record<string, BalanceSheetDetail[]> = {},
): Promise<string | undefined> {
  const companyId = selectedCompanyId.value;

  try {
    // One save: the lines and their rincian are stored together or not at all.
    await backend.setBalanceSheet({ year, items, details });

    // Later years carry this year's lines as their opening.
    await queryClient.invalidateQueries({
      queryKey: queryKeys.company(companyId),
      predicate: (query) =>
        query.queryKey[2] === "balance-sheet" &&
        Number(query.queryKey[3]) >= year,
    });

    notify("Pos neraca disimpan", `Tahun buku ${year}.`);
    return undefined;
  } catch (error) {
    // Returned too: the toast goes away, the caller can keep showing why.
    const message = errorMessage(error);
    notify("Pos neraca gagal disimpan", message, "warning");
    return message;
  }
}

export function useCashBook(channel: Channel, yearOffset = 0) {
  return useCashBookOf(channel, () => selectedYear.value + yearOffset);
}

/** Buku Kas (or Kas Buku Tabungan) of book year `year`. */
export function useCashBookOf(channel: Channel, year: () => number) {
  const query = useQuery(
    computed(() => {
      const companyId = selectedCompanyId.value;
      const bookYear = year();

      return {
        queryKey: queryKeys.cashBook(companyId, bookYear, channel),
        queryFn: () => backend.getCashBook(bookYear, channel, companyId),
      };
    }),
  );

  watch(query.error, (error) => {
    if (error) notify("Buku kas gagal dimuat", errorMessage(error), "warning");
  });

  return { cashBook: query.data, loadingBook: query.isPending };
}

const monthNames = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
];

/** Monthly interest rounded up to a whole rupiah, as the backend's
 * `round_up_interest`. */
export const roundUpInterest = (value: number) =>
  Math.max(0, Math.ceil(value - 1e-9));

/** Angsuran pokok / bulan of a loan: the one typed for it, otherwise
 * ROUNDUP(plafond / jangka waktu, -3) as in PINJAMAN BULANAN. */
export const principalInstallmentOf = (
  loan: Pick<Loan, "plafond" | "tenor" | "principalInstallment">,
) =>
  loan.principalInstallment ??
  (loan.tenor > 0 ? Math.ceil(loan.plafond / loan.tenor / 1000) * 1000 : 0);

/** "2026-09" -> "September 2026". */
export function formatPeriod(period: string) {
  const [year, month] = period.split("-").map(Number);
  return `${monthNames[month - 1] ?? period} ${year}`;
}

/** Month before the period, e.g. "2026-01" -> "December 2025" (localized). */
export function formatPreviousPeriod(period: string) {
  const [year, month] = period.split("-").map(Number);

  return month === 1
    ? `${monthNames[11]} ${year - 1}`
    : `${monthNames[month - 2]} ${year}`;
}

/** "Pinjaman Bulanan Menurun · Januari 2026 · Rp 25.000.000". */
export function formatLoanLabel(loan: Loan) {
  const month = /^\d{4}-\d{2}/.test(loan.realizationDate)
    ? formatPeriod(loan.realizationDate.slice(0, 7))
    : loan.realizationDate;

  const kind = ["Pinjaman", loan.loanType, loan.interestType]
    .filter(Boolean)
    .join(" ");

  return [kind, month, formatCurrency(loan.plafond)]
    .filter(Boolean)
    .join(" · ");
}

/** "2026-09-02" -> "02-09-2026"; empty input becomes "". */
export function formatSheetDate(value: string) {
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return match ? `${match[3]}-${match[2]}-${match[1]}` : value;
}

/** Spreadsheet-style numbers: periods for thousands, parentheses for negatives, "-" for zero. */
const sheetNumberFormatter = new Intl.NumberFormat(DEFAULT_LOCALE, {
  maximumFractionDigits: 0,
});

export function formatSheetNumber(value: number) {
  if (!value) return "-";
  const formatted = sheetNumberFormatter.format(Math.abs(value));
  return value < 0 ? `(${formatted})` : formatted;
}

/** An incentive rate (a fraction) as a percentage: 0.0365 → "3,65%". */
export const formatRate = (rate: number) =>
  `${(rate * 100).toLocaleString("id-ID", { maximumFractionDigits: 2 })}%`;

export function formatCurrency(value: number, compact = false) {
  return new Intl.NumberFormat(DEFAULT_LOCALE, {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
    notation: compact ? "compact" : "standard",
  }).format(value);
}

export type IncentiveKind = "loan" | "savings";

/** Saves the Insentif Pinjaman or Insentif Simpanan rate (in percent) of a year. */
async function setIncentiveRate(
  kind: IncentiveKind,
  year: number,
  percent: number,
) {
  const companyId = selectedCompanyId.value;
  const label = kind === "loan" ? "Insentif pinjaman" : "Insentif simpanan";

  try {
    await backend.setIncentiveRates({
      year,
      [kind === "loan" ? "loanIncentiveRate" : "savingsIncentiveRate"]:
        percent / 100,
    });

    // Later years without their own rate inherit this one.
    await queryClient.invalidateQueries({
      queryKey: ["company", companyId, "monthly-ledger"],
      predicate: (query) => Number(query.queryKey[3]) >= year,
    });

    notify(`${label} disimpan`, `Tahun ${year}: ${percent}%.`);
    return true;
  } catch (error) {
    notify(`${label} gagal disimpan`, errorMessage(error), "warning");
    return false;
  }
}

/** Saves the form parameters (Pengaturan) from their effective date. */
async function setFinancialParameters(input: SetFinancialParametersInput) {
  const companyId = selectedCompanyId.value;

  try {
    await backend.setFinancialParameters(input);
    await queryClient.invalidateQueries({
      queryKey: queryKeys.parameters(companyId),
    });
    await loadFinancialParameters();

    notify("Pengaturan disimpan", `Berlaku sejak ${input.effectiveDate}.`);
    return true;
  } catch (error) {
    notify("Pengaturan gagal disimpan", errorMessage(error), "warning");
    return false;
  }
}

/** Saves the uang duduk + uang makan per anggota (in rupiah) of a year. */
async function setSittingAllowance(year: number, amount: number) {
  const companyId = selectedCompanyId.value;

  try {
    await backend.setIncentiveRates({ year, sittingAllowance: amount });

    // Later years without their own amount inherit this one.
    await queryClient.invalidateQueries({
      queryKey: ["company", companyId, "monthly-ledger"],
      predicate: (query) => Number(query.queryKey[3]) >= year,
    });

    notify("Uang duduk disimpan", `Tahun ${year}: ${formatCurrency(amount)}.`);
    return true;
  } catch (error) {
    notify("Uang duduk gagal disimpan", errorMessage(error), "warning");
    return false;
  }
}

export const useKoperasiStore = () => ({
  members,
  loans,
  savingsBalances,
  nonMemberSavers,
  transactions,
  totals,
  loading,
  refreshing,
  backendError,
  financialParameters,
  toasts,
  companies,
  configuredCompanyId,
  selectedCompanyId,
  selectedYear,
  yearOptions,
  initialize,
  selectCompany,
  refresh,
  notify,
  addMember,
  updateMember,
  setIncentiveRate,
  setSittingAllowance,
  setFinancialParameters,
  setBalanceSheetItems,
  memberNumberOwner,
  nextMemberNumber,
  previewLoan,
  createLoan,
  postSavingsWithdrawal,
  postPayment,
  reverseTransaction,
  getTransactionGroup,
  postCashEntry,
  getCashBook,
  exportXlsx,
  openExportFolder,
  databaseLocation: backend.databaseLocation,
  exportDatabase,
  importDatabase,
  snapshotVersion,
  loadFinancialParameters,
});
