import { readFileSync } from "node:fs";
import { extname } from "node:path";

function unescapeTomlBasic(raw: string, multiline: boolean): string {
  let out = "";
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i];
    if (ch !== "\\") {
      out += ch;
      continue;
    }
    i += 1;
    const next = raw[i];
    if (next === undefined) throw new Error("unterminated escape sequence in TOML string");
    if (multiline && (next === "\n" || next === "\r" || next === " " || next === "\t")) {
      while (i < raw.length && (raw[i] === " " || raw[i] === "\t" || raw[i] === "\r" || raw[i] === "\n")) {
        i += 1;
      }
      i -= 1;
      continue;
    }
    switch (next) {
      case "b": out += "\b"; break;
      case "t": out += "\t"; break;
      case "n": out += "\n"; break;
      case "f": out += "\f"; break;
      case "r": out += "\r"; break;
      case '"': out += '"'; break;
      case "\\": out += "\\"; break;
      case "u": {
        const hex = raw.slice(i + 1, i + 5);
        if (!/^[0-9a-fA-F]{4}$/.test(hex)) throw new Error("invalid \\u escape in TOML string");
        out += String.fromCodePoint(Number.parseInt(hex, 16));
        i += 4;
        break;
      }
      case "U": {
        const hex = raw.slice(i + 1, i + 9);
        if (!/^[0-9a-fA-F]{8}$/.test(hex)) throw new Error("invalid \\U escape in TOML string");
        out += String.fromCodePoint(Number.parseInt(hex, 16));
        i += 8;
        break;
      }
      default:
        throw new Error(`unsupported escape \\${next} in TOML string`);
    }
  }
  return out;
}

function parseTomlStringValue(source: string, start: number): { value: string; end: number } {
  const triple = source.slice(start, start + 3);
  if (triple === '"""' || triple === "'''") {
    const isBasic = triple === '"""';
    let idx = start + 3;
    if (source[idx] === "\r" && source[idx + 1] === "\n") idx += 2;
    else if (source[idx] === "\n") idx += 1;
    let cursor = idx;
    while (cursor < source.length) {
      if (isBasic && source[cursor] === "\\") {
        cursor += 2;
        continue;
      }
      if (source.startsWith(triple, cursor)) {
        const raw = source.slice(idx, cursor);
        return { value: isBasic ? unescapeTomlBasic(raw, true) : raw, end: cursor + 3 };
      }
      cursor += 1;
    }
    throw new Error("unterminated multiline TOML string");
  }

  const quote = source[start];
  if (quote !== '"' && quote !== "'") {
    throw new Error("TOML role requires a string developer_instructions field");
  }
  const isBasic = quote === '"';
  let cursor = start + 1;
  while (cursor < source.length) {
    const ch = source[cursor];
    if (ch === "\n" || ch === "\r") throw new Error("unterminated TOML string");
    if (isBasic && ch === "\\") {
      cursor += 2;
      continue;
    }
    if (ch === quote) {
      const raw = source.slice(start + 1, cursor);
      return { value: isBasic ? unescapeTomlBasic(raw, false) : raw, end: cursor + 1 };
    }
    cursor += 1;
  }
  throw new Error("unterminated TOML string");
}

function extractDeveloperInstructions(toml: string): string {
  let i = 0;
  let inTable = false;
  while (i < toml.length) {
    while (i < toml.length && (toml[i] === " " || toml[i] === "\t" || toml[i] === "\r" || toml[i] === "\n")) i += 1;
    if (i >= toml.length) break;
    if (toml[i] === "#") {
      while (i < toml.length && toml[i] !== "\n") i += 1;
      continue;
    }
    if (toml[i] === "[") {
      inTable = true;
      while (i < toml.length && toml[i] !== "\n") i += 1;
      continue;
    }
    const lineStart = i;
    while (i < toml.length && toml[i] !== "=" && toml[i] !== "\n") i += 1;
    if (toml[i] !== "=") {
      while (i < toml.length && toml[i] !== "\n") i += 1;
      continue;
    }
    const key = toml.slice(lineStart, i).trim();
    i += 1;
    while (i < toml.length && (toml[i] === " " || toml[i] === "\t")) i += 1;

    if (!inTable && (key === "developer_instructions" || key === '"developer_instructions"' || key === "'developer_instructions'")) {
      return parseTomlStringValue(toml, i).value;
    }

    if (toml.startsWith('"""', i) || toml.startsWith("'''", i) || toml[i] === '"' || toml[i] === "'") {
      i = parseTomlStringValue(toml, i).end;
    }
    while (i < toml.length && toml[i] !== "\n") i += 1;
  }
  throw new Error("TOML role requires a string developer_instructions field");
}

const path = process.argv[2];
if (process.argv.length !== 3 || !path) {
  console.error("usage: read-pi-role.mts <role-file>");
  process.exit(2);
}

try {
  const text = new TextDecoder("utf-8", { fatal: true }).decode(readFileSync(path));
  const role = extname(path).toLowerCase() === ".toml" ? extractDeveloperInstructions(text) : text;
  if (!role.trim()) throw new Error("role instructions are empty");
  process.stdout.write(`Role boundary:
- This role defines work method and output shape.
- Repository instructions and the caller's task define scope and authority.
- Pi command options define the effective model, tools, sessions, and extensions.
- Status values are complete, partial, blocked, or needs_input.

Role instructions:
${role.trim()}
`);
} catch (error) {
  console.error("read-pi-role:", error instanceof Error ? error.message : error);
  process.exitCode = 2;
}
