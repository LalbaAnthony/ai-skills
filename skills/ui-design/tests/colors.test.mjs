// Tests for scripts/colors.mjs and scripts/contrast.mjs.
// Run from the repository root: node --test skills/ui-design/tests/*.test.mjs

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { classifySecondWave, contrastRatio, findColors, isPureGray, isPurpleFamily, parseColor, toHsl } from '../scripts/colors.mjs';
import { main, measure } from '../scripts/contrast.mjs';

function rounded(color) {
  return Object.fromEntries(Object.entries(color).map(([key, value]) => [key, Math.round(value * 100) / 100]));
}

describe('parseColor', () => {
  it('parses hex in every length', () => {
    assert.deepEqual(parseColor('#fff'), { r: 255, g: 255, b: 255, a: 1 });
    assert.deepEqual(parseColor('#00000080'), { r: 0, g: 0, b: 0, a: 128 / 255 });
    assert.deepEqual(parseColor('#6366F1'), { r: 99, g: 102, b: 241, a: 1 });
    assert.deepEqual(parseColor('#f008'), { r: 255, g: 0, b: 0, a: 136 / 255 });
  });

  it('parses rgb() and hsl() in comma and space syntax', () => {
    assert.deepEqual(parseColor('rgba(0, 0, 0, .1)'), { r: 0, g: 0, b: 0, a: 0.1 });
    assert.deepEqual(parseColor('rgb(139 92 246 / 50%)'), { r: 139, g: 92, b: 246, a: 0.5 });
    assert.deepEqual(rounded(parseColor('hsl(0, 100%, 50%)')), { r: 255, g: 0, b: 0, a: 1 });
    assert.deepEqual(rounded(parseColor('hsl(120deg 100% 25% / .5)')), { r: 0, g: 127.5, b: 0, a: 0.5 });
  });

  it('parses oklch()', () => {
    const indigo = parseColor('oklch(58.5% 0.233 277.117)');
    assert.ok(isPurpleFamily(indigo));
    assert.deepEqual(rounded(parseColor('oklch(1 0 0)')), { r: 255, g: 255, b: 255, a: 1 });
  });

  it('returns null for what it cannot resolve', () => {
    assert.equal(parseColor('var(--accent)'), null);
    assert.equal(parseColor('rgb(1, 2)'), null);
    assert.equal(parseColor('#12345'), null);
    assert.equal(parseColor('red'), null);
  });
});

describe('findColors', () => {
  it('finds colors in a line, not HTML entities or ids', () => {
    const found = findColors('a { color: #6366f1; border-color: rgb(0 0 0 / 10%); } <p>&#8212;</p> <a href="#main">');
    assert.deepEqual(
      found.map((entry) => entry.value),
      ['#6366f1', 'rgb(0 0 0 / 10%)'],
    );
  });
});

describe('classification', () => {
  it('tells purple, violet and indigo from blue', () => {
    for (const value of ['#6366f1', '#4f46e5', '#8b5cf6', '#a855f7', '#d946ef']) {
      assert.ok(isPurpleFamily(parseColor(value)), value);
    }
    for (const value of ['#3b82f6', '#2563eb', '#ec4899', '#1e1b4b0d']) {
      assert.ok(!isPurpleFamily(parseColor(value)) || parseColor(value).a < 1, value);
    }
    assert.ok(!isPurpleFamily(parseColor('#3b82f6')));
  });

  it('detects pure grays other than black and white', () => {
    assert.ok(isPureGray(parseColor('#888')));
    assert.ok(!isPureGray(parseColor('#000')));
    assert.ok(!isPureGray(parseColor('#fff')));
    assert.ok(!isPureGray(parseColor('#858a94')));
  });

  it('classifies second-wave colors', () => {
    assert.deepEqual(classifySecondWave(parseColor('#F4F1EA')), ['cream']);
    assert.deepEqual(classifySecondWave(parseColor('#D97757')), ['terracotta']);
    assert.deepEqual(classifySecondWave(parseColor('#0b0b0c')), ['near-black']);
    assert.deepEqual(classifySecondWave(parseColor('#a3e635')), ['acid-green']);
    assert.deepEqual(classifySecondWave(parseColor('#ff4f1a')), ['vermilion']);
    assert.deepEqual(classifySecondWave(parseColor('rgba(0, 0, 0, .5)')), []);
  });

  it('computes HSL', () => {
    assert.deepEqual(rounded(toHsl(parseColor('#ff0000'))), { h: 0, s: 1, l: 0.5 });
    assert.equal(Math.round(toHsl(parseColor('#6366f1')).h), 239);
  });
});

describe('contrast', () => {
  it('computes WCAG ratios', () => {
    assert.equal(contrastRatio(parseColor('#000'), parseColor('#fff')), 21);
    assert.equal(Math.floor(contrastRatio(parseColor('#767676'), parseColor('#fff')) * 100) / 100, 4.54);
    assert.equal(contrastRatio(parseColor('#fff'), parseColor('#fff')), 1);
  });

  it('composites a translucent foreground over the background', () => {
    const translucent = contrastRatio(parseColor('rgba(0, 0, 0, 0.5)'), parseColor('#fff'));
    const flattened = contrastRatio(parseColor('rgb(127.5, 127.5, 127.5)'), parseColor('#fff'));
    assert.ok(Math.abs(translucent - flattened) < 1e-9);
  });

  it('measure: truncates the ratio and rates each use', () => {
    assert.deepEqual(measure('#777', 'fff'), {
      foreground: '#777',
      background: 'fff',
      ratio: 4.47,
      normalText: { AA: false, AAA: false },
      largeText: { AA: true, AAA: false },
      nonText: true,
    });
    assert.throws(() => measure('#000', 'rgba(255, 255, 255, .5)'), /background must be opaque/);
    assert.throws(() => measure('var(--x)', '#fff'), /unparsable color/);
  });

  it('main: pairs, usage errors and JSON output', () => {
    const result = main(['#1a1a1a', '#ffffff', 'white', 'black']);
    assert.equal(result.status, 0);
    const output = JSON.parse(result.stdout);
    assert.equal(output.version, 1);
    assert.equal(output.pairs.length, 2);
    assert.equal(output.pairs[1].ratio, 21);
    assert.equal(main([]).status, 1);
    assert.equal(main(['#000']).status, 1);
    assert.match(main(['#000', 'nope']).stderr, /unparsable color: "nope"/);
    assert.equal(main(['--help']).status, 0);
  });
});
