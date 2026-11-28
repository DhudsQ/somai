# Contributing to SOMAI

Follow the [README](README.md) to set up the frontend and backend.

## Gitflow

- `main` tracks released versions; `develop` is the integration branch. Use pull requests for both.
- Start ordinary work from an up-to-date `develop` on `feature/<short-description>`. Open the pull request against `develop`.
- Cut `release/<version>` from `develop` when its scope is ready. Keep it focused on stabilization. Merge it into `main` through a pull request, tag the release commit (for example, `v0.1.0`), and merge the release changes back into `develop`.
- Cut `hotfix/<short-description>` from `main` for urgent fixes to a released version. Merge the fix into `main` and bring it back into `develop` and any active release branch affected by it.

## Conventional Commits

Use `type(scope): description`. The scope is optional. Write the description in the imperative and keep each commit focused on one change. Separate independent documentation, features, fixes, and refactors so reviewers can understand them individually.

- `feat(inspections): add photo previews`
- `fix(api): preserve photos after analysis failures`
- `docs(readme): clarify release setup`

Use `!` before the colon or a `BREAKING CHANGE:` footer for breaking changes. Explain how callers can migrate.

## Clean code and review

- Match the surrounding style and use names that describe the behavior. Keep functions focused, reuse existing code when it fits, and avoid unnecessary abstractions.
- Keep pull requests small. Preserve existing API contracts and stored data where possible. Handle invalid input and service failures explicitly.
- Keep secrets, `.env`, local databases, and inspection photos out of commits, logs, and pull request screenshots. Use generated or authorized test data.
- Run the relevant checks in the [first release checklist](README.md#first-release-checklist). Add or update tests when changing behavior or fixing a regression. Stub external services in automated tests.
- In the pull request, explain what changed and why, report the checks you ran, and note any setup or migration needed. Include screenshots for visible UI changes.
