import { Menu } from "@nomli/kit";
import { en } from "../strings";

export default function OurMenu() {
  return (
    <section>
      <h1>{en.menuHeading}</h1>
      <Menu className="menu" />
    </section>
  );
}
