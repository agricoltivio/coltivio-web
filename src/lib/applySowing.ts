import { addYears, subDays } from "date-fns";

// The parts of a crop rotation plan entry this needs (same shape as the plan page's entries)
export type SowingPlanEntry = {
  entryId: string;
  cropId: string;
  fromDate: Date;
  toDate: Date;
  recurrence?: { interval: number; until?: Date };
  usage?: number | null;
  sowingDate?: Date;
  isNew: boolean;
};

export type SowingForRotation = {
  cropId: string;
  date: Date;
  // usage code of the new rotation, null = none
  usage: number | null;
  // the sowing date stored on the new rotation
  sowingDate: Date;
};

// Upper bound for walking through the occurrences of a repeating rotation
const MAX_OCCURRENCES = 500;

type Occurrence = { index: number; fromDate: Date; toDate: Date };

function occurrence(rotation: SowingPlanEntry, index: number): Occurrence {
  const years = index * (rotation.recurrence?.interval ?? 1);
  return {
    index,
    fromDate: addYears(rotation.fromDate, years),
    toDate: addYears(rotation.toDate, years),
  };
}

// The occurrences of a rotation in order: one without repeat, else every repeat up to `until`
function* occurrences(rotation: SowingPlanEntry): Generator<Occurrence> {
  if (!rotation.recurrence) {
    yield occurrence(rotation, 0);
    return;
  }
  for (let index = 0; index < MAX_OCCURRENCES; index++) {
    const current = occurrence(rotation, index);
    if (
      rotation.recurrence.until &&
      current.fromDate > rotation.recurrence.until
    )
      return;
    yield current;
  }
}

function occurrenceOn(rotation: SowingPlanEntry, date: Date): Occurrence | null {
  for (const current of occurrences(rotation)) {
    if (current.fromDate > date) return null;
    if (current.toDate >= date) return current;
  }
  return null;
}

function nextStartAfter(rotation: SowingPlanEntry, date: Date): Date | null {
  for (const current of occurrences(rotation)) {
    if (current.fromDate > date) return current.fromDate;
  }
  return null;
}

/**
 * Adjusts a plot's rotations after a sowing: the rotation active on the sowing date ends the day
 * before, and a rotation with the sown crop starts on the sowing date. It lasts until the end of that
 * year, or until the day before the next planned rotation starts.
 *
 * A repeating rotation stops repeating: its occurrence of the sowing year becomes a separate rotation
 * ending the day before the sowing, the repeat ends before that occurrence.
 *
 * Returns null when nothing is to be changed: the crop already grows on the plot on the sowing date.
 */
export function applySowingToRotations(
  rotations: SowingPlanEntry[],
  sowing: SowingForRotation,
  createEntryId: () => string,
): SowingPlanEntry[] | null {
  const dayBefore = subDays(sowing.date, 1);
  const active = rotations
    .map((rotation) => ({
      rotation,
      current: occurrenceOn(rotation, sowing.date),
    }))
    .find((candidate) => candidate.current !== null);
  if (active?.rotation.cropId === sowing.cropId) return null;

  const adjusted: SowingPlanEntry[] = [];
  for (const rotation of rotations) {
    if (
      !active ||
      rotation.entryId !== active.rotation.entryId ||
      !active.current
    ) {
      adjusted.push(rotation);
      continue;
    }
    const current = active.current;
    if (current.index === 0) {
      // the first (or only) occurrence: ends before the sowing, without further repeats.
      // Sown on its first day: replaced completely
      if (dayBefore >= rotation.fromDate) {
        adjusted.push({
          ...rotation,
          toDate: dayBefore,
          recurrence: undefined,
        });
      }
      continue;
    }
    // a later occurrence: the repeat stops before it, the occurrence itself becomes its own rotation
    adjusted.push({
      ...rotation,
      recurrence: rotation.recurrence
        ? { ...rotation.recurrence, until: subDays(current.fromDate, 1) }
        : undefined,
    });
    if (dayBefore >= current.fromDate) {
      adjusted.push({
        entryId: createEntryId(),
        cropId: rotation.cropId,
        usage: rotation.usage,
        fromDate: current.fromDate,
        toDate: dayBefore,
        isNew: true,
      });
    }
  }

  // Until the end of the sowing year, or the day before the next planned rotation
  const endOfYear = new Date(Date.UTC(sowing.date.getUTCFullYear(), 11, 31));
  const nextStarts = adjusted
    .map((rotation) => nextStartAfter(rotation, sowing.date))
    .filter((start): start is Date => start !== null);
  const nextStart = nextStarts.length
    ? new Date(Math.min(...nextStarts.map((start) => start.getTime())))
    : null;
  const toDate =
    nextStart && subDays(nextStart, 1) < endOfYear
      ? subDays(nextStart, 1)
      : endOfYear;

  return [
    ...adjusted,
    {
      entryId: createEntryId(),
      cropId: sowing.cropId,
      usage: sowing.usage,
      fromDate: sowing.date,
      toDate,
      sowingDate: sowing.sowingDate,
      isNew: true,
    },
  ];
}
