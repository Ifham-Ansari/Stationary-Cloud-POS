import { once } from 'node:events';

import { stringify } from 'csv-stringify';
import ExcelJS from 'exceljs';
import PDFDocument from 'pdfkit';

import { formatBusinessDate, formatRs } from '@pos/domain';

import type { Cell, ExportColumn, ExportSheet } from './sheet';
import type { Writable } from 'node:stream';

const cells = <Row>(columns: readonly ExportColumn<Row>[], row: Row): Cell[] =>
  columns.map((column) => column.value(row));

/** CSV through `csv-stringify`, written batch by batch with back-pressure. */
export async function writeCsv<Row>(sheet: ExportSheet<Row>, out: Writable): Promise<void> {
  const csv = stringify({ bom: true });
  csv.pipe(out);
  csv.write(sheet.columns.map((column) => column.header));
  for await (const batch of sheet.batches) {
    for (const row of batch) {
      if (!csv.write(cells(sheet.columns, row))) await once(csv, 'drain');
    }
  }
  csv.end();
  await once(out, 'finish');
}

/** XLSX with ExcelJS's streaming writer: each row is committed and released as it is written. */
export async function writeXlsx<Row>(sheet: ExportSheet<Row>, out: Writable): Promise<void> {
  const workbook = new ExcelJS.stream.xlsx.WorkbookWriter({ stream: out, useStyles: false });
  const worksheet = workbook.addWorksheet(sheet.title);
  worksheet.columns = sheet.columns.map((column) => ({
    header: column.header,
    width: column.width,
  }));
  for await (const batch of sheet.batches) {
    for (const row of batch) {
      worksheet.addRow(cells(sheet.columns, row)).commit();
    }
  }
  worksheet.commit();
  await workbook.commit();
}

const PAGE = { margin: 28, rowHeight: 16, fontSize: 8 };

/**
 * A4 landscape table of the columns marked for PDF, under the title and any summary lines; money as
 * "Rs 1,234.50" and dates as DD/MM/YYYY (Q24). The built-in fonts have no Urdu glyphs, so Urdu text is left out.
 */
export async function writePdf<Row>(sheet: ExportSheet<Row>, out: Writable): Promise<void> {
  const columns = sheet.columns.filter((column) => column.inPdf);
  const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: PAGE.margin });
  doc.pipe(out);
  const usable = doc.page.width - PAGE.margin * 2;
  const total = columns.reduce((sumOf, column) => sumOf + column.width, 0);
  const widths = columns.map((column) => (column.width / total) * usable);
  const line = (values: string[], bold: boolean) => {
    if (doc.y + PAGE.rowHeight > doc.page.height - PAGE.margin) doc.addPage();
    const y = doc.y;
    let x = PAGE.margin;
    doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(PAGE.fontSize);
    values.forEach((value, index) => {
      const width = widths[index] ?? 0;
      doc.text(value, x, y, {
        width: width - 4,
        height: PAGE.rowHeight,
        ellipsis: true,
        lineBreak: false,
      });
      x += width;
    });
    doc.x = PAGE.margin;
    doc.y = y + PAGE.rowHeight;
  };
  doc.font('Helvetica-Bold').fontSize(12).text(sheet.title);
  for (const text of sheet.subtitle ?? []) {
    doc.font('Helvetica').fontSize(9).text(text);
  }
  doc.moveDown(0.5);
  line(
    columns.map((column) => column.header),
    true,
  );
  for await (const batch of sheet.batches) {
    for (const row of batch) {
      line(
        columns.map((column) => pdfText(column, column.value(row))),
        false,
      );
    }
  }
  doc.end();
  await once(out, 'finish');
}

function pdfText<Row>(column: ExportColumn<Row>, value: Cell): string {
  if (value === null) return '';
  if (column.isMoney === true) return formatRs(String(value));
  return column.isDate === true ? formatBusinessDate(String(value)) : String(value);
}
