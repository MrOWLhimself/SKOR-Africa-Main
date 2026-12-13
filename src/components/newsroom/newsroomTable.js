import { Quill } from "react-quill";
import { sanitizeHtml } from "@/lib/sanitizeHtml";

export const tableFormat = "newsroomTable";
const BlockEmbed = Quill.import("blots/block/embed");
const Delta = Quill.import("delta");

export function readTable(table) {
  return {
    caption: table.caption?.textContent || "",
    html: table.outerHTML,
    rows: Array.from(table.rows, (row) => Array.from(row.cells, (cell) => cell.textContent)),
  };
}

class NewsroomTable extends BlockEmbed {
  static blotName = tableFormat;
  static tagName = "DIV";
  static className = "ql-newsroom-table";

  static create(value) {
    const node = super.create();
    node.setAttribute("contenteditable", "false");
    node.tabIndex = 0;
    node.setAttribute("aria-label", value.caption ? `Table: ${value.caption}` : "Article table");
    if (value.html) {
      const doc = new DOMParser().parseFromString(sanitizeHtml(value.html), "text/html");
      const table = doc.querySelector("table");
      if (table) node.append(table);
      return node;
    }
    const table = document.createElement("table");
    if (value.caption.trim()) table.createCaption().textContent = value.caption.trim();
    const header = table.createTHead().insertRow();
    for (const label of value.rows[0]) {
      const cell = document.createElement("th");
      cell.scope = "col";
      cell.textContent = label;
      header.append(cell);
    }
    const body = table.createTBody();
    for (const row of value.rows.slice(1)) {
      const record = body.insertRow();
      for (const value of row) record.insertCell().textContent = value;
    }
    node.append(table);
    return node;
  }

  static value(node) {
    const table = node.querySelector("table");
    return table ? readTable(table) : { caption: "", rows: [[""]] };
  }
}

Quill.register(NewsroomTable);

export function matchTable(node) {
  return new Delta().insert({ [tableFormat]: readTable(node) });
}
