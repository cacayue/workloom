import { Link } from "@tanstack/react-router";

export function NotFoundView() {
  return (
    <main className="space-y-3 p-4">
      <h2 className="text-sm font-semibold">页面不存在</h2>
      <Link className="text-xs text-blue underline" to="/">
        返回首页
      </Link>
    </main>
  );
}
