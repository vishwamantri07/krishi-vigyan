# Krishi Nexus AI - API Contract

## Backend Base URL

The frontend uses same-origin `/api` requests by default. In development, the
Vite proxy forwards these requests to `http://127.0.0.1:5000`. In production,
the deployment rewrite should route `/api/*` to Flask. Set `VITE_API_BASE_URL`
only when intentionally using a separate backend origin.

## Render Backend

Set the Render service root directory to `backend`. Use
`pip install -r requirements.txt && pip install gunicorn` as the build command
and `gunicorn app:app --bind 0.0.0.0:$PORT --workers 1 --threads 4 --timeout 120`
as the start command. The production frontend defaults to
`https://krishi-vigyan.onrender.com`; set `VITE_API_BASE_URL` in Vercel to
override it if the Render service URL changes. Flask allows the current Vercel
origin, `https://krishi-vigyan-3thx.vercel.app`, by default. Add any additional
frontend origins to Render's `CORS_ALLOWED_ORIGINS` setting.

The daily APScheduler job currently starts only when `app.py` runs directly;
Gunicorn does not start it. Use a Render Cron Job or a dedicated scheduler
process if daily refreshes are required.

## Government Market Prices

`GET /api/market-prices?market=<market>&crop=<crop>` reads official observations
from the SQLite `mandi_prices` table and asks the existing government-data
integration for its cached refresh status. `market` must be `Hubballi`,
`Bengaluru`, or `Belagavi`; the database market records are respectively
`APMC Hubballi`, `Bengaluru APMC` plus `Binny Mill (FF&V) Bengaluru APMC`, and
`Belgaum APMC`. The crop parameter is optional; when omitted, the endpoint
selects the first crop available for that market. `available_crops` always
reflects records actually present in the selected database market(s).

The response includes the latest normalized reporting date, its valid modal,
minimum, and maximum prices, up to 12 dated modal-price averages, and any
unambiguous reported arrival quantities. Price averages are calculated across
variety/grade records on each reporting date. Arrival records are not treated
as demand. `data_status` is `current` only when the latest report is no more
than two days old; otherwise the endpoint marks the record historical or
unavailable and returns `No recent market data available.` in `message`.
`last_updated_at` is the backend's successful integration refresh timestamp,
not the market reporting date. A failed refresh is identified by
`refresh_available: false`; stored observations remain available when present.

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