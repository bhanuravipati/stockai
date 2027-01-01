import Link from "next/link";
import { LineChart } from "lucide-react";

export const Brand = () => (
  <Link href="/" className="flex shrink-0 items-center gap-2 font-semibold tracking-tight" aria-label="Nebulion, first page">
    <span className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
      <LineChart className="size-4.5" />
    </span>
    <span className="hidden sm:inline">Nebulion</span>
  </Link>
);
