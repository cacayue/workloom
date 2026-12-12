// A mention is not evidence of adoption. Only a matching native report can confirm it.
export function skillReceipt(prompt: string, adopted: readonly string[] = []) {
  const names = new Set(Array.from(prompt.matchAll(/(?:^|\s)\$((?!\d)[\p{L}\p{N}_.-]+)/gu), match => match[1]!));
  for (const name of adopted) names.add(name);
  return names.size ? { skills: Array.from(names, name => ({
    name, status: adopted.includes(name) ? "adopted" : "unknown",
  })) } : null;
}
