/** True for a web address the page can link to (VITE_REPO_URL is "#" when it is not set). */
export function isRepoUrl(repoUrl: string): boolean {
  return /^https?:\/\//i.test(repoUrl);
}

/**
 * `repoUrl` comes from VITE_REPO_URL at build time. With no web address
 * there is nothing to link to, so nothing is shown.
 */
export function Footer({ repoUrl }: { repoUrl: string }) {
  if (!isRepoUrl(repoUrl)) return null;
  return (
    <footer className="page-footer">
      <a href={repoUrl} target="_blank" rel="noopener noreferrer">
        View on GitHub
      </a>
    </footer>
  );
}
