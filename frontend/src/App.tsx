import MarketIntelligence from "./pages/MarketIntelligence";
import DataHub from "./pages/DataHub";
import Forecast from "./pages/Forecast";
import {
  BrowserRouter,
  Routes,
  Route,
} from "react-router-dom";

import Navbar from "./components/layout/Navbar";
import GlassCard from "./components/common/GlassCard";
import Dashboard from "./pages/Dashboard";

function ComingSoon({ title }: { title: string }) {
  return (
    <GlassCard>
      <h1 className="text-3xl font-bold">{title}</h1>
      <p className="text-[#A7B99B] mt-4">
        This module is currently under development.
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
            element={<ComingSoon title="Mandi Digital Twin" />}
          />

          <Route
            path="/advisor"
            element={<ComingSoon title="Farmer Decision Assistant" />}
          />

          <Route
            path="/data"
            element={<DataHub />}
          />

          <Route
            path="/redistribution"
            element={<ComingSoon title="Redistribution Planner" />}
          />

          <Route
            path="/performance"
            element={<ComingSoon title="AI Model Performance" />}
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
