import type { LucideIcon } from "lucide-react";
import GlassCard from "./GlassCard";

interface StatCardProps {
  title: string;
  value: string;
  subtitle: string;
  icon: LucideIcon;
  color?: string;
}

export default function StatCard({
  title,
  value,
  subtitle,
  icon: Icon,
  color = "#A3E635",
}: StatCardProps) {
  return (
    <GlassCard>
      <div className="flex justify-between items-center">
        <p className="text-sm text-[#A7B99B]">
          {title}
        </p>
        <Icon size={22} color={color} />
      </div>

      <h2
        className="text-3xl font-bold mt-4"
        style={{ color }}
      >
        {value}
      </h2>

      <p className="text-xs text-[#A7B99B] mt-2">
        {subtitle}
      </p>
    </GlassCard>
  );
}