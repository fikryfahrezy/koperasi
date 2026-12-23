<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { PencilLine, X } from "lucide-vue-next";
import ExportButton from "../components/ExportButton.vue";
import BalanceSheetListPanel from "../components/BalanceSheetListPanel.vue";
import SheetAmountInput from "../components/SheetAmountInput.vue";
import PageHeader from "../components/PageHeader.vue";
import PageTitleTabs from "../components/PageTitleTabs.vue";
import BreakdownSheet from "../components/BreakdownSheet.vue";
import TAccountBox from "../components/TAccountBox.vue";
import UiSelect from "../components/UiSelect.vue";
import { useBalanceSheetDrafts } from "../composables/useBalanceSheetDrafts";
import { useWorkspacePageState } from "../composables/useWorkspacePageState";
import {
  adjustmentLines,
  BalanceSheetItem,
  balanceSheetAt,
  cashAndBankAt,
  openOtherLoans,
  otherLoansPerPerson,
  previousYearLedger,
  sheetRows,
  shuDistribution,
} from "../balance-sheet";
import { balanceSheetSheet } from "../balance-sheet-export";

import {
  type BalanceSheetDetail,
  Channel,
  formatPeriod,
  formatSheetNumber,
  useBalanceSheetDetails,
  useBalanceSheetItems,
  useBalanceSheetPrior,
  useCashBook,
  useKoperasiStore,
  useMonthlyLedger,
} from "../store/koperasi";

const pageState = useWorkspacePageState("/balance-sheet");

const BalanceSheetView = {
  Sheet: "sheet",
  Adjustments: "adjustments",
  Breakdown: "breakdown",
} as const;
type BalanceSheetView =
  (typeof BalanceSheetView)[keyof typeof BalanceSheetView];

const view = pageState.field<BalanceSheetView>(
  "view",
  () => BalanceSheetView.Sheet,
);

const viewTabs = [
  { value: BalanceSheetView.Sheet, label: "Neraca" },
  { value: BalanceSheetView.Adjustments, label: "Neraca Penyesuaian" },
  { value: BalanceSheetView.Breakdown, label: "Rincian" },
];
const { loans, selectedYear, refresh } = useKoperasiStore();
const { monthlyLedger, monthlyLedgerLoading } = useMonthlyLedger();
const { cashBook } = useCashBook(Channel.Cash);
const { balanceSheetItems } = useBalanceSheetItems();
// The first column is 31 Desember of the year before, as in the sheet.
const { monthlyLedger: previousLedger } = useMonthlyLedger(-1);
const { cashBook: previousCashBook } = useCashBook(Channel.Cash, -1);
const { balanceSheetItems: previousItems } = useBalanceSheetItems(-1);
const { balanceSheetDetails } = useBalanceSheetDetails();
const { balanceSheetDetails: previousDetails } = useBalanceSheetDetails(-1);
const { balanceSheetPrior } = useBalanceSheetPrior();
const { balanceSheetPrior: previousPrior } = useBalanceSheetPrior(-1);

// Catatan "Piutang Lainnya (Bon Sementara) terdiri": what is left per person
// at the end of the month shown; bons that are Lunas are left out (Uraian
// still lists them).
const otherLoans = computed(() =>
  otherLoansPerPerson(
    balanceSheetDetails.value[BalanceSheetItem.OtherLoans] ?? [],
    cashAndBankAt(selectedPeriod.value, cashBook.value).postedRows,
  ),
);
const otherLoansByName = computed(() => otherLoans.value.byName);
const sumParts = (parts: { amount: number }[]) =>
  parts.reduce((total, part) => total + part.amount, 0);
const unmatchedLent = computed(() =>
  sumParts(otherLoans.value.unlinked.filter((part) => part.amount > 0)),
);
const unmatchedRepaid = computed(
  () => -sumParts(otherLoans.value.unlinked.filter((part) => part.amount < 0)),
);

// The Catatan list being edited (Piutang Lainnya), if any.
const editing = ref<BalanceSheetItem | null>(null);

