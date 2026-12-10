import { FilePen } from "lucide-react";
import { ComingSoon } from "@/components/shell/ComingSoon";

export const metadata = { title: "Proposals & Agreements" };

export default function Page() {
  return (
    <ComingSoon title="Proposals & Agreements" icon={FilePen}>
      Proposals, agreements, and statements of work will appear here for you to review and accept.
    </ComingSoon>
  );
}
