<script setup lang="ts">
// One box of NERACA PENYESUAIAN as the sheet draws it: a T with what takes
// from the line (pemakaian, potongan) on the left and what it holds (saldo,
// tambahan) on the right, both added up, and the saldo under them. With
// `editable`, its potongan are edited in place (saved with Simpan), and the
// left side ends with an empty row where typing adds one.
import { computed, ref } from "vue";
import { X } from "lucide-vue-next";
import type { LinePart } from "../balance-sheet";
import { formatDate, formatSheetNumber } from "../store/koperasi";
import SheetAmountInput from "./SheetAmountInput.vue";

const props = defineProps<{
  label: string;
  amount: number;
  parts?: LinePart[];
  editable?: boolean;
}>();

const emit = defineEmits<{
  change: [index: number, change: { name?: string; amount?: number }];
  remove: [index: number];
  add: [added: { name?: string; amount?: number }];
}>();

// A new potongan stays shown at 0 until its amount is typed.
const shown = computed(() =>
  (props.parts ?? []).filter(
    (part) => part.amount !== 0 || part.deduction !== undefined,
  ),
);
// A potongan at 0 is on the left, where a new one is typed.
const left = computed(() =>
  shown.value
    .filter((part) => part.amount < 0 || part.amount === 0)
    .map((part) => ({ ...part, amount: -part.amount })),
);
const right = computed(() => shown.value.filter((part) => part.amount > 0));

// On the left a potongan is the amount taken off, typed with or without "-".
function commitAmount(side: number, index: number, value: number) {
  emit("change", index, { amount: side === 0 ? -Math.abs(value) : value });
}

function commitName(index: number, before: string, event: Event) {
  const element = event.target as HTMLElement;
  // Optional, as on the sheet, where a potongan is often only its amount.
  const name = (element.textContent ?? "").trim();
  // Shown as saved; the span is keyed by its name, so a new name or Batal
  // draws it afresh.
  element.textContent = name;
  if (name !== before) emit("change", index, { name });
}
// The empty row: a keterangan or an amount typed adds the potongan, and a
// new empty row follows it. In an array, as the row is inside a v-for.
const emptyRow = ref<HTMLElement[]>([]);

// Going on to the other field of the empty row means that field of the
// potongan just added (the row above), not one more potongan.
function followAdded() {
  const follow = () => {
    const row = emptyRow.value[0];
    const focused = document.activeElement;
    if (!row || !focused || !row.contains(focused)) return;

    row.previousElementSibling
      ?.querySelector<HTMLElement>(
        focused instanceof HTMLInputElement ? "input" : ".t-account__name",
      )
      ?.focus();
  };

  // Two frames: SheetAmountInput selects its text in the first one, which
  // would take the focus back.
  requestAnimationFrame(() => requestAnimationFrame(follow));
}

function addName(event: Event) {
  const element = event.target as HTMLElement;
  const name = (element.textContent ?? "").trim();
  element.textContent = "";
  if (!name) return;
  emit("add", { name });
  followAdded();
}

function addAmount(value: number) {
  if (!value) return;
  emit("add", { amount: -Math.abs(value) });
  followAdded();
}

const total = (parts: LinePart[]) =>
  parts.reduce((sum, part) => sum + part.amount, 0);
</script>

