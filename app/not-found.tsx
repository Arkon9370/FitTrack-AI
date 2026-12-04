import { LinkButton } from "@/components/ui/Button";
import { StatusPage } from "@/components/ui/StatusPage";

export default function NotFound() {
  return (
    <StatusPage title="Page not found" actions={<LinkButton href="/dashboard">Go to your dashboard</LinkButton>}>
      <p>That page doesn&apos;t exist, or it belongs to another account.</p>
    </StatusPage>
  );
}
