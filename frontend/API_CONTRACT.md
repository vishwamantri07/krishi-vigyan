# Krishi Nexus AI - API Contract

## Backend Base URL

`http://127.0.0.1:5000` by default. The frontend can override this with
`VITE_API_BASE_URL`.

## Historical Forecast Data

`GET /api/forecast/history?crop=<crop>&market=<market>` returns daily averages
of valid modal prices from the SQLite `mandi_prices` table. Both query
parameters are required. The endpoint returns an error when fewer than two
historical dates are available.

## Trained ML Forecast

`POST /api/forecast/ml` accepts a crop, exact database market name, and a
forecast horizon of 1, 3, or 7 days.

```json
{
  "commodity": "Tomato",
  "market": "Belgaum APMC",
  "horizon": 7
}
```

The response contains the model name, real training and chronological
holdout counts, measured MAE/RMSE/R², and one estimated future price per day.
Prices are in INR per quintal. Estimates are recursive model outputs, not
observed market prices or confidence intervals.

Only Tomato, Potato, and Onion are in the common model. Requests for
unsupported crops or combinations without at least seven historical daily
observations return an error instead of generated sample values. The model
must be trained with `backend/train_forecast_model.py` before predictions are
available.

## Status

The trained model artifact is loaded by the Flask prediction endpoint.