import os
import tempfile
import unittest
from unittest.mock import patch

from app import app


class FarmerAuthTests(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.environment = patch.dict(
            os.environ,
            {
                "FARMER_AUTH_DB_PATH": os.path.join(
                    self.temp_dir.name, "auth-test.db"
                ),
                "MSG91_AUTH_KEY": "test-auth-key",
                "MSG91_OTP_TEMPLATE_ID": "test-template-id",
            },
            clear=True,
        )
        self.environment.start()
        app.config.update(
            TESTING=True,
            SECRET_KEY="test-only-session-secret-that-is-long-enough",
        )
        self.client = app.test_client()

    def tearDown(self):
        self.environment.stop()
        self.temp_dir.cleanup()

    def request_otp(self, mobile="9876543210"):
        return self.client.post(
            "/api/auth/otp/request",
            json={"name": "Test Farmer", "mobile": mobile},
        )

    def test_registration_login_session_and_logout(self):
        with patch("app.send_msg91_otp") as send_otp:
            response = self.request_otp()
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json["resend_after_seconds"], 60)
        send_otp.assert_called_once_with("9876543210")

        with patch("app.verify_msg91_otp", return_value=True):
            response = self.client.post(
                "/api/auth/otp/verify",
                json={
                    "name": "Test Farmer",
                    "mobile": "9876543210",
                    "otp": "123456",
                },
            )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json["farmer"]["name"], "Test Farmer")
        self.assertTrue(self.client.get("/api/auth/session").json["authenticated"])

        response = self.client.post("/api/auth/logout")
        self.assertEqual(response.status_code, 200)
        self.assertFalse(self.client.get("/api/auth/session").json["authenticated"])

    def test_invalid_mobile_is_rejected_before_provider_call(self):
        with patch("app.send_msg91_otp") as send_otp:
            response = self.request_otp("12345")
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.json["error"], "invalid_mobile")
        send_otp.assert_not_called()

    def test_missing_msg91_configuration_does_not_claim_sms_was_sent(self):
        os.environ.pop("MSG91_AUTH_KEY")
        os.environ.pop("MSG91_OTP_TEMPLATE_ID")
        with patch("app.send_msg91_otp") as send_otp:
            response = self.request_otp()
        self.assertEqual(response.status_code, 503)
        self.assertEqual(response.json["error"], "sms_not_configured")
        send_otp.assert_not_called()

    def test_resend_obeys_cooldown(self):
        with patch("services.farmer_auth.current_epoch", return_value=1000):
            with patch("app.send_msg91_otp"):
                self.assertEqual(self.request_otp().status_code, 200)

        with patch("services.farmer_auth.current_epoch", return_value=1001):
            response = self.client.post(
                "/api/auth/otp/resend",
                json={"mobile": "9876543210"},
            )
        self.assertEqual(response.status_code, 429)
        self.assertEqual(response.json["error"], "resend_wait")
        self.assertGreater(response.json["retry_after_seconds"], 0)

        with patch("services.farmer_auth.current_epoch", return_value=1060):
            with patch("app.resend_msg91_otp") as resend_otp:
                response = self.client.post(
                    "/api/auth/otp/resend",
                    json={"mobile": "9876543210"},
                )
        self.assertEqual(response.status_code, 200)
        resend_otp.assert_called_once_with("9876543210")

    def test_expired_otp_cannot_be_verified(self):
        with patch("services.farmer_auth.current_epoch", return_value=1000):
            with patch("app.send_msg91_otp"):
                self.assertEqual(self.request_otp().status_code, 200)

        with patch("services.farmer_auth.current_epoch", return_value=1301):
            with patch("app.verify_msg91_otp") as verify_otp:
                response = self.client.post(
                    "/api/auth/otp/verify",
                    json={
                        "name": "Test Farmer",
                        "mobile": "9876543210",
                        "otp": "123456",
                    },
                )
        self.assertEqual(response.status_code, 410)
        self.assertEqual(response.json["error"], "otp_expired")
        verify_otp.assert_not_called()

    def test_verification_attempts_are_limited(self):
        with patch("app.send_msg91_otp"):
            self.assertEqual(self.request_otp().status_code, 200)

        with patch("app.verify_msg91_otp", return_value=False):
            for attempt in range(5):
                response = self.client.post(
                    "/api/auth/otp/verify",
                    json={
                        "name": "Test Farmer",
                        "mobile": "9876543210",
                        "otp": "000000",
                    },
                )
                expected_status = 429 if attempt == 4 else 400
                self.assertEqual(response.status_code, expected_status)

            response = self.client.post(
                "/api/auth/otp/verify",
                json={
                    "name": "Test Farmer",
                    "mobile": "9876543210",
                    "otp": "000000",
                },
            )
        self.assertEqual(response.status_code, 429)
        self.assertEqual(response.json["error"], "otp_attempts_exceeded")


if __name__ == "__main__":
    unittest.main()
