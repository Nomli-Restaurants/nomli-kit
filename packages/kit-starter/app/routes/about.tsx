import { en } from "../strings";

export default function About() {
  return (
    <section>
      <h1>{en.aboutHeading}</h1>
      <p>{en.aboutLead}</p>
    </section>
  );
}
