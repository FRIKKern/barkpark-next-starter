import {
  renderPortableDocument,
  type Block,
  type CoreBlockRenderer,
} from "@portable-doc/react";
import { embedBlocks } from "@portable-doc/react/embed";
import { fieldBlocks } from "@portable-doc/react/field-blocks";

import { displayValue } from "@/lib/sheets";

export const paperExtensions = { ...fieldBlocks, ...embedBlocks() };

// Expose data tables to assistive technology in the reader.
function dataTable(html: string) {
  return html.replace('<table role="presentation"', "<table");
}

// PortableDoc expects display strings in snapshots. Reuse the tab grid's
// formatting for booleans and numbers, and let PortableDoc render every cell.
function sheet({ snapshot, caption }: Block) {
  if (!snapshot || typeof snapshot !== "object") return "";
  const displayRow = (row: unknown) =>
    Array.isArray(row) ? row.map(displayValue) : [];
  const head = displayRow("head" in snapshot && snapshot.head);
  const rows = "rows" in snapshot && Array.isArray(snapshot.rows)
    ? snapshot.rows.map(displayRow)
    : [];
  const child = head.length || rows.some((row) => row.length)
    ? { type: "sheet", snapshot: { ...snapshot, head, rows } }
    : { type: "paragraph", text: "This sheet is empty." };
  const block = caption ? { type: "figure", child, caption } : child;
  return dataTable(renderPortableDocument([block]));
}

// Page-specific fallbacks. All author text and URLs go through PortableDoc.
export const readerOverrides = {
  table: (_, __, renderDefault) => dataTable(renderDefault()),
  sheet,
  // The starter has no player to hydrate the empty cast container.
  asciicast: ({ src, caption }) =>
    renderPortableDocument([
      { type: "action", href: src, label: `▶ ${caption || "terminal recording"}` },
    ]),
  callout: (block, _, renderDefault) =>
    block.tone === "warn"
      ? renderPortableDocument([{ ...block, tone: "warning" }])
      : renderDefault(),
  byline: (block, _, renderDefault) =>
    !block.items && !block.text && Array.isArray(block.content)
      ? renderPortableDocument([{ type: "paragraph", content: block.content }])
      : renderDefault(),
  action: (block, _, renderDefault) =>
    block.label ? renderDefault() : renderPortableDocument([{ ...block, label: "Open" }]),
} satisfies Record<string, CoreBlockRenderer>;

// The starter stored combined marks as ["code", "strong"]. PortableDoc only
// emits code on bare text, so put it innermost. These carriers are at most
// three arrays deep (table rows → cells → inline nodes).
function codeInnermost(value: unknown, depth = 0): unknown {
  if (Array.isArray(value) && depth < 3) {
    return value.map((item) => codeInnermost(item, depth + 1));
  }
  if (value && typeof value === "object" && "marks" in value) {
    const { marks } = value;
    if (
      Array.isArray(marks) &&
      marks.length === 2 &&
      marks[0] === "code" &&
      marks[1] === "strong"
    ) {
      return { ...value, marks: ["strong", "code"] };
    }
  }
  return value;
}

export function readerBlock(block: Block): Block {
  const result = { ...block };
  for (const key of ["content", "items", "head", "rows"]) {
    if (Array.isArray(block[key])) result[key] = codeInnermost(block[key]);
  }
  return result;
}
