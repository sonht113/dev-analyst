import { it, expect } from 'vitest';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineConfig } from '@devanalyst/core';
import { loadGlossary } from './glossary.js';

it('prioritizes project translations per language and rejects malformed or excluded files', async () => {
  const root = await mkdtemp(join(tmpdir(), 'devanalyst-terms-'));
  const glossary = './terms.json';
  const config = defineConfig({ translation: { glossary } });
  const file = join(root, 'terms.json');
  try {
    await writeFile(
      file,
      JSON.stringify({ 保存: 'Ghi đơn', 受注: { vi: 'Đặt hàng', en: 'Order' } }),
    );
    const lookup = await loadGlossary(root, config);
    expect(lookup(' 保存 ', 'vi')).toBe('Ghi đơn');
    expect(lookup('保存', 'en')).toBe('Save');
    expect(lookup('受注', 'en')).toBe('Order');
    expect(
      (
        await loadGlossary(root, defineConfig({ translation: { glossary, preferGlossary: false } }))
      )('保存', 'vi'),
    ).toBe('Lưu');
    expect(() => defineConfig({ translation: { glossary: '../terms.json' } })).toThrow();
    await expect(
      loadGlossary(
        root,
        defineConfig({ translation: { glossary }, source: { exclude: ['terms.json'] } }),
      ),
    ).rejects.toMatchObject({ code: 'INVALID_CONFIG' });
    for (const invalid of ['{', '[]', '{"保存":{"fr":"test"}}', '{"保存":"x"," 保存 ":"y"}']) {
      await writeFile(file, invalid);
      await expect(loadGlossary(root, config)).rejects.toMatchObject({ code: 'INVALID_CONFIG' });
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
