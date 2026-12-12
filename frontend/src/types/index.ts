
export interface MarketData {
  market: string;
  commodity: string;
  modalPrice: number;
  arrivals: number;
  demand: number;
  storage: number;
  transportCost: number;
}

export interface ForecastData {
  date: string;
  actual?: number;
  predicted?: number;
  baseline?: number;
  lowerBound?: number;
  upperBound?: number;
}

export interface SimulationInput {
  market: string;
  commodity: string;
  arrivalChange: number;
  demandChange: number;
  storageCapacity: number;
  transportCostChange: number;
}

export interface MarketBalance {
  surplus: number;
  shortage: number;
  storedQuantity: number;
  unabsorbedSurplus: number;
}

export interface ModelMetrics {
  modelName: string;
  mae: number;
  rmse: number;
  baselineMae: number;
  baselineRmse: number;
}
export interface CropRecord {
  date: string;
  commodity: string;
  market: string;
  modal_price: number;
  arrivals_qtl: number;
}

export interface DataQualityReport {
  totalRecords: number;
  missingRecords: number;
  duplicateRecords: number;
  invalidRecords: number;
  cleanRecords: number;
  qualityScore: number;
}