// Tests for scripts/scan.mjs, run against in-memory sources and against files in a temporary directory.
// Run from the repository root: node --test skills/ui-design/tests/*.test.mjs

import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, describe, it } from 'node:test';

import { MAX_FILE_BYTES, isTitleCase, main, scanPaths, scanTexts } from '../scripts/scan.mjs';

function scan(files) {
  return scanTexts(Object.entries(files).map(([path, text]) => ({ path, text })));
}

function checksOf(result) {
  return result.candidates.map((candidate) => `${candidate.rule} ${candidate.check}`);
}

function found(files, rule, check) {
  return scan(files).candidates.filter((candidate) => candidate.rule === rule && candidate.check === check);
}

function assertFound(files, rule, check, expectedMatch) {
  const matches = found(files, rule, check);
  assert.ok(matches.length > 0, `expected ${rule} ${check}, got ${JSON.stringify(checksOf(scan(files)))}`);
  if (expectedMatch !== undefined) {
    assert.ok(
      matches.some((candidate) => candidate.match.includes(expectedMatch)),
      `expected a ${rule} ${check} match containing ${expectedMatch}, got ${JSON.stringify(matches.map((candidate) => candidate.match))}`,
    );
  }
}

function assertNotFound(files, rule, check) {
  const matches = found(files, rule, check);
  assert.deepEqual(matches, [], `unexpected ${rule} ${check}`);
}

describe('result', () => {
  it('reports the file, line, match and trimmed source text', () => {
    const result = scan({ 'src/a.css': '.x {\n  color: #6366f1;\n}\n' });
    assert.equal(result.version, 1);
    assert.equal(result.filesScanned, 1);
    assert.deepEqual(result.candidates, [{ rule: 'C1', check: 'purple-color', file: 'src/a.css', line: 2, match: '#6366f1', text: 'color: #6366f1;' }]);
    assert.deepEqual(result.summary, { C1: 1 });
    assert.deepEqual(result.allowed, []);
  });

  it('ignores unsupported files', () => {
    const result = scan({ 'README.md': 'Transform your workflow', 'data.json': '{"color": "#6366f1"}' });
    assert.equal(result.filesScanned, 0);
    assert.deepEqual(result.candidates, []);
  });

  it('sorts candidates by file, line and rule, and counts them by rule', () => {
    const result = scan({
      'b.css': '.a { color: #6366f1; }\n',
      'a.html': '<p class="rounded-2xl text-indigo-500">x</p>\n',
    });
    assert.deepEqual(
      result.candidates.map((candidate) => `${candidate.file}:${candidate.line} ${candidate.rule}`),
      ['a.html:1 C1', 'a.html:1 S2', 'b.css:1 C1'],
    );
    assert.deepEqual(result.summary, { C1: 2, S2: 1 });
  });

  it('reports one candidate per check and line', () => {
    const [candidate, ...rest] = found({ 'a.html': '<div class="rounded-2xl rounded-3xl md:rounded-2xl">x</div>' }, 'S2', 'radius-signature');
    assert.deepEqual(rest, []);
    assert.equal(candidate.match, 'rounded-2xl, rounded-3xl');
  });

  it('truncates long source lines', () => {
    const [candidate] = found({ 'a.css': `.a { color: #6366f1; ${'x'.repeat(300)} }` }, 'C1', 'purple-color');
    assert.equal(candidate.text.length, 160);
    assert.ok(candidate.text.endsWith('…'));
  });
});

