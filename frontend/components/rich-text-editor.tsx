'use client';

import { useCallback, useEffect, useId, useRef, useState, type ClipboardEvent, type DragEvent } from 'react';
import {
  Bold, Code2, Italic, Link, List, ListOrdered, Quote, Redo2, Undo2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { escapeRichText, richTextPlainText, sanitizeRichText } from '@/lib/rich-text';

type RichTextEditorProps = {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  error?: string;
  label?: string;
  placeholder?: string;
};

type FormatState = {
  bold: boolean;
  italic: boolean;
  unordered: boolean;
  ordered: boolean;
  block: string;
};

const emptyFormat: FormatState = { bold: false, italic: false, unordered: false, ordered: false, block: 'p' };

function queryCommandState(command: string): boolean {
  try {
    return document.queryCommandState(command);
  } catch {
    return false;
  }
}

function queryBlock(): string {
  try {
    return String(document.queryCommandValue('formatBlock')).toLowerCase() || 'p';
  } catch {
    return 'p';
  }
}

export function RichTextEditor({ value, onChange, disabled = false, error, label = '正文', placeholder = '开始撰写正文…' }: RichTextEditorProps) {
  const editorId = useId();
  const labelId = `${editorId}-label`;
  const helpId = `${editorId}-help`;
  const errorId = `${editorId}-error`;
  const editorRef = useRef<HTMLDivElement>(null);
  const [format, setFormat] = useState<FormatState>(emptyFormat);
  const [empty, setEmpty] = useState(true);
  const [linkMessage, setLinkMessage] = useState('');

  const syncValue = useCallback(() => {
    const editor = editorRef.current;
    if (!editor) return;
    const safe = sanitizeRichText(editor.innerHTML);
    setEmpty(!richTextPlainText(safe));
    onChange(safe);
  }, [onChange]);

  const refreshFormat = useCallback(() => {
    const selection = window.getSelection();
    const editor = editorRef.current;
    if (!selection || !editor || selection.rangeCount === 0 || !editor.contains(selection.anchorNode)) {
      setFormat(emptyFormat);
      return;
    }
    setFormat({
      bold: queryCommandState('bold'),
      italic: queryCommandState('italic'),
      unordered: queryCommandState('unorderedList'),
      ordered: queryCommandState('orderedList'),
      block: queryBlock(),
    });
  }, []);

  useEffect(() => {
    const editor = editorRef.current;
    if (!editor) return;
    const safe = sanitizeRichText(value);
    if (editor.innerHTML !== safe) editor.innerHTML = safe;
    setEmpty(!richTextPlainText(safe));
  }, [value]);

  useEffect(() => {
    const editor = editorRef.current;
    if (!editor) return;
    editor.contentEditable = disabled ? 'false' : 'true';
  }, [disabled]);

  useEffect(() => {
    const onSelectionChange = () => refreshFormat();
    document.addEventListener('selectionchange', onSelectionChange);
    return () => document.removeEventListener('selectionchange', onSelectionChange);
  }, [refreshFormat]);

  function focusEditor() {
    const editor = editorRef.current;
    if (!editor || disabled) return;
    editor.focus();
    document.execCommand('styleWithCSS', false, 'false');
    document.execCommand('defaultParagraphSeparator', false, 'p');
  }

  function run(command: string, argument?: string) {
    if (disabled) return;
    focusEditor();
    document.execCommand(command, false, argument);
    syncValue();
    refreshFormat();
  }

  function formatBlock(tag: string) {
    run('formatBlock', tag);
  }

  function addLink() {
    if (disabled) return;
    setLinkMessage('');
    const href = window.prompt('输入链接地址（http://、https:// 或 mailto:）');
    if (href === null) return;
    if (!/^(https?:\/\/|mailto:)/i.test(href.trim())) {
      setLinkMessage('链接必须使用 http://、https:// 或 mailto:');
      return;
    }
    run('createLink', href.trim());
    const editor = editorRef.current;
    if (!editor) return;
    for (const anchor of Array.from(editor.querySelectorAll('a'))) {
      anchor.target = '_blank';
      anchor.rel = 'noopener noreferrer';
    }
    syncValue();
  }

  function wrapInlineCode() {
    if (disabled) return;
    const selection = window.getSelection();
    const editor = editorRef.current;
    if (!selection || !editor || selection.rangeCount === 0 || selection.isCollapsed ||
      !editor.contains(selection.anchorNode) || !editor.contains(selection.focusNode)) return;
    run('insertHTML', `<code>${escapeRichText(selection.toString())}</code>`);
  }

  function insertSafeHTML(html: string, text: string, event: ClipboardEvent<HTMLDivElement> | DragEvent<HTMLDivElement>) {
    event.preventDefault();
    if (disabled) return;
    focusEditor();
    const safe = sanitizeRichText(html || text);
    const escapedText = escapeRichText(text).replaceAll('\n', '<br>');
    document.execCommand('insertHTML', false, safe || `<p>${escapedText}</p>`);
    syncValue();
    refreshFormat();
  }

  const describedBy = cn(helpId, error && errorId);
  return (
    <div className="rich-text-field">
      <span id={labelId} className="admin-label">{label}</span>
      <div
        role="toolbar"
        aria-label={`${label}格式`}
        aria-controls={editorId}
        className="rich-text-toolbar"
      >
        <select
          className="auth-input rich-text-block-select"
          aria-label="段落格式"
          value={['h2', 'h3', 'blockquote', 'pre'].includes(format.block) ? format.block : 'p'}
          disabled={disabled}
          onChange={event => formatBlock(event.target.value)}
        >
          <option value="p">正文</option>
          <option value="h2">标题 2</option>
          <option value="h3">标题 3</option>
          <option value="blockquote">引用</option>
          <option value="pre">代码块</option>
        </select>
        <span className="rich-text-toolbar-divider" aria-hidden="true" />
        <ToolbarButton label="加粗" pressed={format.bold} disabled={disabled} onClick={() => run('bold')}><Bold /></ToolbarButton>
        <ToolbarButton label="斜体" pressed={format.italic} disabled={disabled} onClick={() => run('italic')}><Italic /></ToolbarButton>
        <ToolbarButton label="无序列表" pressed={format.unordered} disabled={disabled} onClick={() => run('insertUnorderedList')}><List /></ToolbarButton>
        <ToolbarButton label="有序列表" pressed={format.ordered} disabled={disabled} onClick={() => run('insertOrderedList')}><ListOrdered /></ToolbarButton>
        <ToolbarButton label="行内代码" disabled={disabled} onClick={wrapInlineCode}><Code2 /></ToolbarButton>
        <ToolbarButton label="引用" pressed={format.block === 'blockquote'} disabled={disabled} onClick={() => formatBlock('blockquote')}><Quote /></ToolbarButton>
        <ToolbarButton label="添加链接" disabled={disabled} onClick={addLink}><Link /></ToolbarButton>
        <span className="rich-text-toolbar-divider" aria-hidden="true" />
        <ToolbarButton label="撤销" disabled={disabled} onClick={() => run('undo')}><Undo2 /></ToolbarButton>
        <ToolbarButton label="重做" disabled={disabled} onClick={() => run('redo')}><Redo2 /></ToolbarButton>
      </div>
      <div
        id={editorId}
        ref={editorRef}
        role="textbox"
        aria-multiline="true"
        aria-labelledby={labelId}
        aria-describedby={describedBy}
        aria-required="true"
        aria-invalid={error ? 'true' : undefined}
        aria-disabled={disabled || undefined}
        data-empty={empty}
        data-placeholder={placeholder}
        contentEditable={!disabled}
        suppressContentEditableWarning
        className={cn('rich-text-editor', error && 'rich-text-editor-invalid')}
        onInput={syncValue}
        onBlur={() => {
          const editor = editorRef.current;
          if (!editor) return;
          const safe = sanitizeRichText(editor.innerHTML);
          if (safe !== editor.innerHTML) editor.innerHTML = safe;
          syncValue();
          refreshFormat();
        }}
        onKeyDown={event => {
          if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
            event.preventDefault();
            addLink();
          }
        }}
        onPaste={event => insertSafeHTML(event.clipboardData.getData('text/html'), event.clipboardData.getData('text/plain'), event)}
        onDrop={event => insertSafeHTML(event.dataTransfer.getData('text/html'), event.dataTransfer.getData('text/plain'), event)}
      />
      <p id={helpId} className="rich-text-help">支持标题、加粗、斜体、列表、引用、代码和安全链接。仅保存经过清洗的 HTML。</p>
      {linkMessage && <p role="alert" className="rich-text-message">{linkMessage}</p>}
      {error && <p id={errorId} role="alert" className="rich-text-message">{error}</p>}
    </div>
  );
}

function ToolbarButton({ label, pressed, disabled, onClick, children }: {
  label: string;
  pressed?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <Button
      type="button"
      size="icon"
      variant="ghost"
      className={cn('rich-text-tool', pressed && 'rich-text-tool-active')}
      aria-label={label}
      aria-pressed={pressed}
      title={label}
      disabled={disabled}
      onMouseDown={event => event.preventDefault()}
      onClick={onClick}
    >
      {children}
    </Button>
  );
}
