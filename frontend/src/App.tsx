import MarketIntelligence from "./pages/MarketIntelligence";
import DataHub from "./pages/DataHub";
import Forecast from "./pages/Forecast";
import DigitalTwin from "./pages/DigitalTwin";
import CropTransport from "./pages/CropTransport";
import FarmerAdvisor from "./pages/FarmerAdvisor";
import TruckPool from "./pages/TruckPool";
import AIFarmerAssistant from "./pages/AIFarmerAssistant";
import FarmerLogin from "./pages/FarmerLogin";
import {
  BrowserRouter,
  Routes,
  Route,
} from "react-router-dom";

import Navbar from "./components/layout/Navbar";
import GlassCard from "./components/common/GlassCard";
import Dashboard from "./pages/Dashboard";
import { useLanguage } from "./i18n/useLanguage";
import type { TranslationKey } from "./i18n/translations";

function ComingSoon({ title }: { title: TranslationKey }) {
  const { t } = useLanguage();

  return (
    <GlassCard>
      <h1 className="text-3xl font-bold">{t(title)}</h1>
      <p className="text-[#A7B99B] mt-4">
        {t("This module is currently under development.")}
      </p>
    </GlassCard>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <div className="max-w-[1600px] mx-auto p-4 md:p-6">

        <Navbar />

        <Routes>
          <Route path="/" element={<Dashboard />} />

          <Route
            path="/forecast"
            element={<Forecast />}
          />

          <Route
            path="/markets"
            element={<MarketIntelligence />}
          />

          <Route
            path="/simulation"
            element={<DigitalTwin />}
          />

          <Route
            path="/advisor"
            element={<FarmerAdvisor />}
          />

          <Route
            path="/data"
            element={<DataHub />}
          />

          <Route
            path="/redistribution"
            element={<CropTransport />}
          />

          <Route
            path="/truck-pool"
            element={<TruckPool />}
          />

          <Route
            path="/performance"
            element={<AIFarmerAssistant />}
          />

          <Route
            path="/login"
            element={<FarmerLogin />}
          />

          <Route
            path="*"
            element={<ComingSoon title="Page Not Found" />}
          />
        </Routes>

      </div>
    </BrowserRouter>
  );
}