describe('comments and allow markers', () => {
  it('skips comment lines and block comments', () => {
    const css = '/* color: #6366f1; */\n/*\n  .a { color: #6366f1; }\n*/\n// rounded-2xl\n';
    assert.deepEqual(scan({ 'a.scss': css }).candidates, []);
    assert.deepEqual(scan({ 'a.html': '<!--\n<div class="rounded-2xl"></div>\n-->' }).candidates, []);
    assert.deepEqual(scan({ 'a.tsx': '{/* <div className="rounded-2xl" /> */}' }).candidates, []);
  });

  it('allows the next line of code after a marker comment', () => {
    const result = scan({ 'a.css': ':root {\n  /* ui-design-allow: C1 brand guidelines */\n\n  --primary: #6d28d9;\n}\n' });
    assert.deepEqual(result.candidates, []);
    assert.equal(result.allowed.length, 1);
    assert.equal(result.allowed[0].rule, 'C1');
    assert.equal(result.allowed[0].line, 4);
    assert.equal(result.allowed[0].reason, 'brand guidelines');
  });

  it('allows the line of a trailing marker, for the listed rules only', () => {
    const result = scan({ 'a.html': '<div class="rounded-2xl text-indigo-600"></div> <!-- ui-design-allow: S2 brief asks for soft cards -->' });
    assert.deepEqual(checksOf(result), ['C1 purple-color']);
    assert.deepEqual(
      result.allowed.map((entry) => [entry.rule, entry.reason]),
      [['S2', 'brief asks for soft cards']],
    );
  });

  it('accepts several rules in one marker', () => {
    const result = scan({ 'a.tsx': '// ui-design-allow: C1, S2 brand\n<div className="rounded-2xl text-indigo-600" />' });
    assert.deepEqual(result.candidates, []);
    assert.deepEqual(result.allowed.map((entry) => entry.rule).sort(), ['C1', 'S2']);
  });

  it('allows a whole-scan check from a marker in any file', () => {
    const result = scan({
      'a.css': '@keyframes rise { from { opacity: 0 } }',
      'b.css': '/* ui-design-allow: M4 decorative loop disabled elsewhere */',
    });
    assert.deepEqual(result.candidates, []);
    assert.equal(result.allowed[0].rule, 'M4');
  });
});

describe('color', () => {
  it('C1: purple, violet and indigo classes and values', () => {
    assertFound({ 'a.html': '<a class="hover:bg-indigo-600">x</a>' }, 'C1', 'purple-color', 'bg-indigo-600');
    assertFound({ 'a.css': '.a { color: rgb(139 92 246); }' }, 'C1', 'purple-color', 'rgb(139 92 246)');
    assertFound({ 'a.css': '@theme { --color-primary: oklch(58.5% 0.233 277.117); }' }, 'C1', 'purple-color', 'oklch');
    assertNotFound({ 'a.css': '.a { color: #3b82f6; background: #2563eb; }' }, 'C1', 'purple-color');
    assertNotFound({ 'a.html': '<p>&#8212;</p>' }, 'C1', 'purple-color');
  });

  it('C2: purple gradients, not other gradients', () => {
    assertFound({ 'a.html': '<div class="bg-gradient-to-r from-violet-500 to-blue-500"></div>' }, 'C2', 'purple-gradient', 'from-violet-500');
    assertFound({ 'a.css': '.a { background: linear-gradient(90deg, #8b5cf6, #3b82f6); }' }, 'C2', 'purple-gradient', '#8b5cf6');
    assertNotFound({ 'a.css': '.a { background: linear-gradient(#f59e0b, #ef4444); }' }, 'C2', 'purple-gradient');
    assertNotFound({ 'a.css': '.a { background: linear-gradient(90deg, #8b5cf6, #3b82f6); }' }, 'C1', 'purple-color');
  });

  it('C3: gradient text', () => {
    assertFound({ 'a.html': '<h1 class="bg-clip-text text-transparent">x</h1>' }, 'C3', 'gradient-text', 'bg-clip-text');
    assertFound({ 'a.css': '.a { -webkit-background-clip: text; }' }, 'C3', 'gradient-text');
    assertFound({ 'a.tsx': "const s = { WebkitTextFillColor: 'transparent' };" }, 'C3', 'gradient-text');
  });

  it('C4: colored shadows and glows', () => {
    assertFound({ 'a.html': '<div class="shadow-lg shadow-indigo-500/50"></div>' }, 'C4', 'colored-shadow', 'shadow-indigo-500');
    assertFound({ 'a.css': '.a { box-shadow: 0 0 40px #22d3ee; }' }, 'C4', 'colored-shadow', '#22d3ee');
    assertFound({ 'a.css': ':root { --shadow-glow: 0 0 24px rgba(99, 102, 241, 0.6); }' }, 'C4', 'colored-shadow');
    assertNotFound({ 'a.css': '.a { box-shadow: 0 1px 2px rgba(0, 0, 0, 0.08); }' }, 'C4', 'colored-shadow');
  });

  it('C6: left border bars, not hairlines', () => {
    assertFound({ 'a.html': '<div class="border-l-4 border-emerald-500"></div>' }, 'C6', 'left-border-bar', 'border-l-4');
    assertFound({ 'a.css': '.a { border-left: 3px solid var(--accent); }' }, 'C6', 'left-border-bar');
    assertFound({ 'a.tsx': "const s = { borderLeft: '4px solid red' };" }, 'C6', 'left-border-bar');
    assertNotFound({ 'a.css': '.a { border-left: 1px solid var(--rule); }' }, 'C6', 'left-border-bar');
  });
});

