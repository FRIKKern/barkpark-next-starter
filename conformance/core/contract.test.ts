/**
 * Core checks this same sample against Phoenix and its dispatcher (SOURCE.md).
 * Scope: published flat reads, one replayed publish and a signed webhook.
 * Excludes scoped/draft reads, live reconnects, Next cache storage and delivery
 * over the public network. All inputs are fixed, with no random case generator.
 */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import test from "node:test";
import { invalidated } from "./next-cache";

// Core's Git blob ID at the commit in SOURCE.md. Hash the exact bytes we parse.
const CORE_BLOB = "e91aee0aed4efb4f2fe00b10c2c288da927d506c";

// Match the SDK's encoded filters independent of parameter order.
function key(path: string) {
  const url = new URL(path, "http://localhost");
  url.searchParams.sort();
  return url.pathname + url.search;
}

test("Core → Next starter", async (t) => {
  const bytes = readFileSync(new URL("./wire.json", import.meta.url));
  const blob = createHash("sha1")
    .update(`blob ${bytes.length}\0`)
    .update(bytes)
    .digest("hex");
  assert.equal(blob, CORE_BLOB, "wire.json differs from the pinned Core blob");
  const { responses, listen, webhook }: typeof import("./wire.json") =
    JSON.parse(bytes.toString("utf8"));
  const reads = new Map(
    Object.entries(responses).map(([path, body]) => [key(path), body]),
  );
  assert.equal(reads.size, 5, "two slug queries, doc, search and graph");
  for (const [path, body] of reads) {
    assert.ok(
      body && Object.values(body).some((field) => field != null),
      `no populated response fields for ${path}`,
    );
    if (path.includes("/query/")) {
      // The SDK treats a missing documents field as a valid empty page.
      assert.ok(
        "result" in body &&
          body.result &&
          "documents" in body.result &&
          Array.isArray(body.result.documents),
        `missing documents array for ${path}`,
      );
    }
  }
  const seen = new Set<string>();
  const server = createServer((req, res) => {
    const path = key(req.url!);
    if (
      req.method !== "GET" ||
      req.headers.authorization !== "Bearer fixture-only"
    ) {
      res.writeHead(403).end();
    } else if (reads.has(path)) {
      seen.add(path);
      res
        .writeHead(200, { "Content-Type": "application/json" })
        .end(JSON.stringify(reads.get(path)));
    } else if (
      path === key(listen.path) &&
      req.headers["last-event-id"] === "0" &&
      req.headers.accept === "text/event-stream" &&
      !seen.has(path)
    ) {
      // Allow one stream only. A malformed frame must fail instead of reconnecting forever.
      seen.add(path);
      res
        .writeHead(200, { "Content-Type": listen.contentType })
        .end(listen.frame);
    } else {
      res.writeHead(404).end();
    }
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => {
    server.close();
  });
  const address = server.address();
  assert.ok(address && typeof address === "object");

  // The real SDK, undici pool and route handlers read env at import time.
  Object.assign(process.env, {
    NEXT_PUBLIC_API_URL: `http://127.0.0.1:${address.port}`,
    BARKPARK_PROJECT: "",
    BARKPARK_DATASET: "production",
    BARKPARK_STATIC: "0",
    BARKPARK_READ_TOKEN: "fixture-only",
    BARKPARK_WEBHOOK_SECRET: "fixture-only",
    BARKPARK_WEBHOOK_PREVIOUS_SECRET: "",
  });
  const { client } = await import("@/lib/barkpark-client");

  await t.test("slug hit and by-id fallback", async () => {
    const { getDocument } = await import("@/lib/get-document");
    const { fetchPostBySlug } = await import("@/lib/posts");
    const { fetchPaperBySlug } = await import("@/lib/papers");
    const post = await fetchPostBySlug(client, "beacon");
    assert.equal(post?._id, "p2");
    assert.equal(post?.slug, "beacon");
    const paper = await fetchPaperBySlug(client, "p1");
    assert.equal(paper?._id, "p1");
    assert.equal(paper?._type, "paper");
    assert.equal(paper?.title, "Field notes");
    assert.deepEqual(await getDocument("post", "beacon"), {
      doc: post,
      error: null,
    });
    assert.deepEqual(await getDocument("paper", "p1"), {
      doc: paper,
      error: null,
    });
  });

  await t.test("search yields a navigable hit and facets", async () => {
    const { runSearch } = await import("@/lib/find-search");
    const result = await runSearch({ q: "lighthouse", engine: "postgres" });
    assert.equal(result.total, 1);
    assert.equal(result.hits.length, 1);
    assert.equal(result.hits[0].id, "p2");
    assert.equal(result.hits[0].href, "/d/post/beacon");
    assert.equal(result.hits[0].title, "Lighthouse");
    assert.deepEqual(result.parsedQuery?.terms, ["lighthouse"]);
    assert.deepEqual(result.facets?.type, [{ label: "post", count: 1 }]);
    assert.deepEqual(result.facets?.status, [{ label: "published", count: 1 }]);
  });

  await t.test("graph preserves the post → paper reference", async () => {
    // Even a refreshed pin must supply doc_id before the parser falls back to id.
    const raw = responses["/v1/graph?dataset=production"];
    assert.deepEqual(raw.nodes.map((node) => node.doc_id), ["p1", "p2"]);
    const { fetchCorpusGraph } = await import("@/lib/graph");
    const graph = await fetchCorpusGraph();
    assert.deepEqual(graph.nodes, [
      { id: "p1", doc_id: "p1", type: "paper", title: "Field notes" },
      { id: "p2", doc_id: "p2", type: "post", title: "Lighthouse" },
    ]);
    assert.deepEqual(graph.edges, [
      { from_id: "p2", to_id: "p1", kind: "related" },
    ]);
  });

  await t.test("SDK parses the publish through the listen proxy", async () => {
    const { GET } = await import("@/app/v1/data/listen/[dataset]/route");
    const browser = client.withConfig({
      projectUrl: "http://starter.invalid",
      token: undefined,
      fetch: async (input, init) => {
        const req = new Request(input, init);
        req.headers.set("last-event-id", "0");
        return GET(req, { params: Promise.resolve({ dataset: "production" }) });
      },
    });
    const stream = browser.listen("post");
    try {
      const { value } = await stream[Symbol.asyncIterator]().next();
      assert.equal(value.type, "mutation");
      assert.equal(value.eventId, "7");
      assert.equal(value.mutation, "publish");
      assert.equal(value.documentId, "p2");
      assert.equal(value.result.slug, "beacon");
      assert.ok(value.syncTags.includes("bp:ds:production:doc:p2"));
    } finally {
      stream.unsubscribe();
    }
  });

  await t.test(
    "only the signed bytes invalidate the published content",
    async (t) => {
      assert.equal(webhook.headers["x-barkpark-timestamp"], "1800000000");
      const { POST } = await import("@/app/api/barkpark/webhook/route");
      t.mock.method(Date, "now", () => 1_800_000_000_000);
      const send = (body: string) =>
        POST(
          new Request("http://starter.invalid/api/barkpark/webhook", {
            method: "POST",
            headers: webhook.headers,
            body,
          }),
        );
      assert.equal((await send(webhook.body + " ")).status, 401);
      assert.equal(invalidated.length, 0);
      assert.equal((await send(webhook.body)).status, 200);
      for (const tag of [
        "bp:ds:production:doc:p2",
        "bp:ds:production:type:post",
        "bp:ds:production:_all",
        "bp:ws:default:p:default:ds:production:_all",
        "find",
      ]) {
        assert.ok(invalidated.includes(tag), tag);
      }
    },
  );

  assert.equal(
    seen.size,
    6,
    "every Core read, including the SSE proxy, must run",
  );
});
