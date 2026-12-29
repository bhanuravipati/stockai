import type { Metadata } from "next";
import { HealthReportPage } from "@/components/portfolio/health-report-page";

type Props = { params: Promise<{ symbol: string }> };

const symbolOf = async (params: Props["params"]) => decodeURIComponent((await params).symbol).toUpperCase();

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: `${await symbolOf(params)} health report` };
}

export default async function Page({ params }: Props) {
  return <HealthReportPage symbol={await symbolOf(params)} />;
}
