
import Papa from "papaparse";

import type {
  CropRecord,
  DataQualityReport,
} from "../types";

export type RawRecord = Record<string, string>;

export const requiredColumns = [
  "date",
  "commodity",
  "market",
  "modal_price",
  "arrivals_qtl",
];

function normalizeHeader(header: string): string {
  return header
    .replace(/^\uFEFF/, "")
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");
}

function isValidDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }

  const date = new Date(`${value}T00:00:00Z`);

  return (
    Number.isFinite(date.getTime()) &&
    date.toISOString().slice(0, 10) === value
  );
}

export function parseCSV(csvText: string) {
  const parsed = Papa.parse<RawRecord>(csvText, {
    header: true,
    skipEmptyLines: "greedy",
    transformHeader: normalizeHeader,
    transform: (value) => value.trim(),
  });

  const columns = parsed.meta.fields ?? [];

  const missingColumns = requiredColumns.filter(
    (column) => !columns.includes(column)
  );

  if (missingColumns.length > 0) {
    throw new Error(
      `Missing required columns: ${missingColumns.join(", ")}`
    );
  }

  if (parsed.errors.length > 0) {
    throw new Error(
      `CSV parsing error: ${parsed.errors[0].message}`
    );
  }

  if (parsed.data.length === 0) {
    throw new Error("The CSV contains no data records.");
  }

  return {
    rows: parsed.data,
    columns,
  };
}

export function analyzeDataset(rows: RawRecord[]) {
  let missingRecords = 0;
  let duplicateRecords = 0;
  let invalidRecords = 0;

  const cleanData: CropRecord[] = [];

  const seen = new Set<string>();

  for (const row of rows) {
    const hasMissing = requiredColumns.some(
      (column) =>
        row[column] === undefined ||
        row[column] === null ||
        String(row[column]).trim() === ""
    );

    if (hasMissing) {
      missingRecords++;
      continue;
    }

    const price = Number(row.modal_price);
    const arrivals = Number(row.arrivals_qtl);

    const invalid =
      !isValidDate(row.date) ||
      !Number.isFinite(price) ||
      !Number.isFinite(arrivals) ||
      price <= 0 ||
      arrivals < 0;

    if (invalid) {
      invalidRecords++;
      continue;
    }

    const record: CropRecord = {
      date: row.date.trim(),
      commodity: row.commodity.trim(),
      market: row.market.trim(),
      modal_price: price,
      arrivals_qtl: arrivals,
    };

    const key = JSON.stringify([
      record.date,
      record.commodity.toLowerCase(),
      record.market.toLowerCase(),
      record.modal_price,
      record.arrivals_qtl,
    ]);

    if (seen.has(key)) {
      duplicateRecords++;
      continue;
    }

    seen.add(key);
    cleanData.push(record);
  }

  const qualityScore =
    rows.length === 0
      ? 0
      : Number(
          (
            (cleanData.length / rows.length) *
            100
          ).toFixed(1)
        );

  const report: DataQualityReport = {
    totalRecords: rows.length,
    missingRecords,
    duplicateRecords,
    invalidRecords,
    cleanRecords: cleanData.length,
    qualityScore,
  };

  return {
    cleanData,
    report,
  };
}

export function downloadCSV(
  data: CropRecord[],
  filename: string
) {
  const csv = Papa.unparse(data, {
    columns: requiredColumns,
    escapeFormulae: true,
  });

  downloadTextCSV(csv, filename);
}

export function downloadTextCSV(
  csv: string,
  filename: string
) {
  const blob = new Blob([csv], {
    type: "text/csv;charset=utf-8;",
  });

  const url = URL.createObjectURL(blob);

  const link = document.createElement("a");

  link.href = url;
  link.download = filename;

  document.body.appendChild(link);
  link.click();
  link.remove();

  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
