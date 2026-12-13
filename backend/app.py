import math
import os
import uuid
from contextlib import closing
from datetime import date, datetime, timedelta
from pathlib import Path

from flask import Flask, jsonify, request, session
from flask_cors import CORS

from services.data_loader import load_and_validate_csv
from services.mandi_scheduler import start_scheduler, get_cached_mandi_data
from services.price_history import get_connection
from services.price_forecasting import (
    InsufficientHistoricalDataError,
    ModelUnavailableError,
    predict_prices,
)
from services.farmer_auth import (
    FarmerAuthError,
    MSG91Error,
    client_digest,
    complete_farmer_login,
    consume_verification_attempt,
    get_farmer_profile,
    has_msg91_configuration,
    has_session_secret,
    initialize_auth_schema,
    invalidate_challenge,
    mark_otp_delivery,
    mobile_digest,
    normalize_mobile,
    reserve_otp_request,
    reserve_otp_resend,
    resend_msg91_otp,
    send_msg91_otp,
    validate_farmer_name,
    validate_otp,
    verify_msg91_otp,
)


app = Flask(__name__)
configured_origins = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "https://krishi-vigyan-3thx.vercel.app",
    *os.getenv("CORS_ALLOWED_ORIGINS", "").split(","),
]
allowed_origins = list(dict.fromkeys(
    origin.strip().rstrip("/")
    for origin in configured_origins
    if origin.strip()
))
CORS(
    app,
    resources={r"/api/.*": {"origins": allowed_origins}},
    supports_credentials=True
)
app.config.update(
    SECRET_KEY=os.getenv("FLASK_SECRET_KEY"),
    SESSION_COOKIE_HTTPONLY=True,
    SESSION_COOKIE_SAMESITE="Lax",
    SESSION_COOKIE_SECURE=os.getenv("SESSION_COOKIE_SECURE", "false").lower()
    in ("1", "true", "yes"),
    PERMANENT_SESSION_LIFETIME=timedelta(days=7),
)

BASE_DIR = Path(__file__).resolve().parent
UPLOAD_FOLDER = BASE_DIR.parent / "datasets" / "raw"
PROCESSED_FOLDER = BASE_DIR.parent / "datasets" / "processed"

UPLOAD_FOLDER.mkdir(parents=True, exist_ok=True)
PROCESSED_FOLDER.mkdir(parents=True, exist_ok=True)

app.config["MAX_CONTENT_LENGTH"] = 10 * 1024 * 1024

MARKET_RECORD_NAMES = {
    "Hubballi": ("APMC Hubballi",),
    "Bengaluru": (
        "Bengaluru APMC",
        "Binny Mill (FF&V) Bengaluru APMC",
    ),
    "Belagavi": ("Belgaum APMC",),
}
MARKET_DATA_FRESHNESS_DAYS = 2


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


def positive_number(value):
    try:
        number = float(value)
    except (TypeError, ValueError):
        return None

    if not math.isfinite(number) or number <= 0:
        return None

    return number


def nonnegative_number(value):
    try:
        number = float(value)
    except (TypeError, ValueError):
        return None

    if not math.isfinite(number) or number < 0:
        return None

    return number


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


def auth_error_response(error):
    payload = {
        "success": False,
        "error": error.code,
    }
    if error.retry_after is not None:
        payload["retry_after_seconds"] = error.retry_after
    return jsonify(payload), error.status_code


def auth_service_unavailable():
    if not has_session_secret():
        return FarmerAuthError("auth_not_configured", 503)
    if not has_msg91_configuration():
        return FarmerAuthError("sms_not_configured", 503)
    return None


@app.route("/api/auth/otp/request", methods=["POST"])
def request_farmer_otp():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        data = {}

    try:
        farmer_name = validate_farmer_name(data.get("name"))
        mobile = normalize_mobile(data.get("mobile"))
        configuration_error = auth_service_unavailable()
        if configuration_error:
            raise configuration_error

        mobile_hash = mobile_digest(mobile)
        client_hash = client_digest(request.remote_addr or "unknown")
        status, retry_after = reserve_otp_request(
            mobile_hash,
            client_hash,
        )
        if status != "ok":
            raise FarmerAuthError(
                status,
                429 if status in ("resend_wait", "rate_limited") else 410,
                retry_after=retry_after,
            )

        try:
            send_msg91_otp(mobile)
        except MSG91Error as error:
            mark_otp_delivery(mobile_hash, False)
            app.logger.error(
                "MSG91 OTP delivery failed (%s).",
                type(error).__name__,
            )
            raise FarmerAuthError("sms_delivery_failed", 502) from error

        mark_otp_delivery(mobile_hash, True)
        initialize_auth_schema()
        return jsonify({
            "success": True,
            "resend_after_seconds": 60,
            "expires_in_seconds": 300,
        }), 200
    except FarmerAuthError as error:
        return auth_error_response(error)


