# Krishi Nexus AI - API Contract

## Backend Base URL

http://localhost:8000

## Forecast Endpoint

POST /api/forecast

## Request Body

```json
{
  "commodity": "Tomato",
  "market": "Hubballi",
  "horizon": 7
}
```

## Expected Response Format

```json
{
  "commodity": "Tomato",
  "market": "Hubballi",
  "model": "XGBoost",
  "predictions": [
    {
      "date": "2026-12-13",
      "predicted_price": 2400,
      "lower_bound": 2200,
      "upper_bound": 2600
    }
  ]
}
```

## Backend Requirements

- Support 3, 7 and 14-day forecasts.
- Return one prediction per requested day.
- Prices must be in rupees per quintal.
- Enable CORS for http://localhost:5173.
- Return JSON responses.
- Handle invalid inputs.
- Return confidence bounds only if supported.
- Keep API keys secure on the backend.

## Status

Backend and ML integration pending.
Response values and model name are illustrative.