const {
  hasChanges,
  withDraftItems,
  withDraftLists,
  columnYears,
  commitCell,
  setList,
  renamePos,
  addPos,
  removePos,
  savingChanges,
  saveError,
  saveChanges,
  discardChanges,
} = useBalanceSheetDrafts({
  year: selectedYear,
  previousDetails,
  details: balanceSheetDetails,
});

const sumOf = (entries: { amount: number }[] | [string, number][]) =>
  entries.reduce(
    (total, entry) => total + (Array.isArray(entry) ? entry[1] : entry.amount),
    0,
  );

const periods = computed(() => [...monthlyLedger.value.periods].sort());
// Empty means the last month of the year shown.
const period = pageState.field("period", () => "");

watch(periods, (list) => {
  if (period.value && !list.includes(period.value)) period.value = "";
});

const selectedPeriod = computed(
  () => period.value || periods.value[periods.value.length - 1] || "",
);

const periodOptions = computed(() =>
  [...periods.value]
    .reverse()
    .map((value) => ({ value, label: formatPeriod(value) })),
);

const previousPeriod = computed(() => `${selectedYear.value - 1}-12`);

const current = computed(() =>
  balanceSheetAt(
    selectedPeriod.value,
    monthlyLedger.value,
    cashBook.value,
    loans,
    withDraftItems(selectedYear.value, balanceSheetItems.value),
    withDraftLists(selectedYear.value, balanceSheetDetails.value),
    balanceSheetPrior.value,
  ),
);

const previous = computed(() =>
  balanceSheetAt(
    previousPeriod.value,
    // Last year without transactions (2025 removed): its balances are this
    // year's openings.
    previousYearLedger(
      previousLedger.value,
      monthlyLedger.value,
      previousPeriod.value,
    ),
    previousCashBook.value,
    loans,
    withDraftItems(selectedYear.value - 1, previousItems.value),
    withDraftLists(selectedYear.value - 1, previousDetails.value),
    previousPrior.value,
  ),
);

const rows = computed(() =>
  sheetRows([previous.value, current.value], { newRows: true }),
);
// The export keeps the layout of the RAT report, without the empty rows.
const exportRows = computed(() => sheetRows([previous.value, current.value]));

// Tab Rincian: the month shown, unsaved changes included.
const breakdownSides = computed(() => [
  {
    title: "AKTIVA",
    sections: current.value.assets,
    totalLabel: "TOTAL AKTIVA",
    total: current.value.totalAssets,
  },
  {
    title: "PASIVA",
    sections: current.value.liabilities,
    totalLabel: "TOTAL PASIVA",
    total: current.value.totalLiabilities,
  },
]);

// Tab Neraca Penyesuaian: the funds and reserves of the month shown, each as
// a box of saldo, tambahan saat RAT, and pemakaian from Buku Kas.
// Bagan Laba / Rugi (SHU): Laba Tahun of last year's Neraca, as split at
// the RAT this year.
const shuBox = computed(() => {
  const shu =
    previous.value.liabilities
      .flatMap((section) => section.lines)
      .find((line) => line.id === "net-income")?.amount ?? 0;

  return shu ? shuDistribution(shu, selectedYear.value) : undefined;
});

const adjustments = computed(() =>
  adjustmentLines(current.value, selectedYear.value),
);

// Potongan of a fund in the year shown (as the sheet writes a deduction
// under a box): the amount taken off, with or without "-", saved with Simpan.
const deductionsOf = (key: string) =>
  withDraftLists(selectedYear.value, balanceSheetDetails.value)[key] ?? [];

function setDeductions(key: string, list: BalanceSheetDetail[]) {
  setList(selectedYear.value, key as BalanceSheetItem, list);
}

function changeDeduction(
  key: string,
  index: number,
  change: Partial<BalanceSheetDetail>,
) {
  setDeductions(
    key,
    deductionsOf(key).map((deduction, at) =>
      at === index ? { ...deduction, ...change } : deduction,
    ),
  );
}

