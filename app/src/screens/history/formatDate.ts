const dayMonth = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short" });
const dayMonthTime = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

/** "27 NOV" */
export function formatDayMonth(isoTimestamp: string): string {
  return dayMonth.format(new Date(isoTimestamp)).toUpperCase();
}

/** "27 NOV, 14:02" */
export function formatDayMonthTime(isoTimestamp: string): string {
  return dayMonthTime.format(new Date(isoTimestamp)).toUpperCase();
}
