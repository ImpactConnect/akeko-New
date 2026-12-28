export default function WorkspaceLoading() {
  return (
    <div className="mx-auto max-w-7xl animate-pulse space-y-6 py-4" aria-busy="true" aria-label="Loading workspace">
      <div className="h-28 rounded-2xl border bg-card" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="h-24 rounded-xl border bg-card" />
        <div className="h-24 rounded-xl border bg-card" />
        <div className="h-24 rounded-xl border bg-card" />
        <div className="h-24 rounded-xl border bg-card" />
      </div>
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="h-64 rounded-2xl border bg-card lg:col-span-8" />
        <div className="h-64 rounded-2xl border bg-card lg:col-span-4" />
      </div>
    </div>
  );
}
