import { describe, expect, it } from 'vitest';
import { parseChangelog, readChangelog } from '../../scripts/changelog.mjs';

const release = '## [1.2.0-beta.1] - 2026-12-19\n\n### Fixed\n\n- Fix JSX mapping.\n';

describe('published changelog', () => {
  it('keeps unreleased content out of website cards and release notes', () => {
    const source = '# Changelog\n\n## [Unreleased]\n\n### Added\n\n- Work in progress.\n' + release;
    expect(parseChangelog(source.replaceAll('\n', '\r\n'))).toEqual([
      {
        version: '1.2.0-beta.1',
        date: '2026-12-19',
        groups: [{ category: 'Fixed', items: ['Fix JSX mapping.'] }],
        notes: '### Fixed\n\n- Fix JSX mapping.',
      },
    ]);
  });

  it('rejects notes that would produce duplicate version anchors or omit changes', () => {
    expect(() => parseChangelog(release + release)).toThrow('Duplicate changelog version');
    expect(() => parseChangelog(release.replace('- Fix JSX mapping.\n', ''))).toThrow(
      'Empty changelog category',
    );
    expect(() => parseChangelog(release.replace('- Fix JSX mapping.', 'Fix JSX mapping.'))).toThrow(
      'Expected a one-line changelog item',
    );
  });

  it('includes every published beta in the history', async () => {
    const versions = (await readChangelog()).map(({ version }) => version);
    for (let beta = 1; beta <= 9; beta++) {
      expect(versions).toContain('0.1.0-beta.' + beta);
    }
  });
});
