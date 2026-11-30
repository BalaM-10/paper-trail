/*
  What web/index.html says before any script runs: link-preview tags and the noscript
  block (paper-trail-welcome, R7). vite.config.ts fills the placeholders at build time:

    %SITE_URL%   the Pages address, absolute, ending in "/" (from VITE_SITE_URL)
    %REPO_LINK%  a "View on GitHub" link to VITE_REPO_URL, or nothing when it is not set

  Pure functions with no browser or file access, so the build and the tests share them.
*/

/** Where the site is published when the build is not told: the GitHub Pages address. */
export const DEFAULT_SITE_URL = "https://balam-10.github.io/paper-trail/";

export const PAGE_TITLE = "Paper Trail: Did the agent do what it said?";
export const PAGE_DESCRIPTION =
  "Checks an AI coding agent's own report against the files on disk, and prints the verdict on a dot-matrix audit roll. Built with Kiro.";
export const PREVIEW_IMAGE = "preview.png";

/** The site's absolute address, ending in "/". Anything that is not http(s) gives the default. */
export function siteUrl(value: string | undefined): string {
  const url = (value ?? "").trim();
  if (!/^https?:\/\/[^/\s]+/i.test(url)) return DEFAULT_SITE_URL;
  return url.endsWith("/") ? url : `${url}/`;
}

/** True for a repository address the page can link to. */
export function isWebAddress(value: string | undefined): value is string {
  return /^https?:\/\/[^/\s]+/i.test((value ?? "").trim());
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** web/index.html with its placeholders filled. */
export function fillIndexHtml(html: string, env: { siteUrl?: string; repoUrl?: string }): string {
  const site = escapeHtml(siteUrl(env.siteUrl));
  const repo = env.repoUrl?.trim();
  const link = isWebAddress(repo)
    ? `<a href="${escapeHtml(repo)}">View on GitHub</a>`
    : "";
  return html.replace(/%SITE_URL%/g, site).replace(/%REPO_LINK%/g, link);
}
