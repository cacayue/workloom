export function decodeSseFrame<T>(schema: { parse(value: unknown): T }, data: string): T {
  return schema.parse(JSON.parse(data));
}
