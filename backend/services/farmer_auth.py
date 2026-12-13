import hashlib
import hmac
import os
import re
import sqlite3
import time
from contextlib import contextmanager
from pathlib import Path

import requests
from flask import current_app

from services.price_history import DB_PATH

MSG91_OTP_URL = "https://control.msg91.com/api/v5/otp"
OTP_TTL_SECONDS = 5 * 60
RESEND_COOLDOWN_SECONDS = 60
RATE_WINDOW_SECONDS = 60 * 60
MAX_PHONE_SENDS_PER_WINDOW = 5
MAX_IP_SENDS_PER_WINDOW = 20
MAX_VERIFY_ATTEMPTS = 5


class FarmerAuthError(Exception):
    def __init__(self, code, status_code, retry_after=None):
        super().__init__(code)
        self.code = code
        self.status_code = status_code
        self.retry_after = retry_after


class MSG91Error(Exception):
    pass


def current_epoch():
    return int(time.time())


def normalize_mobile(value):
    if not isinstance(value, str) or re.fullmatch(r"\d{10}", value) is None:
        raise FarmerAuthError("invalid_mobile", 400)
    return value


def validate_farmer_name(value):
    if not isinstance(value, str):
        raise FarmerAuthError("invalid_name", 400)
    name = value.strip()
    if not name or len(name) > 80 or any(ord(char) < 32 for char in name):
        raise FarmerAuthError("invalid_name", 400)
    return name


def validate_otp(value):
    if not isinstance(value, str) or re.fullmatch(r"\d{6}", value) is None:
        raise FarmerAuthError("invalid_otp_format", 400)
    return value


def has_session_secret():
    secret = current_app.config.get("SECRET_KEY")
    return isinstance(secret, (str, bytes)) and len(secret) >= 32


def has_msg91_configuration():
    return bool(
        os.getenv("MSG91_AUTH_KEY", "").strip()
        and os.getenv("MSG91_OTP_TEMPLATE_ID", "").strip()
    )


def _secret_bytes():
    secret = current_app.config.get("SECRET_KEY")
    if not isinstance(secret, (str, bytes)) or len(secret) < 32:
        raise FarmerAuthError("auth_not_configured", 503)
    return secret if isinstance(secret, bytes) else secret.encode("utf-8")


def mobile_digest(mobile):
    return hmac.new(
        _secret_bytes(),
        b"farmer-mobile:" + mobile.encode("ascii"),
        hashlib.sha256,
    ).hexdigest()


