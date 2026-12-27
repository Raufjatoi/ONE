"use client";
import { memo, useState } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Copy } from "lucide-react";

export const Answer = memo(function Answer({ text, streaming = false }: { text: string; streaming?: boolean }) {
  return <div className={streaming ? "answer stream" : "answer"}>
    <Markdown remarkPlugins={[remarkGfm]} skipHtml components={{
      img: ({ alt }) => <>{alt}</>,
      a: ({ href, children }) => href && /^https?:\/\//i.test(href)
        ? <a href={href} target="_blank" rel="noopener noreferrer">{children}</a> : <>{children}</>,
      table: ({ children }) => <div className="table-scroll"><table>{children}</table></div>,
      input: ({ checked }) => <input type="checkbox" checked={checked} disabled />,
    }}>{text}</Markdown>
  </div>;
});

export function CopyAnswer({ text }: { text: string }) {
  const [label, setLabel] = useState("Copy");
  async function copy() {
    try { await navigator.clipboard.writeText(text); setLabel("Copied"); }
    catch { setLabel("Select text to copy"); }
    window.setTimeout(() => setLabel("Copy"), 2000);
  }
  return <button className="text-button" onClick={copy}><Copy size={13}/>{label}</button>;
}
