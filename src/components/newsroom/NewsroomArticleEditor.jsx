import React from "react";
import ReactQuill from "react-quill";

// Stand-in for the NewsroomArticleEditor referenced by the newsroom packages, which did not include it.
// It keeps the desk's existing rich text editor and toolbar until the original component is supplied.
const MODULES = {
  toolbar: {
    container: [
      [{ header: [1, 2, 3, 4, false] }],
      [{ font: [] }],
      [{ size: ["small", false, "large", "huge"] }],
      ["bold", "italic", "underline", "strike"],
      [{ color: [] }, { background: [] }],
      [{ list: "ordered" }, { list: "bullet" }],
      [{ indent: "-1" }, { indent: "+1" }],
      [{ align: [] }],
      ["blockquote", "code-block"],
      ["link", "image", "video"],
      ["clean"],
    ],
  },
};
const READ_ONLY_MODULES = { toolbar: false };

export default function NewsroomArticleEditor({ value = "", onChange, readOnly = false }) {
  return (
    <ReactQuill
      theme="snow"
      value={value}
      onChange={(next) => { if (!readOnly) onChange?.(next); }}
      readOnly={readOnly}
      modules={readOnly ? READ_ONLY_MODULES : MODULES}
      placeholder="Start writing your article... Press Enter for a new paragraph, use the toolbar above for formatting."
    />
  );
}
