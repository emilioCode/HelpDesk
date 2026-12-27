// Text as the searches compare it: without accents and in lower case.
export function fold(value: unknown): string {
  return String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

export function digits(value: unknown): string {
  return String(value ?? '').replace(/\D/g, '');
}
