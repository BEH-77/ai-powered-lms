import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ChatMessage, Panel, Stack, Text } from "@/components/shared/layout";
import { Card, EmptyState, PageHeader, Pill } from "@/components/shared/ui";
import { requireRole } from "@/lib/authz";
import { dateTime } from "@/lib/dates";
import { assignmentTutorConversations } from "@/server/ai-tutor";

export const metadata: Metadata = { title: "Ask AI conversations · Schola" };

// Ask AI: each student's tutor conversation on one assignment, read-only,
// for an instructor of the course (NFR-08). Students are told about this.
export default async function AssignmentAiConversationsPage({
  params,
}: {
  params: Promise<{ assignmentId: string }>;
}) {
  const { assignmentId } = await params;
  const user = await requireRole("INSTRUCTOR");
  const data = await assignmentTutorConversations(user.id, assignmentId);
  if (!data) notFound();
  const { assignment, conversations } = data;

  return (
    <>
      <PageHeader
        title="Ask AI conversations"
        subtitle={`${assignment.title} · ${assignment.course.code}`}
        back={{ href: `/instructor/assignments/${assignment.id}`, label: "Assignment" }}
        actions={<Pill tone={assignment.aiTutorEnabled ? "green" : "neutral"}>{assignment.aiTutorEnabled ? "Ask AI on" : "Ask AI off"}</Pill>}
      />
      <Card title={`${conversations.length} student${conversations.length === 1 ? "" : "s"}`}>
        {conversations.length === 0 ? (
          <EmptyState title="No conversations yet">
            Students&apos; questions to Ask AI on this assignment appear here.
          </EmptyState>
        ) : (
          <Stack>
            <Text tone="muted">Read-only. The tutor explains and hints; it is told never to give answers.</Text>
            {conversations.map(({ student, messages }) => (
              <Panel key={student.id} title={student.name ?? student.email}>
                <Stack gap="sm">
                  {messages.map((m) => (
                    <ChatMessage
                      key={m.id}
                      author={m.role === "STUDENT" ? (student.name ?? "Student") : "Ask AI"}
                      tone={m.role === "STUDENT" ? "person" : "schola"}
                      meta={`${m.questionNumber ? `Question ${m.questionNumber} · ` : ""}${dateTime(m.createdAt)}`}
                    >
                      {m.content}
                    </ChatMessage>
                  ))}
                </Stack>
              </Panel>
            ))}
          </Stack>
        )}
      </Card>
    </>
  );
}
