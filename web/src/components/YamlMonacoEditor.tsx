import "../monaco/monacoInit";
import React, { forwardRef, useCallback, useEffect, useImperativeHandle, useRef } from "react";
import * as monaco from "monaco-editor";
import Editor, { type BeforeMount, type OnMount } from "@monaco-editor/react";
import type { editor } from "monaco-editor";
import { useTheme } from "../theme/ThemeContext";

const FONT =
  '"JetBrains Mono", "Fira Code", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace';

export type YamlMonacoEditorHandle = {
  focus: () => void;
  /** 按 UTF-16 偏移选中并滚到视区中部（与原先 textarea 搜索行为一致） */
  selectRangeByOffset: (start: number, end: number) => void;
};

export type YamlMonacoEditorProps = {
  value: string;
  onChange: (next: string) => void;
  readOnly?: boolean;
};

const THEME_DARK_ID = "weblens-yaml-dark";
const THEME_LIGHT_ID = "weblens-yaml-light";

function defineYamlThemes(monaco: typeof import("monaco-editor")) {
  monaco.editor.defineTheme(THEME_DARK_ID, {
    base: "vs-dark",
    inherit: true,
    rules: [
      { token: "tag.yaml", foreground: "5eead4" },
      { token: "string.yaml", foreground: "93c5fd" },
      { token: "number.yaml", foreground: "fde047" },
      { token: "keyword.yaml", foreground: "c4b5fd" },
      { token: "comment.yaml", foreground: "64748b" },
      { token: "delimiter.yaml", foreground: "94a3b8" },
    ],
    colors: {
      "editor.background": "#020617",
      "editor.foreground": "#e2e8f0",
      "editorLineNumber.foreground": "#64748b",
      "editorLineNumber.activeForeground": "#cbd5e1",
      "editorIndentGuide.background": "#1e293b",
      "editorIndentGuide.activeBackground": "#475569",
      "editorGutter.background": "#0f172a",
      "minimap.background": "#020617",
      "scrollbarSlider.background": "#33415588",
      "scrollbarSlider.hoverBackground": "#475569aa",
      "editorStickyScroll.background": "#0c1220",
      "editorStickyScroll.border": "#1e293b",
      "editorStickyScroll.shadow": "#00000066",
    },
  });

  monaco.editor.defineTheme(THEME_LIGHT_ID, {
    base: "vs",
    inherit: true,
    rules: [
      { token: "tag.yaml", foreground: "0f766e" },
      { token: "string.yaml", foreground: "1d4ed8" },
      { token: "number.yaml", foreground: "a16207" },
      { token: "keyword.yaml", foreground: "6d28d9" },
      { token: "comment.yaml", foreground: "64748b" },
      { token: "delimiter.yaml", foreground: "475569" },
    ],
    colors: {
      "editor.background": "#f8fafc",
      "editor.foreground": "#0f172a",
      "editorLineNumber.foreground": "#94a3b8",
      "editorLineNumber.activeForeground": "#475569",
      "editorIndentGuide.background": "#e2e8f0",
      "editorIndentGuide.activeBackground": "#cbd5e1",
      "editorGutter.background": "#f1f5f9",
      "minimap.background": "#f8fafc",
      "scrollbarSlider.background": "#cbd5e1aa",
      "scrollbarSlider.hoverBackground": "#94a3b8cc",
      "editorStickyScroll.background": "#eef2f7",
      "editorStickyScroll.border": "#e2e8f0",
      "editorStickyScroll.shadow": "#0f172a22",
    },
  });
}

const beforeMount: BeforeMount = (monaco) => {
  defineYamlThemes(monaco);
};

/**
 * 统一 YAML 编辑：Monaco + 原生 sticky scroll（indentation 模型）+ 内置行号与 minimap。
 * 主题随 CloudScope 深浅切换（不丢编辑器状态）。
 */
