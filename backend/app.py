from flask import Flask, jsonify, request
from flask_cors import CORS
from pathlib import Path
from datetime import datetime
from services.data_loader import load_and_validate_csv
from services.mandi_scheduler import start_scheduler, get_cached_mandi_data
from services.price_history import get_connection
from services.price_forecasting import (
    InsufficientHistoricalDataError,
    ModelUnavailableError,
    predict_prices,
)
import uuid
import pandas as pd


app = Flask(__name__)
CORS(app)

BASE_DIR = Path(__file__).resolve().parent
UPLOAD_FOLDER = BASE_DIR.parent / "datasets" / "raw"
PROCESSED_FOLDER = BASE_DIR.parent / "datasets" / "processed"

UPLOAD_FOLDER.mkdir(parents=True, exist_ok=True)
PROCESSED_FOLDER.mkdir(parents=True, exist_ok=True)

app.config["MAX_CONTENT_LENGTH"] = 10 * 1024 * 1024


def parse_report_date(value):
    """Convert supported mandi date formats into YYYY-MM-DD."""
    if not value:
        return None

    value = str(value).strip()

    formats = [
        "%Y-%m-%d",
        "%d/%m/%Y",
        "%d-%m-%Y",
        "%Y/%m/%d",
    ]

    for date_format in formats:
        try:
            return datetime.strptime(value, date_format).date().isoformat()
        except ValueError:
            continue

    return None


@app.route("/")
def home():
    return jsonify({
        "project": "Krishi Vigyan",
        "status": "Backend running successfully",
        "message": "Agricultural Supply-Demand and Price Forecasting Engine"
    })


@app.route("/api/health")
def health():
    return jsonify({
        "status": "healthy",
        "backend": "Flask",
        "project": "Krishi Vigyan"
    })


@app.route("/api/live-mandi", methods=["GET"])
def live_mandi():
    result = get_cached_mandi_data()

    if not result["success"]:
        return jsonify(result), 502

    return jsonify(result), 200


@app.route("/api/history", methods=["GET"])
def historical_data():
    try:
        crop = request.args.get("crop")
        market = request.args.get("market")
        page = max(1, request.args.get("page", 1, type=int))
        per_page = min(100, max(1, request.args.get("per_page", 20, type=int)))

        conditions = []
        values = []

        if crop:
            conditions.append("crop = ?")
            values.append(crop)

        if market:
            conditions.append("market = ?")
            values.append(market)

        where_clause = (
            "WHERE " + " AND ".join(conditions)
            if conditions else ""
        )

        with get_connection() as connection:
            total = connection.execute(
                f"SELECT COUNT(*) FROM mandi_prices {where_clause}",
                values
            ).fetchone()[0]

            rows = connection.execute(
                f"""
                SELECT *
                FROM mandi_prices
                {where_clause}
                ORDER BY id DESC
                LIMIT ? OFFSET ?
                """,
                values + [per_page, (page - 1) * per_page]
            ).fetchall()

        return jsonify({
            "success": True,
            "total_records": total,
            "page": page,
            "per_page": per_page,
            "total_pages": (total + per_page - 1) // per_page,
            "records": [dict(row) for row in rows]
        }), 200

    except Exception as error:
        return jsonify({
            "success": False,
            "error": str(error)
        }), 500


