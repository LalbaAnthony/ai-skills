#!/usr/bin/env node
// WCAG 2 contrast ratios for the ui-design skill, so that the review states measured values instead of
// estimates.
//
// Usage: node scripts/contrast.mjs <foreground> <background> [<foreground> <background>...]
//
// Colors are hex (with or without #), rgb(), hsl(), oklch(), black or white; quote them in the shell, where
// an unquoted # starts a comment. A translucent foreground is composited over its background, which must be
// opaque. Prints one JSON document on stdout. Exits with 1 and a message on stderr on a usage error or an
// unparsable color.

import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { contrastRatio, parseColor } from './colors.mjs';

export const CONTRAST_VERSION = 1;

const USAGE = 'Usage: node scripts/contrast.mjs <foreground> <background> [<foreground> <background>...]';

function readColor(text) {
  const normalized = /^[0-9a-f]{3,8}$/i.test(text) ? `#${text}` : text;
  const color = parseColor(normalized);
  if (!color) {
    throw new Error(`unparsable color: ${JSON.stringify(text)}`);
  }
  return color;
}

// Ratios are truncated, never rounded up: 4.496 is reported as 4.49 and fails 4.5:1.
export function measure(foregroundText, backgroundText) {
  const foreground = readColor(foregroundText);
  const background = readColor(backgroundText);
  if (background.a !== 1) {
    throw new Error(`the background must be opaque: ${JSON.stringify(backgroundText)}`);
  }
  const ratio = contrastRatio(foreground, background);
  return {
    foreground: foregroundText,
    background: backgroundText,
    ratio: Math.floor(ratio * 100) / 100,
    normalText: { AA: ratio >= 4.5, AAA: ratio >= 7 },
    largeText: { AA: ratio >= 3, AAA: ratio >= 4.5 },
    nonText: ratio >= 3,
  };
}

export function main(argv) {
  if (argv.length === 1 && (argv[0] === '--help' || argv[0] === '-h')) {
    return { status: 0, stdout: `${USAGE}\n` };
  }
  if (argv.length === 0 || argv.length % 2 !== 0) {
    return { status: 1, stderr: `${USAGE}\nColors come in foreground and background pairs.\n` };
  }
  try {
    const pairs = [];
    for (let index = 0; index < argv.length; index += 2) {
      pairs.push(measure(argv[index], argv[index + 1]));
    }
    return { status: 0, stdout: `${JSON.stringify({ version: CONTRAST_VERSION, pairs }, null, 2)}\n` };
  } catch (error) {
    return { status: 1, stderr: `contrast: ${error.message}\n` };
  }
}

function isMainModule() {
  if (!process.argv[1]) {
    return false;
  }
  const self = fileURLToPath(import.meta.url);
  const invoked = resolve(process.argv[1]);
  return process.platform === 'win32' ? self.toLowerCase() === invoked.toLowerCase() : self === invoked;
}

if (isMainModule()) {
  const result = main(process.argv.slice(2));
  if (result.stdout) {
    process.stdout.write(result.stdout);
  }
  if (result.stderr) {
    process.stderr.write(result.stderr);
  }
  process.exitCode = result.status;
}
