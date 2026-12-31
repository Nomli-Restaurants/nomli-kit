import { Link } from "react-router";
import { en } from "../strings";

export default function Home() {
  return (
    <section>
      <h1>{en.homeHeading}</h1>
      <p>{en.homeLead}</p>
      <Link to="/our-menu">{en.homeCta}</Link>
    </section>
  );
}
