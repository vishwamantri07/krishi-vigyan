from flask import Flask, jsonify, request
from flask_cors import CORS
from pathlib import Path
from services.data_loader import load_and_validate_csv
from services.mandi_api import fetch_live_mandi_data
import pandas as pd
import uuid
from services.mandi_scheduler import start_scheduler, get_cached_mandi_data

app = Flask(__name__)
CORS(app)

BASE_DIR = Path(__file__).resolve().parent
UPLOAD_FOLDER = BASE_DIR.parent / "datasets" / "raw"
PROCESSED_FOLDER = BASE_DIR.parent / "datasets" / "processed"

UPLOAD_FOLDER.mkdir(parents=True, exist_ok=True)
PROCESSED_FOLDER.mkdir(parents=True, exist_ok=True)

app.config["MAX_CONTENT_LENGTH"] = 10 * 1024 * 1024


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

    except Exception as e:
        file_path.unlink(missing_ok=True)
        return jsonify({
            "success": False,
            "error": str(e)
        }), 500


if __name__ == "__main__":
    start_scheduler()
    app.run(debug=True, port=5000, use_reloader=False)