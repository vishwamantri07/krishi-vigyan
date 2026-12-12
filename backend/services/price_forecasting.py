from datetime import datetime, timedelta, timezone
from functools import lru_cache
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import RandomForestRegressor
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder

from services.price_history import get_connection


CROPS = ("Tomato", "Potato", "Onion")
HORIZONS = (1, 3, 7)
MODEL_NAME = "Common Random Forest Regressor"
MODEL_PATH = Path(__file__).resolve().parents[1] / "models" / "common_price_random_forest.joblib"
MINIMUM_HISTORY = 7
CATEGORICAL_FEATURES = ("crop", "market")
NUMERIC_FEATURES = (
    "year",
    "month_sin",
    "month_cos",
    "day_of_year_sin",
    "day_of_year_cos",
    "day_of_week_sin",
    "day_of_week_cos",
    "days_since_previous",
    "lag_1",
    "lag_2",
    "rolling_mean_3",
    "rolling_mean_7",
)
FEATURE_COLUMNS = CATEGORICAL_FEATURES + NUMERIC_FEATURES
RAW_COLUMNS = (
    "crop",
    "market",
    "report_date",
    "min_price",
    "max_price",
    "modal_price",
)


class ModelUnavailableError(RuntimeError):
    pass


class InsufficientHistoricalDataError(ValueError):
    pass


def _parse_report_date(value):
    if not value:
        return None

    text = str(value).strip()
    for date_format in ("%Y-%m-%d", "%d/%m/%Y", "%d-%m-%Y", "%Y/%m/%d"):
        try:
            return datetime.strptime(text, date_format).date()
        except ValueError:
            continue
    return None


def load_historical_records(crop=None, market=None):
    conditions = ["crop IN (?, ?, ?)"]
    values = list(CROPS)

    if crop is not None:
        conditions.append("crop = ?")
        values.append(crop)
    if market is not None:
        conditions.append("market = ?")
        values.append(market)

    query = f"""
        SELECT {", ".join(RAW_COLUMNS)}
        FROM mandi_prices
        WHERE {" AND ".join(conditions)}
    """

    connection = get_connection()
    try:
        rows = connection.execute(query, values).fetchall()
    finally:
        connection.close()

    return pd.DataFrame.from_records(
        [dict(row) for row in rows],
        columns=RAW_COLUMNS,
    )


def clean_historical_records(records):
    if records.empty:
        return pd.DataFrame(
            columns=("crop", "market", "date", "price")
        )

    cleaned = records.copy()
    cleaned["crop"] = cleaned["crop"].astype(str).str.strip()
    cleaned["market"] = cleaned["market"].astype(str).str.strip()
    cleaned["date"] = cleaned["report_date"].map(_parse_report_date)

    for column in ("min_price", "max_price", "modal_price"):
        cleaned[column] = pd.to_numeric(cleaned[column], errors="coerce")

    cleaned = cleaned.dropna(
        subset=("date", "modal_price")
    )
    cleaned = cleaned[
        cleaned["crop"].isin(CROPS)
        & cleaned["market"].ne("")
        & cleaned["modal_price"].gt(0)
        & (
            cleaned["min_price"].isna()
            | cleaned["modal_price"].ge(cleaned["min_price"])
        )
        & (
            cleaned["max_price"].isna()
            | cleaned["modal_price"].le(cleaned["max_price"])
        )
    ]

    return cleaned.loc[:, ["crop", "market", "date", "modal_price"]].rename(
        columns={"modal_price": "price"}
    )


def aggregate_daily_prices(cleaned_records):
    if cleaned_records.empty:
        return pd.DataFrame(columns=("crop", "market", "date", "price"))

    return (
        cleaned_records.groupby(
            ["crop", "market", "date"],
            as_index=False,
            sort=False,
        )
        .agg(price=("price", "mean"))
        .sort_values(["crop", "market", "date"])
        .reset_index(drop=True)
    )


def _add_date_features(frame):
    date_values = pd.to_datetime(frame["date"])
    month = date_values.dt.month
    day_of_year = date_values.dt.day_of_year
    day_of_week = date_values.dt.day_of_week

    frame["year"] = date_values.dt.year
    frame["month_sin"] = np.sin(2 * np.pi * month / 12)
    frame["month_cos"] = np.cos(2 * np.pi * month / 12)
    frame["day_of_year_sin"] = np.sin(2 * np.pi * day_of_year / 366)
    frame["day_of_year_cos"] = np.cos(2 * np.pi * day_of_year / 366)
    frame["day_of_week_sin"] = np.sin(2 * np.pi * day_of_week / 7)
    frame["day_of_week_cos"] = np.cos(2 * np.pi * day_of_week / 7)
    return frame


