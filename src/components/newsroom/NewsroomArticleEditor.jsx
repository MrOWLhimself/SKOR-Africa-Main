import React, { useMemo, useRef, useState } from "react";
import ReactQuill, { Quill } from "react-quill";
import "react-quill/dist/quill.snow.css";
import { BarChart3, Eye, Image, Link2, Table2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import ImageUploadOrUrl from "@/components/media/ImageUploadOrUrl";
import { isArticleUrl, sanitizeHtml } from "@/lib/sanitizeHtml";
import { matchTable, readTable, tableFormat } from "./newsroomTable";
import NewsroomChartDialog, { CHART_LINE_RE, fieldsFromShortcode } from "./NewsroomChartDialog";
import "./newsroomArticle.css";

const Delta = Quill.import("delta");
const tableLimit = { rows: 30, columns: 12 };
const toolbar = [
  [{ header: [1, 2, 3, 4, false] }, { font: [] }, { size: ["small", false, "large", "huge"] }],
  ["bold", "italic", "underline", "strike", { color: [] }, { background: [] }],
  [{ list: "ordered" }, { list: "bullet" }, { indent: "-1" }, { indent: "+1" }, { align: [] }],
  ["blockquote", "code-block", "video", "clean"],
];

function TableFields({ fields, setFields }) {
  const { rows } = fields;
  function resize(change) {
    setFields({ ...fields, rows: change(rows) });
  }
  return <div className="space-y-3">
    <label className="block space-y-1">Table caption (optional)
      <Input value={fields.caption} onChange={(event) => setFields({ ...fields, caption: event.target.value })} />
    </label>
    <div className="flex flex-wrap gap-2">
      <Button type="button" size="sm" variant="outline" disabled={rows.length >= tableLimit.rows}
        onClick={() => resize((current) => [...current, Array(current[0].length).fill("")])}>Add row</Button>
      <Button type="button" size="sm" variant="outline" disabled={rows.length <= 2}
        onClick={() => resize((current) => current.slice(0, -1))}>Remove last row</Button>
      <Button type="button" size="sm" variant="outline" disabled={rows[0].length >= tableLimit.columns}
        onClick={() => resize((current) => current.map((row) => [...row, ""]))}>Add column</Button>
      <Button type="button" size="sm" variant="outline" disabled={rows[0].length <= 1}
        onClick={() => resize((current) => current.map((row) => row.slice(0, -1)))}>Remove last column</Button>
    </div>
    <div className="max-h-[40vh] overflow-auto">
      <table className="w-full border-separate border-spacing-1">
        <thead><tr>{rows[0].map((_, col) => <th key={col} scope="col" className="text-left">Column {col + 1}</th>)}</tr></thead>
        <tbody>{rows.map((row, rowIndex) => <tr key={rowIndex}>{row.map((cell, col) => <td key={col}>
          <Input className="min-w-28" value={cell}
            aria-label={rowIndex ? `Row ${rowIndex}, column ${col + 1}` : `Heading ${col + 1}`}
            placeholder={rowIndex ? "" : "Heading"}
            onChange={(event) => resize((current) => current.map((line, index) =>
              index === rowIndex ? line.map((value, column) => column === col ? event.target.value : value) : line
            ))} />
        </td>)}</tr>)}</tbody>
      </table>
    </div>
  </div>;
}

export default function NewsroomArticleEditor({ value, onChange, readOnly }) {
  const editor = useRef(null);
  const selection = useRef(null);
  const activeImagePanel = useRef(null);
  const [preview, setPreview] = useState(false);
  const [panel, setPanel] = useState(null);
  const [fields, setFields] = useState({});
  const [error, setError] = useState("");
  const [chart, setChart] = useState(null);
  const modules = useMemo(() => ({ toolbar, clipboard: { matchers: [["TABLE", matchTable]] } }), []);
  const previewHtml = useMemo(() => preview ? sanitizeHtml(value, { scrollTables: true }) : "", [value, preview]);

  function open(kind, table) {
    const quill = editor.current.getEditor();
    let range = quill.getSelection() || selection.current || { index: quill.getLength() - 1, length: 0 };
    setError("");
    if (kind === "table") {
      const index = table ? quill.getIndex(Quill.find(table.parentElement)) : range.index;
      const existing = table ? readTable(table) : { caption: "", rows: [["", ""], ["", ""]] };
      const columns = Math.max(1, ...existing.rows.map((row) => row.length));
      const rows = existing.rows.length ? existing.rows : [[""], [""]];
      setFields({ caption: existing.caption, rows: rows.map((row) => Array.from({ length: columns }, (_, col) => row[col] || "")) });
      setPanel({ kind, index, length: table ? 1 : 0, existing: Boolean(table) });
      return;
    }
    if (kind === "link" && !range.length) {
      const [leaf] = quill.getLeaf(range.index);
      const link = leaf?.domNode.parentElement?.closest("a");
      const blot = link && Quill.find(link);
      if (blot) range = { index: quill.getIndex(blot), length: blot.length() };
    }
    const href = kind === "link" ? quill.getFormat(range).link : "";
    setFields({ url: typeof href === "string" ? href : "", text: kind === "link" ? quill.getText(range.index, range.length) : "", alt: "" });
    const nextPanel = {
      kind, index: range.index, length: kind === "link" ? range.length : 0,
      linked: typeof href === "string" && Boolean(href),
    };
    if (kind === "image") activeImagePanel.current = nextPanel;
    setPanel(nextPanel);
  }

  // Charts are stored as a [score-chart …] line in the story. Put the cursor on that line and press Chart to edit it.
  function openChart() {
    const quill = editor.current.getEditor();
    const range = quill.getSelection() || selection.current || { index: quill.getLength() - 1, length: 0 };
    const [line] = quill.getLine(range.index);
    const text = line?.domNode?.textContent || "";
    const at = line ? quill.getIndex(line) : range.index;
    const len = line ? line.length() : 1;
    const existing = CHART_LINE_RE.test(text);
    setChart({ key: Date.now(), existing, at, len, empty: !text.trim(), initial: existing ? fieldsFromShortcode(text) : null });
  }

  function applyChart(code) {
    const quill = editor.current.getEditor();
    const { at, len, existing, empty } = chart;
    let change = new Delta().retain(at);
    let cursor;
    if (existing) { change = change.delete(len - 1).insert(code); cursor = at + code.length; }
    else if (empty) { change = change.insert(code); cursor = at + code.length; }
    else { change = change.retain(len - 1).insert(`\n${code}`); cursor = at + len + code.length; }
    quill.history.cutoff();
    quill.updateContents(change, "user");
    quill.history.cutoff();
    selection.current = { index: cursor, length: 0 };
    setChart(null);
  }

  function removeChart() {
    const quill = editor.current.getEditor();
    quill.updateContents(new Delta().retain(chart.at).delete(chart.len), "user");
    setChart(null);
  }

  function closePanel() {
    activeImagePanel.current = null;
    setPanel(null);
  }

  function apply(action) {
    const quill = editor.current.getEditor();
    const { kind, index, length } = panel;
    let change = new Delta().retain(index);
    let cursor = index;
    if (action === "remove") {
      change = change.delete(length);
    } else if (action === "unlink") {
      change = change.retain(length, { link: null });
      cursor += length;
    } else if (kind === "table") {
      change = change.delete(length).insert({ [tableFormat]: fields });
      cursor += 1;
    } else {
      const url = fields.url.trim();
      if (!isArticleUrl(url) || !/^(https?:\/\/|\/|#)/i.test(url)) {
        setError("Enter a full web address or a link starting with /.");
        return;
      }
      if (kind === "image") {
        if (!fields.alt.trim()) {
          setError("Describe the photo in the alt text field.");
          return;
        }
        change = change.insert({ image: url }, { alt: fields.alt.trim() });
        cursor += 1;
      } else {
        const label = fields.text.trim() || url;
        if (length && label === quill.getText(index, length)) {
          change = change.retain(length, { link: url });
        } else {
          change = change.delete(length).insert(label, { link: url });
        }
        cursor += label.length;
      }
    }
    quill.history.cutoff();
    quill.updateContents(change, "user");
    quill.history.cutoff();
    selection.current = { index: cursor, length: 0 };
    closePanel();
  }

  return <>
    <div className="flex flex-wrap gap-1 border-b border-border p-2">
      {!preview && !readOnly && <>
        <Button type="button" variant="ghost" size="sm" onClick={() => open("table")}><Table2 size={16} /> Table</Button>
        <Button type="button" variant="ghost" size="sm" onClick={() => open("image")}><Image size={16} /> Image</Button>
        <Button type="button" variant="ghost" size="sm" onClick={() => open("link")}><Link2 size={16} /> Link</Button>
        <Button type="button" variant="ghost" size="sm" onClick={openChart}><BarChart3 size={16} /> Chart</Button>
      </>}
      <Button type="button" variant="ghost" size="sm" aria-pressed={preview} onClick={() => setPreview((current) => !current)}>
        <Eye size={16} /> {preview ? "Back to writing" : "Preview article body"}
      </Button>
    </div>
    <div hidden={preview} onClick={(event) => {
      const table = event.target.closest(".ql-newsroom-table > table");
      if (table && !readOnly) open("table", table);
    }} onKeyDown={(event) => {
      if (readOnly || !event.target.matches(".ql-newsroom-table") || !["Enter", " "].includes(event.key)) return;
      const table = event.target.querySelector("table");
      if (!table) return;
      event.preventDefault();
      open("table", table);
    }}>
      <ReactQuill ref={editor} theme="snow" value={value} onChange={onChange} modules={modules}
        readOnly={readOnly} onChangeSelection={(range) => { if (range) selection.current = range; }}
        placeholder="Start writing your article…" />
    </div>
    {chart && <NewsroomChartDialog key={chart.key} open existing={chart.existing} initial={chart.initial}
      onClose={() => setChart(null)} onInsert={applyChart} onRemove={removeChart} />}
    {preview && <div className="article-body min-h-48 p-4" dangerouslySetInnerHTML={{ __html: previewHtml }} />}
    <Dialog open={Boolean(panel)} onOpenChange={(next) => { if (!next) closePanel(); }}>
      {panel && <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogTitle>{panel.existing ? "Edit" : "Insert"} {panel.kind}</DialogTitle>
        <DialogDescription>{panel.kind === "table" ? "The first row contains the column headings. Click a table in the article to edit it." : panel.kind === "image" ? "Upload a photo or paste an image URL." : "Link to another SKOR Africa page or an external source."}</DialogDescription>
        <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); apply(); }}>
          {panel.kind === "table" && <TableFields fields={fields} setFields={setFields} />}
          {panel.kind === "image" && <>
            <ImageUploadOrUrl label="Image URL or upload" preview={false} value={fields.url}
              onChange={(url) => {
                if (activeImagePanel.current === panel) setFields((current) => ({ ...current, url }));
              }} />
            <label className="block space-y-1">Alt text
              <Input required value={fields.alt} onChange={(event) => setFields({ ...fields, alt: event.target.value })} placeholder="Describe what the photo shows" />
            </label>
          </>}
          {panel.kind === "link" && <>
            <label className="block space-y-1">Link text
              <Input value={fields.text} onChange={(event) => setFields({ ...fields, text: event.target.value })} />
            </label>
            <label className="block space-y-1">Web address
              <Input required value={fields.url} placeholder="/news or https://example.com"
                onChange={(event) => setFields({ ...fields, url: event.target.value })} />
            </label>
          </>}
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <div className="flex flex-wrap justify-end gap-2">
            {panel.linked && <Button type="button" variant="outline" onClick={() => apply("unlink")}>Remove link</Button>}
            {panel.existing && <Button type="button" variant="destructive" onClick={() => apply("remove")}>Remove table</Button>}
            <Button type="button" variant="outline" onClick={closePanel}>Cancel</Button>
            <Button type="submit">{panel.existing ? "Save table" : `Insert ${panel.kind}`}</Button>
          </div>
        </form>
      </DialogContent>}
    </Dialog>
  </>;
}
