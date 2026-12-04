import { LoadingSpinner } from "@/components/ui/Loading";

export default function Loading() {
  return (
    <div className="container" style={{ padding: "var(--space-8) var(--space-5)" }}>
      <LoadingSpinner label="Loading…" />
    </div>
  );
}
