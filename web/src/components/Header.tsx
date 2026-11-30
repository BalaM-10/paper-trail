import { isRepoUrl } from "./Footer";

/**
 * The top of the page: the headline, the Git sentence and the printer sentence, then one
 * compact line saying this is a working tool and how to install it. Kept short, so the
 * printer and the paper are in view on a laptop screen; the rest of the words are in
 * "About this page", below the paper. The printer's lid carries the name.
 */
export function Header({ repoUrl }: { repoUrl: string }) {
  return (
    <header className="page-header">
      <h1>Did the agent do what it said?</h1>
      <p className="page-header__lede page-header__tagline">
        Git records what changed. Paper Trail records what the agent claimed, what actually
        happened, and whether the two agree.
      </p>
      <p className="page-header__lede page-header__why">
        Security teams once sent audit logs to a line printer, because a printed page cannot be
        quietly edited. Paper Trail brings that habit back for AI coding agents.
      </p>
      <p className="page-header__tool">
        A working tool for Kiro. Install: <code>pip install .</code> then{" "}
        <code>python -m papertrail init your-project</code>
        {isRepoUrl(repoUrl) && (
          <>
            {" "}
            <a className="page-header__github" href={repoUrl} target="_blank" rel="noopener noreferrer">
              View on GitHub
            </a>
          </>
        )}
      </p>
    </header>
  );
}
