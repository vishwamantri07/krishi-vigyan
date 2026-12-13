import unittest
from contextlib import closing
from datetime import date
from unittest.mock import patch

from app import app, get_connection, parse_report_date


MARKET_CROPS = {
    "Hubballi": ("Onion", "Potato"),
    "Bengaluru": ("Onion", "Potato", "Tomato"),
    "Belagavi": ("Onion", "Potato", "Tomato"),
}
DATABASE_MARKETS = {
    "Hubballi": ("APMC Hubballi",),
    "Bengaluru": (
        "Bengaluru APMC",
        "Binny Mill (FF&V) Bengaluru APMC",
    ),
    "Belagavi": ("Belgaum APMC",),
}


class MarketPricesIntegrationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        app.config["TESTING"] = True
        cls.client = app.test_client()

    def setUp(self):
        self.refresh_patch = patch(
            "app.get_cached_mandi_data",
            return_value={
                "success": True,
                "last_refresh_time": "2026-12-12T06:00:00+05:30",
            },
        )
        self.refresh_patch.start()
        self.addCleanup(self.refresh_patch.stop)

    def test_available_markets_and_crops_return_database_prices(self):
        for market, crops in MARKET_CROPS.items():
            for crop in crops:
                with self.subTest(market=market, crop=crop):
                    response = self.client.get(
                        "/api/market-prices",
                        query_string={"market": market, "crop": crop},
                    )
                    payload = response.get_json()

                    self.assertEqual(response.status_code, 200)
                    self.assertTrue(payload["success"])
                    self.assertEqual(payload["crop"], crop)
                    self.assertIn(crop, payload["available_crops"])
                    self.assertTrue(payload["latest"])
                    self.assertIn("data.gov.in", payload["source"])
                    self.assertTrue(payload["refresh_available"])

                    names = DATABASE_MARKETS[market]
                    placeholders = ", ".join("?" for _ in names)
                    with closing(get_connection()) as connection:
                        records = connection.execute(
                            f"""
                            SELECT report_date, min_price, max_price,
                                   modal_price
                            FROM mandi_prices
                            WHERE market IN ({placeholders})
                            AND crop = ?
                            """,
                            (*names, crop),
                        ).fetchall()

                    latest_date = max(
                        parse_report_date(row["report_date"])
                        for row in records
                    )
                    latest_prices = [
                        float(row["modal_price"])
                        for row in records
                        if parse_report_date(row["report_date"]) == latest_date
                        and row["modal_price"] is not None
                    ]
                    latest_minimums = [
                        float(row["min_price"])
                        for row in records
                        if parse_report_date(row["report_date"]) == latest_date
                        and row["min_price"] is not None
                    ]
                    latest_maximums = [
                        float(row["max_price"])
                        for row in records
                        if parse_report_date(row["report_date"]) == latest_date
                        and row["max_price"] is not None
                    ]
                    self.assertEqual(
                        payload["latest"]["report_date"],
                        latest_date,
                    )
                    self.assertAlmostEqual(
                        payload["latest"]["modal_price"],
                        round(sum(latest_prices) / len(latest_prices), 2),
                    )
                    self.assertEqual(
                        payload["latest"]["min_price"],
                        min(latest_minimums),
                    )
                    self.assertEqual(
                        payload["latest"]["max_price"],
                        max(latest_maximums),
                    )
                    self.assertIsNone(
                        payload["latest"]["arrival_quantity"]
                    )
                    report_age = (
                        date.today() - date.fromisoformat(latest_date)
                    ).days
                    expected_status = (
                        "current"
                        if 0 <= report_age <= 2
                        else "historical"
                    )
                    self.assertEqual(
                        payload["data_status"],
                        expected_status,
                    )

    def test_unavailable_market_crop_is_not_fabricated(self):
        response = self.client.get(
            "/api/market-prices",
            query_string={"market": "Hubballi", "crop": "Tomato"},
        )
        payload = response.get_json()

        self.assertEqual(response.status_code, 200)
        self.assertIsNone(payload["latest"])
        self.assertEqual(payload["data_status"], "unavailable")
        self.assertEqual(
            payload["message"],
            "No recent market data available.",
        )
        self.assertNotIn("Tomato", payload["available_crops"])

    def test_invalid_market_and_crop_are_rejected(self):
        for params in (
            {"market": "Unknown Market"},
            {"market": "Hubballi", "crop": "Unknown Crop"},
        ):
            with self.subTest(params=params):
                response = self.client.get(
                    "/api/market-prices",
                    query_string=params,
                )
                self.assertEqual(response.status_code, 400)
                self.assertFalse(response.get_json()["success"])

    def test_api_failure_keeps_stored_records_and_reports_refresh_status(self):
        self.refresh_patch.stop()
        with patch(
            "app.get_cached_mandi_data",
            return_value={"success": False, "error": "API unavailable"},
        ):
            response = self.client.get(
                "/api/market-prices",
                query_string={"market": "Belagavi", "crop": "Tomato"},
            )

        payload = response.get_json()
        self.assertEqual(response.status_code, 200)
        self.assertFalse(payload["refresh_available"])
        self.assertIsNone(payload["last_updated_at"])
        self.assertTrue(payload["latest"])


if __name__ == "__main__":
    unittest.main()
