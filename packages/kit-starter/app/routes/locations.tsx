import { BranchPicker } from "@nomli/kit";
import { en } from "../strings";

export default function Locations() {
  return (
    <section>
      <h1>{en.locationsHeading}</h1>
      <p>{en.locationsLead}</p>
      <BranchPicker />
    </section>
  );
}
