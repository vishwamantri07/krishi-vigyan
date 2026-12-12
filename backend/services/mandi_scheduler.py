from apscheduler.schedulers.background import BackgroundScheduler
from datetime import datetime
from zoneinfo import ZoneInfo

from services.mandi_api import fetch_live_mandi_data
from services.price_history import save_mandi_records

IST = ZoneInfo("Asia/Kolkata")

latest_mandi_data = None
last_refresh_time = None


def refresh_mandi_data():
    global latest_mandi_data, last_refresh_time

    print("\n[MANDI SCHEDULER] Refreshing official mandi data...")

    result = fetch_live_mandi_data()

    if result.get("success"):

        latest_mandi_data = result
        last_refresh_time = datetime.now(IST).isoformat()

        print("[MANDI SCHEDULER] Refresh successful.")

        print(
            "[MANDI SCHEDULER] Available combinations:",
            result.get("available_combinations")
        )

        # Save historical records into SQLite.
        try:
            db_result = save_mandi_records(result.get("report", []))

            print("[DATABASE] Records inserted:", db_result["inserted"])
            print("[DATABASE] Duplicate records skipped:", db_result["skipped"])
            print("[DATABASE] Location:", db_result["database"])

        except Exception as error:
            print("[DATABASE] Storage error:", error)

    else:
        print("[MANDI SCHEDULER] Refresh failed:", result.get("error"))


def get_cached_mandi_data():
    if latest_mandi_data is None:
        refresh_mandi_data()

    if latest_mandi_data is None:
        return {
            "success": False,
            "error": "Mandi data is currently unavailable"
        }

    result = latest_mandi_data.copy()
    result["last_refresh_time"] = last_refresh_time

    return result


scheduler = BackgroundScheduler(timezone=IST)

scheduler.add_job(
    refresh_mandi_data,
    trigger="cron",
    hour=6,
    minute=0,
    id="daily_mandi_refresh",
    replace_existing=True,
    max_instances=1
)


def start_scheduler():
    if not scheduler.running:
        scheduler.start()
        print("[MANDI SCHEDULER] Daily refresh scheduled for 6:00 AM IST.")