import axios from "axios";

const api = axios.create({
  baseURL:
    import.meta.env.VITE_API_BASE_URL ||
    "http://localhost:8000",
  timeout: 30000,
  headers: {
    "Content-Type": "application/json",
  },
});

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

export async function getForecast(
  data: ForecastRequest
): Promise<ForecastResponse> {
  const response = await api.post<ForecastResponse>(
    "/api/forecast",
    data
  );

  return response.data;
}

export default api;