import { describe, expect, it } from 'vitest';
import { isSafeRichTextHref } from '@/lib/rich-text';

describe('rich text links', () => {
  it.each([
    'https://example.test/path',
    'http://example.test/path',
    'mailto:admin@example.test',
  ])('accepts safe absolute link %s', value => {
    expect(isSafeRichTextHref(value)).toBe(true);
  });

  it.each([
    'javascript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'file:///etc/passwd',
    '/admin/articles',
    '//example.test/path',
    '',
  ])('rejects unsafe or non-absolute link %s', value => {
    expect(isSafeRichTextHref(value)).toBe(false);
  });
});