// From the empty row of a box: its keterangan or its amount typed.
function addDeduction(
  key: string,
  { name = "", amount = 0 }: { name?: string; amount?: number },
) {
  setDeductions(key, [
    ...deductionsOf(key),
    { name, amount, loanDate: null, note: "" },
  ]);
}

function removeDeduction(key: string, index: number) {
  setDeductions(
    key,
    deductionsOf(key).filter((_, at) => at !== index),
  );
}

const differences = computed(() => [
  previous.value.difference,
  current.value.difference,
]);

const lastDay = (value: string) => {
  const [year, month] = value.split("-").map(Number);
  if (!year) return "";
  return `${new Date(year, month, 0).getDate()} ${formatPeriod(value)}`;
};

const columnLabel = (value: string) => {
  const [year, month] = value.split("-").map(Number);

  return new Date(year, month - 1, 1)
    .toLocaleDateString("en-US", {
      month: "short",
      year: "2-digit",
    })
    .replace(" ", "-");
};

const columns = computed(() => [
  columnLabel(previousPeriod.value),
  columnLabel(selectedPeriod.value),
]);

const COMPANY = "KOPERASI PENSIUNAN BRI BINA SEJAHTERA";

// The Neraca shown, unsaved changes included, as NERACA of BUKU KAS HARIAN.
const exportSheet = () => {
  const position = lastDay(selectedPeriod.value).toUpperCase();

  return balanceSheetSheet({
    company: COMPANY,
    position,
    periods: [previousPeriod.value, selectedPeriod.value],
    rows: exportRows.value,
    notes: {
      nonMemberByRecommender: current.value.nonMemberByRecommender,
      otherLoans: openOtherLoans(
        balanceSheetDetails.value[BalanceSheetItem.OtherLoans] ?? [],
        otherLoans.value.statuses,
        otherLoans.value.unapplied,
      ),
    },
    fileName: `NERACA POSISI ${position}.xlsx`,
  });
};
</script>

