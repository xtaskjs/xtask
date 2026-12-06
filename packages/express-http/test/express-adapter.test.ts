import { ExpressAdapter } from "../src/express-adapter";
import { view } from "../src/types";
import { trustedHtml } from "../src";
import fs from "fs";
import os from "os";
import path from "path";

describe("ExpressAdapter", () => {
  it("should throw if app is invalid", () => {
    expect(() => new ExpressAdapter({})).toThrow(
      "ExpressAdapter requires a valid express app instance"
    );
  });

  it("should register a request handler and reject unsupported methods", async () => {
    const middlewareRegistry: any[] = [];
    const app = {
      use: (fn: any) => middlewareRegistry.push(fn),
      set: vi.fn(),
      listen: vi.fn((_port: number, _host: string, cb: (error?: Error) => void) => {
        cb();
        return { close: vi.fn() };
      }),
    };

    const adapter = new ExpressAdapter(app);
    const handler = vi.fn(async () => {});
    adapter.registerRequestHandler(handler);

    const middleware = middlewareRegistry[middlewareRegistry.length - 1];
    const res = { status: vi.fn().mockReturnThis(), send: vi.fn() };

    await middleware({ method: "PUT", path: "/x" }, res);

    expect(res.status).toHaveBeenCalledWith(405);
    expect(res.send).toHaveBeenCalledWith("Method Not Allowed");
    expect(handler).not.toHaveBeenCalled();
  });

  it("should forward supported requests to handler", async () => {
    const middlewareRegistry: any[] = [];
    const app = {
      use: (fn: any) => middlewareRegistry.push(fn),
      set: vi.fn(),
      listen: vi.fn((_port: number, _host: string, cb: (error?: Error) => void) => {
        cb();
        return { close: vi.fn() };
      }),
    };

    const adapter = new ExpressAdapter(app);
    const handler = vi.fn(async () => {});
    adapter.registerRequestHandler(handler);

    const req = { method: "GET", path: "/hello" };
    const res = {};
    await middlewareRegistry[middlewareRegistry.length - 1](req, res);

    expect(handler).toHaveBeenCalledWith(
      "GET",
      "/hello",
      expect.objectContaining({ path: "/hello", query: {}, params: {} }),
      res
    );
  });

  it("should not mutate getter-backed express request properties", async () => {
    const middlewareRegistry: any[] = [];
    const app = {
      use: (fn: any) => middlewareRegistry.push(fn),
      set: vi.fn(),
      listen: vi.fn((_port: number, _host: string, cb: (error?: Error) => void) => {
        cb();
        return { close: vi.fn() };
      }),
    };

    const adapter = new ExpressAdapter(app);
    const handler = vi.fn(async () => {});
    adapter.registerRequestHandler(handler);

    const req = {
      method: "POST",
      url: "/email/welcome?x=1",
      body: { ok: true },
      get path() {
        return "/email/welcome";
      },
    };
    const res = {};

    await expect(middlewareRegistry[middlewareRegistry.length - 1](req, res)).resolves.toBeUndefined();
    expect(handler).toHaveBeenCalledWith(
      "POST",
      "/email/welcome",
      expect.objectContaining({
        path: "/email/welcome",
        query: { x: "1" },
        body: { ok: true },
      }),
      res
    );
  });

  it("should listen and close gracefully", async () => {
    const close = vi.fn((cb?: (error?: Error) => void) => cb?.());
    const server = { close };
    const app = {
      use: vi.fn(),
      set: vi.fn(),
      listen: vi.fn((_port: number, _host: string, cb: (error?: Error) => void) => {
        cb();
        return server;
      }),
    };

    const adapter = new ExpressAdapter(app);
    await adapter.listen({ host: "127.0.0.1", port: 3000 });

    expect(app.listen).toHaveBeenCalledWith(3000, "127.0.0.1", expect.any(Function));
    expect(adapter.getHttpServer()).toBe(server);

    await adapter.close();
    expect(close).toHaveBeenCalledTimes(1);

    await adapter.close();
    expect(close).toHaveBeenCalledTimes(1);
  });

  it("should configure express native template engine", () => {
    const app = {
      use: vi.fn(),
      listen: vi.fn(),
      set: vi.fn(),
      engine: vi.fn(),
    };

    new ExpressAdapter(app, {
      templateEngine: {
        viewsPath: "./views",
        extension: "hbs",
        fileExtension: ".hbs",
        engine: vi.fn(),
        viewEngine: "hbs",
      },
      staticFiles: {
        enabled: false,
      },
    });

    expect(app.set).toHaveBeenCalledWith("views", "./views");
    expect(app.engine).toHaveBeenCalledWith("hbs", expect.any(Function));
    expect(app.set).toHaveBeenCalledWith("view engine", "hbs");
  });

  it("should render view with custom html renderer", async () => {
    const app = {
      use: vi.fn(),
      listen: vi.fn(),
      set: vi.fn(),
      engine: vi.fn(),
    };

    const adapter = new ExpressAdapter(app, {
      templateEngine: {
        render: async (_template, model) => `<html><body><h1>${model.title}</h1></body></html>`,
      },
      staticFiles: {
        enabled: false,
      },
    });

    const res = { send: vi.fn(), status: vi.fn().mockReturnThis() } as any;
    await adapter.renderView!({}, res, view("home", { title: "XTask" }, 201));

    expect(res.status).toHaveBeenCalledWith(201);
    expect(res.send).toHaveBeenCalledWith("<html><body><h1>XTask</h1></body></html>");
  });

  it("should render view through express res.render", async () => {
    const app = {
      use: vi.fn(),
      listen: vi.fn(),
    };

    const adapter = new ExpressAdapter(app, {
      templateEngine: {
        viewEngine: "pug",
      },
      staticFiles: {
        enabled: false,
      },
    });
    const send = vi.fn();
    const render = vi.fn((_template, _model, cb) => cb(null, "<html>ok</html>"));
    const res = { render, send } as any;

    await adapter.renderView!({}, res, view("dashboard", { ok: true }));

    expect(render).toHaveBeenCalledWith("dashboard", { ok: true }, expect.any(Function));
    expect(send).toHaveBeenCalledWith("<html>ok</html>");
  });

  it("should use default views/public folders", () => {
    const app = {
      use: vi.fn(),
      listen: vi.fn(),
      set: vi.fn(),
      engine: vi.fn(),
    };

    new ExpressAdapter(app);

    expect(app.set).toHaveBeenCalledWith("views", path.join(process.cwd(), "views"));
    expect(app.use).toHaveBeenCalled();
  });

  it("should render registered file views and escape model values", async () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "xtaskjs-express-view-"));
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
      use: vi.fn(),
      listen: vi.fn(),
      set: vi.fn(),
    };

    const adapter = new ExpressAdapter(app, {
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
    const res = { send: vi.fn() } as any;

    await adapter.renderView!({}, res, view("home", { title: 'R&D <Acme> "team"' }));
    await expect(adapter.renderView!({}, res, view("unlisted"))).rejects.toThrow("not registered");
    await expect(adapter.renderView!({}, res, view("unsupported", { theme: "blue" })))
      .rejects.toThrow("unsupported HTML context");
    await expect(adapter.renderView!({}, res, view("links", { next: "https://example.com/" })))
      .rejects.toThrow("root-relative");
    await adapter.renderView!({}, res, view("links", { next: "/next?a=1&b=2" }));

    const fragment = trustedHtml("<strong>All done</strong>");
    await adapter.renderView!({}, res, view("notice", { notice: fragment }));
    expect(res.send).toHaveBeenCalledWith("<section> <strong>All done</strong> </section>");
    await adapter.renderView!({}, res, view("home", { title: fragment }));
    expect(res.send).toHaveBeenCalledWith("<h1>&lt;strong&gt;All done&lt;/strong&gt;</h1>");
    for (const notice of ["<strong>All done</strong>", { html: "<strong>All done</strong>" }, undefined]) {
      await expect(adapter.renderView!({}, res, view("notice", { notice })))
        .rejects.toThrow("require trustedHtml");
    }
    for (const name of ["notice-attribute", "notice-textarea", "notice-mixed"]) {
      await expect(adapter.renderView!({}, res, view(name, { notice: fragment })))
        .rejects.toThrow("dedicated HTML fragment container");
    }

    expect(res.send).toHaveBeenCalledWith("<h1>R&amp;D &lt;Acme&gt; &quot;team&quot;</h1>");
    expect(res.send).toHaveBeenCalledWith('<a href="/next?a=1&amp;b=2">Next</a>');
    fs.rmSync(tempRoot, { recursive: true, force: true });
  });
});
