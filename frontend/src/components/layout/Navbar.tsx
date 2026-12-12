
import { useState } from "react";
import { NavLink } from "react-router-dom";
import { Sprout, Menu, X } from "lucide-react";

const links = [
  { name: "Home", path: "/" },
  { name: "Future Prices", path: "/forecast" },
  { name: "Market Prices", path: "/markets" },
  { name: "Market Simulator", path: "/simulation" },
  { name: "Advisor", path: "/advisor" },
  { name: "Crop Data", path: "/data" },
  { name: "Crop Transport", path: "/redistribution" },
  { name: "Truck Pool", path: "/truck-pool" },
  { name: "Prediction Accuracy", path: "/performance" },
];

export default function Navbar() {
  const [open, setOpen] = useState(false);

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

        <nav className="hidden xl:flex items-center gap-1 flex-wrap">
          {links.map((link) => (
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
              {link.name}
            </NavLink>
          ))}
        </nav>

        <button
          className="xl:hidden"
          aria-label="Toggle navigation"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          {open ? <X /> : <Menu />}
        </button>
      </div>

      {open && (
        <nav className="xl:hidden flex flex-col gap-2 mt-4">
          {links.map((link) => (
            <NavLink
              key={link.path}
              to={link.path}
              onClick={() => setOpen(false)}
              className="secondary-button"
            >
              {link.name}
            </NavLink>
          ))}
        </nav>
      )}
    </header>
  );
}