export const YamlMonacoEditor = forwardRef<YamlMonacoEditorHandle, YamlMonacoEditorProps>(
  function YamlMonacoEditor({ value, onChange, readOnly = false }, ref) {
    const { theme: appTheme } = useTheme();
    const monacoThemeId = appTheme === "light" ? THEME_LIGHT_ID : THEME_DARK_ID;
    const editorRef = useRef<editor.IStandaloneCodeEditor | null>(null);
    const monacoRef = useRef<typeof import("monaco-editor") | null>(null);

    const selectRangeByOffset = useCallback((start: number, end: number) => {
      const editor = editorRef.current;
      const model = editor?.getModel();
      if (!editor || !model) return;
      const len = model.getValueLength();
      const s = Math.min(Math.max(0, start), len);
      const e = Math.min(Math.max(0, end), len);
      const startPos = model.getPositionAt(s);
      const endPos = model.getPositionAt(Math.max(s, e));
      const range = {
        startLineNumber: startPos.lineNumber,
        startColumn: startPos.column,
        endLineNumber: endPos.lineNumber,
        endColumn: endPos.column,
      };
      editor.setSelection(range);
      editor.revealRangeInCenter({
        startLineNumber: range.startLineNumber,
        startColumn: range.startColumn,
        endLineNumber: range.endLineNumber,
        endColumn: range.endColumn,
      });
      editor.focus();
    }, []);

    useImperativeHandle(
      ref,
      () => ({
        focus: () => {
          editorRef.current?.focus();
        },
        selectRangeByOffset,
      }),
      [selectRangeByOffset],
    );

    useEffect(() => {
      const m = monacoRef.current;
      if (m) m.editor.setTheme(monacoThemeId);
    }, [monacoThemeId]);

    const onMount: OnMount = useCallback(
      (editor, monaco) => {
        editorRef.current = editor;
        monacoRef.current = monaco;
        monaco.editor.setTheme(monacoThemeId);
      },
      [monacoThemeId],
    );

    return (
      <Editor
        height="100%"
        width="100%"
        defaultLanguage="yaml"
        theme={monacoThemeId}
        value={value}
        onChange={(v) => onChange(v ?? "")}
        beforeMount={beforeMount}
        onMount={onMount}
        options={{
          readOnly,
          fontSize: 12,
          lineHeight: 18,
          fontFamily: FONT,
          fontLigatures: true,
          tabSize: 2,
          insertSpaces: true,
          wordWrap: "on",
          minimap: {
            enabled: true,
            side: "right",
            scale: 1,
            showSlider: "mouseover",
            maxColumn: 100,
          },
          lineNumbers: "on",
          lineNumbersMinChars: 4,
          glyphMargin: false,
          folding: true,
          scrollBeyondLastLine: false,
          renderLineHighlight: "line",
          padding: { top: 8, bottom: 8 },
          guides: { indentation: true },
          stickyScroll: {
            enabled: true,
            defaultModel: "indentationModel",
            maxLineCount: 12,
          },
          smoothScrolling: true,
          cursorBlinking: "smooth",
          automaticLayout: true,
          scrollbar: {
            verticalScrollbarSize: 10,
            horizontalScrollbarSize: 10,
          },
        }}
      />
    );
  },
);

export function ChangePreview({ original, modified, language }: {
  original: string;
  modified: string;
  language: "yaml" | "plaintext";
}) {
  const { theme } = useTheme();
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!host.current) return;
    let dispose: (() => void) | undefined;
    const frame = requestAnimationFrame(() => {
      defineYamlThemes(monaco);
      const diff = monaco.editor.createDiffEditor(host.current!, {
        theme: theme === "light" ? THEME_LIGHT_ID : THEME_DARK_ID,
        readOnly: true, renderSideBySide: false, automaticLayout: true, minimap: { enabled: false },
      });
      const before = monaco.editor.createModel(original, language);
      const after = monaco.editor.createModel(modified, language);
      diff.setModel({ original: before, modified: after });
      dispose = () => {
        diff.setModel(null);
        diff.dispose();
        before.dispose();
        after.dispose();
      };
    });
    return () => {
      cancelAnimationFrame(frame);
      dispose?.();
    };
  }, [theme, original, modified, language]);
  return <>
    <div style={{ marginTop: 10, color: "var(--wl-text-secondary)", fontSize: 12 }}>原内容 → 本次修改</div>
    <div ref={host} style={{ height: "36vh" }} />
  </>;
}
