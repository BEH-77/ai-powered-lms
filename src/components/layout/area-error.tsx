"use client";

import { Button } from "@/components/ui/button";
import { Stack, Text } from "@/components/shared/layout";
import { Card, PageHeader } from "@/components/shared/ui";

export default function AreaError({ reset }: { error: Error; reset: () => void }) {
  return <>
    <PageHeader title="Page temporarily unavailable" />
    <Card><Stack gap="sm">
      <Text>Schola could not load this page. Try again in a moment.</Text>
      <Button type="button" onClick={reset}>Try again</Button>
    </Stack></Card>
  </>;
}
