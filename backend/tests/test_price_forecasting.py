import unittest

from app import app
from services.price_forecasting import (
    predict_prices,
)


class PriceForecastingIntegrationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        app.config["TESTING"] = True
        cls.client = app.test_client()

    def test_predictions_use_real_history_for_all_supported_crops(self):
        combinations = (
            ("Tomato", "Belgaum APMC"),
            ("Potato", "Bengaluru APMC"),
            ("Onion", "Belgaum APMC"),
        )

        for crop, market in combinations:
            with self.subTest(crop=crop, market=market):
                response = self.client.post(
                    "/api/forecast/ml",
                    json={
                        "commodity": crop,
                        "market": market,
                        "horizon": 3,
                    },
                )
                payload = response.get_json()

                self.assertEqual(response.status_code, 200)
                self.assertTrue(payload["success"])
                self.assertEqual(payload["commodity"], crop)
                self.assertEqual(payload["market"], market)
                self.assertEqual(len(payload["predictions"]), 3)
                self.assertTrue(
                    all(item["predicted_price"] > 0 for item in payload["predictions"])
                )
                self.assertEqual(
                    payload["source"],
                    "SQLite mandi_prices historical records",
                )

    def test_unavailable_combination_returns_empty_data_error(self):
        response = self.client.post(
            "/api/forecast/ml",
            json={
                "commodity": "Tomato",
                "market": "Unavailable Market",
                "horizon": 1,
            },
        )

        self.assertEqual(response.status_code, 404)
        self.assertFalse(response.get_json()["success"])

    def test_missing_model_does_not_claim_success(self):
        import services.price_forecasting as forecasting

        original_path = forecasting.MODEL_PATH
        original_loader = forecasting.load_model_artifact
        try:
            forecasting.load_model_artifact.cache_clear()
            forecasting.MODEL_PATH = original_path.with_name(
                "missing_test_model.joblib"
            )
            with self.assertRaises(forecasting.ModelUnavailableError):
                forecasting.load_model_artifact()
        finally:
            forecasting.MODEL_PATH = original_path
            original_loader.cache_clear()


if __name__ == "__main__":
    unittest.main()
