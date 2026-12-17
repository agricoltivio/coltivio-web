import { addDays, addYears, differenceInCalendarDays, subDays } from "date-fns";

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

// Like the plan's timeline: an occurrence starts `index` repeats after the first one and lasts as long
// as the first one (start + duration, not the end moved by years: across a leap day or a daylight
// saving change that would end a day early)
function occurrence(rotation: SowingPlanEntry, index: number): Occurrence {
  const years = index * (rotation.recurrence?.interval ?? 1);
  const fromDate = addYears(rotation.fromDate, years);
  const durationMs = rotation.toDate.getTime() - rotation.fromDate.getTime();
  return { index, fromDate, toDate: new Date(fromDate.getTime() + durationMs) };
}

// Compared by calendar day, never by timestamp (hours shift with daylight saving)
function isAfterDay(left: Date, right: Date): boolean {
  return differenceInCalendarDays(left, right) > 0;
}

// The occurrences of a rotation in order: one without repeat, else every repeat up to `until`
function* occurrences(rotation: SowingPlanEntry): Generator<Occurrence> {
  if (!rotation.recurrence) {
    yield occurrence(rotation, 0);
    return;
  }
  const until = rotation.recurrence.until;
  for (let index = 0; index < MAX_OCCURRENCES; index++) {
    const current = occurrence(rotation, index);
    if (until && isAfterDay(current.fromDate, until)) return;
    yield current;
  }
}

function occurrenceOn(rotation: SowingPlanEntry, date: Date): Occurrence | null {
  for (const current of occurrences(rotation)) {
    if (isAfterDay(current.fromDate, date)) return null;
    if (!isAfterDay(date, current.toDate)) return current;
  }
  return null;
}

function nextStartAfter(rotation: SowingPlanEntry, date: Date): Date | null {
  for (const current of occurrences(rotation)) {
    if (isAfterDay(current.fromDate, date)) return current.fromDate;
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
      if (!isAfterDay(rotation.fromDate, dayBefore)) {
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
    // The previous repeat lasts as long as the first one: across a leap day it can end on the
    // start of this one (e.g. 2024-01-01..2024-12-31 is 366 days, its 2025 repeat ends 2026-01-01).
    // The split-off part starts after it, so the two don't overlap
    const previousEnd = occurrence(rotation, current.index - 1).toDate;
    const splitFrom = isAfterDay(current.fromDate, previousEnd)
      ? current.fromDate
      : addDays(previousEnd, 1);
    if (!isAfterDay(splitFrom, dayBefore)) {
      adjusted.push({
        entryId: createEntryId(),
        cropId: rotation.cropId,
        usage: rotation.usage,
        fromDate: splitFrom,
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
    nextStart && isAfterDay(endOfYear, subDays(nextStart, 1))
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
