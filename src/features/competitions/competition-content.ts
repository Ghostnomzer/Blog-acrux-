import { parseContentBlocks, type ContentBlock } from "../../lib/content/content-blocks.ts";
import type { Database } from "@/types/database";

type Competition = Database["public"]["Tables"]["competitions"]["Row"];

export function splitCompetitionReport(report: string | null) {
  const match = report?.match(/^(Datas do evento: (\d{4}-\d{2}-\d{2})(?: a (\d{4}-\d{2}-\d{2}))?)\s*(?:\r?\n|$)/);
  return {
    header: match?.[1] ?? "",
    start: match?.[2],
    end: match?.[3],
    text: match && report ? report.slice(match[0].length) : report ?? "",
  };
}

export function getCompetitionContent(competition: Pick<Competition, "content_blocks" | "report">): ContentBlock[] {
  if (Array.isArray(competition.content_blocks)) {
    return parseContentBlocks(competition.content_blocks).filter((block) =>
      block.type === "text" || block.path.startsWith("private/competitions/"));
  }
  const { text } = splitCompetitionReport(competition.report);
  return text ? [{ type: "text", text }] : [];
}
