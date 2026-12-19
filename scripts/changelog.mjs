import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { URL } from 'node:url';

export const changelogCategories = {
  Added: 'Tính năng mới',
  Changed: 'Thay đổi',
  Deprecated: 'Sắp ngừng hỗ trợ',
  Removed: 'Đã loại bỏ',
  Fixed: 'Sửa lỗi',
  Security: 'Bảo mật',
};

/** @param {string} source */
export function parseChangelog(source) {
  const sections = source.replace(/\r\n/g, '\n').split(/^## /m).slice(1);
  const versions = new Set();
  const releases = sections.flatMap((section) => {
    const [heading = '', ...lines] = section.trimEnd().split('\n');
    if (heading === '[Unreleased]') return [];
    const match = /^\[(\d+\.\d+\.\d+(?:-[\w.-]+)?)\] - (\d{4}-\d{2}-\d{2})$/.exec(heading);
    assert(match?.[1] && match[2], 'Invalid changelog version heading: ' + heading);
    const [, version, date] = match;
    assert(!versions.has(version), 'Duplicate changelog version: ' + version);
    versions.add(version);
    const notes = lines.join('\n').trim();
    assert(notes.startsWith('### '), version + ' needs a category with release notes');
    const groups = notes
      .split(/^### /m)
      .slice(1)
      .map((group) => {
        const [category = '', ...body] = group.trimEnd().split('\n');
        assert(
          Object.hasOwn(changelogCategories, category),
          'Unknown changelog category: ' + category,
        );
        const items = body
          .filter((line) => line.trim())
          .map((line) => {
            assert(line.startsWith('- ') && line.length > 2, 'Expected a one-line changelog item');
            return line.slice(2);
          });
        assert(items.length, 'Empty changelog category: ' + category);
        return { category, items };
      });
    return [{ version, date, groups, notes }];
  });
  assert(releases.length, 'Changelog has no dated releases');
  return releases;
}

export async function readChangelog() {
  return parseChangelog(await readFile(new URL('../CHANGELOG.md', import.meta.url), 'utf8'));
}