<template>
  <div class="page-stack balance-page">
    <PageHeader title="Neraca" :refresh="refresh">
      <template #title>
        <PageTitleTabs v-model="view" label="Neraca" :tabs="viewTabs" />
      </template>
      <template #before-actions>
        <UiSelect
          v-if="periods.length"
          v-model="period"
          :options="periodOptions"
          label="Bulan"
          aria-label="Bulan"
          variant="toolbar"
        />
      </template>
      <template #actions>
        <ExportButton
          v-if="periods.length && view === BalanceSheetView.Sheet"
          :sheet="exportSheet"
        />
      </template>
    </PageHeader>

    <section
      v-if="monthlyLedgerLoading && !periods.length"
      class="panel balance-empty"
    >
      Memuat data…
    </section>
    <section v-else-if="!periods.length" class="panel balance-empty">
      <strong>Belum ada data untuk {{ selectedYear }}</strong>
    </section>

    <template v-else-if="view === BalanceSheetView.Adjustments">
      <section class="panel adjustments">
        <header class="adjustments__title">
          <strong>NERACA PENYESUAIAN</strong>
          <u>POSISI {{ lastDay(selectedPeriod).toUpperCase() }}</u>
        </header>
        <div v-if="shuBox" class="adjustments__box adjustments__box--shu">
          <TAccountBox
            :label="shuBox.label"
            :amount="shuBox.amount"
            :parts="shuBox.parts"
          />
        </div>
        <div
          v-for="line in adjustments"
          :key="line.id"
          class="adjustments__box"
        >
          <TAccountBox
            :label="line.label"
            :amount="line.amount"
            :parts="line.parts"
            editable
            @change="(at, change) => changeDeduction(line.id, at, change)"
            @remove="(at) => removeDeduction(line.id, at)"
            @add="(added) => addDeduction(line.id, added)"
          />
        </div>
      </section>
      <div v-if="hasChanges" class="balance-changes" role="status">
        <span>
          Ada perubahan yang belum disimpan.
          <small v-if="saveError" class="balance-changes__error">
            Gagal disimpan — {{ saveError }}
          </small>
        </span>
        <button
          class="button"
          type="button"
          :disabled="savingChanges"
          @click="discardChanges"
        >
          Batal
        </button>
        <button
          class="button button--primary"
          type="button"
          :disabled="savingChanges"
          @click="saveChanges"
        >
          {{ savingChanges ? "Menyimpan..." : "Simpan" }}
        </button>
      </div>
    </template>

    <template v-else-if="view === BalanceSheetView.Breakdown">
      <p v-if="hasChanges" class="balance-check" role="status">
        Rincian ini memakai perubahan yang belum disimpan. Simpan di tab Neraca.
      </p>
      <BreakdownSheet
        title="RINCIAN NERACA"
        :position="lastDay(selectedPeriod).toUpperCase()"
        :sides="breakdownSides"
      />
    </template>

    <template v-else>
      <p v-if="current.difference !== 0" class="balance-check" role="status">
        Belum seimbang: aktiva − pasiva =
        <strong>{{ formatSheetNumber(current.difference) }}</strong> per
        {{ lastDay(selectedPeriod) }}. Periksa pos neraca {{ selectedYear }}
        dan kategori biaya di Buku Kas.
      </p>

      <section class="panel balance-sheet">
        <header class="balance-sheet__title">
          <h2>{{ COMPANY }}</h2>
          <strong>NERACA</strong>
          <u>POSISI {{ lastDay(selectedPeriod).toUpperCase() }}</u>
        </header>
        <div class="balance-sheet__scroll">
          <table class="balance-table">
            <colgroup>
              <col class="balance-table__label" />
              <col class="balance-table__amount" />
              <col class="balance-table__amount" />
              <col class="balance-table__label" />
              <col class="balance-table__amount" />
              <col class="balance-table__amount" />
            </colgroup>
            <thead>
              <tr>
                <th colspan="3">AKTIVA</th>
                <th colspan="3">PASIVA</th>
              </tr>
              <tr>
                <th>URAIAN</th>
                <th v-for="label in columns" :key="`a-${label}`">
                  {{ label }}
                </th>
                <th>URAIAN</th>
                <th v-for="label in columns" :key="`p-${label}`">
                  {{ label }}
                </th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="(row, index) in rows"
                :key="index"
                :class="{
                  'balance-table__grand': index === rows.length - 1,
                }"
              >
                <template
                  v-for="(cell, side) in [row.left, row.right]"
                  :key="side"
                >
                  <template v-if="cell.kind === 'heading'">
                    <td class="balance-table__heading">
                      {{ cell.label }}
                    </td>
                    <td></td>
                    <td></td>
                  </template>
                  <!-- The empty row of a group: typing a name or an amount
                       adds a pos, and a new empty row follows it. -->
                  <template v-else-if="cell.kind === 'line' && cell.newPos">
                    <td>
                      <div class="balance-table__pos">
                        <span>{{ cell.number }}.</span>
                        <input
                          class="balance-table__pos-name"
                          value=""
                          placeholder="Pos baru"
                          aria-label="Nama pos baru"
                          @keydown.enter.prevent="
                            ($event.target as HTMLInputElement).blur()
                          "
                          @keydown.esc.prevent="
                            ($event.target as HTMLInputElement).value = '';
                            ($event.target as HTMLInputElement).blur();
                          "
                          @change="
                            addPos(cell.listKey!, {
                              name: ($event.target as HTMLInputElement).value,
                            });
                            ($event.target as HTMLInputElement).value = '';
                          "
                        />
                      </div>
                    </td>
                    <td
                      v-for="(amount, column) in cell.amounts"
                      :key="column"
                      class="num-cell"
                    >
                      <SheetAmountInput
                        :value="amount"
                        :label="`Pos baru ${columnYears[column]}`"
                        @commit="
                          (value) =>
                            addPos(cell.listKey!, { column, amount: value })
                        "
                      />
                    </td>
                  </template>
                  <template v-else-if="cell.kind === 'line'">
                    <td v-if="cell.listKey">
                      <div class="balance-table__pos">
                        <span>{{ cell.number }}.</span>
                        <input
                          class="balance-table__pos-name"
                          :value="cell.name"
                          aria-label="Nama pos"
                          title="Klik untuk mengganti nama"
                          @keydown.enter.prevent="
                            ($event.target as HTMLInputElement).blur()
                          "
                          @keydown.esc.prevent="
                            ($event.target as HTMLInputElement).value =
                              cell.name;
                            ($event.target as HTMLInputElement).blur();
                          "
                          @change="
                            renamePos(
                              cell.listKey,
                              cell.name,
                              ($event.target as HTMLInputElement).value,
                            )
                          "
                        />
                        <button
                          class="balance-table__pos-remove"
                          type="button"
                          :aria-label="`Hapus pos ${cell.name}`"
                          @click="removePos(cell.listKey, cell.name)"
                        >
                          <X :size="12" />
                        </button>
                      </div>
                    </td>
                    <td v-else>{{ cell.label }}</td>
                    <td
                      v-for="(amount, column) in cell.amounts"
                      :key="column"
                      class="num-cell"
                    >
                      <SheetAmountInput
                        v-if="cell.edits[column]"
                        :value="amount"
                        :label="`${cell.label} ${columnYears[column]}`"
                        @commit="
                          (value) =>
                            commitCell(cell.edits[column]!, column, value)
                        "
                      />
                      <template v-else>{{ formatSheetNumber(amount) }}</template
                      ><sup v-if="cell.estimated[column]">*</sup>
                    </td>
                  </template>
                  <template v-else-if="cell.kind === 'total'">
                    <td class="balance-table__total">{{ cell.label }}</td>
                    <td
                      v-for="(amount, column) in cell.amounts"
                      :key="column"
                      class="num-cell balance-table__total"
                    >
                      {{ formatSheetNumber(amount) }}
                    </td>
                  </template>
                  <template v-else>
                    <td></td>
                    <td></td>
                    <td></td>
                  </template>
                </template>
              </tr>
              <tr class="balance-table__difference">
                <td colspan="3"></td>
                <td>Selisih aktiva − pasiva</td>
                <td
                  v-for="(amount, column) in differences"
                  :key="column"
                  class="num-cell"
                >
                  {{ amount === 0 ? "0" : formatSheetNumber(amount) }}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <div v-if="hasChanges" class="balance-changes" role="status">
          <span>
            Ada perubahan yang belum disimpan.
            <small v-if="saveError" class="balance-changes__error">
              Gagal disimpan — {{ saveError }}
            </small>
          </span>
          <button
            class="button"
            type="button"
            :disabled="savingChanges"
            @click="discardChanges"
          >
            Batal
          </button>
          <button
            class="button button--primary"
            type="button"
            :disabled="savingChanges"
            @click="saveChanges"
          >
            {{ savingChanges ? "Menyimpan..." : "Simpan" }}
          </button>
        </div>
        <div class="balance-notes">
          <strong>Catatan :</strong>
          <table
            v-if="current.nonMemberByRecommender.length"
            class="balance-notes__table"
          >
            <caption>
              Piutang Non Anggota (Rekomendasi)
            </caption>
            <tbody>
              <tr
                v-for="(entry, index) in current.nonMemberByRecommender"
                :key="entry.recommender"
              >
                <td>
                  {{ index + 1 }}.
                  {{ entry.recommender || "Belum ada rekomendasi" }}
                </td>
                <td class="num-cell">{{ formatSheetNumber(entry.amount) }}</td>
              </tr>
            </tbody>
            <tfoot>
              <tr>
                <td></td>
                <td class="num-cell">
                  {{ formatSheetNumber(sumOf(current.nonMemberByRecommender)) }}
                </td>
              </tr>
            </tfoot>
          </table>
          <BalanceSheetListPanel
            v-if="editing === BalanceSheetItem.OtherLoans"
            :item-key="BalanceSheetItem.OtherLoans"
            title="Piutang Lainnya"
            @done="editing = null"
          />
          <table v-else class="balance-notes__table">
            <caption>
              Piutang Lainnya (Bon Sementara) terdiri :
              <button
                class="balance-notes__edit"
                type="button"
                @click="editing = BalanceSheetItem.OtherLoans"
              >
                <PencilLine :size="13" /> Uraian
              </button>
            </caption>
            <tbody>
              <tr
                v-for="([name, amount], index) in otherLoansByName"
                :key="name"
              >
                <td>{{ index + 1 }}. {{ name }}</td>
                <td class="num-cell">{{ formatSheetNumber(amount) }}</td>
              </tr>
              <tr v-if="!otherLoansByName.length">
                <td colspan="2" class="balance-notes__empty">Belum diisi</td>
              </tr>
              <tr v-if="unmatchedLent">
                <td>Kas Bon {{ selectedYear }} lainnya (Buku Kas)</td>
                <td class="num-cell">
                  {{ formatSheetNumber(unmatchedLent) }}
                </td>
              </tr>
              <tr v-if="unmatchedRepaid">
                <td>Bayar Kas Bon {{ selectedYear }} tanpa bon (Buku Kas)</td>
                <td class="num-cell">
                  {{ formatSheetNumber(-unmatchedRepaid) }}
                </td>
              </tr>
            </tbody>
            <tfoot>
              <tr>
                <td></td>
                <td class="num-cell">
                  {{
                    formatSheetNumber(
                      sumOf(otherLoansByName) + unmatchedLent - unmatchedRepaid,
                    )
                  }}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </section>

      <section class="panel balance-income">
        <h2>Laba Bersih s/d {{ formatPeriod(selectedPeriod) }}</h2>
        <table class="balance-income__table">
          <tbody>
            <tr>
              <td>Pendapatan bunga pinjaman</td>
              <td class="num-cell">
                {{ formatSheetNumber(current.income.interest) }}
              </td>
            </tr>
            <tr>
              <td>Pendapatan provisi pinjaman</td>
              <td class="num-cell">
                {{ formatSheetNumber(current.income.provision) }}
              </td>
            </tr>
            <tr v-if="current.income.otherIncome !== 0">
              <td>Pendapatan lainnya</td>
              <td class="num-cell">
                {{ formatSheetNumber(current.income.otherIncome) }}
              </td>
            </tr>
            <tr v-for="expense in current.income.expenses" :key="expense.label">
              <td>{{ expense.label }}</td>
              <td class="num-cell">
                {{ formatSheetNumber(-expense.amount) }}
              </td>
            </tr>
          </tbody>
          <tfoot>
            <tr>
              <td>Laba Bersih</td>
              <td class="num-cell">
                {{ formatSheetNumber(current.income.netIncome) }}
              </td>
            </tr>
            <tr v-if="current.income.typedNetIncome !== undefined">
              <td>Laba di Neraca (isian dari sheet)</td>
              <td class="num-cell">
                {{ formatSheetNumber(current.income.typedNetIncome) }}
              </td>
            </tr>
          </tfoot>
        </table>
      </section>
    </template>
  </div>