def build_feature_frame(daily_prices):
    if daily_prices.empty:
        return pd.DataFrame(columns=("date", "price", *FEATURE_COLUMNS))

    frame = daily_prices.sort_values(
        ["crop", "market", "date"]
    ).reset_index(drop=True).copy()
    frame["date"] = pd.to_datetime(frame["date"])
    grouped = frame.groupby(["crop", "market"], sort=False)
    grouped_prices = grouped["price"]

    frame["lag_1"] = grouped_prices.shift(1)
    frame["lag_2"] = grouped_prices.shift(2)
    frame["rolling_mean_3"] = grouped_prices.transform(
        lambda values: values.shift(1).rolling(3, min_periods=3).mean()
    )
    frame["rolling_mean_7"] = grouped_prices.transform(
        lambda values: values.shift(1).rolling(7, min_periods=7).mean()
    )
    frame["days_since_previous"] = grouped["date"].diff().dt.days
    frame = _add_date_features(frame)

    return (
        frame.dropna(subset=[*FEATURE_COLUMNS, "price"])
        .loc[:, ["date", "price", *FEATURE_COLUMNS]]
        .reset_index(drop=True)
    )


def prepare_training_data():
    raw_records = load_historical_records()
    cleaned_records = clean_historical_records(raw_records)
    daily_prices = aggregate_daily_prices(cleaned_records)
    feature_frame = build_feature_frame(daily_prices)
    return {
        "raw_records": raw_records,
        "cleaned_records": cleaned_records,
        "daily_prices": daily_prices,
        "feature_frame": feature_frame,
    }


def create_model_pipeline():
    preprocessing = ColumnTransformer(
        transformers=[
            (
                "categorical",
                OneHotEncoder(handle_unknown="ignore"),
                list(CATEGORICAL_FEATURES),
            )
        ],
        remainder="passthrough",
    )
    return Pipeline(
        steps=[
            ("preprocess", preprocessing),
            (
                "model",
                RandomForestRegressor(
                    n_estimators=300,
                    min_samples_leaf=2,
                    random_state=42,
                    n_jobs=1,
                ),
            ),
        ]
    )


def train_common_model(feature_frame):
    if feature_frame.empty:
        raise ValueError("No valid historical feature rows are available for training.")

    unique_dates = sorted(feature_frame["date"].unique())
    split_index = int(len(unique_dates) * 0.8)
    if split_index < 1 or split_index >= len(unique_dates):
        raise ValueError(
            "Insufficient distinct historical dates for a chronological train/test split."
        )

    test_start = unique_dates[split_index]
    training = feature_frame[feature_frame["date"] < test_start]
    testing = feature_frame[feature_frame["date"] >= test_start]
    if training.empty or testing.empty:
        raise ValueError("Chronological train/test split produced an empty partition.")

    model = create_model_pipeline()
    model.fit(training.loc[:, FEATURE_COLUMNS], training["price"])
    predictions = model.predict(testing.loc[:, FEATURE_COLUMNS])
    metrics = {
        "mae": float(mean_absolute_error(testing["price"], predictions)),
        "rmse": float(mean_squared_error(testing["price"], predictions) ** 0.5),
        "r2": float(r2_score(testing["price"], predictions)),
    }

    artifact = {
        "model": model,
        "metadata": {
            "model": MODEL_NAME,
            "source": "SQLite mandi_prices historical records",
            "crops": list(CROPS),
            "features": list(FEATURE_COLUMNS),
            "raw_records": 0,
            "cleaned_records": 0,
            "daily_observations": 0,
            "feature_observations": len(feature_frame),
            "training_observations": len(training),
            "test_observations": len(testing),
            "test_start_date": pd.Timestamp(test_start).date().isoformat(),
            "test_end_date": pd.Timestamp(testing["date"].max()).date().isoformat(),
            "split_strategy": "Chronological 80/20 split by distinct reporting date",
            "evaluation": metrics,
            "trained_at": datetime.now(timezone.utc).isoformat(),
        },
    }
    return artifact


