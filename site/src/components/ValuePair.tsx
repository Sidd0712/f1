import { Num } from "./Num";

const pct = (v: number) => `${Math.round(v * 100)}%`;

export function ValuePair({ model, base, label }: { model: number; base: number | null | undefined; label?: string }) {
  return (
    <span className={model < 0.01 ? "vp lo" : "vp"}>
      <b><Num value={model} format={pct} /></b>
      {base != null && (
        <small>
          {pct(base)}
          {label && <em> {label}</em>}
        </small>
      )}
    </span>
  );
}
