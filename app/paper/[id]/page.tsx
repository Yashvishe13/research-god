import { notFound } from "next/navigation";
import { getPaperById } from "@/lib/paper";
import PaperViewer from "@/components/paper/PaperViewer";

export default async function PaperPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const paper = await getPaperById(id);

  if (!paper) notFound();

  return <PaperViewer key={paper.id} paper={paper} />;
}
