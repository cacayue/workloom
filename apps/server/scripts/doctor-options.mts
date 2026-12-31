import { parseArgs } from "node:util";
import { z } from "zod";

export const usage = `workloom-doctor status [--json]
workloom-doctor incidents [--since 30m | --from ISO --until ISO] [--limit 20] [--cursor ID] [--json]
workloom-doctor inspect ID [--json]
workloom-doctor inspect --input FILE [--json]
workloom-doctor export ID --output FILE [--json]`;

const timestamp = z.iso.datetime({ offset: true });
const duration = /^([1-9]\d{0,5})(m|h|d)$/;
const unitMs = { m: 60_000, h: 3_600_000, d: 86_400_000 };

export function doctorOptions(args: string[], now: number) {
  const { positionals, values, tokens } = parseArgs({
    args, tokens: true, allowPositionals: true,
    options: {
      since: { type: "string" }, from: { type: "string" }, until: { type: "string" },
      limit: { type: "string" }, cursor: { type: "string" }, json: { type: "boolean" },
      input: { type: "string" }, output: { type: "string" },
    },
  });
  const [command, id] = positionals;
  const options = tokens.filter(t => t.kind === "option").map(t => t.name);
  const json = values.json ?? false;
  function check(count: number, ...allowed: string[]) {
    if (positionals.length !== count || new Set(options).size !== options.length ||
        options.some(name => name !== "json" && !allowed.includes(name))) throw new Error(usage);
  }
  switch (command) {
    case "status":
      check(1);
      return { command, json } as const;
    case "incidents": {
      check(1, "since", "from", "until", "limit", "cursor");
      const limit = z.string().regex(/^[1-9]\d{0,2}$/).transform(Number).pipe(z.int().max(100)).parse(values.limit ?? "20");
      const cursor = values.cursor === undefined ? undefined : z.uuid().parse(values.cursor);
      if (values.from !== undefined || values.until !== undefined) {
        const from = Date.parse(timestamp.parse(values.from));
        const until = Date.parse(timestamp.parse(values.until));
        if (values.since !== undefined || from > until) throw new Error(usage);
        return { command, json, from, until, limit, cursor } as const;
      }
      const match = duration.exec(values.since ?? "30m");
      if (!match) throw new Error(usage);
      const from = now - Number(match[1]) * unitMs[match[2] as keyof typeof unitMs];
      return { command, json, from, until: now, limit, cursor } as const;
    }
    case "inspect":
      if (values.input) {
        check(1, "input");
        return { command, json, input: values.input } as const;
      }
      check(2);
      return { command, json, id: z.uuid().parse(id) } as const;
    case "export":
      check(2, "output");
      if (!values.output) throw new Error(usage);
      return { command, json, id: z.uuid().parse(id), output: values.output } as const;
    default:
      throw new Error(usage);
  }
}