@app.route("/api/auth/otp/resend", methods=["POST"])
def resend_farmer_otp():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        data = {}

    try:
        mobile = normalize_mobile(data.get("mobile"))
        configuration_error = auth_service_unavailable()
        if configuration_error:
            raise configuration_error

        mobile_hash = mobile_digest(mobile)
        client_hash = client_digest(request.remote_addr or "unknown")
        status, retry_after = reserve_otp_resend(mobile_hash, client_hash)
        if status != "ok":
            raise FarmerAuthError(
                status,
                429 if status in ("resend_wait", "rate_limited") else 410,
                retry_after=retry_after,
            )

        try:
            resend_msg91_otp(mobile)
        except MSG91Error as error:
            mark_otp_delivery(mobile_hash, False)
            app.logger.error(
                "MSG91 OTP resend failed (%s).",
                type(error).__name__,
            )
            raise FarmerAuthError("sms_delivery_failed", 502) from error

        mark_otp_delivery(mobile_hash, True)
        return jsonify({
            "success": True,
            "resend_after_seconds": 60,
            "expires_in_seconds": 300,
        }), 200
    except FarmerAuthError as error:
        return auth_error_response(error)


@app.route("/api/auth/otp/verify", methods=["POST"])
def verify_farmer_otp():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        data = {}

    try:
        mobile = normalize_mobile(data.get("mobile"))
        farmer_name = validate_farmer_name(data.get("name"))
        otp = validate_otp(data.get("otp"))
        configuration_error = auth_service_unavailable()
        if configuration_error:
            raise configuration_error

        mobile_hash = mobile_digest(mobile)
        status, attempts = consume_verification_attempt(mobile_hash)
        if status != "ok":
            raise FarmerAuthError(
                status,
                429 if status == "otp_attempts_exceeded" else 410,
            )

        try:
            verified = verify_msg91_otp(mobile, otp)
        except MSG91Error as error:
            app.logger.error(
                "MSG91 OTP verification failed (%s).",
                type(error).__name__,
            )
            raise FarmerAuthError("otp_verification_unavailable", 503) from error

        if not verified:
            if attempts >= 5:
                invalidate_challenge(mobile_hash)
                raise FarmerAuthError("otp_attempts_exceeded", 429)
            raise FarmerAuthError("otp_invalid", 400)

        complete_farmer_login(mobile_hash)
        session.clear()
        session.permanent = True
        session["farmer"] = {
            "mobile_hash": mobile_hash,
            "name": farmer_name,
        }
        return jsonify({
            "success": True,
            "farmer": {"name": farmer_name},
        }), 200
    except FarmerAuthError as error:
        return auth_error_response(error)


@app.route("/api/auth/session", methods=["GET"])
def farmer_session():
    farmer = session.get("farmer")
    if not isinstance(farmer, dict):
        return jsonify({"authenticated": False}), 200

    mobile_hash = farmer.get("mobile_hash")
    if not isinstance(mobile_hash, str):
        session.clear()
        return jsonify({"authenticated": False}), 200

    profile = get_farmer_profile(mobile_hash)
    farmer_name = farmer.get("name")
    if profile is None or not isinstance(farmer_name, str):
        session.clear()
        return jsonify({"authenticated": False}), 200

    return jsonify({
        "authenticated": True,
        "farmer": {"name": farmer_name},
    }), 200


@app.route("/api/auth/logout", methods=["POST"])
def logout_farmer():
    session.clear()
    return jsonify({"success": True}), 200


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

        with closing(get_connection()) as connection:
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


