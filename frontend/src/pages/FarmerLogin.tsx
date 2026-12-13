import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, Sprout } from "lucide-react";
import GlassCard from "../components/common/GlassCard";
import { useLanguage } from "../i18n/useLanguage";
import {
  getFarmerAuthErrorCode,
  requestFarmerOtp,
  resendFarmerOtp,
  verifyFarmerOtp,
} from "../services/api";

type LoginStep = "details" | "otp";

const errorTranslations: Record<string, string> = {
  invalid_name: "Please enter your name.",
  invalid_mobile: "Enter a valid 10-digit mobile number.",
  invalid_otp_format: "Enter the 6-digit OTP.",
  otp_expired: "OTP has expired. Request a new one.",
  otp_attempts_exceeded: "Too many incorrect OTP attempts. Request a new OTP.",
  rate_limited: "Too many requests. Please wait before requesting another OTP.",
  resend_wait: "Please wait before requesting another OTP.",
  sms_not_configured: "SMS login is not configured yet. Please contact the administrator.",
  auth_not_configured: "Secure login is not configured yet. Please contact the administrator.",
  sms_delivery_failed: "SMS could not be sent. Please try again later.",
  otp_verification_unavailable: "Unable to verify OTP. Please try again.",
  otp_invalid: "That OTP is incorrect. Please try again.",
  request_failed: "Something went wrong. Please try again.",
};

