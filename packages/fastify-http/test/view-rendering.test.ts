import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import fastify, { type FastifyInstance, type FastifyReply } from "fastify";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FastifyAdapter, view, type FastifyTemplateEngineOptions } from "../src";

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

function requestView(app: FastifyInstance, adapter: FastifyAdapter, payload: ReturnType<typeof view>) {
  app.get("/view", async (req, reply) => {
    await adapter.renderView(req, reply, payload);
    return reply;
  });
  return app.inject({ method: "GET", url: "/view" });
}

describe("Fastify view rendering compatibility", () => {
  let viewsPath: string;

  beforeEach(async () => {
    viewsPath = await mkdtemp(join(tmpdir(), "xtask-view-compat-"));
  });
  afterEach(async () => {
    await rm(viewsPath, { recursive: true, force: true });
  });

  let app: FastifyInstance;
  beforeEach(() => {
    app = fastify();
  });
  afterEach(async () => {
    await app.close();
  });

  it("serves ordinary registered HTML with escaped text, attributes, and links", async () => {
    await writeFile(join(viewsPath, "dashboard.tpl"), ordinaryTemplate);
    const adapter = new FastifyAdapter(app, {
      templateEngine: { viewsPath, fileExtension: ".tpl", views: { dashboard: "dashboard" } },
    });

    const response = await requestView(app, adapter, view("dashboard", ordinaryModel, 201));
    expect(response.statusCode).toBe(201);
    expect(response.headers["content-type"]).toMatch(/^text\/html;\s*charset=utf-8$/i);
    expect(response.body).toBe(ordinaryHtml);
  });

  it("passes the original unregistered name and model to a custom renderer ahead of native hooks", async () => {
    const render = vi.fn<NonNullable<FastifyTemplateEngineOptions["render"]>>()
      .mockResolvedValue("<p>Custom output</p>");
    const nativeRender = vi.fn();
    const replyView = vi.fn();
    app.decorateReply("view", replyView);
    const adapter = new FastifyAdapter(app, { templateEngine: { viewsPath, render, nativeRender } });

    const response = await requestView(app, adapter, view("legacy/page.tpl", legacyModel, 202));
    expect(response.statusCode).toBe(202);
    expect(response.headers["content-type"]).toMatch(/^text\/html;\s*charset=utf-8$/i);
    expect(response.body).toBe("<p>Custom output</p>");
    expect(render).toHaveBeenCalledExactlyOnceWith(
      "legacy/page.tpl", legacyModel,
      { req: expect.objectContaining({ url: "/view" }), res: expect.objectContaining({ statusCode: 202 }) },
    );
    expect(render.mock.calls[0][1]).toBe(legacyModel);
    expect(nativeRender).not.toHaveBeenCalled();
    expect(replyView).not.toHaveBeenCalled();
  });

  it("passes the original template and model to nativeRender before reply.view", async () => {
    const nativeRender = vi.fn<NonNullable<FastifyTemplateEngineOptions["nativeRender"]>>()
      .mockResolvedValue("<p>Native output</p>");
    const replyView = vi.fn();
    app.decorateReply("view", replyView);
    const adapter = new FastifyAdapter(app, { templateEngine: { viewsPath, nativeRender } });

    const response = await requestView(app, adapter, view("legacy/page.tpl", legacyModel));
    expect(response.statusCode).toBe(200);
    expect(response.headers["content-type"]).toMatch(/^text\/html;\s*charset=utf-8$/i);
    expect(response.body).toBe("<p>Native output</p>");
    expect(nativeRender).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ statusCode: 200 }), "legacy/page.tpl", legacyModel,
    );
    expect(nativeRender.mock.calls[0][2]).toBe(legacyModel);
    expect(replyView).not.toHaveBeenCalled();
  });

  it("leaves the response to a reply.view plugin that sends its own output", async () => {
    const replyView = vi.fn(function (this: FastifyReply, _template: string, _locals: typeof legacyModel) {
      return this.type("text/html; charset=utf-8").header("x-view-renderer", "plugin").send("<p>Plugin output</p>");
    });
    app.decorateReply("view", replyView);
    const adapter = new FastifyAdapter(app, { templateEngine: { viewsPath } });

    const response = await requestView(app, adapter, view("legacy/page.tpl", legacyModel, 203));
    expect(response.statusCode).toBe(203);
    expect(response.headers["content-type"]).toMatch(/^text\/html;\s*charset=utf-8$/i);
    expect(response.headers["x-view-renderer"]).toBe("plugin");
    expect(response.body).toBe("<p>Plugin output</p>");
    expect(replyView).toHaveBeenCalledExactlyOnceWith("legacy/page.tpl", legacyModel);
    expect(replyView.mock.calls[0][1]).toBe(legacyModel);
  });
});
