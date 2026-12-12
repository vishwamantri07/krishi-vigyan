import os
import requests
from pathlib import Path
from datetime import datetime, date
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parents[1]
load_dotenv(BASE_DIR / ".env")

API_KEY = os.getenv("DATA_GOV_API_KEY")

RESOURCE_ID = "35985678-0d79-46b4-9ed6-6f13308a1d24"
API_URL = f"https://api.data.gov.in/resource/{RESOURCE_ID}"

TARGETS = {
    "Belagavi": {
        "district": "Belagavi",
        "markets": ["Belgaum APMC"]
    },
    "Hubli": {
        "district": "Dharwad",
        "markets": ["APMC Hubballi", "Dharwar"]
    },
    "Bengaluru": {
    "district": "Bengaluru",
    "markets": [
        "Bengaluru APMC",
        "Binny Mill (FF&V) Bengaluru APMC"
    ]
}
}

TARGET_CROPS = ["Tomato", "Onion", "Potato"]

# Records older than this are not considered current.
FRESHNESS_DAYS = 2


def parse_report_date(value):
    """Convert official API date formats into Python dates."""

    if not value:
        return None

    for date_format in ("%d/%m/%Y", "%d-%m-%Y", "%Y-%m-%d"):
        try:
            return datetime.strptime(
                str(value).strip(), date_format
            ).date()
        except ValueError:
            continue

    return None


def is_fresh(report_date):
    """Check whether a market record is recent."""

    parsed_date = parse_report_date(report_date)

    if parsed_date is None:
        return False

    age_days = (date.today() - parsed_date).days

    return 0 <= age_days <= FRESHNESS_DAYS


def fetch_market_records(district, crop):
    """Fetch official records for one district and crop."""

    records = []
    offset = 0
    limit = 1000
    total_records = None

    while total_records is None or offset < total_records:

        params = {
            "api-key": API_KEY,
            "format": "json",
            "limit": limit,
            "offset": offset,
            "filters[State]": "Karnataka",
            "filters[District]": district,
            "filters[Commodity]": crop,
            "sort[Arrival_Date]": "desc"
        }

        response = requests.get(
            API_URL,
            params=params,
            headers={
                "Accept": "application/json",
                "User-Agent": "Mozilla/5.0"
            },
            timeout=(10, 60)
        )

        response.raise_for_status()

        result = response.json()

        if result.get("status") != "ok":
            raise ValueError(
                f"Official API failed for {district} - {crop}"
            )

        if total_records is None:
            total_records = int(result.get("total", 0))

        batch = result.get("records", [])

        if not batch:
            break

        records.extend(batch)
        offset += len(batch)

    return records


def fetch_live_mandi_data():

    if not API_KEY:
        return {
            "success": False,
            "error": "API key not found in backend/.env"
        }

    report = []
    api_updated_date = None

    try:

        for location, config in TARGETS.items():

            district = config["district"]
            accepted_markets = {
                market.strip().lower()
                for market in config["markets"]
            }

            for crop in TARGET_CROPS:

                api_records = fetch_market_records(
                    district,
                    crop
                )

                matching_records = []

                for record in api_records:

                    market = str(
                        record.get("Market", "")
                    ).strip()

                    record_district = str(
                        record.get("District", "")
                    ).strip()

                    commodity = str(
                        record.get("Commodity", "")
                    ).strip().title()

                    # Verify district, market and crop.
                    if record_district.lower() != district.lower():
                        continue

                    if market.lower() not in accepted_markets:
                        continue

                    if commodity != crop:
                        continue

                    report_date = record.get("Arrival_Date")

                    matching_records.append({
                        "location": location,
                        "district": record_district,
                        "market": market,
                        "crop": commodity,
                        "variety": record.get("Variety"),
                        "grade": record.get("Grade"),
                        "report_date": report_date,
                        "min_price": record.get("Min_Price"),
                        "max_price": record.get("Max_Price"),
                        "modal_price": record.get("Modal_Price"),
                        "arrival_quantity": None,
                        "source": "data.gov.in",
                        "fresh": is_fresh(report_date)
                    })

                matching_records.sort(
                    key=lambda item: (
                        parse_report_date(item["report_date"])
                        or date.min
                    ),
                    reverse=True
                )

                latest_record = (
                    matching_records[0]
                    if matching_records
                    else None
                )

                report.append({
                    "location": location,
                    "crop": crop,
                    "available": bool(matching_records),
                    "record_count": len(matching_records),
                    "latest_record": latest_record,
                    "records": matching_records,
                    "fresh": (
                        latest_record["fresh"]
                        if latest_record
                        else False
                    )
                })

        return {
            "success": True,
            "source": "data.gov.in",
            "state": "Karnataka",
            "api_updated_date": api_updated_date,
            "total_combinations": len(report),
            "available_combinations": sum(
                1 for item in report if item["available"]
            ),
            "fresh_combinations": sum(
                1 for item in report if item["fresh"]
            ),
            "report": report
        }

    except requests.exceptions.RequestException as error:
        return {
            "success": False,
            "error": f"Official API connection error: {error}"
        }

    except (ValueError, KeyError, TypeError) as error:
        return {
            "success": False,
            "error": str(error)
        }


if __name__ == "__main__":

    result = fetch_live_mandi_data()

    print("\n========== KRISHI VIGYAN ==========")
    print("         LIVE MANDI REPORT")
    print("===================================")

    if result["success"]:

        print("Total combinations:", result["total_combinations"])
        print("Available combinations:", result["available_combinations"])
        print("Fresh combinations:", result["fresh_combinations"])

        for item in result["report"]:

            print(f"\n{item['location']} - {item['crop']}")

            if item["latest_record"]:
                print("Latest record:", item["latest_record"])
                print("Fresh:", item["fresh"])
            else:
                print("Data unavailable")

    else:
        print("API ERROR:", result["error"])