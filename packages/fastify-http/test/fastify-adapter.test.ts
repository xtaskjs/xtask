import { FastifyAdapter } from "../src/fastify-adapter";
import { FastifyStaticFilesOptions, HttpRequestHandler, view } from "../src/types";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fastify from "fastify";
import rateLimit from "@fastify/rate-limit";
import { trustedHtml } from "../src";
import fs from "fs";
import os from "os";
import path from "path";

describe("FastifyAdapter", () => {
  it("should throw when fastify instance is invalid", () => {
    expect(() => new FastifyAdapter({})).toThrow(
      "FastifyAdapter requires a valid fastify instance"
    );
  });

  it("should register wildcard route and dispatch supported methods", async () => {
    let routeConfig: any;
    const app = {
      route: vi.fn((config) => {
        routeConfig = config;
      }),
      listen: vi.fn(async () => {}),
      close: vi.fn(async () => {}),
    };

    const adapter = new FastifyAdapter(app);
    const handler = vi.fn(async () => {});

    adapter.registerRequestHandler(handler);

    expect(app.route).toHaveBeenCalledTimes(1);
    expect(routeConfig.url).toBe("*");

    const request = { method: "GET", url: "/health" };
    const reply = { code: vi.fn().mockReturnThis(), send: vi.fn() };
    await routeConfig.handler(request, reply);

    expect(handler).toHaveBeenCalledWith(
      "GET",
      "/health",
      expect.objectContaining({ path: "/health", query: {}, params: {} }),
      expect.objectContaining({ send: expect.any(Function), json: expect.any(Function) })
    );
  });

  it("should not mutate getter-backed fastify request properties", async () => {
    let routeConfig: any;
    const app = {
      route: vi.fn((config) => {
        routeConfig = config;
      }),
      listen: vi.fn(async () => {}),
      close: vi.fn(async () => {}),
    };

    const adapter = new FastifyAdapter(app);
    const handler = vi.fn(async () => {});

    adapter.registerRequestHandler(handler);

    const request = {
      method: "GET",
      url: "/health?status=ok",
      get path() {
        return "/health";
      },
    };
    const reply = { code: vi.fn().mockReturnThis(), send: vi.fn() };

    await expect(routeConfig.handler(request, reply)).resolves.toBeUndefined();
    expect(handler).toHaveBeenCalledWith(
      "GET",
      "/health",
      expect.objectContaining({ path: "/health", query: { status: "ok" }, params: {} }),
      expect.objectContaining({ send: expect.any(Function), json: expect.any(Function) })
    );
  });

  it("should return 405 for unsupported methods", async () => {
    let routeConfig: any;
    const app = {
      route: vi.fn((config) => {
        routeConfig = config;
      }),
      listen: vi.fn(async () => {}),
      close: vi.fn(async () => {}),
    };

    const adapter = new FastifyAdapter(app);
    adapter.registerRequestHandler(vi.fn(async () => {}));

    const request = { method: "PUT", url: "/health" };
    const reply = { code: vi.fn().mockReturnThis(), send: vi.fn() };
    await routeConfig.handler(request, reply);

    expect(reply.code).toHaveBeenCalledWith(405);
    expect(reply.send).toHaveBeenCalledWith("Method Not Allowed");
  });

  it("should listen and close", async () => {
    const app = {
      route: vi.fn(),
      listen: vi.fn(async () => {}),
      close: vi.fn(async () => {}),
    };

    const adapter = new FastifyAdapter(app);
    await adapter.listen({ host: "127.0.0.1", port: 3000 });
    await adapter.close();

    expect(app.listen).toHaveBeenCalledWith({ port: 3000, host: "127.0.0.1" });
    expect(app.close).toHaveBeenCalledTimes(1);
  });

  it("should render view with custom renderer", async () => {
    const app = {
      route: vi.fn(),
      listen: vi.fn(async () => {}),
      close: vi.fn(async () => {}),
    };

    const adapter = new FastifyAdapter(app, {
      templateEngine: {
        render: async (_template, model) => `<h1>${model.title}</h1>`,
      },
      staticFiles: {
        enabled: false,
      },
    });

    const reply = {
      code: vi.fn().mockReturnThis(),
      header: vi.fn().mockReturnThis(),
      send: vi.fn(),
    } as any;

    await adapter.renderView!({}, reply, view("home", { title: "Fastify" }, 201));

    expect(reply.code).toHaveBeenCalledWith(201);
    expect(reply.header).toHaveBeenCalledWith("content-type", "text/html; charset=utf-8");
    expect(reply.send).toHaveBeenCalledWith("<h1>Fastify</h1>");
  });

  it("should render registered file views and escape model values", async () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "xtaskjs-fastify-view-"));
    const viewsPath = path.join(tempRoot, "views");
    fs.mkdirSync(viewsPath, { recursive: true });
    fs.writeFileSync(path.join(viewsPath, "home.html"), "<h1>{{title}}</h1>", "utf-8");
    fs.writeFileSync(path.join(viewsPath, "unlisted.html"), "<p>Not registered</p>", "utf-8");
    fs.writeFileSync(path.join(viewsPath, "links.html"), '<a href="{{next}}">Next</a>', "utf-8");
    fs.writeFileSync(path.join(viewsPath, "unsupported.html"), '<style>{{theme}}</style>', "utf-8");
    fs.writeFileSync(path.join(viewsPath, "notice.html"), "<section> {{{notice}}} </section>", "utf-8");
    fs.writeFileSync(path.join(viewsPath, "notice-attribute.html"), '<div title="{{{notice}}}"></div>', "utf-8");
    fs.writeFileSync(path.join(viewsPath, "notice-textarea.html"), "<textarea>{{{notice}}}</textarea>", "utf-8");
    fs.writeFileSync(path.join(viewsPath, "notice-mixed.html"), "<div>Notice: {{{notice}}}</div>", "utf-8");

    const app = {
      route: vi.fn(),
      listen: vi.fn(async () => {}),
      close: vi.fn(async () => {}),
    };

    const adapter = new FastifyAdapter(app, {
      templateEngine: {
        viewsPath,
        views: {
          home: "home.html",
          links: "links.html",
          notice: "notice.html",
          "notice-attribute": "notice-attribute.html",
          "notice-textarea": "notice-textarea.html",
          "notice-mixed": "notice-mixed.html",
          unsupported: "unsupported.html",
        },
      },
      staticFiles: {
        enabled: false,
      },
    });

    const reply = {
      header: vi.fn().mockReturnThis(),
      send: vi.fn(),
    } as any;

    await adapter.renderView!({}, reply, view("home", { title: 'R&D <Acme> "team"' }));
    await expect(adapter.renderView!({}, reply, view("unlisted"))).rejects.toThrow("not registered");
    await expect(adapter.renderView!({}, reply, view("unsupported", { theme: "blue" })))
      .rejects.toThrow("unsupported HTML context");
    await expect(adapter.renderView!({}, reply, view("links", { next: "https://example.com/" })))
      .rejects.toThrow("root-relative");
    await adapter.renderView!({}, reply, view("links", { next: "/next?a=1&b=2" }));

    const fragment = trustedHtml("<strong>All done</strong>");
    await adapter.renderView!({}, reply, view("notice", { notice: fragment }));
    expect(reply.send).toHaveBeenCalledWith("<section> <strong>All done</strong> </section>");
    await adapter.renderView!({}, reply, view("home", { title: fragment }));
    expect(reply.send).toHaveBeenCalledWith("<h1>&lt;strong&gt;All done&lt;/strong&gt;</h1>");
    for (const notice of ["<strong>All done</strong>", { html: "<strong>All done</strong>" }, undefined]) {
      await expect(adapter.renderView!({}, reply, view("notice", { notice })))
        .rejects.toThrow("require trustedHtml");
    }
    for (const name of ["notice-attribute", "notice-textarea", "notice-mixed"]) {
      await expect(adapter.renderView!({}, reply, view(name, { notice: fragment })))
        .rejects.toThrow("dedicated HTML fragment container");
    }

    expect(reply.send).toHaveBeenCalledWith("<h1>R&amp;D &lt;Acme&gt; &quot;team&quot;</h1>");
    expect(reply.send).toHaveBeenCalledWith('<a href="/next?a=1&amp;b=2">Next</a>');
    fs.rmSync(tempRoot, { recursive: true, force: true });
  });

  describe("static assets", () => {
    let tempRoot: string;
    let publicPath: string;
    let app: ReturnType<typeof fastify>;
    const css = "body { color: red; }";

    beforeEach(() => {
      tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "xtaskjs-fastify-public-"));
      publicPath = path.join(tempRoot, "public");
      fs.mkdirSync(publicPath);
      fs.writeFileSync(path.join(publicPath, "app.css"), css, "utf-8");
      app = fastify();
    });

    afterEach(async () => {
      try {
        await app.close();
      } finally {
        fs.rmSync(tempRoot, { recursive: true, force: true });
      }
    });

    function register(adapter: FastifyAdapter) {
      const handler = vi.fn<HttpRequestHandler>(async (_method, requestPath, _request, reply) => {
        reply.send?.(`Controller: ${requestPath}`);
      });
      adapter.registerRequestHandler(handler);
      return handler;
    }

    it("does not discover public/ or mount it automatically", async () => {
      const cwd = vi.spyOn(process, "cwd").mockReturnValue(tempRoot);
      let adapter: FastifyAdapter;
      try {
        adapter = new FastifyAdapter(app);
      } finally {
        cwd.mockRestore();
      }
      const handler = register(adapter);
      expect((await app.inject("/app.css")).body).toBe("Controller: /app.css");
      expect(handler).toHaveBeenCalledOnce();
    });

    it("rejects incomplete or invalid opt-in configuration", () => {
      for (const staticFiles of [
        {},
        { enabled: true },
        { publicPath },
        { urlPrefix: "/assets" },
        { publicPath, urlPrefix: "" },
        { publicPath, urlPrefix: "assets" },
        { publicPath: "public", urlPrefix: "/assets" },
        { publicPath: path.parse(publicPath).root, urlPrefix: "/assets" },
      ]) {
        expect(() => new FastifyAdapter(app, { staticFiles: staticFiles as FastifyStaticFilesOptions }))
          .toThrow(/Fastify staticFiles\.(publicPath|urlPrefix)/);
      }
    });

    it("serves only the configured mount and uses a consistent 404 for misses", async () => {
      app.get("/assets/native.css", async () => "Native route");
      const handler = register(new FastifyAdapter(app, {
        staticFiles: { publicPath, urlPrefix: "/assets/" },
      }));

      const asset = await app.inject("/assets/app.css?v=1");
      expect(asset.statusCode).toBe(200);
      expect(asset.headers["content-type"]).toBe("text/css; charset=utf-8");
      expect(asset.body).toBe(css);

      for (const url of ["/assets", "/assets/", "/assets/missing.css"]) {
        const response = await app.inject(url);
        expect(response.statusCode).toBe(404);
        expect(response.body).toBe("Not Found");
      }

      expect((await app.inject("/assets/native.css")).body).toBe("Native route");
      expect(handler).not.toHaveBeenCalled();
      expect((await app.inject("/assets-other/app.css")).body).toBe("Controller: /assets-other/app.css");
      expect((await app.inject({ method: "POST", url: "/assets/app.css" })).body)
        .toBe("Controller: /assets/app.css");
    });

    it("limits a dedicated mount without consuming controller or native-route quotas", async () => {
      app.register(rateLimit, { global: false, max: 1 });
      app.get("/assets/native.css", async () => "Native route");
      const handler = register(new FastifyAdapter(app, {
        staticFiles: {
          publicPath,
          urlPrefix: "/assets/",
          rateLimit: { max: 2, timeWindowMs: 60_000 },
        },
      }));

      expect((await app.inject("/assets/app.css?v=1")).statusCode).toBe(200);
      expect((await app.inject("/assets/missing.css")).statusCode).toBe(404);

      const limited = await app.inject("/assets/app.css");
      expect(limited.statusCode).toBe(429);
      expect(limited.headers["cache-control"]).toBe("no-store");
      expect(Number(limited.headers["retry-after"])).toBeGreaterThan(0);
      expect(handler).not.toHaveBeenCalled();

      expect((await app.inject({ url: "/assets/app.css", remoteAddress: "192.0.2.10" })).body).toBe(css);
      expect((await app.inject("/assets/native.css")).body).toBe("Native route");
      expect((await app.inject("/assets-other/app.css")).body).toBe("Controller: /assets-other/app.css");
      expect((await app.inject({ method: "POST", url: "/assets/app.css" })).body)
        .toBe("Controller: /assets/app.css");
    });

    it("accepts an explicit upstream-only policy without installing the static limiter", async () => {
      const addHook = vi.spyOn(app, "addHook");
      register(new FastifyAdapter(app, {
        staticFiles: { publicPath, urlPrefix: "/assets", rateLimit: false },
      }));
      expect(addHook).not.toHaveBeenCalled();
      expect((await app.inject("/assets/app.css")).body).toBe(css);
    });

    it("rejects invalid limits and does not apply the static policy to the root mount", () => {
      for (const rateLimit of [{ max: 0 }, { max: 1.5 }, { timeWindowMs: -1 }, { timeWindowMs: Infinity }]) {
        expect(() => new FastifyAdapter(app, { staticFiles: { publicPath, urlPrefix: "/assets", rateLimit } }))
          .toThrow(/positive integers/);
      }
      expect(() => new FastifyAdapter(app, {
        staticFiles: { publicPath, urlPrefix: "/", rateLimit: { max: 10 } },
      })).toThrow(/dedicated URL mount/);
    });

    it("rejects a symbolic link as the configured asset root", () => {
      const alias = path.join(tempRoot, "public-alias");
      fs.symlinkSync(publicPath, alias, process.platform === "win32" ? "junction" : "dir");
      expect(() => new FastifyAdapter(app, {
        staticFiles: { publicPath: alias, urlPrefix: "/assets" },
      })).toThrow(/existing directory, not a symbolic link/);
    });

    it("does not follow a linked directory even if its target is another public folder", async () => {
      const nested = path.join(publicPath, "styles");
      fs.mkdirSync(nested);
      fs.writeFileSync(path.join(nested, "nested.css"), css, "utf-8");
      fs.symlinkSync(nested, path.join(publicPath, "styles-alias"), process.platform === "win32" ? "junction" : "dir");

      register(new FastifyAdapter(app, { staticFiles: { publicPath, urlPrefix: "/assets" } }));
      expect((await app.inject("/assets/styles/nested.css")).body).toBe(css);
      const response = await app.inject("/assets/styles-alias/nested.css");
      expect(response.statusCode).toBe(404);
      expect(response.body).toBe("Not Found");
    });

    it("rejects dotfiles and encoded traversal paths", async () => {
      fs.writeFileSync(path.join(publicPath, ".env"), "private");
      fs.writeFileSync(path.join(tempRoot, "secret.txt"), "private");
      register(new FastifyAdapter(app, { staticFiles: { publicPath, urlPrefix: "/assets" } }));

      for (const url of [
        "/assets/.env",
        "/assets/%252e%252e/secret.txt",
        "/assets/%2e%2e%2fsecret.txt",
      ]) {
        const response = await app.inject(url);
        expect(response.statusCode, url).toBe(404);
        expect(response.body).toBe("Not Found");
        expect(response.body).not.toContain("private");
      }
    });

    it("does not serve assets from a replacement root until reconfigured", async () => {
      register(new FastifyAdapter(app, { staticFiles: { publicPath, urlPrefix: "/assets" } }));
      fs.renameSync(publicPath, path.join(tempRoot, "old-public"));
      fs.mkdirSync(publicPath);
      fs.writeFileSync(path.join(publicPath, "app.css"), css, "utf-8");
      const response = await app.inject("/assets/app.css");
      expect(response.statusCode).toBe(404);
      expect(response.body).toBe("Not Found");
    });

    it("preserves old asset URLs only with an explicit root mount", async () => {
      const handler = register(new FastifyAdapter(app, {
        staticFiles: { publicPath, urlPrefix: "/" },
      }));
      expect((await app.inject("/app.css")).body).toBe(css);
      expect(handler).not.toHaveBeenCalled();
      expect((await app.inject("/health")).body).toBe("Controller: /health");
    });

    it("honors the explicit disabled configuration", async () => {
      register(new FastifyAdapter(app, {
        staticFiles: { enabled: false, publicPath, urlPrefix: "/assets" },
      }));
      expect((await app.inject("/assets/app.css")).body).toBe("Controller: /assets/app.css");
    });
  });
});