def client_digest(value):
    return hmac.new(
        _secret_bytes(),
        b"farmer-client:" + value.encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()


def _database_path():
    configured_path = os.getenv("FARMER_AUTH_DB_PATH")
    return Path(configured_path) if configured_path else DB_PATH


def _connect():
    path = _database_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    connection = sqlite3.connect(path, timeout=10)
    connection.row_factory = sqlite3.Row
    return connection


@contextmanager
def _database_connection():
    connection = _connect()
    try:
        with connection:
            yield connection
    finally:
        connection.close()


def initialize_auth_schema():
    with _database_connection() as connection:
        connection.execute("""
            CREATE TABLE IF NOT EXISTS farmer_profiles (
                mobile_hash TEXT PRIMARY KEY,
                created_at INTEGER NOT NULL,
                last_login_at INTEGER NOT NULL
            )
        """)
        connection.execute("""
            CREATE TABLE IF NOT EXISTS farmer_otp_challenges (
                mobile_hash TEXT PRIMARY KEY,
                created_at INTEGER NOT NULL,
                expires_at INTEGER NOT NULL,
                attempts INTEGER NOT NULL DEFAULT 0,
                send_window_started_at INTEGER NOT NULL,
                send_count INTEGER NOT NULL DEFAULT 0,
                last_sent_at INTEGER NOT NULL,
                active INTEGER NOT NULL DEFAULT 0
            )
        """)
        connection.execute("""
            CREATE TABLE IF NOT EXISTS farmer_otp_ip_limits (
                client_hash TEXT PRIMARY KEY,
                window_started_at INTEGER NOT NULL,
                send_count INTEGER NOT NULL DEFAULT 0
            )
        """)
        connection.execute("""
            CREATE INDEX IF NOT EXISTS idx_farmer_otp_expiry
            ON farmer_otp_challenges (expires_at)
        """)


def _reserve_send(mobile_hash, client_hash, now, resend):
    initialize_auth_schema()
    connection = _connect()
    try:
        connection.execute("BEGIN IMMEDIATE")
        challenge = connection.execute(
            """
            SELECT expires_at, send_window_started_at, send_count,
                   last_sent_at, attempts, active
            FROM farmer_otp_challenges
            WHERE mobile_hash = ?
            """,
            (mobile_hash,),
        ).fetchone()

        if resend and (
            challenge is None
            or not challenge["active"]
            or challenge["expires_at"] <= now
        ):
            connection.rollback()
            return "otp_expired", None

        if challenge and now - challenge["last_sent_at"] < RESEND_COOLDOWN_SECONDS:
            remaining = RESEND_COOLDOWN_SECONDS - (now - challenge["last_sent_at"])
            connection.rollback()
            return "resend_wait", remaining

        if (
            challenge
            and now - challenge["send_window_started_at"] < RATE_WINDOW_SECONDS
            and challenge["send_count"] >= MAX_PHONE_SENDS_PER_WINDOW
        ):
            connection.rollback()
            return "rate_limited", None

        client_limit = connection.execute(
            """
            SELECT window_started_at, send_count
            FROM farmer_otp_ip_limits
            WHERE client_hash = ?
            """,
            (client_hash,),
        ).fetchone()
        if (
            client_limit
            and now - client_limit["window_started_at"] < RATE_WINDOW_SECONDS
            and client_limit["send_count"] >= MAX_IP_SENDS_PER_WINDOW
        ):
            connection.rollback()
            return "rate_limited", None

        if challenge and now - challenge["send_window_started_at"] < RATE_WINDOW_SECONDS:
            window_started_at = challenge["send_window_started_at"]
            send_count = challenge["send_count"] + 1
        else:
            window_started_at = now
            send_count = 1

        attempts = challenge["attempts"] if resend and challenge else 0
        connection.execute(
            """
            INSERT INTO farmer_otp_challenges (
                mobile_hash, created_at, expires_at, attempts,
                send_window_started_at, send_count, last_sent_at, active
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, 0)
            ON CONFLICT(mobile_hash) DO UPDATE SET
                created_at = excluded.created_at,
                expires_at = excluded.expires_at,
                attempts = excluded.attempts,
                send_window_started_at = excluded.send_window_started_at,
                send_count = excluded.send_count,
                last_sent_at = excluded.last_sent_at,
                active = 0
            """,
            (
                mobile_hash,
                now,
                now + OTP_TTL_SECONDS,
                attempts,
                window_started_at,
                send_count,
                now,
            ),
        )

        if (
            client_limit
            and now - client_limit["window_started_at"] < RATE_WINDOW_SECONDS
        ):
            ip_window_started_at = client_limit["window_started_at"]
            ip_send_count = client_limit["send_count"] + 1
        else:
            ip_window_started_at = now
            ip_send_count = 1
        connection.execute(
            """
            INSERT INTO farmer_otp_ip_limits (
                client_hash, window_started_at, send_count
            )
            VALUES (?, ?, ?)
            ON CONFLICT(client_hash) DO UPDATE SET
                window_started_at = excluded.window_started_at,
                send_count = excluded.send_count
            """,
            (client_hash, ip_window_started_at, ip_send_count),
        )
        connection.execute(
            "DELETE FROM farmer_otp_challenges WHERE expires_at < ?",
            (now - RATE_WINDOW_SECONDS,),
        )
        connection.execute(
            "DELETE FROM farmer_otp_ip_limits WHERE window_started_at < ?",
            (now - RATE_WINDOW_SECONDS * 24,),
        )
        connection.commit()
        return "ok", None
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()


def reserve_otp_request(mobile_hash, client_hash, now=None):
    return _reserve_send(
        mobile_hash,
        client_hash,
        current_epoch() if now is None else now,
        resend=False,
    )


def reserve_otp_resend(mobile_hash, client_hash, now=None):
    return _reserve_send(
        mobile_hash,
        client_hash,
        current_epoch() if now is None else now,
        resend=True,
    )


def mark_otp_delivery(mobile_hash, delivered):
    with _database_connection() as connection:
        connection.execute(
            """
            UPDATE farmer_otp_challenges
            SET active = ?
            WHERE mobile_hash = ?
            """,
            (1 if delivered else 0, mobile_hash),
        )
        if not delivered:
            connection.execute(
                """
                UPDATE farmer_otp_challenges
                SET expires_at = 0
                WHERE mobile_hash = ?
                """,
                (mobile_hash,),
            )


def consume_verification_attempt(mobile_hash, now=None):
    timestamp = current_epoch() if now is None else now
    initialize_auth_schema()
    connection = _connect()
    try:
        connection.execute("BEGIN IMMEDIATE")
        challenge = connection.execute(
            """
            SELECT expires_at, attempts, active
            FROM farmer_otp_challenges
            WHERE mobile_hash = ?
            """,
            (mobile_hash,),
        ).fetchone()
        if challenge is None:
            connection.rollback()
            return "otp_expired", None
        if challenge["attempts"] >= MAX_VERIFY_ATTEMPTS:
            connection.execute(
                "UPDATE farmer_otp_challenges SET active = 0 WHERE mobile_hash = ?",
                (mobile_hash,),
            )
            connection.commit()
            return "otp_attempts_exceeded", None
        if not challenge["active"]:
            connection.rollback()
            return "otp_expired", None
        if challenge["expires_at"] <= timestamp:
            connection.execute(
                "UPDATE farmer_otp_challenges SET active = 0 WHERE mobile_hash = ?",
                (mobile_hash,),
            )
            connection.commit()
            return "otp_expired", None
        attempts = challenge["attempts"] + 1
        connection.execute(
            """
            UPDATE farmer_otp_challenges
            SET attempts = ?
            WHERE mobile_hash = ?
            """,
            (attempts, mobile_hash),
        )
        connection.commit()
        return "ok", attempts
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()


def invalidate_challenge(mobile_hash):
    with _database_connection() as connection:
        connection.execute(
            """
            UPDATE farmer_otp_challenges
            SET active = 0
            WHERE mobile_hash = ?
            """,
            (mobile_hash,),
        )


def complete_farmer_login(mobile_hash, now=None):
    timestamp = current_epoch() if now is None else now
    with _database_connection() as connection:
        connection.execute(
            """
            INSERT INTO farmer_profiles (
                mobile_hash, created_at, last_login_at
            )
            VALUES (?, ?, ?)
            ON CONFLICT(mobile_hash) DO UPDATE SET
                last_login_at = excluded.last_login_at
            """,
            (mobile_hash, timestamp, timestamp),
        )
        connection.execute(
            """
            UPDATE farmer_otp_challenges
            SET active = 0
            WHERE mobile_hash = ?
            """,
            (mobile_hash,),
        )


def get_farmer_profile(mobile_hash):
    initialize_auth_schema()
    with _database_connection() as connection:
        return connection.execute(
            """
            SELECT mobile_hash
            FROM farmer_profiles
            WHERE mobile_hash = ?
            """,
            (mobile_hash,),
        ).fetchone()


def _msg91_request(method, path, mobile, extra_params=None):
    auth_key = os.getenv("MSG91_AUTH_KEY", "").strip()
    template_id = os.getenv("MSG91_OTP_TEMPLATE_ID", "").strip()
    if not auth_key or not template_id:
        raise MSG91Error("MSG91 OTP credentials are not configured.")

    params = {"mobile": f"91{mobile}"}
    if path == "":
        params.update({
            "template_id": template_id,
            "otp_length": 6,
            "otp_expiry": 5,
        })
    if extra_params:
        params.update(extra_params)

    try:
        response = requests.request(
            method,
            f"{MSG91_OTP_URL}{path}",
            params=params,
            headers={
                "authkey": auth_key,
                "Accept": "application/json",
                "Content-Type": "application/json",
            },
            timeout=(5, 15),
        )
    except requests.RequestException as error:
        raise MSG91Error("MSG91 could not be reached.") from error
    try:
        payload = response.json()
    except ValueError as error:
        raise MSG91Error("MSG91 returned an invalid response.") from error

    if not isinstance(payload, dict):
        raise MSG91Error("MSG91 returned an invalid response.")
    response_type = str(payload.get("type", "")).lower()
    if response.ok and response_type == "success":
        return payload
    if method == "GET" and (
        response.status_code in (400, 422)
        or (response.ok and response_type in ("error", "failure"))
    ):
        return payload
    raise MSG91Error("MSG91 rejected the OTP request.")


def send_msg91_otp(mobile):
    _msg91_request("POST", "", mobile)


def resend_msg91_otp(mobile):
    _msg91_request(
        "POST",
        "/retry",
        mobile,
        {"retrytype": "text"},
    )


def verify_msg91_otp(mobile, otp):
    payload = _msg91_request(
        "GET",
        "/verify",
        mobile,
        {"otp": otp},
    )
    return str(payload.get("type", "")).lower() == "success"
