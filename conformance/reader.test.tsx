import assert from "node:assert/strict";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { Window } from "happy-dom";
import type { Block } from "@portable-doc/react";

import { renderBody } from "@/components/document-detail";
import { readerBlock } from "@/lib/paper-renderers";
import { diffShapes, loadPack, shapeOf } from "./pack/conformance.mjs";

function paper(blocks: Block[]) {
  return renderToStaticMarkup(renderBody({ _id: "demo", _type: "paper", body: { blocks } }, "paper"));
}

test("empty paper keeps the narrow article and its message", () => {
  assert.equal(
    paper([]),
    '<article class="mx-auto flex w-full max-w-2xl flex-col gap-4 px-6 py-10">' +
      '<p class="text-sm text-zinc-400 italic">This paper has no content.</p></article>',
  );
});

test("the page matches the pack apart from four explicit reader adaptations", () => {
  const { document } = new Window();
  const pack = new URL("./pack/goldens", import.meta.url).pathname;
  const adapted: string[] = [];
  for (const { type, input, expectedHtml } of loadPack(pack).cases) {
    document.body.innerHTML = paper([input]);
    const surface = document.querySelector("article > .bp-paper-surface");
    assert.ok(surface, type);
    const actual = shapeOf(surface.childNodes);
    let expected = expectedHtml;
    if (type === "asciicast") {
      // With no player the user needs a working link.
      assert.equal(surface.children.length, 1);
      assert.equal(surface.firstElementChild?.localName, "a");
      assert.equal(surface.firstElementChild?.getAttribute("href"), input.src);
      assert.equal(surface.textContent, `▶ ${input.caption}`);
      adapted.push(type);
      continue;
    }
    if (type === "callout") {
      expected = expected.replace("bp-callout--info", "bp-callout--warning");
    }
    if (type === "table" || type === "sheet") {
      expected = expected.replace(' role="presentation"', "");
    }
    if (expected !== expectedHtml) adapted.push(type);
    document.body.innerHTML = expected;
    assert.deepEqual(diffShapes(actual, shapeOf(document.body.childNodes)), [], type);
  }
  assert.deepEqual(adapted, ["asciicast", "callout", "sheet", "table"]);
});

test("legacy marks retain both code and emphasis without mutating the document", () => {
  const marks = ["code", "strong"];
  const content = [{ type: "text", value: "bp", marks }];
  const html = paper([
    { type: "paragraph", content },
    { type: "callout", content, tone: "warn" },
    { type: "list", items: [content] },
    { type: "table", rows: [[content]] },
  ]);
  assert.equal(html.match(/<span style="font-weight:bold"><code>bp<\/code><\/span>/g)?.length, 4);
  assert.deepEqual(marks, ["code", "strong"]);
});

for (const { name, marks, style } of [
  { name: "code + em", marks: ["code", "em"], style: "font-style:italic" },
  { name: "code + strong", marks: ["code", "strong"], style: "font-weight:bold" },
  {
    name: "object code + strong",
    marks: [{ type: "code" }, { type: "strong" }],
    style: "font-weight:bold",
  },
]) {
  test(`${name} survives in both top-level and nested paragraphs`, () => {
    const paragraph = { type: "paragraph", content: [{ type: "text", value: "bp", marks }] };
    const html = paper([paragraph, { type: "section", blocks: [paragraph] }]);
    const expected = `<span style="${style}"><code>bp</code></span>`;
    assert.equal(html.split(expected).length - 1, 2);
  });
}

test("code survives both orders and representations of every other spec mark", () => {
  // PortableDoc spec/blocks.schema.json, definitions.marks
  const types = [
    "blockref", "bold", "em", "highlight", "italic", "link", "s", "strike",
    "strikethrough", "strong", "sub", "sup", "tag", "underline", "valueref", "wikilink",
  ];
  for (const type of types) {
    for (const code of ["code", { type: "code" }]) {
      for (const mark of [type, { type }]) {
        for (const marks of [[code, mark], [mark, code]]) {
          const content = [{ type: "text", value: "bp", marks }];
          assert.match(paper([{ type: "paragraph", content }]), /<code>/, JSON.stringify(marks));
        }
      }
    }
  }
});

for (const [name, marks] of [
  ["string", ["wikilink", "code"]],
  ["object", [{ type: "wikilink", target: "docs" }, { type: "code" }]],
] as const) {
  test(`empty content preserves the value inside wikilink + code (${name} marks)`, () => {
    const leaf = { type: "text", value: "bp", marks };
    const render = (node: typeof leaf) => paper([{ type: "paragraph", content: [node] }]);
    const html = render(Object.freeze({ ...leaf, content: [] }));
    assert.equal(html, render(leaf));
    assert.match(html, /<span data-wikilink="[^"]*"[^>]*><code>bp<\/code><\/span>/);
  });
}

