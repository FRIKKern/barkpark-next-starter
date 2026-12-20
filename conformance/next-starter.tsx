import { PortableDoc, type Block } from "@portable-doc/react";
import { renderToStaticMarkup } from "react-dom/server";
import { Window } from "happy-dom";

import { paperExtensions } from "@/lib/paper-renderers";
import {
  MISSING,
  conform,
  counts,
  diffShapes,
  modeFromEnv,
  settle,
  shapeOf,
} from "./pack/conformance.mjs";

const PACK = new URL("./pack/goldens", import.meta.url).pathname;
const REPORT = new URL("./next-starter.json", import.meta.url).pathname;

const { document } = new Window();

function shape(html: string) {
  document.body.innerHTML = html;
  const wrapper = document.body.children.length === 1 ? document.body.firstElementChild : null;
  return shapeOf(wrapper?.classList.contains("bp-paper-surface")
    ? wrapper.childNodes
    : document.body.childNodes);
}

function judge(golden: { type: string; input: Block; expectedHtml: string }) {
  const actual = renderToStaticMarkup(
    <PortableDoc value={[golden.input]} blocks={paperExtensions} />,
  );
  if (actual.includes('class="bp-unknown-block"')) return MISSING;
  return diffShapes(shape(actual), shape(golden.expectedHtml));
}

async function main() {
  try {
    const report = await conform({
      renderer: "next-starter",
      compare: "dom",
      judge,
      pack: process.env.CONFORMANCE_PACK || PACK,
    });
    const problems = settle(report, { ...modeFromEnv(), path: REPORT });
    const result = counts(report);
    console.log(
      `next-starter: ${result.pass} pass, ${result.fail} fail, ${result.missing} missing, ${result.unchecked} unchecked of ${report.rows.length}`,
    );
    for (const problem of problems) console.error(problem);
    process.exitCode = problems.length ? 1 : 0;
  } catch (error) {
    console.error(`next-starter: ${error instanceof Error ? error.message : error}`);
    process.exitCode = 1;
  }
}

void main();
