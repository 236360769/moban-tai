export type DiffRow = { left: string; right: string; changed: boolean };

export function diffLines(before: string, after: string): DiffRow[] {
  const left = before.split("\n");
  const right = after.split("\n");
  const table = Array.from({ length: left.length + 1 }, () => Array<number>(right.length + 1).fill(0));
  for (let i = left.length - 1; i >= 0; i -= 1) {
    for (let j = right.length - 1; j >= 0; j -= 1) {
      table[i][j] = left[i] === right[j] ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1]);
    }
  }
  const rows: DiffRow[] = [];
  let i = 0;
  let j = 0;
  while (i < left.length && j < right.length) {
    if (left[i] === right[j]) {
      rows.push({ left: left[i], right: right[j], changed: false });
      i += 1;
      j += 1;
    } else if (table[i + 1][j] >= table[i][j + 1]) {
      rows.push({ left: left[i], right: "", changed: true });
      i += 1;
    } else {
      rows.push({ left: "", right: right[j], changed: true });
      j += 1;
    }
  }
  while (i < left.length) {
    rows.push({ left: left[i], right: "", changed: true });
    i += 1;
  }
  while (j < right.length) {
    rows.push({ left: "", right: right[j], changed: true });
    j += 1;
  }
  return rows;
}
