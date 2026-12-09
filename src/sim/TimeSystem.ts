export const DAYS_PER_MONTH = 30;
const MONTHS_PER_YEAR = 12;

export interface CalendarDate {
  year: number;
  month: number;
  day: number;
}

export function calendarDate(elapsedDays: number, firstYear: number): CalendarDate {
  const completeMonths = Math.floor(elapsedDays / DAYS_PER_MONTH);
  return {
    year: firstYear + Math.floor(completeMonths / MONTHS_PER_YEAR),
    month: completeMonths % MONTHS_PER_YEAR + 1,
    day: elapsedDays % DAYS_PER_MONTH + 1,
  };
}

export function startsNewMonth(elapsedDays: number): boolean {
  return elapsedDays > 0 && elapsedDays % DAYS_PER_MONTH === 0;
}
