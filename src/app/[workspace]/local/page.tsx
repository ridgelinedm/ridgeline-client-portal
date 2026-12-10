import { MapPin } from "lucide-react";
import { ComingSoon } from "@/components/shell/ComingSoon";

export const metadata = { title: "Local" };

export default function Page() {
  return (
    <ComingSoon title="Local" icon={MapPin}>
      Local search grids, rank tracking, Business Profile audits, reviews, and citations will appear here.
    </ComingSoon>
  );
}
