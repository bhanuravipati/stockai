import type { Metadata } from "next";
import { TrackRecordView } from "@/components/picks/track-record";

export const metadata: Metadata = { title: "Track record" };

export default function TrackRecordPage() {
  return <TrackRecordView />;
}
