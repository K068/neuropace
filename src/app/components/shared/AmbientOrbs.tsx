export function AmbientOrbs() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute np-inset-0 inset-0 overflow-hidden select-none"
    >
      <div className="np-orb-1 absolute -top-20 -left-16 h-72 w-72 rounded-full" />
      <div className="np-orb-2 absolute top-1/3 -right-20 h-80 w-80 rounded-full" />
      <div className="np-orb-3 absolute -bottom-24 left-1/4 h-72 w-72 rounded-full" />
    </div>
  );
}