<template>
  <article class="t-account">
    <h3>{{ label }}</h3>
    <div class="t-account__body">
      <div
        v-for="(side, at) in [left, right]"
        :key="at"
        class="t-account__side"
      >
        <table>
          <tbody>
            <tr v-for="(part, index) in side" :key="index">
              <td class="t-account__date">
                {{ part.date ? formatDate(part.date) : "" }}
              </td>
              <template v-if="editable && part.deduction !== undefined">
                <td class="t-account__edit">
                  <!-- Wraps like the other uraian, so a long one is not cut. -->
                  <span
                    :key="part.label"
                    class="t-account__name"
                    contenteditable="true"
                    role="textbox"
                    :aria-label="`Keterangan potongan ${label}`"
                    title="Keterangan (boleh kosong): klik untuk mengubah"
                    @keydown.enter.prevent="
                      ($event.target as HTMLElement).blur()
                    "
                    @blur="commitName(part.deduction, part.label, $event)"
                    >{{ part.label }}</span
                  >
                  <button
                    class="t-account__remove"
                    type="button"
                    :aria-label="`Hapus potongan ${part.label || formatSheetNumber(part.amount)}`"
                    title="Hapus potongan"
                    @click="emit('remove', part.deduction)"
                  >
                    <X :size="12" />
                  </button>
                </td>
                <td class="num-cell">
                  <SheetAmountInput
                    :value="part.amount"
                    :label="`Potongan ${label}`"
                    @commit="
                      (value) => commitAmount(at, part.deduction!, value)
                    "
                  />
                </td>
              </template>
              <template v-else>
                <td :title="part.category">{{ part.label }}</td>
                <td class="num-cell">{{ formatSheetNumber(part.amount) }}</td>
              </template>
            </tr>
            <tr v-if="editable && at === 0" ref="emptyRow">
              <td class="t-account__date"></td>
              <td class="t-account__edit">
                <span
                  class="t-account__name"
                  contenteditable="true"
                  role="textbox"
                  :aria-label="`Keterangan potongan baru ${label}`"
                  title="Potongan baru: isi keterangan atau jumlahnya"
                  @keydown.enter.prevent="($event.target as HTMLElement).blur()"
                  @blur="addName"
                ></span>
              </td>
              <td class="num-cell">
                <SheetAmountInput
                  :value="0"
                  :label="`Potongan baru ${label}`"
                  @commit="addAmount"
                />
              </td>
            </tr>
          </tbody>
        </table>
        <!-- The totals sit at the foot of the box, level with the boxes
             beside it, as the sheet draws its T down to one row. -->
        <div class="t-account__total num-cell">
          {{ formatSheetNumber(total(side)) }}
        </div>
      </div>
    </div>
    <footer class="t-account__balance">
      <strong class="num-cell">{{ formatSheetNumber(amount) }}</strong>
    </footer>
  </article>
</template>

<style scoped>
.t-account {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-width: 0;
  font-size: 11.5px;
}
.t-account h3 {
  margin: 0;
  padding-bottom: 3px;
  border-bottom: 3px double var(--ink);
  font-size: 13px;
  font-style: italic;
  text-align: center;
}
.t-account__body {
  display: grid;
  flex: 1;
  grid-template-columns: repeat(2, minmax(0, 1fr));
}
.t-account__side {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.t-account__side + .t-account__side {
  border-left: 2px solid var(--ink);
}
.t-account__side table {
  width: 100%;
  border-collapse: collapse;
  table-layout: fixed;
}
.t-account td {
  padding: 3px 6px;
  vertical-align: top;
  overflow-wrap: anywhere;
}
.t-account td.num-cell {
  width: 34%;
  text-align: right;
  white-space: nowrap;
}
.t-account__date {
  width: 84px;
  color: var(--muted);
  white-space: nowrap;
}
.t-account__edit {
  display: flex;
  align-items: flex-start;
  gap: 4px;
}
.t-account__name {
  flex: 1;
  /* Still a place to click when it has no keterangan. */
  min-width: 3em;
  min-height: 1.2em;
  border-bottom: 1px dashed var(--line-strong);
  outline: none;
  cursor: text;
}
.t-account__name:focus {
  border-bottom-color: var(--ink);
}
.t-account__remove {
  border: 0;
  background: transparent;
  color: var(--soft);
  font: inherit;
  cursor: pointer;
  display: inline-flex;
  padding: 2px;
  visibility: hidden;
}
.t-account tr:hover .t-account__remove,
.t-account__remove:focus-visible {
  visibility: visible;
}
.t-account__remove:hover {
  color: var(--red);
}
.t-account__total {
  margin-top: auto;
  padding: 3px 6px;
  border-top: 1px solid var(--line-strong);
  font-weight: 600;
  text-align: right;
}
.t-account__balance {
  display: flex;
  justify-content: center;
  padding: 4px 6px;
  background: #fff36b;
  font-style: italic;
}
</style>
