"use client"; // Error boundaries must be Client Components

import { useEffect } from "react";
import { Button, LinkButton } from "@/components/ui/Button";
import { StatusPage } from "@/components/ui/StatusPage";

export default function ErrorPage({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <StatusPage
      title="Something went wrong"
      actions={
        <>
          <Button onClick={() => retry()}>Try again</Button>
          <LinkButton href="/" variant="ghost">
            Home
          </LinkButton>
        </>
      }
    >
      <p>We couldn&apos;t load this page. Your data is safe — please try again in a moment.</p>
      {error.digest ? <p className="mono" style={{ fontSize: "0.8rem", marginTop: 8 }}>Reference: {error.digest}</p> : null}
    </StatusPage>
  );
}
