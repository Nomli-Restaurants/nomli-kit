import { Link } from "react-router";
import { en } from "../strings";

export default function NotFound() {
  return (
    <section>
      <h1>{en.notFoundHeading}</h1>
      <p>{en.notFoundLead}</p>
      <Link to="/">{en.notFoundHome}</Link>
    </section>
  );
}
