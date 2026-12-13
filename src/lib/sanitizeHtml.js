const ALLOWED_TAGS = new Set([
  "p", "br", "strong", "b", "em", "i", "u", "s", "blockquote", "ul", "ol", "li",
  "h1", "h2", "h3", "h4", "pre", "code", "a", "img", "figure", "figcaption", "span",
  "table", "caption", "thead", "tbody", "tfoot", "tr", "th", "td", "colgroup", "col",
]);
const DROP_CONTENT = new Set(["script", "style", "iframe", "object", "embed", "form", "input", "button", "textarea", "select", "option", "svg", "math", "template"]);
const SAFE_ATTR = {
  a: new Set(["href", "title", "target", "rel"]),
  img: new Set(["src", "alt", "title", "width", "height", "loading"]),
  span: new Set(["class"]),
  p: new Set(["class"]),
  figure: new Set(["class"]),
  figcaption: new Set(["class"]),
  th: new Set(["scope", "colspan", "rowspan"]),
  td: new Set(["colspan", "rowspan"]),
  col: new Set(["span"]),
  colgroup: new Set(["span"]),
};

export function isArticleUrl(value) {
  if (!value?.trim()) return false;
  try {
    const url = new globalThis.URL(value, globalThis.location.href);
    return ["http:", "https:"].includes(url.protocol);
  } catch {
    return false;
  }
}

export function sanitizeHtml(html = "", { scrollTables = false } = {}) {
  if (!globalThis.document || !globalThis.DOMParser) {
    return escapeHtml(String(html).replace(/<[^>]*>/g, ""));
  }
  const doc = new globalThis.DOMParser().parseFromString(String(html), "text/html");
  const walk = (node) => {
    for (const child of [...node.children]) {
      const tag = child.tagName.toLowerCase();
      if (DROP_CONTENT.has(tag)) {
        child.remove();
        continue;
      }
      walk(child);
      if (!ALLOWED_TAGS.has(tag)) {
        child.replaceWith(...child.childNodes);
        continue;
      }
      for (const attr of [...child.attributes]) {
        if (!SAFE_ATTR[tag]?.has(attr.name) || (["href", "src"].includes(attr.name) && !isArticleUrl(attr.value))) {
          child.removeAttribute(attr.name);
        }
      }
      if (tag === "a") {
        child.setAttribute("rel", "noopener noreferrer");
        if (child.getAttribute("target") !== "_blank") child.removeAttribute("target");
      }
      if (tag === "img") child.setAttribute("loading", "lazy");
      if (tag === "table" && scrollTables) {
        const wrapper = doc.createElement("div");
        wrapper.className = "article-table-scroll";
        wrapper.tabIndex = 0;
        wrapper.setAttribute("role", "region");
        wrapper.setAttribute("aria-label", child.caption?.textContent?.trim() || "Article table");
        child.replaceWith(wrapper);
        wrapper.append(child);
      }
    }
  };
  walk(doc.body);
  return doc.body.innerHTML;
}

export function escapeHtml(value = "") {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;",
  })[char]);
}
