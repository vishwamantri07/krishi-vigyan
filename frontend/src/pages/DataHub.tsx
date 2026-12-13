
import { useRef, useState } from "react";

import {
  Database,
  UploadCloud,
  FileSpreadsheet,
  AlertTriangle,
  Copy,
  ShieldCheck,
  Download,
  RefreshCw,
  CheckCircle,
  Trash2,
  Filter,
} from "lucide-react";

import GlassCard from "../components/common/GlassCard";
import StatCard from "../components/common/StatCard";
import { useLanguage } from "../i18n/useLanguage";

import {
  demoCSV,
  csvTemplate,
} from "../mocks/demoCSV";

import {
  parseCSV,
  analyzeDataset,
  downloadCSV,
  downloadTextCSV,
} from "../utils/dataCleaning";

import type { RawRecord } from "../utils/dataCleaning";

import type {
  CropRecord,
  DataQualityReport,
} from "../types";

export default function DataHub() {
  const { t } = useLanguage();
  const fileInput = useRef<HTMLInputElement>(null);

  const [filename, setFilename] = useState("");
  const [source, setSource] = useState("");
  const [rows, setRows] = useState<RawRecord[]>([]);
  const [columns, setColumns] = useState<string[]>([]);

  const [cleanedRows, setCleanedRows] =
    useState<CropRecord[]>([]);

  const [report, setReport] =
    useState<DataQualityReport | null>(null);

  const [cleaned, setCleaned] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [dragging, setDragging] = useState(false);
  const [loading, setLoading] = useState(false);

  const [page, setPage] = useState(1);

  const pageSize = 10;

  function loadCSV(
    text: string,
    name: string,
    dataSource: string
  ) {
    const result = parseCSV(text);

    setRows(result.rows);
    setColumns(result.columns);
    setFilename(name);
    setSource(dataSource);

    setReport(null);
    setCleanedRows([]);
    setCleaned(false);
    setError("");
    setPage(1);

    setMessage("Dataset loaded successfully.");
  }

  async function handleFile(file?: File) {
    if (!file || loading) return;

    setError("");
    setMessage("");

    if (!file.name.toLowerCase().endsWith(".csv")) {
      setError("Please upload a CSV file.");
      return;
    }

    if (file.size > 10 * 1024 * 1024) {
      setError("Maximum supported file size is 10 MB.");
      return;
    }

    setLoading(true);

    try {
      const text = await file.text();

      loadCSV(
        text,
        file.name,
        "User-uploaded — unverified"
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to read the CSV file."
      );
    } finally {
      setLoading(false);

      if (fileInput.current) {
        fileInput.current.value = "";
      }
    }
  }

  function loadDemo() {
    try {
      loadCSV(
        demoCSV,
        "synthetic_market_data.csv",
        "Synthetic Demo Dataset"
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to load demo dataset."
      );
    }
  }

  function validateData() {
    if (rows.length === 0) return;

    const result = analyzeDataset(rows);

    setReport(result.report);
    setMessage("Dataset validation completed.");
    setError("");
  }

  function cleanDataset() {
    if (rows.length === 0) return;

    const result = analyzeDataset(rows);

    setReport(result.report);
    setCleanedRows(result.cleanData);
    setCleaned(true);
    setPage(1);
    setError("");

    const removed =
      rows.length - result.cleanData.length;

    setMessage(
      `Cleaning completed. ${removed} records removed.`
    );
  }

  function resetDataset() {
    if (
      !window.confirm(
        t("Remove the current dataset from this page?")
      )
    ) {
      return;
    }

    setFilename("");
    setSource("");
    setRows([]);
    setColumns([]);
    setCleanedRows([]);
    setReport(null);
    setCleaned(false);
    setMessage("");
    setError("");
    setPage(1);

    if (fileInput.current) {
      fileInput.current.value = "";
    }
  }

  const displayedRows = cleaned ? cleanedRows : rows;

  const displayedColumns = cleaned
    ? [
        "date",
        "commodity",
        "market",
        "modal_price",
        "arrivals_qtl",
      ]
    : columns;

  const totalPages = Math.max(
    1,
    Math.ceil(displayedRows.length / pageSize)
  );

  const visibleRows = displayedRows.slice(
    (page - 1) * pageSize,
    page * pageSize
  );

  const markets = new Set(
    displayedRows
      .map((row) => row.market?.trim().toLowerCase())
      .filter(Boolean)
  );

  const crops = new Set(
    displayedRows
      .map((row) => row.commodity?.trim().toLowerCase())
      .filter(Boolean)
  );

  return (
    <main className="space-y-6">

      {/* PAGE HEADER */}

      <section>
        <div className="flex items-center gap-3">
          <Database size={32} color="#A3E635" />

          <h1 className="text-3xl font-bold">
            {t("Crop Data")}
          </h1>
        </div>

        <p className="text-[#A7B99B] mt-2">
          {t("Agricultural dataset ingestion, validation and normalization")}
        </p>

        <p className="text-amber-300 text-sm mt-2">
          {t("Local processing mode — backend not required")}
        </p>
      </section>

      {/* UPLOAD SECTION */}

      <GlassCard>

        <h2 className="text-xl font-semibold mb-5">
          {t("Import Agricultural Dataset")}
        </h2>

        <input
          ref={fileInput}
          type="file"
          accept=".csv,text/csv"
          className="hidden"
          onChange={(e) =>
            handleFile(e.target.files?.[0])
          }
        />

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            handleFile(e.dataTransfer.files[0]);
          }}
          className={`border-2 border-dashed rounded-2xl
            p-10 text-center transition ${
              dragging
                ? "border-lime-400 bg-lime-400/10"
                : "border-lime-400/30 bg-black/10"
            }`}
        >

          <UploadCloud
            size={55}
            color="#A3E635"
            className="mx-auto mb-4"
          />

          <h3 className="text-lg font-semibold">
            {t("Drag and drop your CSV file")}
          </h3>

          <p className="text-[#A7B99B] text-sm mt-2">
            {t("CSV format only · Maximum size 10 MB")}
          </p>

          <button
            disabled={loading}
            onClick={() => fileInput.current?.click()}
            className="primary-button mt-5"
          >
            {loading ? t("Reading File...") : t("Browse Files")}
          </button>

        </div>

        <div className="flex flex-wrap gap-3 mt-5">

          <button
            disabled={loading}
            onClick={loadDemo}
            className="secondary-button flex items-center gap-2"
          >
            <Database size={18} />
            {t("Load Demo Dataset")}
          </button>

          <button
            onClick={() =>
              downloadTextCSV(
                csvTemplate,
                "krishi_dataset_template.csv"
              )
            }
            className="secondary-button flex items-center gap-2"
          >
            <Download size={18} />
            {t("Download Template")}
          </button>

        </div>

        {error && (
          <p
            role="alert"
            className="mt-4 text-red-300 bg-red-500/10
            rounded-xl p-3"
          >
            {t(error)}
          </p>
        )}

        {message && (
          <p
            role="status"
            className="mt-4 text-lime-300
            bg-lime-500/10 rounded-xl p-3"
          >
            {t(message)}
          </p>
        )}

      </GlassCard>

      {/* DATASET INFORMATION */}

      {rows.length > 0 && (
        <>

          <GlassCard>

            <div className="flex flex-wrap
              justify-between items-center gap-4">

              <div className="flex items-center gap-3">

                <FileSpreadsheet
                  size={36}
                  color="#A3E635"
                />

                <div>
                  <h3 className="font-semibold break-all">
                    {filename}
                  </h3>

                  <p className="text-sm text-[#A7B99B]">
                    {t(source)}
                  </p>
                </div>

              </div>

              <button
                disabled={loading}
                onClick={resetDataset}
                className="secondary-button
                flex items-center gap-2 text-red-300"
              >
                <Trash2 size={18} />
                {t("Remove Dataset")}
              </button>

            </div>

            <div className="grid grid-cols-2
              md:grid-cols-4 gap-4 mt-6">

              {[
                {
                  title: t("Original Records"),
                  value: rows.length,
                },
                {
                  title: t("Columns"),
                  value: displayedColumns.length,
                },
                {
                  title: t("Markets"),
                  value: markets.size,
                },
                {
                  title: t("Commodities"),
                  value: crops.size,
                },
              ].map((item) => (
                <div
                  key={item.title}
                  className="bg-black/20 rounded-xl p-4"
                >
                  <p className="text-sm text-[#A7B99B]">
                    {item.title}
                  </p>

                  <h3 className="text-2xl font-bold
                    text-[#A3E635] mt-2">
                    {item.value}
                  </h3>
                </div>
              ))}

            </div>

          </GlassCard>

          {/* VALIDATION BUTTONS */}

          <GlassCard>

            <h2 className="text-xl font-semibold mb-4">
              {t("Dataset Processing")}
            </h2>

            <div className="flex flex-wrap gap-3">

              <button
                disabled={loading}
                onClick={validateData}
                className="primary-button
                flex items-center gap-2"
              >
                <ShieldCheck size={18} />
                {t("Validate Dataset")}
              </button>

              <button
                disabled={loading}
                onClick={cleanDataset}
                className="secondary-button
                flex items-center gap-2"
              >
                <Filter size={18} />
                {t("Clean Dataset")}
              </button>

              <button
                disabled={
                  !cleaned || cleanedRows.length === 0
                }
                onClick={() =>
                  downloadCSV(
                    cleanedRows,
                    "krishi_cleaned_dataset.csv"
                  )
                }
                className="secondary-button
                flex items-center gap-2"
              >
                <Download size={18} />
                {t("Download Cleaned CSV")}
              </button>

              <button
                onClick={() => {
                  setCleaned(false);
                  setPage(1);
                  setMessage(
                    "Showing original uploaded records."
                  );
                }}
                className="secondary-button
                flex items-center gap-2"
              >
                <RefreshCw size={18} />
                {t("View Original Data")}
              </button>

            </div>

          </GlassCard>

          {/* DATA QUALITY METRICS */}

          {report && (
            <>

              <section className="grid grid-cols-1
                sm:grid-cols-2 xl:grid-cols-4 gap-4">

                <StatCard
                  title={t("Missing Records")}
                  value={String(report.missingRecords)}
                  subtitle={t("Incomplete required fields")}
                  icon={AlertTriangle}
                  color="#FBBF24"
                />

                <StatCard
                  title={t("Duplicate Records")}
                  value={String(report.duplicateRecords)}
                  subtitle={t("Repeated valid records")}
                  icon={Copy}
                  color="#F87171"
                />

                <StatCard
                  title={t("Invalid Records")}
                  value={String(report.invalidRecords)}
                  subtitle={t("Invalid dates or numeric values")}
                  icon={AlertTriangle}
                  color="#FB923C"
                />

                <StatCard
                  title={t("Valid Records")}
                  value={String(report.cleanRecords)}
                  subtitle={t("Valid unique records")}
                  icon={CheckCircle}
                />

              </section>

              <GlassCard>

                <div className="flex justify-between
                  items-center gap-4">

                  <div>
                    <h2 className="text-xl font-semibold">
                      {t("Original Dataset Quality")}
                    </h2>

                    <p className="text-sm text-[#A7B99B] mt-1">
                      {t("Percentage of valid unique records")}
                    </p>
                  </div>

                  <h3 className="text-3xl font-bold
                    text-[#A3E635]">
                    {report.qualityScore}%
                  </h3>

                </div>

                <div className="w-full h-4 bg-black/30
                  rounded-full mt-5 overflow-hidden">

                  <div
                    className="h-full bg-lime-400
                    rounded-full transition-all duration-500"
                    style={{
                      width: `${report.qualityScore}%`,
                    }}
                  />

                </div>

                <p className="text-sm text-[#A7B99B] mt-3">
                  {t("{valid} valid records out of {total} original records.", {
                    valid: report.cleanRecords,
                    total: report.totalRecords,
                  })}
                </p>

                {cleaned && (
                  <p className="text-lime-300 mt-3">
                    {t("Cleaning complete. {count} records retained.", {
                      count: cleanedRows.length,
                    })}
                  </p>
                )}

              </GlassCard>

            </>
          )}

          {/* DATA PREVIEW */}

          <GlassCard>

            <div className="flex flex-wrap
              justify-between items-center gap-3 mb-5">

              <h2 className="text-xl font-semibold">
                {t("Dataset Preview")}
              </h2>

              <span className="text-sm text-[#A3E635]">
                {t(cleaned ? "Cleaned Data" : "Original Data")}
              </span>

            </div>

            <div className="overflow-x-auto">

              <table className="w-full text-sm text-left">

                <thead className="bg-black/20">

                  <tr>

                    {displayedColumns.map((column) => (
                      <th
                        key={column}
                        className="p-3 whitespace-nowrap
                        text-[#D9F99D]"
                      >
                        {t(column.replace(/_/g, " "))}
                      </th>
                    ))}

                  </tr>

                </thead>

                <tbody>

                  {visibleRows.map((row, index) => (
                    <tr
                      key={index}
                      className="border-b border-white/10
                      hover:bg-white/5"
                    >

                      {displayedColumns.map((column) => {
                        const value = (
                          row as unknown as Record<
                            string,
                            unknown
                          >
                        )[column];

                        const missing =
                          value === undefined ||
                          value === null ||
                          value === "";

                        return (
                          <td
                            key={column}
                            className={`p-3 whitespace-nowrap ${
                              missing ? "text-red-300" : ""
                            }`}
                          >
                            {missing
                              ? t("Missing")
                              : String(value)}
                          </td>
                        );
                      })}

                    </tr>
                  ))}

                </tbody>

              </table>

              {displayedRows.length === 0 && (
                <p className="p-5 text-[#A7B99B]">
                  {t("No valid records remain after cleaning.")}
                </p>
              )}

            </div>

            <div className="flex flex-wrap
              justify-between items-center gap-3 mt-5">

              <p className="text-sm text-[#A7B99B]">
                {t("Showing {start}–{end} of {total} records", {
                  start:
                    displayedRows.length === 0
                      ? 0
                      : (page - 1) * pageSize + 1,
                  end: Math.min(page * pageSize, displayedRows.length),
                  total: displayedRows.length,
                })}
              </p>

              <div className="flex items-center gap-3">

                <button
                  disabled={page === 1}
                  onClick={() =>
                    setPage((p) => p - 1)
                  }
                  className="secondary-button"
                >
                  {t("Previous")}
                </button>

                <span className="text-sm">
                  {page} / {totalPages}
                </span>

                <button
                  disabled={page >= totalPages}
                  onClick={() =>
                    setPage((p) => p + 1)
                  }
                  className="secondary-button"
                >
                  {t("Next")}
                </button>

              </div>

            </div>

          </GlassCard>

        </>
      )}

    </main>
  );
}