describe('typography', () => {
  it('T1: default typefaces first in a stack, imported or loaded', () => {
    assertFound({ 'a.css': 'body { font-family: "Inter", sans-serif; }' }, 'T1', 'default-font', 'Inter');
    assertFound({ 'a.css': '@theme { --font-sans: system-ui, sans-serif; }' }, 'T1', 'default-font', 'system-ui');
    assertFound({ 'tailwind.config.js': "fontFamily: { sans: ['Roboto', 'sans-serif'] }," }, 'T1', 'default-font', 'Roboto');
    assertFound({ 'a.tsx': "import { Inter, Fraunces } from 'next/font/google';" }, 'T1', 'default-font', 'Inter');
    assertFound({ 'a.ts': "import '@fontsource-variable/inter';" }, 'T1', 'default-font', 'inter');
    assertFound({ 'a.tsx': "import { GeistSans } from 'geist/font/sans';" }, 'T1', 'default-font', 'Geist');
    assertFound({ 'a.html': '<link href="https://fonts.googleapis.com/css2?family=Fraunces&amp;family=Inter:wght@400" rel="stylesheet">' }, 'T1', 'default-font', 'Inter');
    assertNotFound({ 'a.css': 'body { font-family: "Fraunces", Arial, sans-serif; }' }, 'T1', 'default-font');
    assertNotFound({ 'a.css': '.a { font: 400 1rem/1.5 "Source Serif 4", serif; }' }, 'T1', 'default-font');
  });

  it('T2: the next most common typefaces', () => {
    assertFound({ 'a.css': 'h1 { font-family: "Space Grotesk", sans-serif; }' }, 'T2', 'fallback-font', 'Space Grotesk');
    assertFound({ 'a.tsx': "import { Plus_Jakarta_Sans } from 'next/font/google';" }, 'T2', 'fallback-font', 'Plus Jakarta Sans');
  });

  it('T4: tracked uppercase eyebrows, in classes, CSS and CSS-in-JS', () => {
    assertFound({ 'a.html': '<p class="text-xs uppercase tracking-widest">Features</p>' }, 'T4', 'eyebrow-label', 'tracking-widest');
    assertFound({ 'a.css': '.eyebrow {\n  text-transform: uppercase;\n  letter-spacing: .12em;\n}' }, 'T4', 'eyebrow-label');
    assert.equal(found({ 'a.css': '.eyebrow {\n  text-transform: uppercase;\n  letter-spacing: .12em;\n}' }, 'T4', 'eyebrow-label')[0].line, 2);
    assertFound({ 'a.ts': "const eyebrow = { textTransform: 'uppercase', letterSpacing: '0.1em' };" }, 'T4', 'eyebrow-label');
    assertNotFound({ 'a.css': '.a { text-transform: uppercase; letter-spacing: 0; }' }, 'T4', 'eyebrow-label');
    assertNotFound({ 'a.html': '<p class="uppercase">x</p>' }, 'T4', 'eyebrow-label');
  });

  it('T5: zero-padded numbering', () => {
    assertFound({ 'a.html': '<span class="step">01</span>' }, 'T5', 'zero-padded-number', '01');
    assertFound({ 'a.css': 'ol { list-style: decimal-leading-zero; }' }, 'T5', 'zero-padded-number');
    assertNotFound({ 'a.ts': "const month = '01';" }, 'T5', 'zero-padded-number');
  });

  it('T6: meta separators, arrows and small monospace labels', () => {
    assertFound({ 'a.html': '<p>Design · Build · Ship</p>' }, 'T6', 'meta-separator');
    assertFound({ 'a.html': '<span>A</span><span>&middot;</span><span>B</span>' }, 'T6', 'meta-separator');
    assertFound({ 'a.html': '<a href="/docs">Read the docs →</a>' }, 'T6', 'arrow', '→');
    assertFound({ 'a.css': 'a::after { content: "→"; }' }, 'T6', 'arrow');
    assertFound({ 'a.html': '<span class="font-mono text-xs">v2.1</span>' }, 'T6', 'mono-label');
    assertFound({ 'a.css': '.tag { font-family: "JetBrains Mono", monospace; font-size: 11px; }' }, 'T6', 'mono-label');
    assertNotFound({ 'a.html': '<code class="font-mono">npm i</code>' }, 'T6', 'mono-label');
  });
});

