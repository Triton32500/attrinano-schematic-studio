# ADR-0004: Local-first gallery, projects, and profile

**Status:** Accepted

## Context

The Studio is a static, backend-free product. Users still need a sense of continuity: saved projects, a place to share a finished schematic with its preview and breakdown-style description, and an author identity on shared work.

## Decision

- Saved projects are circuit documents stored in IndexedDB (`attrinano_studio_db`).
- "Share to gallery" stores a published circuit snapshot in local storage; the Gallery shows built-in examples and local publications together, with local publications removable.
- A local profile (author name, optional affiliation) lives in local storage and is attached to published circuits. The top-bar "Sign in" entry manages this local profile and clearly states that no cloud account exists.
- Bug reports, agent-connection requests, and similar side actions never leave the machine; they are saved or copied locally and tell the user so.

## Consequences

- No data leaves the browser; clearing site data removes saved projects, publications, and profile.
- The Gallery is personal to the browser; there is no shared community feed in this build.
- A future hosted gallery can replace the local storage adapter without changing the Gallery view.

## Alternatives considered

- A hosted backend with accounts: out of scope for the static AttriNano build and adds privacy/operational duties.
- Pretending to sign in: rejected; the UI must describe local storage honestly.
