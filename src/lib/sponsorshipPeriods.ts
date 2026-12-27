// Sponsorship years, same rules as the API (coltivio-api src/sponsorships/periods.ts):
// year k = [startDate + k years, startDate + (k+1) years - 1 day], cut off at endDate.
// A start on Feb 29 falls on Feb 28 in non-leap years. Dates are "YYYY-MM-DD" (or ISO strings) handled in UTC.

export type SponsorshipPeriod = { start: string; end: string };

type SponsorshipDates = { startDate: string; endDate: string | null };

function toUtcDate(dateString: string): Date {
  return new Date(`${dateString.slice(0, 10)}T00:00:00Z`);
}

function toDateString(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function addUtcYears(date: Date, years: number, dayOfMonth: number): Date {
  const year = date.getUTCFullYear() + years;
  const month = date.getUTCMonth();
  const lastDayOfMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, month, Math.min(dayOfMonth, lastDayOfMonth)));
}

function addUtcDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * 24 * 60 * 60 * 1000);
}

export function periodContaining(sponsorship: SponsorshipDates, dateString: string): SponsorshipPeriod | null {
  const startDate = toUtcDate(sponsorship.startDate);
  const endDate = sponsorship.endDate ? toUtcDate(sponsorship.endDate) : null;
  const date = toUtcDate(dateString);
  if (date < startDate) return null;
  if (endDate && date > endDate) return null;

  const startDay = startDate.getUTCDate();
  let yearsSinceStart = date.getUTCFullYear() - startDate.getUTCFullYear();
  let periodStart = addUtcYears(startDate, yearsSinceStart, startDay);
  if (periodStart > date) {
    yearsSinceStart -= 1;
    periodStart = addUtcYears(startDate, yearsSinceStart, startDay);
  }
  let periodEnd = addUtcDays(addUtcYears(startDate, yearsSinceStart + 1, startDay), -1);
  if (endDate && endDate < periodEnd) periodEnd = endDate;
  return { start: toDateString(periodStart), end: toDateString(periodEnd) };
}

// Previous, current and next period around today. Before the start or after the end, the first or last period
// counts as current. Periods outside the sponsorship are left out.
export function selectablePeriods(
  sponsorship: SponsorshipDates,
  todayString: string,
): { previous: SponsorshipPeriod | null; current: SponsorshipPeriod; next: SponsorshipPeriod | null } {
  let anchor = todayString.slice(0, 10);
  if (anchor < sponsorship.startDate.slice(0, 10)) anchor = sponsorship.startDate.slice(0, 10);
  if (sponsorship.endDate && anchor > sponsorship.endDate.slice(0, 10)) anchor = sponsorship.endDate.slice(0, 10);
  // anchor lies within the sponsorship, so a period always exists
  const current = periodContaining(sponsorship, anchor) ?? { start: anchor, end: anchor };
  const previous = periodContaining(sponsorship, toDateString(addUtcDays(toUtcDate(current.start), -1)));
  const next = periodContaining(sponsorship, toDateString(addUtcDays(toUtcDate(current.end), 1)));
  return { previous, current, next };
}

export function formatPeriod(period: SponsorshipPeriod): string {
  return `${toUtcDate(period.start).toLocaleDateString(undefined, { timeZone: "UTC" })}–${toUtcDate(period.end).toLocaleDateString(undefined, { timeZone: "UTC" })}`;
}

// Options for the "for period" select: previous, current and next period, plus an already stored period
// that is not among them (editing an older payment)
export function periodSelectOptions(
  sponsorship: SponsorshipDates,
  todayString: string,
  labels: { previous: string; current: string; next: string },
  storedPeriodStart?: string | null,
): Array<{ value: string; label: string }> {
  const { previous, current, next } = selectablePeriods(sponsorship, todayString);
  const options: Array<{ value: string; label: string }> = [];
  if (previous) options.push({ value: previous.start, label: `${labels.previous} (${formatPeriod(previous)})` });
  options.push({ value: current.start, label: `${labels.current} (${formatPeriod(current)})` });
  if (next) options.push({ value: next.start, label: `${labels.next} (${formatPeriod(next)})` });

  const storedStart = storedPeriodStart?.slice(0, 10);
  if (storedStart && !options.some((option) => option.value === storedStart)) {
    const storedPeriod = periodContaining(sponsorship, storedStart);
    if (storedPeriod) options.unshift({ value: storedPeriod.start, label: formatPeriod(storedPeriod) });
  }
  return options;
}
