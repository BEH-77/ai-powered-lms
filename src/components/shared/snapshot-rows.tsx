import { displayTimestamp, points } from "@/lib/lms";
import type { Snapshot } from "@/server/repositories/analytics";
import { InfoRow } from "./lms";
import { Inline, Text, TextLink } from "./layout";
import { Pill } from "./ui";

export function SnapshotRows({ rows, href }: { rows: Snapshot[]; href?: (key: number) => string }) {
  if (!rows.length) return <Text tone="muted">No items in this group yet.</Text>;
  return rows.map((item) => <InfoRow key={item.id}
    title={href ? <TextLink href={href(item.id)}>{item.label}</TextLink> : item.label}
    detail={item.generated_at ? `Generated ${displayTimestamp(item.generated_at)}` : "Snapshot pending"}>
    {item.generated_at !== null && <Inline>
      <Pill>{item.average_score === null ? "Average pending" : `${points(item.average_score)}% average`}</Pill>
      <Pill tone={item.success_rate !== null && Number(item.success_rate) < 60 ? "amber" : "neutral"}>{item.success_rate === null ? "Success pending" : `${points(item.success_rate)}% success`}</Pill>
      <Pill>{item.number_of_attempts} attempts</Pill>
    </Inline>}
  </InfoRow>);
}
