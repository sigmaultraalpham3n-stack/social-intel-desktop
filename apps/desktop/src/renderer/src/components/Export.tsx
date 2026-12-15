import type { Row } from "@sid/validation";
import { Icon } from "./Icons";
import { downloadCsv, toCsv, type CsvColumn } from "../lib/csv";
import { PLATFORM_LABEL, TYPE_LABEL, STAGE_LABEL } from "../lib/format";
import { play } from "../lib/sound";
import { Paused } from "../lib/downtime";

const v = (k: string) => (r: Row) => r[k];
const label = (map: Record<string, string>, k: string) => (r: Row) => (r[k] == null ? null : map[String(r[k])] ?? r[k]);

export const ITEM_COLUMNS: CsvColumn<Row>[] = [
  { label: "Title", value: v("title") },
  { label: "Platform", value: label(PLATFORM_LABEL, "platform_id") },
  { label: "Type", value: label(TYPE_LABEL, "content_type") },
  { label: "Creator", value: v("creator_name") },
  { label: "Genre", value: v("genre_name") },
  { label: "Trend score", value: v("score") },
  { label: "Stage", value: label(STAGE_LABEL, "stage") },
  { label: "Confidence", value: v("confidence") },
  { label: "Views", value: v("views") },
  { label: "Likes", value: v("likes") },
  { label: "Comments", value: v("comments") },
  { label: "Live viewers", value: v("live_viewers") },
  { label: "Growth per hour", value: v("velocity") },
  { label: "Engagement rate", value: v("engagement_rate") },
  { label: "Published", value: v("published_at") },
  { label: "First seen", value: v("first_seen_at") },
  { label: "Link", value: v("url") },
];

export const TOPIC_COLUMNS: CsvColumn<Row>[] = [
  { label: "Topic", value: v("label") },
  { label: "Platform", value: label(PLATFORM_LABEL, "platform_id") },
  { label: "Trend score", value: v("score") },
  { label: "Stage", value: label(STAGE_LABEL, "stage") },
  { label: "Creators using it", value: v("source_count") },
  { label: "Items", value: (r) => (r["components"] as Record<string, unknown> | null)?.["items"] ?? null },
  { label: "Confidence", value: v("confidence") },
];

/** Every column the creators view returns, as-is: the set differs by platform, so nothing is guessed. */
export function rowColumns(rows: Row[]): CsvColumn<Row>[] {
  const keys = [...new Set(rows.flatMap((r) => Object.keys(r)))].filter((k) => !/_id$|^id$|thumbnail|avatar|components/.test(k) || k === "platform_id");
  return keys.map((k) => ({ label: k.replace(/_/g, " "), value: k === "platform_id" ? label(PLATFORM_LABEL, k) : v(k) }));
}

/** "Export CSV" button: saves exactly the rows on screen as a spreadsheet file. */
export function ExportButton({ name, rows, columns }: { name: string; rows: Row[]; columns: CsvColumn<Row>[] }) {
  return (
    <Paused feature="export" label="Export" inline>
    <button className="btn" data-sound="off" disabled={rows.length === 0} title="Save this list as a spreadsheet file (opens in Excel or Google Sheets)"
      onClick={() => { downloadCsv(name, toCsv(rows, columns)); play("success"); }}>
      <Icon name="download" size={14} />Export CSV
    </button>
    </Paused>
  );
}
