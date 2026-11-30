/**
 * The top of the page: kept to four short blocks, so the printer and the paper are in
 * view on a laptop screen. The rest of the words are in "About this page", below the paper.
 */
export function Header() {
  return (
    <header className="page-header">
      <p className="product-name">Paper Trail</p>
      <p className="page-header__lede page-header__tagline">
        Git records what changed. Paper Trail records what the agent claimed, what actually
        happened, and whether the two agree.
      </p>
      <h1>Did the agent do what it said?</h1>
      <p className="page-header__lede page-header__why">
        Security teams once sent audit logs to a line printer, because a printed page cannot be
        quietly edited. Paper Trail brings that habit back for AI coding agents.
      </p>
    </header>
  );
}