describe('layout, surfaces and effects', () => {
  it('L2: pill badge copy', () => {
    assertFound({ 'a.html': '<span class="rounded-full px-3 text-xs">New</span>' }, 'L2', 'pill-badge', 'New');
    assertFound({ 'a.html': '<span>Introducing Flows 2.0</span>' }, 'L2', 'pill-badge');
    assertNotFound({ 'a.ts': "if (status === 'new') {}" }, 'L2', 'pill-badge');
  });

  it('S2, S3, S5, S6: framework signatures', () => {
    const html = '<div class="rounded-3xl shadow-xl backdrop-blur-md bg-slate-900 p-6 border">x</div>';
    const checks = checksOf(scan({ 'a.html': html }));
    for (const check of ['S2 radius-signature', 'S3 default-shadow', 'S5 glassmorphism', 'S6 class-signature']) {
      assert.ok(checks.includes(check), `missing ${check} in ${checks}`);
    }
    assertFound({ 'a.css': '.card { box-shadow: 0 10px 15px rgba(0, 0, 0, 0.1); }' }, 'S3', 'default-shadow');
    assertFound({ 'a.css': '.panel { backdrop-filter: blur(12px); }' }, 'S5', 'glassmorphism');
    assertNotFound({ 'a.html': '<div class="rounded-lg shadow-sm">x</div>' }, 'S2', 'radius-signature');
    assertNotFound({ 'a.html': '<div class="p-6">x</div>' }, 'S6', 'class-signature');
  });

  it('M1: blooms, blurred blobs, mesh backgrounds and glowing text', () => {
    assertFound({ 'a.html': '<div class="absolute blur-3xl rounded-full bg-fuchsia-500"></div>' }, 'M1', 'glow-or-bloom', 'blur-3xl');
    assertFound({ 'a.css': '.blob { filter: blur(80px); }' }, 'M1', 'glow-or-bloom');
    assertFound({ 'a.css': '.hero { background-image: var(--aurora); }' }, 'M1', 'glow-or-bloom');
    assertFound({ 'a.css': 'h1 { text-shadow: 0 0 20px #22d3ee; }' }, 'M1', 'glow-or-bloom');
    assertNotFound({ 'a.css': '.a { filter: blur(4px); }' }, 'M1', 'glow-or-bloom');
  });

  it('M3: bounce easing and count-up', () => {
    assertFound({ 'a.html': '<div class="animate-bounce"></div>' }, 'M3', 'bounce-easing');
    assertFound({ 'a.css': '.a { transition: transform .3s cubic-bezier(.34, 1.56, .64, 1); }' }, 'M3', 'bounce-easing');
    assertFound({ 'a.ts': "gsap.to(el, { ease: 'back.out(1.7)' });" }, 'M3', 'bounce-easing');
    assertNotFound({ 'a.css': '.a { transition: opacity .2s cubic-bezier(.2, 0, 0, 1); }' }, 'M3', 'bounce-easing');
    assertFound({ 'a.tsx': "import CountUp from 'react-countup';" }, 'M3', 'count-up');
  });

  it('M3: the same reveal animation on three sections or more', () => {
    const page = '<section data-aos="fade-up"></section>\n<section data-aos="fade-up"></section>\n';
    assertNotFound({ 'a.html': page }, 'M3', 'repeated-reveal');
    const result = scan({ 'a.html': page, 'b.html': '<section class="animate-fade-in-up"></section>' });
    assert.equal(result.candidates.filter((candidate) => candidate.check === 'repeated-reveal').length, 3);
  });

  it('M4: motion without reduced-motion handling anywhere in the scan', () => {
    assertFound({ 'a.css': '@keyframes rise { from { opacity: 0 } }' }, 'M4', 'reduced-motion', '@keyframes');
    assertNotFound({ 'a.css': '@keyframes rise { from { opacity: 0 } }', 'b.css': '@media (prefers-reduced-motion: reduce) { * { animation: none; } }' }, 'M4', 'reduced-motion');
    assertNotFound({ 'a.html': '<div class="animate-pulse motion-reduce:animate-none"></div>' }, 'M4', 'reduced-motion');
    assertNotFound({ 'a.css': '.a { transition: color .2s; }' }, 'M4', 'reduced-motion');
  });
});

