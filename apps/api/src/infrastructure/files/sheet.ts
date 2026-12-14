/** A spreadsheet cell: text, a number, or empty. */
export type Cell = string | number | null;

/** One column of a file export (API.md §9), whatever the row type. */
export interface ExportColumn<Row> {
  header: string;
  /** Relative width (characters) for XLSX and PDF. */
  width: number;
  /** Shown in the PDF too (the PDF has no room for every column, nor Urdu glyphs). */
  inPdf: boolean;
  /** Printed as "Rs 1,234.50" in the PDF, like the screens (plain decimals in CSV and XLSX). */
  isMoney?: true;
  /** A `YYYY-MM-DD` business date, printed as DD/MM/YYYY in the PDF (Q24; ISO in CSV and XLSX). */
  isDate?: true;
  value: (row: Row) => Cell;
}

/** What an export writes: a title, optional summary lines (PDF only), columns and row batches. */
export interface ExportSheet<Row> {
  title: string;
  /** Lines printed under the PDF title, e.g. a statement's period and totals. */
  subtitle?: readonly string[];
  columns: readonly ExportColumn<Row>[];
  batches: AsyncIterable<readonly Row[]>;
}

/**
 * A text cell a spreadsheet must never run as a formula (SEC-14, OWASP CSV injection): cells
 * starting with = + - @, tab or carriage return get a leading apostrophe.
 */
export function safeText(value: string | null): string | null {
  return value !== null && /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
}
