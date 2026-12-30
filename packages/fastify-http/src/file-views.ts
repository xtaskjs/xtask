import { readFile, realpath } from "node:fs/promises";
import path from "node:path";

const HTML = "http://www.w3.org/1999/xhtml";
const rawTextElements = new Set(["script", "style", "noscript", "xmp", "iframe", "noembed", "noframes", "plaintext"]);
const fragmentContainers = new Set(["article", "aside", "div", "footer", "header", "main", "nav", "section"]);
const textAttributes = new Set(["alt", "aria-label", "placeholder", "title"]);
const escapes: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const escapeHtml = (value: string): string => value.replace(/[&<>"']/g, (character) => escapes[character]);

declare const trustedHtmlBrand: unique symbol;
export type TrustedHtml = { readonly [trustedHtmlBrand]: true };
const trustedFragments = new WeakMap<object, string>();

/** Mark an application-authored or already-sanitized HTML fragment. Does not sanitize. */
export function trustedHtml(html: string): TrustedHtml {
  if (typeof html !== "string") throw new TypeError("trustedHtml requires a string");
  const fragment = Object.freeze({}) as TrustedHtml;
  trustedFragments.set(fragment, html);
  return fragment;
}

type Location = { startOffset: number; endOffset: number };
type TemplateNode = {
  nodeName: string;
  tagName?: string;
  namespaceURI?: string;
  attrs?: { name: string; namespace?: string }[];
  sourceCodeLocation?: (Location & { attrs?: Record<string, Location>; startTag?: Location; endTag?: Location }) | null;
  childNodes?: TemplateNode[];
};
type Slot = { start: number; end: number; kind: "text" | "attribute" | "link"; raw?: string; fragment?: boolean };

const getSlots = async (source: string): Promise<Slot[]> => {
  // parse5 8 is ESM-only; native import keeps both published entry points working.
  const { parse } = await import("parse5");
  const slots: Slot[] = [];
  const visit = (node: TemplateNode, restricted: boolean, parent?: TemplateNode) => {
    restricted ||= (node.namespaceURI !== undefined && node.namespaceURI !== HTML) ||
      rawTextElements.has(node.tagName ?? "");
    if (restricted) return;

    const location = node.sourceCodeLocation;
    if (node.nodeName === "#text" && location &&
      !source.slice(location.startOffset, location.endOffset).includes("<")) {
      const bounds = parent?.sourceCodeLocation;
      const fragment = fragmentContainers.has(parent?.tagName ?? "") && !!bounds?.startTag && !!bounds.endTag &&
        bounds.startTag.endOffset === location.startOffset && bounds.endTag.startOffset === location.endOffset;
      slots.push({ start: location.startOffset, end: location.endOffset, kind: "text", fragment });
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
    for (const child of node.childNodes ?? []) visit(child, restricted, node);
  };
  visit(parse(source, { sourceCodeLocationInfo: true }), false);
  return slots;
};

const getModelValue = (model: Record<string, unknown>, key: string): unknown => {
  let value: unknown = model;
  for (const segment of key.split(".")) {
    if (value === null || typeof value !== "object") return "";
    const property = Object.getOwnPropertyDescriptor(value, segment);
    if (!property || !Object.prototype.hasOwnProperty.call(property, "value")) return "";
    value = property.value as unknown;
  }
  return value;
};

const getTrustedFragment = (value: unknown): string | undefined =>
  value !== null && typeof value === "object" ? trustedFragments.get(value) : undefined;

const asText = (value: unknown): string => {
  return typeof value === "string" || typeof value === "number" ||
    typeof value === "boolean" || typeof value === "bigint" ? String(value) : "";
};

const renderHtml = async (source: string, model: Record<string, unknown>): Promise<string> => {
  const slots = await getSlots(source);
  const placeholders = /{{{\s*([\w.]+)\s*}}}|{{\s*([\w.]+)\s*}}/g;
  return source.replace(placeholders, (placeholder: string, rawKey: string | undefined,
    textKey: string | undefined, offset: number) => {
    const slot = slots.find(({ start, end }) => start <= offset && offset + placeholder.length <= end);
    if (!slot || (slot.kind === "link" && slot.raw !== placeholder)) {
      throw new Error("View placeholder is in an unsupported HTML context");
    }
    if (rawKey !== undefined) {
      if (!slot.fragment || source.slice(slot.start, slot.end).trim() !== placeholder) {
        throw new Error("Trusted HTML requires a dedicated HTML fragment container");
      }
      const fragment = getTrustedFragment(getModelValue(model, rawKey));
      if (fragment === undefined) throw new Error("Raw view placeholders require trustedHtml(...)");
      return fragment;
    }
    const modelValue = getModelValue(model, textKey ?? "");
    const value = getTrustedFragment(modelValue) ?? asText(modelValue);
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
