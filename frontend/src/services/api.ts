import axios from "axios";

const api = axios.create({
  baseURL:
    import.meta.env.VITE_API_BASE_URL ||
    "http://127.0.0.1:5000",
  timeout: 30000,
  headers: {
    "Content-Type": "application/json",
  },
});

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

// Live mandi API
export async function getLiveMandi(): Promise<LiveMandiResponse> {
  const response = await api.get<LiveMandiResponse>(
    "/api/live-mandi"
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