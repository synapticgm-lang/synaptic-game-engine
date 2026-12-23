/**
 * Read-only scanners for the gm-turn edge tree. Tests import these; nothing here writes files.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

export const ROOT = path.join(__dirname, '..', '..', '..');
export const GM_TURN_DIR = path.join(ROOT, 'supabase', 'functions', 'gm-turn');
export const SHARED_DIR = path.join(ROOT, 'supabase', 'functions', '_shared');
export const SHARED_GM_DIR = path.join(SHARED_DIR, 'gm');

const HAND_STUB_HEADER = /Edge stub|edge stub|Edge Stub|Edge type stub|Runtime helpers stay client-only/;

const NODE_BUILTINS = new Set([
  'fs',
  'path',
  'os',
  'child_process',
  'crypto',
  'process',
  'module',
  'net',
  'tls',
  'http',
  'https',
  'stream',
  'util',
  'events',
  'buffer',
  'url',
  'zlib',
  'assert',
  'worker_threads',
  'fs/promises',
  'path/posix',
  'path/win32',
]);

export function toPosix(p: string): string {
  return p.split(path.sep).join('/');
}

export function walkFiles(dir: string, base = ''): string[] {
  if (!fs.existsSync(dir)) return [];
  const out: string[] = [];
  for (const name of fs.readdirSync(dir)) {
    const abs = path.join(dir, name);
    const rel = base ? `${base}/${name}` : name;
    if (fs.statSync(abs).isDirectory()) out.push(...walkFiles(abs, rel));
    else out.push(toPosix(rel));
  }
  return out;
}

export function readUtf8(abs: string): string {
  return fs.readFileSync(abs, 'utf8');
}

export function isHandStubFile(absPath: string): boolean {
  if (!fs.existsSync(absPath)) return false;
  return HAND_STUB_HEADER.test(readUtf8(absPath).slice(0, 600));
}

function looksLikeRegexStart(src: string, i: number): boolean {
  if (src[i] !== '/') return false;
  let j = i - 1;
  while (j >= 0 && (src[j] === ' ' || src[j] === '\t')) j -= 1;
  if (j < 0) return true;
  const prev = src[j]!;
  return !/[A-Za-z0-9_$)\]'"`]/.test(prev);
}

/** Strip comments, strings, templates, and regex literals so scanners do not match prose. */
export function stripCommentsAndStrings(src: string): string {
  let out = '';
  let i = 0;
  while (i < src.length) {
    const c = src[i]!;
    const n = src[i + 1];
    if (c === '/' && n === '/') {
      i += 2;
      while (i < src.length && src[i] !== '\n') i += 1;
      continue;
    }
    if (c === '/' && n === '*') {
      i += 2;
      while (i < src.length && !(src[i] === '*' && src[i + 1] === '/')) {
        if (src[i] === '\n') out += '\n';
        i += 1;
      }
      i += 2;
      continue;
    }
    if (c === '/' && looksLikeRegexStart(src, i)) {
      out += '/(?:)/';
      i += 1;
      let inClass = false;
      while (i < src.length) {
        if (src[i] === '\\') {
          i += 2;
          continue;
        }
        if (src[i] === '[') inClass = true;
        else if (src[i] === ']') inClass = false;
        else if (src[i] === '/' && !inClass) {
          i += 1;
          while (i < src.length && /[a-z]/i.test(src[i]!)) i += 1;
          break;
        }
        if (src[i] === '\n') break;
        i += 1;
      }
      continue;
    }
    if (c === "'" || c === '"' || c === '`') {
      const quote = c;
      out += '""';
      i += 1;
      while (i < src.length) {
        if (src[i] === '\\') {
          i += 2;
          continue;
        }
        if (src[i] === quote) {
          i += 1;
          break;
        }
        if (quote === '`' && src[i] === '$' && src[i + 1] === '{') {
          out += '${';
          i += 2;
          let depth = 1;
          while (i < src.length && depth > 0) {
            if (src[i] === '{') depth += 1;
            else if (src[i] === '}') depth -= 1;
            if (depth > 0) out += src[i];
            i += 1;
          }
          out += '}';
          continue;
        }
        if (src[i] === '\n') out += '\n';
        i += 1;
      }
      continue;
    }
    out += c;
    i += 1;
  }
  return out;
}

export type ImportSpec = { spec: string; kind: 'from' | 'side' | 'dynamic' | 'json' };