export default function FarmerLogin() {
  const { t } = useLanguage();
  const navigate = useNavigate();
  const [step, setStep] = useState<LoginStep>("details");
  const [name, setName] = useState("");
  const [mobile, setMobile] = useState("");
  const [otp, setOtp] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [resendSeconds, setResendSeconds] = useState(0);

  useEffect(() => {
    if (step !== "otp" || resendSeconds <= 0) {
      return;
    }

    const timer = window.setTimeout(
      () => setResendSeconds((seconds) => Math.max(0, seconds - 1)),
      1000
    );
    return () => window.clearTimeout(timer);
  }, [resendSeconds, step]);

  const showError = (reason: unknown) => {
    const code = getFarmerAuthErrorCode(reason);
    setError(t(errorTranslations[code] || errorTranslations.request_failed));
  };

  const requestCode = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    setMessage("");
    if (!name.trim()) {
      setError(t("Please enter your name."));
      return;
    }
    if (!/^\d{10}$/.test(mobile)) {
      setError(t("Enter a valid 10-digit mobile number."));
      return;
    }

    setBusy(true);
    try {
      await requestFarmerOtp(name.trim(), mobile);
      setOtp("");
      setStep("otp");
      setResendSeconds(60);
      setMessage(t("OTP sent. Please check your phone."));
    } catch (reason) {
      showError(reason);
    } finally {
      setBusy(false);
    }
  };

  const verifyCode = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    setMessage("");
    if (!/^\d{6}$/.test(otp)) {
      setError(t("Enter the 6-digit OTP."));
      return;
    }

    setBusy(true);
    try {
      await verifyFarmerOtp(mobile, otp, name.trim());
      navigate("/", { replace: true });
    } catch (reason) {
      showError(reason);
    } finally {
      setBusy(false);
    }
  };

  const resendCode = async () => {
    if (busy || resendSeconds > 0) {
      return;
    }
    setError("");
    setMessage("");
    setBusy(true);
    try {
      await resendFarmerOtp(mobile);
      setResendSeconds(60);
      setMessage(t("A new OTP was sent. Please check your phone."));
    } catch (reason) {
      const code = getFarmerAuthErrorCode(reason);
      if (code === "otp_expired") {
        setStep("details");
        setOtp("");
      }
      showError(reason);
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="mx-auto max-w-xl">
      <GlassCard>
        <div className="mb-6 flex items-center gap-3">
          <Sprout aria-hidden="true" color="#A3E635" size={32} />
          <div>
            <h1 className="text-2xl font-bold text-white">
              {t("Farmer Login")}
            </h1>
            <p className="mt-1 text-sm text-[#A7B99B]">
              {t("Sign in or register with your mobile number.")}
            </p>
          </div>
        </div>

        {step === "details" ? (
          <form className="space-y-5" onSubmit={requestCode}>
            <label className="block space-y-2">
              <span className="font-semibold">{t("Farmer Name")}</span>
              <input
                autoComplete="name"
                className="w-full"
                maxLength={80}
                onChange={(event) => setName(event.target.value)}
                placeholder={t("Enter your name")}
                required
                value={name}
              />
            </label>

            <label className="block space-y-2">
              <span className="font-semibold">{t("Mobile Number")}</span>
              <div className="flex items-center gap-2">
                <span className="rounded-xl border border-lime-400/20 bg-[#20331A] px-4 py-3 text-[#D9F99D]">
                  +91
                </span>
                <input
                  autoComplete="tel-national"
                  className="w-full"
                  inputMode="numeric"
                  maxLength={10}
                  onChange={(event) => {
                    setMobile(
                      event.target.value.replace(/\D/g, "").slice(0, 10)
                    );
                  }}
                  pattern="[0-9]{10}"
                  placeholder={t("Enter 10-digit mobile number")}
                  required
                  type="tel"
                  value={mobile}
                />
              </div>
              <span className="block text-sm text-[#A7B99B]">
                {t("Enter 10 digits. Country code +91 is added automatically.")}
              </span>
            </label>

            <button className="primary-button w-full" disabled={busy} type="submit">
              {busy ? t("Sending OTP...") : t("Get OTP")}
            </button>
          </form>
        ) : (
          <form className="space-y-5" onSubmit={verifyCode}>
            <p className="text-[#D9F99D]">
              {t("Enter the 6-digit OTP sent to +91 {mobile}.", { mobile })}
            </p>
            <label className="block space-y-2">
              <span className="font-semibold">{t("One-Time Password (OTP)")}</span>
              <input
                autoComplete="one-time-code"
                autoFocus
                className="w-full text-center text-2xl tracking-[0.5em]"
                inputMode="numeric"
                maxLength={6}
                onChange={(event) => {
                  setOtp(event.target.value.replace(/\D/g, "").slice(0, 6));
                }}
                pattern="[0-9]{6}"
                placeholder="••••••"
                required
                type="text"
                value={otp}
              />
            </label>
            <p className="text-sm text-[#A7B99B]">
              {t("The OTP is valid for 5 minutes.")}
            </p>
            <button className="primary-button w-full" disabled={busy} type="submit">
              {busy ? t("Verifying OTP...") : t("Verify OTP")}
            </button>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <button
                className="text-left text-sm font-semibold text-[#D9F99D] underline decoration-lime-400/50 underline-offset-4 disabled:opacity-50"
                disabled={busy || resendSeconds > 0}
                onClick={resendCode}
                type="button"
              >
                {resendSeconds > 0
                  ? t("Resend OTP in {seconds}s", { seconds: resendSeconds })
                  : t("Resend OTP")}
              </button>
              <button
                className="text-sm text-[#A7B99B] underline underline-offset-4"
                disabled={busy}
                onClick={() => {
                  setError("");
                  setMessage("");
                  setStep("details");
                  setOtp("");
                }}
                type="button"
              >
                {t("Edit details")}
              </button>
            </div>
          </form>
        )}

        {error && (
          <p className="mt-5 rounded-xl border border-red-400/30 bg-red-950/30 p-3 text-sm text-red-200" role="alert">
            {error}
          </p>
        )}
        {message && (
          <p className="mt-5 rounded-xl border border-lime-400/20 bg-lime-950/20 p-3 text-sm text-[#D9F99D]" role="status">
            {message}
          </p>
        )}

        {step === "otp" && (
          <Link
            className="mt-6 inline-flex items-center gap-2 text-sm text-[#A7B99B] hover:text-white"
            onClick={() => {
              setStep("details");
              setOtp("");
            }}
            to="/"
          >
            <ArrowLeft aria-hidden="true" size={16} />
            {t("Back to dashboard")}
          </Link>
        )}
      </GlassCard>
    </main>
  );
}
