import sqlite3
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parents[1]
DB_DIR = BASE_DIR / "data"
DB_PATH = DB_DIR / "mandi_history.db"


def get_connection():
    DB_DIR.mkdir(parents=True, exist_ok=True)

    connection = sqlite3.connect(DB_PATH)
    connection.row_factory = sqlite3.Row

    return connection


def initialize_database():
    with get_connection() as connection:
        connection.execute("""
            CREATE TABLE IF NOT EXISTS mandi_prices (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                location TEXT,
                district TEXT,
                market TEXT,
                crop TEXT NOT NULL,
                variety TEXT,
                grade TEXT,
                report_date TEXT NOT NULL,
                min_price REAL,
                max_price REAL,
                modal_price REAL,
                arrival_quantity REAL,
                source TEXT,
                fresh INTEGER,
                UNIQUE (
                    location,
                    market,
                    crop,
                    variety,
                    grade,
                    report_date
                )
            )
        """)

        connection.execute("""
            CREATE INDEX IF NOT EXISTS idx_mandi_crop_market_date
            ON mandi_prices (crop, market, report_date)
        """)


def save_mandi_records(report):
    initialize_database()

    inserted = 0
    skipped = 0

    with get_connection() as connection:

        for combination in report:

            for record in combination.get("records", []):

                cursor = connection.execute("""
                    INSERT OR IGNORE INTO mandi_prices (
                        location,
                        district,
                        market,
                        crop,
                        variety,
                        grade,
                        report_date,
                        min_price,
                        max_price,
                        modal_price,
                        arrival_quantity,
                        source,
                        fresh
                    )
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """, (
                    record.get("location"),
                    record.get("district"),
                    record.get("market"),
                    record.get("crop"),
                    record.get("variety"),
                    record.get("grade"),
                    record.get("report_date"),
                    record.get("min_price"),
                    record.get("max_price"),
                    record.get("modal_price"),
                    record.get("arrival_quantity"),
                    record.get("source"),
                    int(bool(record.get("fresh")))
                ))

                if cursor.rowcount == 1:
                    inserted += 1
                else:
                    skipped += 1

    return {
        "inserted": inserted,
        "skipped": skipped,
        "database": str(DB_PATH)
    }