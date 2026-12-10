type Blocks = { source: string; blocks: readonly string[]; sealedEnd: number; whole: boolean };

// Link definitions and footnotes can change paragraphs that precede them.
const documentSyntax = /^ {0,3}(?:\[[^\]\n]+\]:|<[A-Za-z!?/])|\[\^|\r/m;
function splitMarkdown(source: string, previous?: Blocks): Blocks {
  source = source.replaceAll("\r\n", "\n");
  const append = previous && source.startsWith(previous.source);
  const start = append ? previous.sealedEnd : 0;
  const tail = source.slice(start);
  if ((append && previous.whole) || documentSyntax.test(tail))
    return { source, blocks: [source], sealedEnd: 0, whole: true };

  const blocks = append ? previous.blocks.slice(0, -1) : [];
  let block = 0;
  let blank = false;
  let fence: string | undefined;
  let offset = 0;
  for (const line of tail.split("\n")) {
    const delimiter = /^ {0,3}(`{3,}(?![^`\n]*`)|~{3,})/.exec(line)?.[1];
    if (fence) {
      if (delimiter?.[0] === fence[0] && delimiter.length >= fence.length && line.trim() === delimiter) fence = undefined;
    } else if (!line.trim()) blank = true;
    else {
      // Indented continuations and loose lists must stay in the same Markdown document.
      if (blank && offset > block && offset + line.length < tail.length && !/^(?:[ \t]|(?:[-*+]|\d{1,9}[.)])(?:[ \t]|$))/.test(line)) {
        blocks.push(tail.slice(block, offset));
        block = offset;
      }
      blank = false;
      fence = delimiter;
    }
    offset += line.length + 1;
  }
  blocks.push(tail.slice(block));
  return { source, blocks, sealedEnd: start + block, whole: false };
}

export function createMarkdownSplitter() {
  let previous: Blocks | undefined;
  return (source: string) => (previous = splitMarkdown(source, previous));
}