</template>

<style scoped>
.balance-page {
  gap: 12px;
  padding-bottom: 16px;
}
.balance-empty {
  padding: 32px;
  color: var(--muted);
  text-align: center;
}
.balance-check {
  margin: 0;
  padding: 10px 14px;
  border: 1px solid var(--line);
  border-left: 3px solid var(--amber);
  background: var(--amber-soft);
  font-size: 12px;
}
.balance-sheet {
  padding: 18px 20px;
  min-width: 0;
}
.balance-sheet__title {
  display: grid;
  justify-items: center;
  gap: 4px;
  margin-bottom: 14px;
  font-size: 13px;
}
.balance-sheet__title h2 {
  margin: 0;
  color: var(--green);
  font-size: 17px;
  font-weight: 600;
}
.balance-sheet__scroll {
  overflow-x: auto;
}
.balance-table {
  width: 100%;
  min-width: 900px;
  border-collapse: collapse;
  font-size: 12px;
}
.balance-table__label {
  width: 26%;
}
.balance-table__amount {
  width: 12%;
}
.balance-table th,
.balance-table td {
  padding: 5px 7px;
  border: 1px solid var(--line-strong);
}
.balance-table thead th {
  font-style: italic;
  font-weight: 800;
  text-align: center;
}
.balance-table td:nth-child(4) {
  border-left: 2px solid var(--ink);
}
.balance-table__heading {
  font-style: italic;
  font-weight: 800;
  text-decoration: underline;
}
.balance-table__total {
  font-style: italic;
  font-weight: 800;
}
.balance-table__grand td {
  border-top: 2px solid var(--ink);
  border-bottom: 3px double var(--ink);
}
.balance-table__difference td {
  border: 0;
  color: var(--muted);
  font-style: italic;
}
.balance-table sup {
  color: var(--amber);
}
.balance-notes {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: 8px 48px;
  margin-top: 16px;
  font-size: 12px;
}
.balance-notes > strong {
  flex-basis: 100%;
}
.balance-notes__table {
  width: min(420px, 100%);
  border-collapse: collapse;
}
.balance-notes__table caption {
  padding-bottom: 4px;
  font-style: italic;
  font-weight: 700;
  text-align: left;
}
.balance-table__pos {
  display: flex;
  align-items: center;
  gap: 4px;
}
.balance-table__pos-name {
  flex: 1;
  min-width: 0;
  padding: 0;
  border: 0;
  border-bottom: 1px dashed var(--line-strong);
  background: transparent;
  color: inherit;
  font: inherit;
}
.balance-table__pos-name::placeholder {
  color: var(--muted);
  font-style: italic;
  opacity: 0;
}
.balance-table__pos-name:focus::placeholder {
  opacity: 1;
}
.balance-table__pos-name:focus {
  outline: 2px solid var(--green);
  outline-offset: 1px;
  background: #fff;
}
.balance-table__pos-remove {
  display: inline-grid;
  place-items: center;
  padding: 2px;
  border-radius: 4px;
  background: transparent;
  color: var(--muted);
}
.balance-table__pos-remove:hover {
  color: var(--red, #b42318);
}
.balance-changes {
  position: sticky;
  bottom: 0;
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 10px;
  padding: 8px 12px;
  border: 1px solid #f0c36d;
  border-radius: 6px;
  background: #fff8e6;
}
.balance-changes span {
  flex: 1;
  font-weight: 600;
}
.balance-changes__error {
  display: block;
  color: var(--red, #b42318);
  font-weight: 400;
}
.balance-notes__edit {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  margin-left: 8px;
  padding: 1px 6px;
  border: 1px solid var(--line);
  border-radius: 6px;
  background: #fff;
  color: var(--muted);
  font-size: 11px;
  font-style: normal;
  font-weight: 600;
}
.balance-notes__edit:hover {
  border-color: var(--line-strong);
  color: var(--green);
}
.balance-notes__empty {
  color: var(--muted);
  font-style: italic;
}
.balance-notes__table td {
  padding: 3px 4px;
}
.balance-notes__table tfoot td {
  border-top: 1px solid var(--line-strong);
  font-weight: 800;
}
.balance-income {
  padding: 15px 17px;
}
.balance-income h2 {
  margin: 0 0 8px;
  font-size: 14px;
}
.balance-income__table {
  width: 100%;
  border-collapse: collapse;
  font-size: 12px;
}
.balance-income__table td {
  padding: 6px 4px;
  border-bottom: 1px solid var(--line);
}
.balance-income__table tfoot td {
  padding-top: 10px;
  border-top: 2px solid var(--line-strong);
  border-bottom: 0;
  font-weight: 800;
}
.adjustments {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(420px, 1fr));
  align-items: stretch;
  gap: 24px 28px;
  padding: 18px 20px;
}
.adjustments__title {
  display: grid;
  grid-column: 1 / -1;
  justify-items: center;
  gap: 2px;
  font-size: 12px;
}
.adjustments__box {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.adjustments__box > :first-child {
  flex: 1;
}
.adjustments__box--shu {
  grid-column: 1 / -1;
  width: min(100%, 720px);
  justify-self: center;
}
@media (max-width: 900px) {
  .adjustments {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