describe('icons', () => {
  it('I1: emojis in copy', () => {
    assertFound({ 'a.html': '<li>🚀 Fast setup</li>' }, 'I1', 'emoji', '🚀');
    assertFound({ 'a.ts': "const icon = '❤️';" }, 'I1', 'emoji');
    assertNotFound({ 'a.html': '<footer>© 2026 Company™</footer>' }, 'I1', 'emoji');
  });

  it('I2: mixed icon sets, and lucide alone', () => {
    const mixed = scan({ 'a.tsx': "import { X } from 'lucide-react';", 'b.tsx': "import { FaBeer } from 'react-icons/fa';" });
    assert.deepEqual(
      mixed.candidates.filter((candidate) => candidate.rule === 'I2').map((candidate) => candidate.check),
      ['mixed-icon-sets', 'mixed-icon-sets'],
    );
    assertFound({ 'a.tsx': "import { X } from 'lucide-react';" }, 'I2', 'lucide-default');
    assertNotFound({ 'a.tsx': "import { XMarkIcon } from '@heroicons/react/24/outline';" }, 'I2', 'lucide-default');
    const twoSubsets = scan({ 'a.tsx': "import { FaBeer } from 'react-icons/fa';\nimport { MdHome } from 'react-icons/md';" });
    assert.equal(twoSubsets.candidates.filter((candidate) => candidate.check === 'mixed-icon-sets').length, 2);
  });
});

describe('copy and data', () => {
  it('W1: marketing verbs in copy, not in code', () => {
    assertFound({ 'a.html': '<h1>Transform your workflow</h1>' }, 'W1', 'marketing-verb', 'Transform');
    assertFound({ 'a.html': '<p>\n  A seamless way to plan\n</p>' }, 'W1', 'marketing-verb', 'seamless');
    assertFound({ 'a.ts': "const title = 'Unlock the power of data';" }, 'W1', 'marketing-verb', 'Unlock');
    assertNotFound({ 'a.css': '.a { transform: translateY(2px); }' }, 'W1', 'marketing-verb');
    assertNotFound({ 'a.tsx': "<div style={{ transition: 'transform 200ms ease' }} />" }, 'W1', 'marketing-verb');
  });

  it('W3: generic button labels', () => {
    assertFound({ 'a.html': '<button type="submit">Submit</button>' }, 'W3', 'generic-label', 'Submit');
    assertFound({ 'a.html': '<a class="btn">Get Started</a>' }, 'W3', 'generic-label');
    assertFound({ 'a.html': '<input type="submit">' }, 'W3', 'generic-label');
    assertFound({ 'a.ts': "const labels = { send: 'Submit' };" }, 'W3', 'generic-label');
    assertNotFound({ 'a.html': '<input type="submit" value="Send the invoice">' }, 'W3', 'generic-label');
    assertNotFound({ 'a.ts': "if (response.statusText === 'OK') {}" }, 'W3', 'generic-label');
  });

  it('W4: invented metrics and social proof', () => {
    assertFound({ 'a.html': '<p>Trusted by 10,000+ teams</p>' }, 'W4', 'invented-metric');
    assertFound({ 'a.html': '<span>4.9/5 rating</span>' }, 'W4', 'invented-metric', '4.9/5');
    assertFound({ 'a.html': '<span>3x faster builds</span>' }, 'W4', 'invented-metric');
    assertNotFound({ 'a.html': '<p>[METRIC] teams use it</p>' }, 'W4', 'invented-metric');
  });

  it('W5: placeholder people and companies', () => {
    assertFound({ 'a.tsx': "const author = { name: 'Jane Doe', company: 'Acme Corp' };" }, 'W5', 'placeholder-name', 'Jane Doe');
    assertNotFound({ 'a.tsx': "const author = { name: '[NAME]' };" }, 'W5', 'placeholder-name');
  });

  it('W6: em dashes in copy, not in comments', () => {
    assertFound({ 'a.html': '<p>Fast — and quiet</p>' }, 'W6', 'em-dash');
    assertFound({ 'a.html': '<p>Fast &mdash; and quiet</p>' }, 'W6', 'em-dash');
    assertNotFound({ 'a.ts': '// Fast — and quiet' }, 'W6', 'em-dash');
  });
});

