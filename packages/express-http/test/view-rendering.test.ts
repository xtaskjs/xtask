import { once } from "node:events";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import express, { type Express } from "express";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ExpressAdapter, view, type ExpressTemplateEngineOptions } from "../src";

const ordinaryTemplate = [
  '<h1 title="{{user.name}}">{{user.name}}</h1>',
  '<p>{{count}} | {{enabled}} | {{missing}}</p>',
  '<a href="{{next}}">Next</a>',
].join("\n");
const ordinaryModel = {
  user: { name: 'R&D <Acme> "team"' },
  count: 0,
  enabled: false,
  next: "/docs?first=1&second=2",
};
const ordinaryHtml = [
  '<h1 title="R&amp;D &lt;Acme&gt; &quot;team&quot;">R&amp;D &lt;Acme&gt; &quot;team&quot;</h1>',
  '<p>0 | false | </p>',
  '<a href="/docs?first=1&amp;second=2">Next</a>',
].join("\n");
const legacyModel = { entry: { title: "R&D <Acme>" } };

async function requestView(app: Express, adapter: ExpressAdapter, payload: ReturnType<typeof view>) {
  app.get("/view", (req, res, next) => {
    void adapter.renderView(req, res, payload).catch(next);
  });
  const server = createServer(app);
  try {
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Missing HTTP address");
    const response = await fetch("http://127.0.0.1:" + address.port + "/view");
    return { status: response.status, type: response.headers.get("content-type"), html: await response.text() };
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

describe("Express view rendering compatibility", () => {
  let viewsPath: string;

  beforeEach(async () => {
    viewsPath = await mkdtemp(join(tmpdir(), "xtask-view-compat-"));
  });
  afterEach(async () => {
    await rm(viewsPath, { recursive: true, force: true });
  });

  it("serves ordinary registered HTML with escaped text, attributes, and links", async () => {
    await writeFile(join(viewsPath, "dashboard.tpl"), ordinaryTemplate);
    const app = express();
    const adapter = new ExpressAdapter(app, {
      templateEngine: { viewsPath, fileExtension: ".tpl", views: { dashboard: "dashboard" } },
      staticFiles: { enabled: false },
    });

    const response = await requestView(app, adapter, view("dashboard", ordinaryModel, 201));
    expect(response.status).toBe(201);
    expect(response.type).toMatch(/^text\/html;\s*charset=utf-8$/i);
    expect(response.html).toBe(ordinaryHtml);
  });

  it("passes the original unregistered name and model to a custom renderer ahead of the native engine", async () => {
    const app = express();
    const engine = vi.fn();
    const render = vi.fn<NonNullable<ExpressTemplateEngineOptions["render"]>>()
      .mockResolvedValue("<p>Custom output</p>");
    const adapter = new ExpressAdapter(app, {
      templateEngine: { viewsPath, render, engine, extension: "tpl", viewEngine: "tpl" },
      staticFiles: { enabled: false },
    });

    const response = await requestView(app, adapter, view("legacy/page.tpl", legacyModel, 202));
    expect(response.status).toBe(202);
    expect(response.type).toMatch(/^text\/html;\s*charset=utf-8$/i);
    expect(response.html).toBe("<p>Custom output</p>");
    expect(render).toHaveBeenCalledExactlyOnceWith(
      "legacy/page.tpl", legacyModel,
      { req: expect.objectContaining({ url: "/view" }), res: expect.objectContaining({ statusCode: 202 }) },
    );
    expect(render.mock.calls[0][1]).toBe(legacyModel);
    expect(engine).not.toHaveBeenCalled();
  });

  it("allows Express to resolve an unregistered template through its configured engine", async () => {
    await writeFile(join(viewsPath, "native.tpl"), "fixture");
    const app = express();
    const engine = vi.fn((
      _file: string,
      _locals: typeof legacyModel,
      callback: (error: Error | null, html: string) => void,
    ) => callback(null, "<p>Native output</p>"));
    const adapter = new ExpressAdapter(app, {
      templateEngine: { viewsPath, engine, extension: "tpl", viewEngine: "tpl" },
      staticFiles: { enabled: false },
    });

    const response = await requestView(app, adapter, view("native", legacyModel));
    expect(response.status).toBe(200);
    expect(response.type).toMatch(/^text\/html;\s*charset=utf-8$/i);
    expect(response.html).toBe("<p>Native output</p>");
    expect(engine).toHaveBeenCalledTimes(1);
    expect(basename(engine.mock.calls[0][0])).toBe("native.tpl");
    expect(engine.mock.calls[0][1].entry).toBe(legacyModel.entry);
    expect(engine.mock.calls[0][1].entry.title).toBe("R&D <Acme>");
  });
});
