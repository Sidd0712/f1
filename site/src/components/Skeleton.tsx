export function Skeleton({ label = "Loading" }: { label?: string }) {
  return (
    <div className="skel" role="status" aria-label={label}>
      <i className="h" />
      <i style={{ width: "60%" }} />
      <i className="b" />
      <i style={{ width: "80%" }} />
    </div>
  );
}
