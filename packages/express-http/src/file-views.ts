import { readFile, realpath } from "node:fs/promises";
import path from "node:path";
import { parse } from "parse5";

const HTML = "http://www.w3.org/1999/xhtml";
const rawTextElements = new Set(["script", "style", "noscript", "xmp", "iframe", "noembed", "noframes", "plaintext"]);
const textAttributes = new Set(["alt", "aria-label", "placeholder", "title"]);
const escapes: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const escapeHtml = (value: string): string => value.replace(/[&<>"']/g, (character) => escapes[character]);

type Location = { startOffset: number; endOffset: number };
type TemplateNode = {
  nodeName: string;
  tagName?: string;
  namespaceURI?: string;
  attrs?: { name: string; namespace?: string }[];
  sourceCodeLocation?: (Location & { attrs?: Record<string, Location> }) | null;
  childNodes?: TemplateNode[];
};
type Slot = { start: number; end: number; kind: "text" | "attribute" | "link"; raw?: string };

const getSlots = (source: string): Slot[] => {
  const slots: Slot[] = [];
  const visit = (node: TemplateNode, restricted: boolean) => {
    restricted ||= (node.namespaceURI !== undefined && node.namespaceURI !== HTML) ||
      rawTextElements.has(node.tagName ?? "");
    if (restricted) return;

    const location = node.sourceCodeLocation;
    if (node.nodeName === "#text" && location &&
      !source.slice(location.startOffset, location.endOffset).includes("<")) {
      slots.push({ start: location.startOffset, end: location.endOffset, kind: "text" });
    }
    for (const attr of node.attrs ?? []) {
      const attrLocation = location?.attrs?.[attr.name];
      if (!attrLocation || attr.namespace) continue;
      const link = node.tagName === "a" && attr.name === "href";
      const value = node.tagName === "input" && attr.name === "value";
      if (!link && !value && !textAttributes.has(attr.name)) continue;

      const raw = source.slice(attrLocation.startOffset, attrLocation.endOffset);
      const quoted = /^[^\s=]+\s*=\s*(["'])([\s\S]*)\1$/.exec(raw);
      if (!quoted) continue;
      const start = attrLocation.endOffset - quoted[2].length - 1;
      slots.push({ start, end: attrLocation.endOffset - 1, kind: link ? "link" : "attribute", raw: quoted[2] });
    }
    for (const child of node.childNodes ?? []) visit(child, restricted);
  };
  visit(parse(source, { sourceCodeLocationInfo: true }), false);
  return slots;
};

const getModelValue = (model: Record<string, unknown>, key: string): string => {
  let value: unknown = model;
  for (const segment of key.split(".")) {
    if (value === null || typeof value !== "object") return "";
    const property = Object.getOwnPropertyDescriptor(value, segment);
    if (!property || !Object.prototype.hasOwnProperty.call(property, "value")) return "";
    value = property.value as unknown;
  }
  return typeof value === "string" || typeof value === "number" ||
    typeof value === "boolean" || typeof value === "bigint" ? String(value) : "";
};

const renderHtml = (source: string, model: Record<string, unknown>): string => {
  const slots = getSlots(source);
  return source.replace(/{{\s*([\w.]+)\s*}}/g, (placeholder: string, key: string, offset: number) => {
    const slot = slots.find(({ start, end }) => start <= offset && offset + placeholder.length <= end);
    if (!slot || (slot.kind === "link" && slot.raw !== placeholder)) {
      throw new Error("View placeholder is in an unsupported HTML context");
    }
    const value = getModelValue(model, key);
    if (slot.kind === "link" && value !== "" &&
      (!value.startsWith("/") || value.startsWith("//") || /[\\\s\x00-\x1f\x7f]/.test(value))) {
      throw new Error("View links must be root-relative URLs");
    }
    return escapeHtml(value);
  });
};

const within = (root: string, file: string): boolean => {
  const relative = path.relative(root, file);
  return relative !== "" && relative !== ".." &&
    !path.isAbsolute(relative) && !relative.startsWith(".." + path.sep);
};

export function createFileViewRenderer(
  directory: string,
  extension: string,
  views: Readonly<Record<string, string>> = {},
): (id: string, model: Record<string, unknown>) => Promise<string> {
  const root = path.resolve(directory);
  const registry = new Map<string, string>();
  for (const [id, file] of Object.entries(views)) {
    if (!/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(id) || typeof file !== "string" ||
      !file.trim() || path.isAbsolute(file) || path.win32.isAbsolute(file)) {
      throw new Error("Invalid registered view: use an identifier and a relative template file");
    }
    const resolved = path.resolve(root, path.extname(file) ? file : file + extension);
    if (!within(root, resolved)) throw new Error("Registered view must be inside the views directory");
    registry.set(id, resolved);
  }
  return async (id, model) => {
    const file = registry.get(id);
    if (!file) throw new Error("View identifier is not registered");
    const [canonicalRoot, canonicalFile] = await Promise.all([realpath(root), realpath(file)]);
    if (!within(canonicalRoot, canonicalFile)) throw new Error("Registered view must be inside the views directory");
    return renderHtml(await readFile(canonicalFile, "utf8"), model);
  };
}
