// 香港天文台《公曆與農曆對照表》https://www.hko.gov.hk/tc/gts/time/conversion.htm
// One February day per year, in calendar order. Keep the almanac available offline.
const LICHUN_DAYS =
  "45554555455544554455" + // 1901–1920
  "44554455445544554455" + // 1921–1940
  "44554445444544454445" + // 1941–1960
  "44454445444544454445" + // 1961–1980
  "44444444444444444444" + // 1981–2000
  "44444444444444443444" + // 2001–2020
  "34443444344434443444" + // 2021–2040
  "34443444334433443344" + // 2041–2060
  "33443344334433443344" + // 2061–2080
  "33343334333433343334";  // 2081–2100

export function ganzhiYear(year: number): string {
  // 公元 4 年为甲子年，偏移一个甲子使公元 1–3 年的下标也为正。
  const index = (year + 60 - 4) % 60;
  return `${"甲乙丙丁戊己庚辛壬癸"[index % 10]}${"子丑寅卯辰巳午未申酉戌亥"[index % 12]}年`;
}

export function annualYearLabel(year: number): string {
  return `${ganzhiYear(year)}（${year}）`;
}

// The inaugural 2019 season includes January. All other seasons start on
// the full day of Lichun, with February 4 as the out-of-almanac fallback.
function seasonStart(year: number): { month: number; day: number } {
  if (year === 2019) return { month: 1, day: 1 };
  return { month: 2, day: Number(LICHUN_DAYS[year - 1901] ?? "4") };
}

export function annualDateRange(year: number): string {
  function boundary(y: number, offset: number): string {
    const { month, day } = seasonStart(y);
    const date = new Date(0);
    date.setUTCFullYear(y, month - 1, day + offset);
    return date.toISOString().slice(0, 10);
  }
  return `${boundary(year, 0)} 至 ${boundary(year + 1, -1)}`;
}

function seasonForDay(year: number, month: number, day: number): number {
  const start = seasonStart(year);
  return month < start.month || (month === start.month && day < start.day) ? year - 1 : year;
}

// Board dates are written calendar days. Creation timestamps follow the
// device's local calendar, as in the legacy FMS backup.
function calendarDay(source: string | null) {
  if (!source) return null;
  const date = new Date(source);
  if (!Number.isFinite(date.getTime())) return null;
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(source);
  if (dateOnly && date.toISOString().slice(0, 10) !== source) return null;
  return dateOnly
    ? { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: date.getUTCDate() }
    : { year: date.getFullYear(), month: date.getMonth() + 1, day: date.getDate() };
}

export function annualYearForDate(source: string | null): number | null {
  const date = calendarDay(source);
  if (!date) return null;
  const season = seasonForDay(date.year, date.month, date.day);
  return season >= 1 && season <= 9999 ? season : null;
}

// Only for restoring previously saved choices. A pre-reform representative
// may have appeared exclusively in January of the original Gregorian year.
export function matchesSavedRepresentativeYear(source: string | null, year: number): boolean {
  const date = calendarDay(source);
  return !!date && (date.year === year || seasonForDay(date.year, date.month, date.day) === year);
}

export function currentAnnualYear(now = new Date()): number {
  return seasonForDay(now.getFullYear(), now.getMonth() + 1, now.getDate());
}
