import { useId } from "react";
import { useBranches, useBranchId } from "../hooks.ts";
import { useKit } from "../provider.tsx";
import { en } from "../strings/en.ts";

export function BranchPicker({ className }: { className?: string }) {
  const { branch } = useKit();
  const { data, error } = useBranches();
  const selected = useBranchId();
  const name = useId();
  if (error) return <p role="alert">{en.loadFailed}</p>;
  if (!data) return <p role="status">{en.loading}</p>;
  return (
    <fieldset className={className} data-nomli-part="branch-picker">
      <legend>{en.branchPickerLabel}</legend>
      {data.map((b) => (
        <label key={b.id} data-nomli-part="branch">
          <input
            type="radio"
            name={name}
            checked={b.id === selected}
            onChange={() => branch.set(b.id)}
          />
          <span data-nomli-part="branch-name">{b.name}</span>{" "}
          <span data-nomli-part="branch-status" data-open={String(b.isOpenNow)}>
            {b.isOpenNow ? en.openNow : en.closed}
          </span>
        </label>
      ))}
    </fieldset>
  );
}
