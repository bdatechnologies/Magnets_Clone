import DashboardShell from "@/components/dashboard/dashboard-shell";
import { SupportWidget } from "./support-widget";

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const supportWidgetEnabled = process.env.NEXT_PUBLIC_SUPPORT_WIDGET_ENABLED === "true";
  const supportBaseUrl = process.env.NEXT_PUBLIC_SUPPORT_BASE_URL?.replace(/\/+$/, "");
  const supportInboxId = process.env.NEXT_PUBLIC_SUPPORT_INBOX_ID;
  // The root layout already loads the HelpAssist widget.js. When this old support loader
  // points at the same server it would load widget.js a second time, without the widget key
  // (QA I-15), so it is only used for a different support server.
  const helpAssistUrl = process.env.NEXT_PUBLIC_INSTAFLOW_URL?.trim().replace(/\/+$/, "");
  const loadedByRootLayout = Boolean(
    helpAssistUrl && supportBaseUrl && supportBaseUrl === helpAssistUrl
  );

  return (
    <>
      <DashboardShell>{children}</DashboardShell>
      {supportWidgetEnabled && supportBaseUrl && supportInboxId && !loadedByRootLayout && (
        <SupportWidget baseURL={supportBaseUrl} inboxID={supportInboxId} />
      )}
    </>
  );
}