@app.route("/api/forecast/history", methods=["GET"])
def forecast_history():
    try:
        crop = request.args.get("crop")
        market = request.args.get("market")

        if not crop or not market:
            return jsonify({
                "success": False,
                "error": "Both crop and market are required."
            }), 400

        with get_connection() as connection:
            rows = connection.execute(
                """
                SELECT report_date, min_price, max_price, modal_price
                FROM mandi_prices
                WHERE crop = ?
                AND market = ?
                AND modal_price IS NOT NULL
                AND modal_price > 0
                AND (
                    min_price IS NULL
                    OR modal_price >= min_price
                )
                AND (
                    max_price IS NULL
                    OR modal_price <= max_price
                )
                """,
                (crop, market)
            ).fetchall()

        # Normalize dates and validate prices.
        daily_prices = {}

        for row in rows:
            normalized_date = parse_report_date(row["report_date"])

            if not normalized_date:
                continue

            price = float(row["modal_price"])

            if price <= 0:
                continue

            daily_prices.setdefault(normalized_date, []).append(price)

        # Average prices across varieties and grades for each date.
        history = [
            {
                "date": date,
                "price": round(sum(prices) / len(prices), 2)
            }
            for date, prices in daily_prices.items()
        ]

        history.sort(key=lambda item: item["date"])

        if len(history) < 2:
            return jsonify({
                "success": False,
                "error": "At least two valid historical dates are required.",
                "crop": crop,
                "market": market,
                "observations": len(history),
                "history": history
            }), 404

        return jsonify({
            "success": True,
            "crop": crop,
            "market": market,
            "observations": len(history),
            "source": "SQLite mandi_prices historical records",
            "aggregation": "Average modal price per reporting date",
            "history": history
        }), 200

    except Exception as error:
        return jsonify({
            "success": False,
            "error": str(error)
        }), 500


@app.route("/api/forecast/ml", methods=["POST"])
def ml_forecast():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify({
            "success": False,
            "error": "A JSON request body is required."
        }), 400

    commodity = data.get("commodity")
    market = data.get("market")
    horizon = data.get("horizon")

    if not isinstance(commodity, str) or not commodity.strip():
        return jsonify({
            "success": False,
            "error": "A supported commodity is required."
        }), 400
    if not isinstance(market, str) or not market.strip():
        return jsonify({
            "success": False,
            "error": "A market is required."
        }), 400
    if (
        isinstance(horizon, bool)
        or not isinstance(horizon, int)
        or horizon not in (1, 3, 7)
    ):
        return jsonify({
            "success": False,
            "error": "Forecast horizon must be 1, 3, or 7 days."
        }), 400

    try:
        return jsonify(
            predict_prices(commodity, market, horizon)
        ), 200
    except InsufficientHistoricalDataError as error:
        return jsonify({
            "success": False,
            "error": str(error)
        }), 404
    except ModelUnavailableError as error:
        return jsonify({
            "success": False,
            "error": str(error)
        }), 503
    except ValueError as error:
        return jsonify({
            "success": False,
            "error": str(error)
        }), 400
    except Exception as error:
        return jsonify({
            "success": False,
            "error": str(error)
        }), 500


@app.route("/api/upload-csv", methods=["POST"])
def upload_csv():
    if "file" not in request.files:
        return jsonify({
            "success": False,
            "error": "No CSV file provided"
        }), 400

    file = request.files["file"]

    if not file.filename:
        return jsonify({
            "success": False,
            "error": "No file selected"
        }), 400

    if Path(file.filename).suffix.lower() != ".csv":
        return jsonify({
            "success": False,
            "error": "Only CSV files are allowed"
        }), 400

    filename = f"{uuid.uuid4().hex}.csv"
    file_path = UPLOAD_FOLDER / filename

    try:
        file.save(file_path)

        result = load_and_validate_csv(file_path)

        if not result["success"]:
            file_path.unlink(missing_ok=True)
            return jsonify(result), 400

        cleaned_data = result["data"]

        processed_filename = f"cleaned_{filename}"
        processed_path = PROCESSED_FOLDER / processed_filename

        cleaned_data.to_csv(processed_path, index=False)

        return jsonify({
            "success": True,
            "message": "CSV uploaded and validated successfully",
            "rows_processed": result["rows"],
            "columns": result["columns"],
            "raw_file": filename,
            "processed_file": processed_filename
        }), 200

    except Exception as error:
        file_path.unlink(missing_ok=True)
        return jsonify({
            "success": False,
            "error": str(error)
        }), 500


if __name__ == "__main__":
    start_scheduler()
    app.run(debug=True, port=5000, use_reloader=False)