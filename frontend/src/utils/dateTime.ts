export function formatDateTime(value: string | number | Date | null | undefined, emptyLabel = 'n/d'): string {
  if (value == null || value === '') return emptyLabel;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? 'Data non valida' : date.toLocaleString();
}
