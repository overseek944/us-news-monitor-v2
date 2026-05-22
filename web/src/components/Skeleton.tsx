export function FeedSkeleton() {
  return (
    <ul className="space-y-2.5">
      {Array.from({ length: 5 }).map((_, i) => (
        <li
          key={i}
          className="rounded-lg border border-zinc-800 bg-zinc-900/30 p-4 animate-pulse"
        >
          <div className="flex gap-1.5">
            <div className="h-4 w-12 rounded bg-zinc-800/80" />
            <div className="h-4 w-24 rounded bg-zinc-800/60" />
            <div className="ml-auto h-4 w-12 rounded bg-zinc-800/40" />
          </div>
          <div className="mt-3 h-4 w-3/4 rounded bg-zinc-800/80" />
          <div className="mt-2 h-3 w-full rounded bg-zinc-800/40" />
          <div className="mt-1.5 h-3 w-5/6 rounded bg-zinc-800/40" />
        </li>
      ))}
    </ul>
  );
}
