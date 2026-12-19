import { computed, ref, type Ref } from "vue";

import {
  type BalanceSheetItem,
  type LineEdit,
  LineEditKind,
} from "../balance-sheet";

import { type BalanceSheetDetail, useKoperasiStore } from "../store/koperasi";

type Details = Record<string, BalanceSheetDetail[]>;

/** The drafts of the other years. Not `const { [year]: _, ...rest }`: on a
 * Vue reactive object the Chromium 88 webview of Windows 7 kept the numeric
 * key, so a saved year stayed a draft and the unsaved-changes bar stayed. */
function withoutYear<T>(drafts: Record<number, T>, year: number) {
  const rest: Record<number, T> = {};

  for (const key of Object.keys(drafts)) {
    if (Number(key) !== year) rest[Number(key)] = drafts[Number(key)];
  }

  return rest;
}

/** Changes typed in the Neraca stay here, per book year, until Simpan; the
 * Neraca shows them already so the totals can be checked first. The two
 * columns are 31 Desember of the year before, then the year shown. */
export function useBalanceSheetDrafts(saved: {
  year: Ref<number>;
  previousDetails: Ref<Details>;
  details: Ref<Details>;
}) {
  const { setBalanceSheetItems } = useKoperasiStore();
  const draftItems = ref<Record<number, Record<string, number>>>({});
  const draftLists = ref<Record<number, Details>>({});

  const hasChanges = computed(
    () =>
      Object.keys(draftItems.value).length > 0 ||
      Object.keys(draftLists.value).length > 0,
  );

  const withDraftItems = (year: number, stored: Record<string, number>) => ({
    ...stored,
    ...draftItems.value[year],
  });

  const withDraftLists = (year: number, stored: Details) => ({
    ...stored,
    ...draftLists.value[year],
  });

  // Typed cells belong to the book year of their column.
  const columnYears = computed(() => [saved.year.value - 1, saved.year.value]);

  const columnDetails = computed(() => [
    withDraftLists(saved.year.value - 1, saved.previousDetails.value),
    withDraftLists(saved.year.value, saved.details.value),
  ]);

  function saveList(
    year: number,
    key: BalanceSheetItem,
    list: BalanceSheetDetail[],
  ) {
    draftLists.value = {
      ...draftLists.value,
      [year]: { ...draftLists.value[year], [key]: list },
    };
  }

  function commitCell(edit: LineEdit, column: number, value: number) {
    const year = columnYears.value[column];

    if (edit.kind === LineEditKind.Item) {
      draftItems.value = {
        ...draftItems.value,
        [year]: {
          ...draftItems.value[year],
          [edit.key]: value - (edit.offset ?? 0),
        },
      };

      return;
    }

    const list = columnDetails.value[column][edit.key] ?? [];

    // Typed as shown: a negative amount (e.g. Akum. Penyusutan) with "-".
    const next = list.some((detail) => detail.name === edit.name)
      ? list.map((detail) =>
          detail.name === edit.name ? { ...detail, amount: value } : detail,
        )
      : [...list, { name: edit.name, amount: value, loanDate: null, note: "" }];

    saveList(year, edit.key, next);
  }

  // A pos of a group's list in the Neraca is one row across both years
  // shown: renamed and removed in both, added in the year shown.
  function renamePos(key: BalanceSheetItem, from: string, to: string) {
    const name = to.trim();
    if (!name || name === from) return;

    for (const [column, year] of columnYears.value.entries()) {
      const list = columnDetails.value[column][key] ?? [];
      if (!list.some((detail) => detail.name === from)) continue;

      saveList(
        year,
        key,
        list.map((detail) =>
          detail.name === from ? { ...detail, name } : detail,
        ),
      );
    }
  }

  // From the empty row of a group: its name typed (added in the year shown),
  // or an amount typed in a column (added to that column's year, as "Pos
  // baru" until it is named).
  function addPos(
    key: BalanceSheetItem,
    { name = "", column = 1, amount = 0 } = {},
  ) {
    const typed = name.trim();
    if (!typed && !amount) return;

    const names = new Set(
      columnDetails.value.flatMap((details) =>
        (details[key] ?? []).map((detail) => detail.name),
      ),
    );

    let unique = typed || "Pos baru";
    for (let count = 2; names.has(unique); count++) {
      unique = `${typed || "Pos baru"} ${count}`;
    }

    saveList(columnYears.value[column], key, [
      ...(columnDetails.value[column][key] ?? []),
      { name: unique, amount, loanDate: null, note: "" },
    ]);
  }

  // Nothing is stored until Simpan (Batal brings it back), so removing needs
  // no extra confirmation.
  function removePos(key: BalanceSheetItem, name: string) {
    for (const [column, year] of columnYears.value.entries()) {
      const list = columnDetails.value[column][key] ?? [];
      if (!list.some((detail) => detail.name === name)) continue;

      saveList(
        year,
        key,
        list.filter((detail) => detail.name !== name),
      );
    }
  }

  const savingChanges = ref(false);
  // Why the last Simpan failed, shown until the next Simpan or Batal.
  const saveError = ref("");

  async function saveChanges() {
    savingChanges.value = true;
    saveError.value = "";

    try {
      const years = new Set(
        [
          ...Object.keys(draftItems.value),
          ...Object.keys(draftLists.value),
        ].map(Number),
      );

      for (const year of years) {
        const failure = await setBalanceSheetItems(
          year,
          draftItems.value[year] ?? {},
          draftLists.value[year] ?? {},
        );

        if (failure !== undefined) {
          saveError.value = `Tahun buku ${year}: ${failure}`;
          return;
        }
        draftItems.value = withoutYear(draftItems.value, year);
        draftLists.value = withoutYear(draftLists.value, year);
      }
    } finally {
      savingChanges.value = false;
    }
  }

  function discardChanges() {
    saveError.value = "";
    draftItems.value = {};
    draftLists.value = {};
  }

  return {
    hasChanges,
    withDraftItems,
    withDraftLists,
    columnYears,
    commitCell,
    /** Replaces one list of a book year (potongan of a fund). */
    setList: saveList,
    renamePos,
    addPos,
    removePos,
    savingChanges,
    saveError,
    saveChanges,
    discardChanges,
  };
}