/** Strip comments only; keep string contents so import specifiers stay readable. */
export function stripComments(src: string): string {
  let out = '';
  let i = 0;
  while (i < src.length) {
    const c = src[i]!;
    const n = src[i + 1];
    if (c === '/' && n === '/') {
      i += 2;
      while (i < src.length && src[i] !== '\n') i += 1;
      continue;
    }
    if (c === '/' && n === '*') {
      i += 2;
      while (i < src.length && !(src[i] === '*' && src[i + 1] === '/')) {
        if (src[i] === '\n') out += '\n';
        i += 1;
      }
      i += 2;
      continue;
    }
    if (c === "'" || c === '"' || c === '`') {
      const quote = c;
      out += c;
      i += 1;
      while (i < src.length) {
        out += src[i];
        if (src[i] === '\\') {
          if (i + 1 < src.length) out += src[i + 1];
          i += 2;
          continue;
        }
        if (src[i] === quote) {
          i += 1;
          break;
        }
        i += 1;
      }
      continue;
    }
    out += c;
    i += 1;
  }
  return out;
}

function isTypeOnlyImport(text: string, spec: string): boolean {
  const escaped = spec.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?:import|export)\\s+type\\s+[^;]*?from\\s+['"]${escaped}['"]`).test(text);
}

export function collectImportSpecs(text: string): ImportSpec[] {
  const stripped = stripComments(text);
  const out: ImportSpec[] = [];
  const fromRe = /(?:^|\n)[ \t]*(?:import|export)\s+(?:type\s+)?(?:[^'"\n;]*?\s+from\s+)?["']([^"']+)["']/g;
  const sideRe = /(?:^|\n)[ \t]*import\s+["']([^"']+)["']/g;
  const dynRe = /(?<!typeof\s)(?<![.\w])import\s*\(\s*["']([^"']+)["']\s*\)(?!\s*\.)/g;
  for (const m of stripped.matchAll(fromRe)) {
    const spec = m[1]!;
    out.push({ spec, kind: spec.endsWith('.json') ? 'json' : 'from' });
  }
  for (const m of stripped.matchAll(sideRe)) out.push({ spec: m[1]!, kind: 'side' });
  for (const m of stripped.matchAll(dynRe)) out.push({ spec: m[1]!, kind: 'dynamic' });
  return out;
}

export function jsonImportHasAttribute(text: string, spec: string): boolean {
  const escaped = spec.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`from\\s+['"]${escaped}['"]\\s+with\\s*\\{\\s*type:\\s*['"]json['"]\\s*\\}`).test(text);
}

function resolveRelative(fromFile: string, spec: string): string | null {
  const base = path.resolve(path.dirname(fromFile), spec);
  const candidates = [base, base.endsWith('.ts') || base.endsWith('.json') ? base : `${base}.ts`, path.join(base, 'index.ts')];
  for (const c of candidates) {
    if (fs.existsSync(c) && fs.statSync(c).isFile()) return c;
  }
  return null;
}

export function edgeTsFiles(): string[] {
  const files: string[] = [];
  for (const dir of [GM_TURN_DIR, SHARED_DIR]) {
    for (const rel of walkFiles(dir)) {
      if (rel.endsWith('.ts')) files.push(path.join(dir, rel));
    }
  }
  return files;
}

export function findImportHygieneProblems(files: string[] = edgeTsFiles()): string[] {
  const problems: string[] = [];
  for (const abs of files) {
    const rel = toPosix(path.relative(ROOT, abs));
    const text = readUtf8(abs);
    for (const { spec, kind } of collectImportSpecs(text)) {
      if (spec.startsWith('https://') || spec.startsWith('http://') || spec.startsWith('jsr:') || spec.startsWith('npm:')) {
        continue;
      }
      const bare = spec.replace(/^node:/, '');
      if (NODE_BUILTINS.has(bare) || spec.startsWith('node:')) {
        problems.push(`${rel}: Node-only import ${spec}`);
        continue;
      }
      if (!spec.startsWith('.')) {
        problems.push(`${rel}: bare specifier ${spec}`);
        continue;
      }
      const typeOnly = isTypeOnlyImport(text, spec);
      if (kind === 'json' || spec.endsWith('.json')) {
        if (!jsonImportHasAttribute(text, spec)) {
          problems.push(`${rel}: JSON import ${spec} missing Deno "with { type: 'json' }"`);
        }
      } else if (!spec.endsWith('.ts')) {
        problems.push(`${rel}: relative import ${spec} missing .ts extension`);
      }
      if (!resolveRelative(abs, spec)) {
        problems.push(
          typeOnly
            ? `${rel}: type-only import ${spec} does not resolve (deno check risk)`
            : `${rel}: broken relative import ${spec}`,
        );
      }
    }
  }
  return problems;
}

function functionBodyMask(stripped: string): boolean[] {
  const inFn = Array<boolean>(stripped.length).fill(false);
  let i = 0;
  const n = stripped.length;
  const skipWs = () => {
    while (i < n && /\s/.test(stripped[i]!)) i += 1;
  };
  while (i < n) {
    const rest = stripped.slice(i);
    const fn = rest.match(/^(?:export\s+)?(?:async\s+)?function\b/);
    const arrow = rest.match(/^=>/);
    if (fn || (arrow && i > 0)) {
      if (fn) {
        i += fn[0].length;
        skipWs();
        if (/[A-Za-z_$]/.test(stripped[i] ?? '')) {
          i += 1;
          while (i < n && /[\w$]/.test(stripped[i]!)) i += 1;
        }
      } else {
        i += 2;
      }
      skipWs();
      if (stripped[i] === '(') {
        let depth = 0;
        const paramStart = i;
        while (i < n) {
          if (stripped[i] === '(') depth += 1;
          else if (stripped[i] === ')') {
            depth -= 1;
            if (depth === 0) {
              i += 1;
              break;
            }
          }
          i += 1;
        }
        for (let k = paramStart; k < i; k += 1) inFn[k] = true;
      }
      skipWs();
      // Skip a TypeScript return type (`: Foo | null`, `: { text: string }`) before the body.
      if (stripped[i] === ':') {
        i += 1;
        skipWs();
        if (stripped[i] === '{') {
          // Object return type, then the real body `{`.
          let depth = 0;
          while (i < n) {
            if (stripped[i] === '{') depth += 1;
            else if (stripped[i] === '}') {
              depth -= 1;
              if (depth === 0) {
                i += 1;
                break;
              }
            }
            i += 1;
          }
        } else {
          let angle = 0;
          let paren = 0;
          while (i < n) {
            const ch = stripped[i]!;
            if (ch === '<') angle += 1;
            else if (ch === '>') angle = Math.max(0, angle - 1);
            else if (ch === '(') paren += 1;
            else if (ch === ')') paren = Math.max(0, paren - 1);
            else if (ch === '{' && angle === 0 && paren === 0) break;
            i += 1;
          }
        }
      }
      skipWs();
      if (stripped[i] === '{') {
        let depth = 0;
        const start = i;
        while (i < n) {
          if (stripped[i] === '{') depth += 1;
          else if (stripped[i] === '}') {
            depth -= 1;
            if (depth === 0) {
              i += 1;
              break;
            }
          }
          i += 1;
        }
        for (let k = start; k < i; k += 1) inFn[k] = true;
        continue;
      }
    }
    i += 1;
  }
  return inFn;
}

export function findBootSafetyProblems(files: string[] = edgeTsFiles()): string[] {
  const problems: string[] = [];
  const nodeImport = /(?:from|import)\s+['"](?:node:)?(?:fs|path|os|child_process|process)(?:\/[^'"]*)?['"]/;
  for (const abs of files) {
    const rel = toPosix(path.relative(ROOT, abs));
    const raw = readUtf8(abs);
    if (nodeImport.test(raw)) problems.push(`${rel}: Node-only import at load`);
    const stripped = stripCommentsAndStrings(raw);
    const inFn = functionBodyMask(stripped);
    const top = stripped
      .split('')
      .map((ch, idx) => (inFn[idx] ? (ch === '\n' ? '\n' : ' ') : ch))
      .join('');

    const processHits = [...top.matchAll(/\bprocess(?:\.env|\.cwd|\.argv|\.exit|\.platform)?\b/g)];
    for (const hit of processHits) {
      const at = hit.index ?? 0;
      const before = top.slice(Math.max(0, at - 24), at);
      if (/typeof\s+$/.test(before)) continue;
      problems.push(`${rel}: unguarded process at module top level`);
      break;
    }

    const globalAccess: { name: string; re: RegExp }[] = [
      { name: 'window', re: /\bwindow\s*(?:\.|\[|\?)/g },
      { name: 'document', re: /\bdocument\s*(?:\.|\[|\?)/g },
      { name: 'localStorage', re: /\blocalStorage\b/g },
      { name: 'sessionStorage', re: /\bsessionStorage\b/g },
    ];
    for (const { name, re } of globalAccess) {
      let m: RegExpExecArray | null;
      while ((m = re.exec(top))) {
        const at = m.index;
        const before = top.slice(Math.max(0, at - 24), at);
        if (/typeof\s+$/.test(before)) continue;
        problems.push(`${rel}: browser global ${name} at module top level`);
        break;
      }
    }
  }
  return problems;
}

const SECRET_PATTERNS: { name: string; re: RegExp }[] = [
  { name: 'OpenRouter-style secret', re: /sk-or-v1-[A-Za-z0-9]{16,}/ },
  { name: 'Google API key', re: /AIza[0-9A-Za-z_-]{20,}/ },
  { name: 'NEXT_PUBLIC_ secret prefix', re: /NEXT_PUBLIC_[A-Z0-9_]+/ },
  { name: 'hardcoded OpenRouter assignment', re: /OPENROUTER_API_KEY\s*=\s*['"][^'"]+['"]/ },
  { name: 'hardcoded Gemini assignment', re: /GEMINI_API_KEY\s*=\s*['"][^'"]+['"]/ },
  { name: 'service role literal', re: /SUPABASE_SERVICE_ROLE_KEY\s*=\s*['"][^'"]+['"]/ },
];

export function findSecretProblems(files: string[] = edgeTsFiles()): string[] {
  const problems: string[] = [];
  for (const abs of files) {
    const rel = toPosix(path.relative(ROOT, abs));
    const text = readUtf8(abs);
    for (const { name, re } of SECRET_PATTERNS) {
      if (re.test(text)) problems.push(`${rel}: ${name}`);
    }
  }
  return problems;
}

export function srcTwinForGmDest(dest: string): string | null {
  if (dest === 'README.md') return null;
  if (dest === 'campaignBibleTypes.ts') return path.join(ROOT, 'src', 'data', 'campaigns', 'types.ts');
  if (dest === 'filterLogic.ts') return path.join(ROOT, 'src', 'utils', 'filterLogic.ts');
  if (dest === 'worldOutlines.ts') return path.join(ROOT, 'src', 'data', 'worldOutlines.ts');
  if (dest.startsWith('data/')) return path.join(ROOT, 'src', dest);
  return path.join(ROOT, 'src', 'game', dest);
}

/** Type-position `import('…')` queries. Deno erases these at runtime, but `deno check` still resolves them. */
export function findTypeQueryGaps(): string[] {
  const gaps: string[] = [];
  const re = /import\s*\(\s*['"]([^'"]+)['"]\s*\)\s*\./g;
  for (const abs of edgeTsFiles()) {
    const rel = toPosix(path.relative(ROOT, abs));
    const text = stripComments(readUtf8(abs));
    for (const m of text.matchAll(re)) {
      const spec = m[1]!;
      if (spec.startsWith('@/')) {
        gaps.push(`${rel}: alias type query ${spec}`);
        continue;
      }
      if (!spec.startsWith('.')) continue;
      const resolved = path.resolve(path.dirname(abs), spec.endsWith('.ts') ? spec : `${spec}.ts`);
      if (!fs.existsSync(resolved)) gaps.push(`${rel}: missing type-query target ${spec}`);
    }
  }
  return [...new Set(gaps)].sort();
}

export function findTwinMappingProblems(): string[] {
  const problems: string[] = [];
  for (const dest of walkFiles(SHARED_GM_DIR)) {
    if (dest === 'README.md') continue;
    const abs = path.join(SHARED_GM_DIR, dest);
    if (isHandStubFile(abs)) continue;
    const src = srcTwinForGmDest(dest);
    if (!src || !fs.existsSync(src)) {
      problems.push(`unmapped or missing src twin for ${dest}`);
    }
  }
  return problems;
}

export function runNpmScript(script: string): { status: number | null; stdout: string; stderr: string } {
  const r = spawnSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', script], {
    cwd: ROOT,
    encoding: 'utf8',
    shell: process.platform === 'win32',
    maxBuffer: 8 * 1024 * 1024,
  });
  return { status: r.status, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
}
