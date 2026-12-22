#!/usr/bin/env bash
# AttriNano Devices — Schematic Studio
# Human-run publishing wizard. The coding agent cannot create accounts, hold
# credentials, or push to GitHub from its sandbox, so this script walks a person
# through publishing the built static site to a CLEAN GitHub repository.
#
# Usage:  bash scripts/publish-wizard.sh [owner/attrinano-schematic-studio]
#
# Prerequisites: git, Node 20+, GitHub CLI (`gh auth login`), and a green
# `npm run release`. Never push this work to a repository that still carries
# earlier, incompatible license history — start a fresh repository instead.

set -euo pipefail

REPO="${1:-attrinano-schematic-studio}"
BRANCH="main"

say() { printf '\n\033[1;36m%s\033[0m\n' "$*"; }
warn() { printf '\033[1;33m%s\033[0m\n' "$*"; }
die() { printf '\033[1;31m%s\033[0m\n' "$*" >&2; exit 1; }

say "AttriNano Devices — Schematic Studio · publishing wizard"
echo "Target repository: <your-github-account>/${REPO} (create it fresh; do not reuse old history)"

command -v git >/dev/null || die "git is required."
command -v node >/dev/null || die "Node.js 20+ is required."
command -v npm >/dev/null || die "npm is required."

if ! command -v gh >/dev/null; then
  warn "GitHub CLI (gh) was not found. Install it from https://cli.github.com/ and run 'gh auth login',"
  warn "or create the repository in the browser and push manually (steps at the end)."
fi

say "1/6 · Verifying tests, build and release bundle"
npm run release

[ -f dist/index.html ] || die "dist/index.html missing after build."
[ -f release/attrinano-schematic-studio-1.0.0.zip ] || warn "release zip not found (name may differ if the version changed)."

say "2/6 · Checking git history"
if git rev-parse --verify HEAD >/dev/null 2>&1; then
  echo "Current branch: $(git rev-parse --abbrev-ref HEAD) at $(git rev-parse --short HEAD)"
else
  warn "This repository has no commits yet. A single clean initial commit will be created."
fi
git remote -v || true
if git remote get-url origin >/dev/null 2>&1; then
  warn "An 'origin' remote already exists:"
  git remote get-url origin
  warn "If that remote still contains earlier AGPL-licensed history, DO NOT push to it."
  read -r -p "Remove 'origin' and continue with a fresh repository? [y/N] " answer
  case "$answer" in
    y|Y) git remote remove origin ;;
    *) die "Aborted. Point 'origin' at a fresh repository first." ;;
  esac
fi

say "3/6 · Committing the current tree (if needed)"
if [ -n "$(git status --porcelain)" ]; then
  git add -A
  git -c user.name="AttriNano Devices" -c user.email="devices@attrinano.local" \
    commit -m "AttriNano Devices — Schematic Studio: editor, netlist, transient engine, design controls"
fi
git branch -M "${BRANCH}"

say "4/6 · Creating a fresh GitHub repository and pushing"
if command -v gh >/dev/null && gh auth status >/dev/null 2>&1; then
  if gh repo view "${REPO}" >/dev/null 2>&1; then
    die "Repository '${REPO}' already exists under your account. Pick another name: bash scripts/publish-wizard.sh <owner>/<new-name>."
  fi
  read -r -p "Create public repository '${REPO}' and push '${BRANCH}'? [y/N] " go
  case "$go" in
    y|Y) ;;
    *) die "Aborted before creating the repository." ;;
  esac
  gh repo create "${REPO}" --public --source=. --remote=origin --push
else
  warn "Skipping automatic repository creation. After creating an EMPTY repository in the browser:"
  echo "  git remote add origin https://github.com/<your-account>/${REPO}.git"
  echo "  git push -u origin ${BRANCH}"
  die "Re-run this script after adding the remote, or finish the remaining steps manually."
fi

say "5/6 · Enabling GitHub Pages (GitHub Actions source)"
if command -v gh >/dev/null && gh auth status >/dev/null 2>&1; then
  gh api -X POST "repos/{owner}/${REPO}/pages" -f build_type=workflow >/dev/null 2>&1 \
    && echo "Pages enabled with GitHub Actions as the source." \
    || warn "Could not enable Pages automatically. In GitHub: Settings → Pages → Build and deployment → Source: GitHub Actions."
fi
echo "The workflow .github/workflows/deploy-gh-pages.yml runs typecheck, tests, build, and deploy on every push to ${BRANCH}."

say "6/6 · Verifying the published site"
if command -v gh >/dev/null && gh auth status >/dev/null 2>&1; then
  gh run list --repo "${REPO}" --limit 3 || true
  echo "Watch the run: gh run watch --repo ${REPO}"
  echo "Site URL: https://<your-account>.github.io/${REPO}/"
fi

say "Alternative hosts (no GitHub required)"
echo "  • Netlify Drop / Cloudflare Pages direct upload: upload the extracted release zip (or the dist/ folder)."
echo "  • Any static web server: copy the contents of dist/ to the web root."
echo "  • Local check: npm run preview  →  http://localhost:4173/"

say "Done. Nothing is published until you confirm the push and the workflow turns green."
