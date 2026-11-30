/** A short note below the paper: how to use the page, and what the witness is. */
export function AboutPage() {
  return (
    <section className="about-page" aria-labelledby="about-page-title">
      <h2 id="about-page-title" className="about-page__title">
        About this page
      </h2>
      <p>
        Pick a roll of paper, press PLAY, and watch what the agent did, what the witness saw, and
        what the agent said about it.
      </p>
      <p>The witness is a check of the files on disk, taken outside the agent's own account, on the same machine.</p>
      <p>
        The witness compares the folder at the start and at the end of each turn, so a change made
        and undone inside one turn is not seen. A change a person makes during a turn looks the same
        as one the agent makes. Files in node_modules, __pycache__ and .venv are not checked.
      </p>
    </section>
  );
}