test("empty content on an unmarked text leaf is equivalent to absent content", () => {
  const leaf = { type: "text", value: "bp" };
  const block = { type: "paragraph", content: [Object.freeze({ ...leaf, content: [] })] };
  assert.match(paper([block]), /<p>bp<\/p>/);
  assert.deepEqual(readerBlock(block).content, [leaf]);
});

test("mixed marks keep their relative order, link attributes and original input", () => {
  const link = { type: "link", attrs: { href: "/docs" } };
  const marks = Object.freeze([link, { type: "code" }, "underline", { type: "strike" }]);
  const html = paper([{ type: "paragraph", content: [{ type: "text", value: "bp", marks }] }]);
  assert.ok(html.includes(
    '<a href="/docs"><span style="text-decoration:underline">' +
    '<span style="text-decoration:line-through"><code>bp</code></span></span></a>',
  ));
});

test("code survives inside a link node and before a link mark", () => {
  const child = { type: "text", value: "child", marks: ["code", "strong"] };
  const link = { type: "link", attrs: { href: "/mark" } };
  const content = [
    { type: "link", href: "/node", children: [child] },
    { type: "text", value: "marked", marks: ["code", link] },
  ];
  const { document } = new Window();
  document.body.innerHTML = paper([{ type: "paragraph", content }]);
  assert.equal(document.querySelector('a[href="/node"] code')?.textContent, "child");
  assert.equal(document.querySelector('a[href="/mark"] code')?.textContent, "marked");
});

test("code stays visible when a reference supplies its own label", () => {
  const content = [
    { type: "tag", name: "news" },
    { type: "blockref", anchor: "intro" },
    { type: "valueref", fallback: "42" },
    { type: "wikilink", alias: "A < B" },
    { type: "wikilink", attrs: { alias: "Nested alias" } },
  ].map((mark) => ({ type: "text", value: "bp", content: [], marks: ["code", mark] }));
  const { document } = new Window();
  document.body.innerHTML = paper([{ type: "callout", tone: "warn", content }]);
  assert.deepEqual(
    Array.from(document.querySelectorAll("code"), (node) => node.textContent),
    ["#news", "^intro", "42", "A < B", "Nested alias"],
  );
  assert.equal(document.querySelector("code a")?.getAttribute("href"), "/tags/news");
});

test("legacy bylines, action labels and escaped sheet captions remain readable", () => {
  const html = paper([
    { type: "byline", content: ["By Ada"] },
    { type: "action", href: "/docs" },
    { type: "sheet", caption: "A < B", snapshot: { rows: [["Budget", "42"]] } },
  ]);
  assert.match(html, /By Ada/);
  assert.match(html, /href="\/docs"[^>]*>Open<\/a>/);
  assert.match(html, /Budget.*42.*<figcaption[^>]*>A &lt; B<\/figcaption>/);
});

test("embedded sheets retain computed values, merges, styles and the empty state", () => {
  const html = paper([{
    type: "sheet",
    snapshot: {
      head: ["Amount", "Approved"],
      rows: [[1234, true], ["Total", "covered"]],
      styles: { "0,0": { b: true } },
      merges: [[1, 0, 1, 2]],
    },
  }]);
  assert.match(html, /Amount.*Approved.*font-weight:bold.*1,234.*TRUE.*colspan="2".*Total/);
  assert.doesNotMatch(html, /covered/);
  assert.match(paper([{ type: "sheet", snapshot: { rows: [] } }]), /This sheet is empty\./);
});

test("standalone sheets keep their full-width tabbed grid, merges and empty state", () => {
  function sheet(tabs: unknown[]) {
    return renderToStaticMarkup(renderBody({ _id: "demo", _type: "sheet", tabs }, "sheet"));
  }
  const html = sheet([
    { title: "Costs", cells: { A1: { v: 1234 }, B1: { v: "covered" } }, merges: ["A1:B1"] },
    { title: "Forecast", cells: {} },
  ]);
  assert.match(html, /^<div class="w-full px-4 py-6">/);
  assert.match(html, /role="tablist".*Costs.*Forecast/);
  assert.match(html, /colSpan="2"[^>]*>1,234<\/td>/i);
  assert.doesNotMatch(html, /covered/);
  assert.match(sheet([]), /This sheet has no tabs\./);
});
