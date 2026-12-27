// The dates of an order are days, not moments. Reading only the day keeps it the same in every time zone, also when the text carries one
// ("2026-12-26T00:00:00+00:00" is the evening of the 25th for a browser behind UTC).
export function dateOnly(value: string | null | undefined): string | null | undefined {
  return value ? value.split('T')[0] : value;
}