describe('second-wave trap', () => {
  it('X1: cream background with a terracotta accent', () => {
    assertFound({ 'a.css': ':root {\n  --bg: #F4F1EA;\n  --accent: #D97757;\n}' }, 'X1', 'warm-editorial');
    assertNotFound({ 'a.css': ':root {\n  --bg: #F4F1EA;\n  --accent: #1f6f5c;\n}' }, 'X1', 'warm-editorial');
    assertNotFound({ 'a.css': ':root {\n  --highlight: #F4F1EA;\n  --accent: #D97757;\n}' }, 'X1', 'warm-editorial');
  });

  it('X2: near-black background with an acid green or vermilion accent', () => {
    assertFound({ 'a.css': 'body { background: #0b0b0c; }\n.a { color: #a3e635; }' }, 'X2', 'dark-signal', '#a3e635');
    assertFound({ 'a.html': '<body class="bg-neutral-950"><a class="text-lime-400">x</a></body>' }, 'X2', 'dark-signal');
    assertNotFound({ 'a.css': 'body { background: #0b0b0c; }\n.error { color: #ef4444; }' }, 'X2', 'dark-signal');
  });

  it('X3: newspaper columns', () => {
    assertFound({ 'a.css': '.feature-list { column-count: 3; }' }, 'X3', 'newspaper-columns');
  });
});

describe('craft rules', () => {
  it('P1: centered paragraphs', () => {
    assertFound({ 'a.html': '<p class="mx-auto text-center">Long text</p>' }, 'P1', 'centered-paragraph');
    assertFound({ 'a.css': '.intro p { text-align: center; }' }, 'P1', 'centered-paragraph');
    assertNotFound({ 'a.css': 'h1 { text-align: center; }' }, 'P1', 'centered-paragraph');
  });

  it('P2: bold body text', () => {
    assertFound({ 'a.html': '<p class="font-semibold">x</p>' }, 'P2', 'bold-body');
    assertFound({ 'a.css': 'body { font-weight: 600; }' }, 'P2', 'bold-body');
    assertNotFound({ 'a.css': 'body { font-weight: 400; }\nstrong { font-weight: 700; }' }, 'P2', 'bold-body');
  });

  it('P3: loose heading line height', () => {
    assertFound({ 'a.html': '<h1 class="text-5xl leading-relaxed">x</h1>' }, 'P3', 'loose-heading');
    assertFound({ 'a.css': 'h1, h2 { line-height: 1.5; }' }, 'P3', 'loose-heading');
    assertNotFound({ 'a.css': 'h1 { line-height: 1.1; }\np { line-height: 1.6; }' }, 'P3', 'loose-heading');
  });

  it('P4: title case in copy', () => {
    assertFound({ 'a.html': '<button>Save Changes</button>' }, 'P4', 'title-case', 'Save Changes');
    assertNotFound({ 'a.html': '<button>Save changes</button>' }, 'P4', 'title-case');
    assert.equal(isTitleCase('Terms of Service'), true);
    assert.equal(isTitleCase('API keys'), false);
    assert.equal(isTitleCase('Save'), false);
    assert.equal(isTitleCase('Ready to start?'), false);
  });

  it('P8: pure grays', () => {
    assertFound({ 'a.css': ':root { --muted: #888888; }' }, 'P8', 'pure-gray', '#888888');
    assertFound({ 'a.html': '<p class="text-neutral-500">x</p>' }, 'P8', 'pure-gray');
    assertNotFound({ 'a.css': ':root { --muted: #858a94; --black: #000; --white: #fff; }' }, 'P8', 'pure-gray');
  });

  it('P10: black text on a colored background', () => {
    assertFound({ 'a.html': '<span class="bg-amber-300 text-black">x</span>' }, 'P10', 'black-on-color');
    assertFound({ 'a.css': '.tag { background: #f59e0b; color: #000; }' }, 'P10', 'black-on-color');
    assertNotFound({ 'a.css': '.tag { background: #f59e0b; color: #4a2a03; }' }, 'P10', 'black-on-color');
  });

  it('P13: controls with vertical padding not smaller than horizontal', () => {
    assertFound({ 'a.html': '<button class="py-4 px-2">x</button>' }, 'P13', 'tall-padding', 'py-4 px-2');
    assertFound({ 'a.html': '<button class="p-3">x</button>' }, 'P13', 'tall-padding');
    assertFound({ 'a.css': '.btn-primary { padding: 12px; }' }, 'P13', 'tall-padding');
    assertNotFound({ 'a.html': '<button class="px-4 py-2 sm:py-6">x</button>' }, 'P13', 'tall-padding');
    assertNotFound({ 'a.css': '.btn { padding: 8px 16px; }' }, 'P13', 'tall-padding');
    assertNotFound({ 'a.css': '.card { padding: 24px; }' }, 'P13', 'tall-padding');
  });

  it('P16: placeholders in a file without labels', () => {
    assertFound({ 'a.html': '<input type="email" placeholder="Email">' }, 'P16', 'placeholder-label');
    assertNotFound({ 'a.html': '<label for="e">Email</label>\n<input id="e" placeholder="name@company.com">' }, 'P16', 'placeholder-label');
  });

  it('P19: numbers in table cells without right alignment', () => {
    assertFound({ 'a.html': '<td>1,234.50</td>' }, 'P19', 'unaligned-number', '1,234.50');
    assertFound({ 'a.html': '<td class="px-2">€ 99</td>' }, 'P19', 'unaligned-number');
    assertNotFound({ 'a.html': '<td class="text-right tabular-nums">1,234.50</td>' }, 'P19', 'unaligned-number');
    assertNotFound({ 'a.html': '<td>Paris</td>' }, 'P19', 'unaligned-number');
  });
});

