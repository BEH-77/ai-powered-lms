import { ResourceDetail } from "@/components/shared/resource-detail";

export default function Page({ params }: { params: Promise<{ courseId: string; resourceId: string }> }) {
  return <ResourceDetail params={params} role="INSTRUCTOR" />;
}
