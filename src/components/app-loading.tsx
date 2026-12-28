/** The frame of a page whose data is still on its way, on a first load. */
export function AppLoading() {
  const block = "animate-pulse bg-[var(--surface-muted)] motion-reduce:animate-none";
  return (
    <div className="space-y-6" role="status">
      <span className="sr-only">Loading</span>
      <div className="space-y-2">
        <div className={`h-9 w-52 ${block}`} />
        <div className={`h-4 w-80 max-w-full ${block}`} />
      </div>
      <div className={`h-28 ${block}`} />
      <div className={`h-64 ${block}`} />
    </div>
  );
}