@app.route("/api/market-prices", methods=["GET"])
def market_prices():
    market = request.args.get("market")
    crop = request.args.get("crop")

    if market not in MARKET_RECORD_NAMES:
        return jsonify({
            "success": False,
            "error": "Select a supported market.",
            "markets": list(MARKET_RECORD_NAMES),
        }), 400

    if crop == "":
        return jsonify({
            "success": False,
            "error": "Crop cannot be empty.",
        }), 400

    database_markets = MARKET_RECORD_NAMES[market]
    market_placeholders = ", ".join("?" for _ in database_markets)

    try:
        try:
            refresh_result = get_cached_mandi_data()
        except Exception as error:
            app.logger.exception("Government mandi refresh failed")
            refresh_result = {
                "success": False,
                "error": str(error),
            }

        with closing(get_connection()) as connection:
            available_crops = [
                row["crop"]
                for row in connection.execute(
                    f"""
                    SELECT DISTINCT crop
                    FROM mandi_prices
                    WHERE market IN ({market_placeholders})
                    ORDER BY crop
                    """,
                    database_markets,
                ).fetchall()
            ]

            known_crops = {
                row["crop"]
                for row in connection.execute(
                    "SELECT DISTINCT crop FROM mandi_prices"
                ).fetchall()
            }

            if crop and crop not in known_crops:
                return jsonify({
                    "success": False,
                    "error": "Select a crop present in the mandi database.",
                    "available_crops": available_crops,
                }), 400

            selected_crop = crop or (
                available_crops[0] if available_crops else None
            )
            rows = []

            if selected_crop:
                rows = connection.execute(
                    f"""
                    SELECT market, crop, report_date, min_price, max_price,
                           modal_price, arrival_quantity, source
                    FROM mandi_prices
                    WHERE market IN ({market_placeholders})
                    AND crop = ?
                    """,
                    (*database_markets, selected_crop),
                ).fetchall()

        dated_rows = []
        for row in rows:
            normalized_date = parse_report_date(row["report_date"])
            if normalized_date:
                dated_rows.append((normalized_date, row))

        latest_date = max(
            (normalized_date for normalized_date, _ in dated_rows),
            default=None,
        )

        prices_by_date = {}
        arrivals_by_date = {}
        latest_minimums = []
        latest_maximums = []

        for normalized_date, row in dated_rows:
            modal_price = positive_number(row["modal_price"])
            minimum = positive_number(row["min_price"])
            maximum = positive_number(row["max_price"])

            if modal_price is not None:
                if (
                    (minimum is not None and modal_price < minimum)
                    or (maximum is not None and modal_price > maximum)
                ):
                    modal_price = None

            if modal_price is not None:
                prices_by_date.setdefault(normalized_date, []).append(
                    modal_price
                )

                if normalized_date == latest_date:
                    if minimum is not None:
                        latest_minimums.append(minimum)
                    if maximum is not None:
                        latest_maximums.append(maximum)

            arrival_quantity = nonnegative_number(
                row["arrival_quantity"]
            )
            if arrival_quantity is not None:
                arrivals_by_date.setdefault(
                    normalized_date, {}
                ).setdefault(row["market"], set()).add(arrival_quantity)

        price_trend = [
            {
                "date": report_date,
                "modal_price": round(sum(values) / len(values), 2),
            }
            for report_date, values in sorted(prices_by_date.items())[-12:]
        ]

        latest_records = [
            row for normalized_date, row in dated_rows
            if normalized_date == latest_date
        ]
        latest_arrivals_by_market = (
            arrivals_by_date.get(latest_date, {})
            if latest_date
            else {}
        )
        arrival_quantity = (
            next(iter(next(iter(latest_arrivals_by_market.values()))))
            if (
                len(latest_arrivals_by_market) == 1
                and len(next(iter(latest_arrivals_by_market.values()))) == 1
            )
            else None
        )

        latest_prices = prices_by_date.get(latest_date, [])
        latest = None
        data_status = "unavailable"

        if latest_date:
            report_age = (date.today() - datetime.strptime(
                latest_date, "%Y-%m-%d"
            ).date()).days
            data_status = (
                "current"
                if 0 <= report_age <= MARKET_DATA_FRESHNESS_DAYS
                else "historical"
            )
            latest = {
                "report_date": latest_date,
                "modal_price": (
                    round(sum(latest_prices) / len(latest_prices), 2)
                    if latest_prices
                    else None
                ),
                "min_price": min(latest_minimums)
                if latest_minimums else None,
                "max_price": max(latest_maximums)
                if latest_maximums else None,
                "arrival_quantity": arrival_quantity,
                "arrival_status": (
                    "available"
                    if arrival_quantity is not None
                    else "multiple_values"
                    if latest_arrivals_by_market
                    else "not_reported"
                ),
                "record_count": len(latest_records),
                "markets": sorted({
                    row["market"] for row in latest_records
                }),
            }

        arrival_history = []
        for report_date, market_values in sorted(arrivals_by_date.items()):
            for record_market, values in sorted(market_values.items()):
                if len(values) == 1:
                    arrival_history.append({
                        "date": report_date,
                        "market": record_market,
                        "arrival_quantity": next(iter(values)),
                    })
        arrival_history = arrival_history[-12:]

        sources = sorted({
            row["source"]
            for row in latest_records
            if row["source"]
        })
        refresh_available = bool(
            isinstance(refresh_result, dict)
            and refresh_result.get("success")
        )
        last_updated_at = (
            refresh_result.get("last_refresh_time")
            if refresh_available
            else None
        )

        return jsonify({
            "success": True,
            "market": market,
            "database_markets": list(database_markets),
            "crop": selected_crop,
            "available_crops": available_crops,
            "source": sources,
            "last_updated_at": last_updated_at,
            "refresh_available": refresh_available,
            "data_status": data_status,
            "message": (
                None
                if data_status == "current"
                else "No recent market data available."
            ),
            "latest": latest,
            "price_trend": price_trend,
            "arrival_history": arrival_history,
        }), 200

    except Exception as error:
        return jsonify({
            "success": False,
            "error": str(error),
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

        with closing(get_connection()) as connection:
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