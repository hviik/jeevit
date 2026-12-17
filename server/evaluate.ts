import expected from "../eval/expected.json";
import { category } from "../shared/terms.ts";
import type { Decision } from "../shared/deals.ts";
type Answer = Record<string, unknown> & { category: string; risks: string[] };
const clean = (x: unknown) =>
  typeof x === "string" ? x.toLowerCase().replace(/[\s.,&-]/g, "") : x;
export function evaluate(groups: Decision[][]) {
  const matrix: number[][] = category.options.map(() =>
    Array(category.options.length + 1).fill(0),
  );
  const misses: {
    id: string;
    field: string;
    expected: unknown;
    actual: unknown;
  }[] = [];
  let correct = 0,
    fields = 0,
    matched = 0,
    risks = 0,
    detected = 0,
    total = 0;
  const decisions = groups.flat();
  for (const [id, row] of Object.entries(expected)) {
    if (typeof row === "string") continue;
    const { category: target, risks: flags, ...answers } = row as Answer;
    const d = decisions.find((x) => x.m.id === id);
    const actual = d && !d.review ? d.category : "review";
    matrix[category.options.findIndex((c) => c === target)][
      actual === "review"
        ? category.options.length
        : category.options.indexOf(actual)
    ]++;
    total++;
    if (target === actual) correct++;
    else misses.push({ id, field: "category", expected: target, actual });
    for (const [field, want] of Object.entries(answers)) {
      fields++;
      const got =
        d && !d.review ? d.terms[field as keyof typeof d.terms] : "review";
      if (clean(want) === clean(got)) matched++;
      else misses.push({ id, field, expected: want, actual: got });
    }
    for (const flag of flags) {
      risks++;
      if (d?.risks[flag]) detected++;
      else misses.push({ id, field: "risk", expected: flag, actual: "absent" });
    }
  }
  return { total, correct, fields, matched, detected, risks, matrix, misses };
}
export type Evaluation = ReturnType<typeof evaluate>;