describe('files on disk', () => {
  const sandbox = mkdtempSync(join(tmpdir(), 'ui-design-scan-'));
  after(() => {
    rmSync(sandbox, { recursive: true, force: true, maxRetries: 5 });
  });

  function write(root, files) {
    for (const [path, content] of Object.entries(files)) {
      const absolute = join(root, ...path.split('/'));
      mkdirSync(dirname(absolute), { recursive: true });
      writeFileSync(absolute, content);
    }
  }

  it('walks directories, skipping dependencies, builds, hidden folders, tests, stories and minified files', () => {
    const root = join(sandbox, 'walk');
    write(root, {
      'src/app.css': '.a { color: #6366f1; }',
      'src/Button.test.tsx': '<p className="text-indigo-500" />',
      'src/Button.stories.tsx': '<p className="text-indigo-500" />',
      'src/vendor.min.css': '.a { color: #6366f1; }',
      'src/types.d.ts': "type A = 'Jane Doe';",
      'node_modules/x/a.css': '.a { color: #6366f1; }',
      'dist/a.css': '.a { color: #6366f1; }',
      '.next/a.css': '.a { color: #6366f1; }',
      'notes.md': 'Transform',
    });
    const result = scanPaths(['.'], root);
    assert.equal(result.filesScanned, 1);
    assert.deepEqual(
      result.candidates.map((candidate) => candidate.file),
      ['src/app.css'],
    );
    assert.deepEqual(result.warnings, []);
  });

  it('scans a skipped file named explicitly, and warns on unsupported ones', () => {
    const root = join(sandbox, 'explicit');
    write(root, { 'src/Button.test.tsx': '<p className="text-indigo-500" />', 'notes.md': 'x' });
    const result = scanPaths(['src/Button.test.tsx', 'notes.md'], root);
    assert.equal(result.filesScanned, 1);
    assert.equal(result.candidates[0].rule, 'C1');
    assert.deepEqual(result.warnings, ['notes.md: unsupported file type, not scanned']);
  });

  it('skips files over the size limit with a warning', () => {
    const root = join(sandbox, 'large');
    write(root, { 'big.css': `/* ${'x'.repeat(MAX_FILE_BYTES)} */` });
    const result = scanPaths(['big.css'], root);
    assert.equal(result.filesScanned, 0);
    assert.match(result.warnings[0], /^big\.css: larger than/);
  });

  it('main: usage errors and output', () => {
    const root = join(sandbox, 'cli');
    write(root, { 'a.css': '.a { color: #6366f1; }' });
    assert.equal(main([], root).status, 1);
    assert.match(main(['--fix'], root).stderr, /unknown option --fix/);
    assert.match(main(['missing.css'], root).stderr, /path not found: missing\.css/);
    assert.equal(main(['--help'], root).status, 0);
    const result = main(['a.css'], root);
    assert.equal(result.status, 0);
    assert.equal(JSON.parse(result.stdout).candidates[0].file, 'a.css');
  });
});
