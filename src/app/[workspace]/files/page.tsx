import { FolderOpen } from "lucide-react";
import { ComingSoon } from "@/components/shell/ComingSoon";

export const metadata = { title: "Files" };

export default function Page() {
  return (
    <ComingSoon title="Files" icon={FolderOpen}>
      Reports, brand assets, and shared Google Docs, Sheets, and Slides for your account will appear here, ready to open or download.
    </ComingSoon>
  );
}
