# Change log

## 1.1.3 — 2026-12-19

- Beta candidate based on the verified Marketplace 1.1.2 package. Do not downgrade to 1.0.x.
- Load the core quiz backup and restore classes before extending them (#6, #7, #10). Includes test scenarios adapted from Christian Abila (#8).
- Compute the first timed deadline before Moodle assigns the attempt ID.
- Default to the configured display mode fallback when a quiz creator omits that field.
- No new tables or fields since 1.1.2. Upgrades from 1.0.4 retain monitoring settings and leave automatic pausing off for existing quizzes.

## 1.1.2 — 2026-08-23

- Reduced the Live Control hero, toolbar and summary-card footprint to expose more of the classroom at once.
- Compacted student avatars, progress rings, metrics and spacing without removing any monitoring information or teacher action.
- Prevented normal student cards from stretching to the height of a neighbouring paused-attempt card.
- Added a four-column participant layout for very wide classroom displays while preserving responsive mobile behaviour.

## 1.1.1 — 2026-08-23

- Fixed teacher resume feedback when automatic report refresh was paused or another live request was already in progress.
- Reduced the student's paused-state synchronisation delay from the normal heartbeat interval to approximately 1.5 seconds.
- Made resume and termination requests idempotent so a safe network retry returns the current server state instead of failing.
- Added the Moodle server error to the confirmation dialog when an action is rejected, making permission or state problems diagnosable.

## 1.1.0 — 2026-08-23

- Added the Live Control room with student photos, names, current quiz page, estimated progress and active-time indicators.
- Added server-authoritative automatic pause after a confirmed focus-loss incident, including timer preservation while a teacher decides.
- Added capability- and group-aware teacher actions to resume an attempt or submit it permanently, with a dedicated control audit trail.
- Added a high-visibility student lock screen and a responsive card-based teacher experience designed for classroom projection and large cohorts.
- Added safe database upgrade, backup/restore fields, Privacy API coverage and scheduled cleanup for control records.
- Existing monitored quizzes retain incident-only behaviour after upgrade until automatic pause is explicitly enabled.
- Added forward-compatible attempt submission for Moodle's evolving quiz API while retaining the Moodle 4.5 implementation.

## 1.0.4 — 2026-08-22

- Refreshed the stable release metadata and Moodle build number for the 22 August 2026 Marketplace publication.
- Added release validation that keeps `version.php`, `CITATION.cff` and this change log aligned.
- Retained the tested Moodle 4.5 feature set and all privacy-first monitoring improvements from 1.0.3 without changing stored data or upgrade behaviour.

## 1.0.3 — 2026-08-18

- Replaced the custom student collector and live-report endpoints with Moodle AJAX external functions registered in `db/services.php` and consumed through `core/ajax`.
- Preserved beacon and keepalive delivery for page lifecycle signals while routing them through Moodle's standard external-service endpoint.
- Added configurable, neutral human-review thresholds based on incident count and cumulative time away.
- Added a review-priority summary card, student search and focused filters to the live teacher report.
- Added a new attempt-summary CSV covering all non-preview attempts, including attempts with zero incidents, alongside the detailed incident export.
- Added explicit interface guidance that review priority is a triage aid rather than proof of misconduct.
- Expanded automated coverage for review thresholds and the permission-aware live external function.
- Strengthened the public Moodle Plugin CI workflow across PHP 8.1–8.3, MariaDB and PostgreSQL on Moodle 4.5.
- Added deterministic package construction and PNG-integrity checks for release assets.

## 1.0.2 — 2026-07-31

- Introduced the public brand **CD ExamFocus** while retaining the stable `quizaccess_cdexamsave` technical component.
- Added the final professional icon, plugin artwork and Marketplace assets.
- Reworked the README and Marketplace messaging around privacy-first focus integrity and external AI-resource indicators.
- Explicitly documented that a focus record cannot guarantee that AI was not used.
- Added a bilingual brand guide and a Spanish launch and community-growth plan.
- Promoted the tested publication build to stable maturity for its first Marketplace submission.

## 1.0.1-rc1 — 2026-07-31

- Added the bilingual Marketplace publication, administration, privacy and release documentation set.
- Removed the collector's unnecessary direct fallback to the PHP `$_POST` superglobal; monitoring clients use the validated JSON request body.
- Marked the package as a beta release candidate until real Moodle 4.5 acceptance evidence is complete.

## 1.0.0 — 2026-07-31

- Initial stable release.
- Initial compatibility bridge, superseded by the Moodle 4.5 minimum used for the Marketplace release.
- Idempotent focus-loss collector with retry and beacon support.
- Student incident acknowledgement.
- Group-aware live teacher report and CSV export.
- Retention task, Privacy API, capabilities and quiz-settings backup/restore.
- English and Spanish language packs.
