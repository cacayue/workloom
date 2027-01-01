import { Button } from "@/components/ui/button";

export type RecoveryMessage = {
  title: string;
  detail: string;
  action: string;
  run: () => void;
  pending?: boolean;
};

export function ProjectRecoveryNotice({ message, path }: { message: RecoveryMessage; path?: string | undefined }) {
  const { title, detail, action, run, pending } = message;
  return (
    <section className="flex flex-wrap items-center justify-between gap-3 border-l-2 border-strong pl-3">
      <div aria-live="polite" className="min-w-0 flex-auto space-y-1">
        <h3 className="text-ui font-medium text-primary">{title}</h3>
        {path && <p className="break-all text-meta text-secondary" dir="auto">{path}</p>}
        <p className="text-meta text-secondary">{detail}</p>
      </div>
      <Button size="sm" variant={pending ? "outline" : "ink"} onClick={run}>{action}</Button>
    </section>
  );
}
