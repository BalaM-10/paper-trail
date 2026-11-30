import { StampLegend } from "./StampLegend";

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
      <p className="page-header__lede">
        Pick a roll of paper, press PLAY, and watch what the agent did, what the witness saw, and
        what the agent said about it. The witness is a check of the files on disk, taken outside
        the agent's own account, on the same machine.
      </p>
      <StampLegend />
    </header>
  );
}
