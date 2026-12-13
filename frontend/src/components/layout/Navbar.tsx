
import { useEffect, useState } from "react";
import { NavLink, useLocation } from "react-router-dom";
import { Sprout, Menu, X, Languages } from "lucide-react";
import { useLanguage } from "../../i18n/useLanguage";
import {
  getFarmerSession,
  logoutFarmer,
} from "../../services/api";

const links = [
  { name: "Home", path: "/" },
  { name: "Future Prices", path: "/forecast" },
  { name: "Market Prices", path: "/markets" },
  { name: "Market Simulator", path: "/simulation" },
  { name: "Advisor", path: "/advisor" },
  { name: "Crop Data", path: "/data" },
  { name: "Find Better Markets", path: "/redistribution" },
  { name: "Truck Pool", path: "/truck-pool" },
  { name: "AI Farmer Assistant", path: "/performance" },
] as const;

export default function Navbar() {
  const [open, setOpen] = useState(false);
  const [farmerName, setFarmerName] = useState<string | null>(null);
  const [sessionError, setSessionError] = useState(false);
  const [logoutPending, setLogoutPending] = useState(false);
  const [logoutError, setLogoutError] = useState(false);
  const location = useLocation();
  const { language, setLanguage, t } = useLanguage();

  useEffect(() => {
    let active = true;
    setSessionError(false);
    getFarmerSession()
      .then((result) => {
        if (active) {
          setFarmerName(
            result.authenticated ? result.farmer?.name || null : null
          );
          setSessionError(false);
        }
      })
      .catch((error: unknown) => {
        console.error("Could not check farmer login status.", error);
        if (active) {
          setFarmerName(null);
          setSessionError(true);
        }
      });

    return () => {
      active = false;
    };
  }, [location.pathname]);

  const displayedLinks = farmerName
    ? links
    : [...links, { name: "Farmer Login", path: "/login" }];

  const handleLogout = async () => {
    setLogoutPending(true);
    setLogoutError(false);
    try {
      await logoutFarmer();
      setFarmerName(null);
      setOpen(false);
    } catch (error) {
      console.error("Could not log out farmer.", error);
      setLogoutError(true);
    } finally {
      setLogoutPending(false);
    }
  };

  return (
    <header className="glass-card p-4! mb-6">
      <div className="flex items-center justify-between gap-4">

        <NavLink to="/" className="flex items-center gap-2">
          <Sprout color="#A3E635" size={30} />

          <h1 className="text-xl font-bold">
           Krishi Vigyan<span className="text-[#A3E635]"> </span>
            <span className="text-[#A3E635]"> </span>
          </h1>
        </NavLink>

        <div className="flex items-center gap-3">
          <nav className="hidden xl:flex items-center gap-1 flex-wrap">
            {displayedLinks.map((link) => (
              <NavLink
                key={link.path}
                to={link.path}
                end={link.path === "/"}
                className={({ isActive }) =>
                  `px-3 py-2 rounded-xl text-sm transition ${
                    isActive
                      ? "bg-[#A3E635] text-[#101C0D] font-semibold"
                      : "text-[#D9F99D] hover:bg-white/10"
                  }`
                }
              >
                {t(link.name)}
              </NavLink>
            ))}
          </nav>

          {farmerName && (
            <div className="hidden xl:flex items-center gap-2">
              <span className="max-w-36 truncate text-sm text-[#D9F99D]">
                {t("Hello, {name}", { name: farmerName })}
              </span>
              <button
                className="secondary-button px-3 py-2 text-sm"
                disabled={logoutPending}
                onClick={handleLogout}
                type="button"
              >
                {logoutPending ? t("Logging out...") : t("Log out")}
              </button>
            </div>
          )}

          <label className="flex items-center gap-2 rounded-xl border border-lime-400/20 bg-[#20331A] px-2.5 py-2 text-[#D9F99D]">
            <Languages size={18} aria-hidden="true" />
            <span className="sr-only">{t("Select language")}</span>
            <select
              aria-label={t("Select language")}
              value={language}
              onChange={(event) => {
                const nextLanguage = event.target.value;
                if (
                  nextLanguage === "en" ||
                  nextLanguage === "kn" ||
                  nextLanguage === "hi"
                ) {
                  setLanguage(nextLanguage);
                }
              }}
              className="bg-transparent text-sm text-white outline-none"
            >
              <option className="bg-[#20331A]" value="en">English</option>
              <option className="bg-[#20331A]" value="kn">ಕನ್ನಡ</option>
              <option className="bg-[#20331A]" value="hi">हिन्दी</option>
            </select>
          </label>

          <button
            className="xl:hidden"
            aria-label={t("Toggle navigation")}
            aria-expanded={open}
            onClick={() => setOpen(!open)}
          >
            {open ? <X /> : <Menu />}
          </button>
        </div>
      </div>

      {open && (
        <nav className="xl:hidden flex flex-col gap-2 mt-4">
          {displayedLinks.map((link) => (
            <NavLink
              key={link.path}
              to={link.path}
              onClick={() => setOpen(false)}
              className="secondary-button"
            >
              {t(link.name)}
            </NavLink>
          ))}
          {farmerName && (
            <div className="flex items-center justify-between gap-3 px-2 py-1">
              <span className="truncate text-sm text-[#D9F99D]">
                {t("Hello, {name}", { name: farmerName })}
              </span>
              <button
                className="secondary-button text-sm"
                disabled={logoutPending}
                onClick={handleLogout}
                type="button"
              >
                {logoutPending ? t("Logging out...") : t("Log out")}
              </button>
            </div>
          )}
        </nav>
      )}
      {((sessionError && location.pathname === "/login") || logoutError) && (
        <p className="mt-3 text-sm text-red-200" role="status">
          {sessionError && location.pathname === "/login"
            ? t("Could not check login status. Please refresh the page.")
            : t("Unable to log out. Please try again.")}
        </p>
      )}
    </header>
  );
}
