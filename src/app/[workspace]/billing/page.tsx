import { Receipt } from "lucide-react";
import { ComingSoon } from "@/components/shell/ComingSoon";

export const metadata = { title: "Billing" };

export default function Page() {
  return (
    <ComingSoon title="Billing" icon={Receipt}>
      Invoices, payments, and your current balance will appear here, with a link to pay any open invoice.
    </ComingSoon>
  );
}
