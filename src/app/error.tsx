"use client";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";

export default function ErrorPage({ error, reset }: { error: Error; reset: () => void }) {
  return (
    <Card title="Application error">
      <p className="text-sm text-plum mb-4">{error.message}</p>
      <Button variant="primary" onClick={reset}>Retry</Button>
    </Card>
  );
}
