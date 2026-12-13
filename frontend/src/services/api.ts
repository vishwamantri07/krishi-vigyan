import axios from "axios";

const configuredApiBaseUrl = import.meta.env.VITE_API_BASE_URL?.trim();
const apiBaseUrl = (
  configuredApiBaseUrl ||
  (import.meta.env.PROD ? "https://krishi-vigyan.onrender.com" : "")
).replace(/\/+$/, "");

const api = axios.create({
  baseURL: apiBaseUrl,
  timeout: 30000,
  withCredentials: true,
  headers: {
    "Content-Type": "application/json",
  },
});

export interface FarmerAuthResult {
  success: boolean;
  farmer?: { name: string };
  resend_after_seconds?: number;
  expires_in_seconds?: number;
}

export interface FarmerSessionResult {
  authenticated: boolean;
  farmer?: { name: string };
}

export async function requestFarmerOtp(
  name: string,
  mobile: string
): Promise<FarmerAuthResult> {
  const response = await api.post<FarmerAuthResult>(
    "/api/auth/otp/request",
    { name, mobile }
  );
  return response.data;
}

export async function resendFarmerOtp(
  mobile: string
): Promise<FarmerAuthResult> {
  const response = await api.post<FarmerAuthResult>(
    "/api/auth/otp/resend",
    { mobile }
  );
  return response.data;
}

export async function verifyFarmerOtp(
  mobile: string,
  otp: string,
  name: string
): Promise<FarmerAuthResult> {
  const response = await api.post<FarmerAuthResult>(
    "/api/auth/otp/verify",
    { mobile, otp, name }
  );
  return response.data;
}

export async function getFarmerSession(): Promise<FarmerSessionResult> {
  const response = await api.get<FarmerSessionResult>("/api/auth/session");
  return response.data;
}

export async function logoutFarmer(): Promise<void> {
  await api.post("/api/auth/logout");
}

export function getFarmerAuthErrorCode(error: unknown): string {
  if (axios.isAxiosError<{ error?: string }>(error)) {
    return error.response?.data?.error || "request_failed";
  }
  return "request_failed";
}

// Forecast interfaces
export interface ForecastRequest {
  commodity: string;
  market: string;
  horizon: number;
}

export interface ForecastPoint {
  date: string;
  predicted_price: number;
  lower_bound?: number;
  upper_bound?: number;
}

export interface ForecastResponse {
  commodity: string;
  market: string;
  model: string;
  predictions: ForecastPoint[];
}

export interface MLForecastResponse {
  success: boolean;
  commodity: string;
  market: string;
  horizon: number;
  model: string;
  forecast_type: string;
  source: string;
  unit: string;
  metrics: {
    mae: number;
    rmse: number;
    r2: number;
  };
  training_observations: number;
  test_observations: number;
  predictions: ForecastPoint[];
}

export interface ForecastHistoryResponse {
  success: boolean;
  crop: string;
  market: string;
  observations: number;
  source: string;
  aggregation?: string;
  history: Array<{ date: string; price: number }>;
  error?: string;
}

// Live mandi interfaces
export interface MandiRecord {
  crop: string;
  district: string;
  location: string;
  market: string;
  variety: string | null;
  grade: string | null;
  report_date: string;
  min_price: number | string | null;
  max_price: number | string | null;
  modal_price: number | string | null;
  arrival_quantity: number | string | null;
  source: string;
  fresh: boolean;
}

export interface MandiCombination {
  crop: string;
  location: string;
  available: boolean;
  fresh: boolean;
  record_count: number;
  latest_record: MandiRecord | null;
  records: MandiRecord[];
}

export interface LiveMandiResponse {
  api_updated_date: string | null;
  available_combinations: number;
  fresh_combinations: number;
  last_refresh_time: string | null;
  report: MandiCombination[];
}

export interface MarketPricePoint {
  date: string;
  modal_price: number;
}

export interface MarketArrivalPoint {
  date: string;
  market: string;
  arrival_quantity: number;
}

export interface MarketPriceResponse {
  success: boolean;
  market: string;
  database_markets: string[];
  crop: string | null;
  available_crops: string[];
  source: string[];
  last_updated_at: string | null;
  refresh_available: boolean;
  data_status: "current" | "historical" | "unavailable";
  message: string | null;
  latest: {
    report_date: string;
    modal_price: number | null;
    min_price: number | null;
    max_price: number | null;
    arrival_quantity: number | null;
    arrival_status: "available" | "multiple_values" | "not_reported";
    record_count: number;
    markets: string[];
  } | null;
  price_trend: MarketPricePoint[];
  arrival_history: MarketArrivalPoint[];
}

export interface HistoricalMandiRecord {
  crop: string;
  location: string | null;
  report_date: string;
  modal_price: number | string | null;
  arrival_quantity: number | string | null;
  market: string;
  min_price?: number | string | null;
  max_price?: number | string | null;
  source?: string | null;
}

interface HistoricalMandiPage {
  success: boolean;
  total_pages: number;
  records: HistoricalMandiRecord[];
}

// Existing forecast API
export async function getForecast(
  data: ForecastRequest
): Promise<ForecastResponse> {
  const response = await api.post<ForecastResponse>(
    "/api/forecast",
    data
  );

  return response.data;
}

export async function getMLForecast(
  data: ForecastRequest
): Promise<MLForecastResponse> {
  const response = await api.post<MLForecastResponse>(
    "/api/forecast/ml",
    data
  );

  return response.data;
}

export async function getForecastHistory(
  crop: string,
  market: string
): Promise<ForecastHistoryResponse> {
  const response = await api.get<ForecastHistoryResponse>(
    "/api/forecast/history",
    {
      params: { crop, market },
      validateStatus: () => true,
    }
  );
  if (!response.data.success) {
    throw new Error(
      response.data.error ||
        `Forecast history request failed (${response.status}).`
    );
  }
  return response.data;
}

// Live mandi API
export async function getLiveMandi(): Promise<LiveMandiResponse> {
  const response = await api.get<LiveMandiResponse>(
    "/api/live-mandi"
  );

  return response.data;
}

export async function getMarketPrices(
  market: string,
  crop?: string
): Promise<MarketPriceResponse> {
  const response = await api.get<MarketPriceResponse>(
    "/api/market-prices",
    { params: { market, ...(crop ? { crop } : {}) } }
  );

  return response.data;
}

export async function getHistoricalMandi(
  crop?: string
): Promise<HistoricalMandiRecord[]> {
  const params: { crop?: string; page: number; per_page: number } = {
    page: 1,
    per_page: 100,
  };
  if (crop) {
    params.crop = crop;
  }

  const firstPage = await api.get<HistoricalMandiPage>(
    "/api/history",
    { params }
  );

  if (!firstPage.data.success) {
    throw new Error("Unable to retrieve historical mandi data.");
  }

  const records = [...firstPage.data.records];

  for (let page = 2; page <= firstPage.data.total_pages; page += 1) {
    const response = await api.get<HistoricalMandiPage>(
      "/api/history",
      {
        params: {
          ...(crop ? { crop } : {}),
          page,
          per_page: 100,
        },
      }
    );

    if (!response.data.success) {
      throw new Error("Unable to retrieve historical mandi data.");
    }

    records.push(...response.data.records);
  }

  return records;
}

export default api;