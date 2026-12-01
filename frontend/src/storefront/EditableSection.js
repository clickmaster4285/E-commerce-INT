"use client";

/* ==========================================================
   STORE EDITOR PREVIEW — section wrapper (sirf ?preview=1 iframe me)
   • Koi floating toolbar nahi: move / hide / duplicate / remove / add
     editor ki left list se hote hain. Yahan sirf data-section-id
     (click → select VisualEditor sambhalta hai).
   • Preview ke bahar sirf children (koi extra DOM nahi).
   ========================================================== */

import { useStoreTheme } from "./ThemeProvider";

export default function EditableSection({ id, isPreview, children }) {
  const { editorMode } = useStoreTheme();
  if (!isPreview) return children;
  // View mode: asli store jaisa (links chalte). DOM structure same → toggle par section remount nahi hota
  const editing = editorMode !== "view";

  return (
    <div
      data-section-id={id}
      // Edit mode me links navigate na karein (select VisualEditor window capture me karta hai)
      onClickCapture={(event) => {
        if (editing && event.target.closest?.("a")) event.preventDefault();
      }}
      className="relative"
    >
      {children}
    </div>
  );
}
