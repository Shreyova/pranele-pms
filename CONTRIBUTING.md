# Contributing to Pranele PMS

Thank you for helping. Developers, designers, translators and people who run hotels, farms or travel businesses are all welcome. Please follow our [code of conduct](CODE_OF_CONDUCT.md).

## Before you start

- Look for an existing issue, or open one, so we can agree on the change before you write code.
- Security problems go through [SECURITY.md](SECURITY.md), never a public issue.
- Never commit secrets, `.env` files or real customer data.

## Set up

Follow [Development](README.md#development) in the README: a Frappe 16 bench with this app, and `npm run dev` in `frontend/` for the staff app. Read [AGENTS.md](AGENTS.md) and [docs-dev.md](docs-dev.md) for how the code is laid out.

## Workflow

1. Fork [Shreyova/pranele-pms](https://github.com/Shreyova/pranele-pms) and clone your fork.
2. Branch from `main` with a short prefix and a kebab-case name:

   | Prefix | Use for |
   | --- | --- |
   | `feat/` | a new feature |
   | `fix/` | a bug fix |
   | `docs/` | documentation only |
   | `chore/` | tooling, dependencies, clean-up |
   | `sync/upstream-YYYY-MM-DD` | bringing in upstream changes (maintainers) |

3. Commit with [Conventional Commits](https://www.conventionalcommits.org/): `feat: add homestay mode`, `fix: keep guest files private`. Add `!` for a breaking change.
4. Open a pull request from your fork into `Shreyova/pranele-pms:main`. Fill in the template, link the issue with `Closes #N`, and add before and after screenshots for any screen you changed.
5. A maintainer reviews and merges. Keep one concern per pull request and the diff small, with no reformatting of code you did not need to touch.

## Tests

Before you open a pull request:

- **Frontend:** `cd frontend && npm run build` must pass, but don't commit `kamra/public/frontend`. Its file names change on every build, so after each merge a workflow rebuilds it once and commits it to `main`. Run the check scripts too: `npm run dates:check`, `i18n:check`, `languages:check`, `money:check`, `bill:check`, `addup:check`, `offline:check`, `phone:check` and `csv:check`.
- **Backend:** run the eval harness (`bench --site <site> console`, then `from kamra.scripts.eval_harness import execute; execute()`). A backend fix adds an eval check that fails without it, and leaves any setting it changes as it found it.
- Use `kamra.authz.act_as(user)` to run code as another user, not a bare `frappe.set_user()`.
- When a fix changes how records are written and old records need the same correction, add a patch to `kamra/patches.txt` that is safe to run twice.

## Upstream

This is a fork of [Kamra PMS](https://github.com/Kamra-PMS/kamra-pms). Keep the Python app name `kamra` and keep changes to upstream code as small as you can, so syncs stay easy. Upstream syncs come in on a `sync/upstream-YYYY-MM-DD` branch, preferably from a Kamra release tag. Kamra's own guide is at [Kamra-PMS/kamra-pms CONTRIBUTING.md](https://github.com/Kamra-PMS/kamra-pms/blob/develop/CONTRIBUTING.md).

## Licence

By contributing, you agree that your work is released under this repository's licence (see the LICENSE or license.txt file).
