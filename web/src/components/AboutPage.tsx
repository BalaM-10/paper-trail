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
    </section>
  );
}
