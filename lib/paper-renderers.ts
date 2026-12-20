import {
  renderPortableDocument,
  type Block,
  type CoreBlockRenderer,
  type InlineObjectRenderer,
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

// Reference marks replace the text with a label, discarding even innermost
// code. Let PortableDoc resolve and escape that label before wrapping it.
export const readerInlineObjects = {
  "starter-code-reference": (node) => {
    const content = [{ ...node, type: "text" }];
    const html = renderPortableDocument([{ type: "paragraph", content }]);
    return html.replace(/^<p>/, "<code>").replace(/<\/p>$/, "</code>");
  },
} satisfies Record<string, InlineObjectRenderer>;

function renderWithInlines(block: Block) {
  return renderPortableDocument([block], { inlineObjects: readerInlineObjects });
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
      ? renderWithInlines({ ...block, tone: "warning" })
      : renderDefault(),
  byline: (block, _, renderDefault) =>
    !block.items && !block.text && Array.isArray(block.content)
      ? renderWithInlines({ type: "paragraph", content: block.content })
      : renderDefault(),
  action: (block, _, renderDefault) =>
    block.label ? renderDefault() : renderPortableDocument([{ ...block, label: "Open" }]),
} satisfies Record<string, CoreBlockRenderer>;

function markType(mark: unknown) {
  const type = mark && typeof mark === "object" && "type" in mark ? mark.type : mark;
  return typeof type === "string" ? type : "";
}

function replacesText(mark: unknown) {
  const type = markType(mark);
  if (type !== "wikilink") return type === "blockref" || type === "tag" || type === "valueref";
  // A plain wikilink wraps the marked text. Only an alias replaces it.
  if (!mark || typeof mark !== "object") return false;
  const { alias, attrs } = mark as { alias?: string; attrs?: { alias?: string } };
  return Boolean(attrs?.alias ?? alias);
}

// PortableDoc folds marks right to left and only emits code on bare text.
// Keep the original marks (including attributes) and every other mark's order.
function normalizeText(node: Record<string, unknown>, marks: unknown[]) {
  const code = marks.findIndex((mark) => markType(mark) === "code");
  if (code < 0) return node;
  if (marks.some(replacesText)) {
    return {
      ...node,
      type: "starter-code-reference",
      marks: marks.filter((mark) => markType(mark) !== "code"),
    };
  }
  if (code === marks.length - 1) return node;
  return {
    ...node,
    marks: [...marks.slice(0, code), ...marks.slice(code + 1), marks[code]],
  };
}

// Inline text can occur in nested blocks, slots, table cells and link children.
// Bound the walk before the renderer applies its own 100-level block/inline caps.
function normalize(value: unknown, depth: number): unknown {
  if (!value || typeof value !== "object" || depth >= 512) return value;
  if (Array.isArray(value)) return value.map((item) => normalize(item, depth + 1));
  let node = value as Record<string, unknown>;
  if (node.type === "text") {
    // Even an empty content property makes PortableDoc bypass inline objects.
    if (Array.isArray(node.content) && node.content.length === 0) {
      node = { ...node };
      delete node.content;
    }
    return Array.isArray(node.marks) ? normalizeText(node, node.marks) : node;
  }
  return Object.fromEntries(
    Object.entries(node).map(([key, child]) => [key, normalize(child, depth + 1)]),
  );
}

export function readerBlock(block: Block): Block {
  return normalize(block, 0) as Block;
}
