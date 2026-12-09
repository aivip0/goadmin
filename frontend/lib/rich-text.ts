const ALLOWED_TAGS = new Set([
  'a', 'b', 'blockquote', 'br', 'code', 'em', 'h2', 'h3', 'i', 'li', 'ol', 'p', 'pre', 'strong', 'ul',
]);

const BLOCKED_CONTENT_TAGS = new Set([
  'audio', 'button', 'embed', 'form', 'iframe', 'img', 'input', 'math', 'noscript', 'object', 'script',
  'select', 'style', 'svg', 'template', 'textarea', 'video',
]);

const HTML_TAG_PATTERN = /<\s*\/?\s*(?:p|br|h[1-6]|strong|b|em|i|u|s|ul|ol|li|blockquote|code|pre|a|div|span|script|style|iframe|object|embed|svg|math|img|video|audio|form|input|button|table|thead|tbody|tr|td|th|hr)\b[^>]*>/i;

export function isSafeRichTextHref(value: string): boolean {
  try {
    const url = new URL(value.trim());
    return url.protocol === 'http:' || url.protocol === 'https:' || url.protocol === 'mailto:';
  } catch {
    return false;
  }
}

export function richTextPlainText(value: string): string {
  if (!value.trim()) return '';
  const document = new DOMParser().parseFromString(value, 'text/html');
  return document.body.textContent?.trim() ?? '';
}

function plainTextToHTML(value: string): string {
  const document = new DOMParser().parseFromString('', 'text/html');
  const lines = value.replaceAll('\r\n', '\n').replaceAll('\r', '\n').split('\n');
  const root = document.createElement('div');
  for (const line of lines) {
    if (!line.trim()) continue;
    const paragraph = document.createElement('p');
    paragraph.textContent = line.trim();
    root.append(paragraph);
  }
  return root.innerHTML;
}

function cleanNode(node: Node, document: Document): Node | null {
  if (node.nodeType === Node.TEXT_NODE) return document.createTextNode(node.textContent ?? '');
  if (node.nodeType !== Node.ELEMENT_NODE) return null;

  const element = node as Element;
  const tag = element.tagName.toLowerCase();
  if (BLOCKED_CONTENT_TAGS.has(tag)) return null;

  let outputTag = tag;
  if (tag === 'div') outputTag = 'p';
  if (!ALLOWED_TAGS.has(outputTag)) {
    const fragment = document.createDocumentFragment();
    for (const child of Array.from(element.childNodes)) {
      const clean = cleanNode(child, document);
      if (clean) fragment.append(clean);
    }
    return fragment;
  }

  const clean = document.createElement(outputTag);
  if (outputTag === 'a') {
    const href = element.getAttribute('href')?.trim() ?? '';
    if (isSafeRichTextHref(href)) {
      clean.setAttribute('href', href);
      clean.setAttribute('target', '_blank');
      clean.setAttribute('rel', 'noopener noreferrer');
    }
  }
  for (const child of Array.from(element.childNodes)) {
    const childNode = cleanNode(child, document);
    if (childNode) clean.append(childNode);
  }
  return clean;
}

export function sanitizeRichText(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return '';

  const document = new DOMParser().parseFromString('', 'text/html');
  const source = document.createElement('div');
  source.innerHTML = HTML_TAG_PATTERN.test(trimmed) ? trimmed : plainTextToHTML(trimmed);

  const safe = document.createElement('div');
  for (const child of Array.from(source.childNodes)) {
    const clean = cleanNode(child, document);
    if (clean) safe.append(clean);
  }
  return richTextPlainText(safe.innerHTML) ? safe.innerHTML.trim() : '';
}

export function escapeRichText(value: string): string {
  const document = new DOMParser().parseFromString('', 'text/html');
  const element = document.createElement('div');
  element.textContent = value;
  return element.innerHTML;
}