@lru_cache(maxsize=1)
def load_model_artifact():
    if not MODEL_PATH.is_file():
        raise ModelUnavailableError(
            f"Trained model artifact is missing: {MODEL_PATH}"
        )

    try:
        artifact = joblib.load(MODEL_PATH)
    except Exception as error:
        raise ModelUnavailableError(
            f"Unable to load trained model artifact: {error}"
        ) from error

    if (
        not isinstance(artifact, dict)
        or "model" not in artifact
        or "metadata" not in artifact
        or artifact["metadata"].get("model") != MODEL_NAME
    ):
        raise ModelUnavailableError("Trained model artifact has an invalid format.")

    return artifact


def _next_day_features(crop, market, target_date, previous_dates, previous_prices):
    date_frame = pd.DataFrame(
        {
            "date": [target_date],
            "days_since_previous": [
                (target_date - previous_dates[-1]).days
            ],
        }
    )
    date_frame = _add_date_features(date_frame)
    return {
        "crop": crop,
        "market": market,
        "year": int(date_frame.iloc[0]["year"]),
        "month_sin": float(date_frame.iloc[0]["month_sin"]),
        "month_cos": float(date_frame.iloc[0]["month_cos"]),
        "day_of_year_sin": float(date_frame.iloc[0]["day_of_year_sin"]),
        "day_of_year_cos": float(date_frame.iloc[0]["day_of_year_cos"]),
        "day_of_week_sin": float(date_frame.iloc[0]["day_of_week_sin"]),
        "day_of_week_cos": float(date_frame.iloc[0]["day_of_week_cos"]),
        "days_since_previous": float(date_frame.iloc[0]["days_since_previous"]),
        "lag_1": float(previous_prices[-1]),
        "lag_2": float(previous_prices[-2]),
        "rolling_mean_3": float(np.mean(previous_prices[-3:])),
        "rolling_mean_7": float(np.mean(previous_prices[-7:])),
    }


def predict_prices(crop, market, horizon):
    normalized_crop = next(
        (supported for supported in CROPS if supported.casefold() == str(crop).strip().casefold()),
        None,
    )
    if normalized_crop is None:
        raise ValueError(f"Unsupported crop. Choose one of: {', '.join(CROPS)}.")
    if not isinstance(market, str) or not market.strip():
        raise ValueError("A market is required.")
    if (
        isinstance(horizon, bool)
        or not isinstance(horizon, int)
        or horizon not in HORIZONS
    ):
        raise ValueError(f"Forecast horizon must be one of: {', '.join(map(str, HORIZONS))}.")

    selected_market = market.strip()
    artifact = load_model_artifact()
    records = load_historical_records(normalized_crop, selected_market)
    daily_prices = aggregate_daily_prices(clean_historical_records(records))
    if len(daily_prices) < MINIMUM_HISTORY:
        raise InsufficientHistoricalDataError(
            f"Not enough historical data for {normalized_crop} in {selected_market}; "
            f"at least {MINIMUM_HISTORY} daily observations are required."
        )

    previous_dates = [pd.Timestamp(date).date() for date in daily_prices["date"]]
    previous_prices = daily_prices["price"].astype(float).tolist()
    predictions = []

    for _ in range(horizon):
        target_date = previous_dates[-1] + timedelta(days=1)
        features = _next_day_features(
            normalized_crop,
            selected_market,
            target_date,
            previous_dates,
            previous_prices,
        )
        predicted_price = float(
            artifact["model"].predict(
                pd.DataFrame([features], columns=FEATURE_COLUMNS)
            )[0]
        )
        if not np.isfinite(predicted_price) or predicted_price <= 0:
            raise ModelUnavailableError(
                "The trained model returned a non-positive or invalid price."
            )

        predictions.append(
            {
                "date": target_date.isoformat(),
                "predicted_price": round(predicted_price, 2),
            }
        )
        previous_dates.append(target_date)
        previous_prices.append(predicted_price)

    metadata = artifact["metadata"]
    return {
        "success": True,
        "commodity": normalized_crop,
        "market": selected_market,
        "horizon": horizon,
        "model": MODEL_NAME,
        "forecast_type": "Recursive estimated future values",
        "source": "SQLite mandi_prices historical records",
        "unit": "INR per quintal",
        "metrics": metadata["evaluation"],
        "training_observations": metadata["training_observations"],
        "test_observations": metadata["test_observations"],
        "predictions": predictions,
    }
