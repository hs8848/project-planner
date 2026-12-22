# Project Planning MVP implementation plan

## Goal and approach

Build a local application for planning multiple projects against sprint capacity in story points. Use plain HTML, CSS, and JavaScript modules in the browser, Python FastAPI for validation and persistence, and Node.js for frontend development and testing tools. FastAPI serves the frontend and API on the same loopback origin. Provide Windows PowerShell start and stop scripts. No frontend framework, database, multi-user authentication, or external deployment is in scope.

## Confirmed behavior

- Use the documented demo login for local use only. Require an authenticated session for project and import/export operations.
- Allocate the full estimate for one feature role per drop. A role can be allocated only once, but the feature's BA, Dev, and QA roles may land in different sprints. Over-capacity drops succeed with no warning or confirmation; the sprint summary still highlights negative balances in red and positive balances in green.
- Carry the latest known capacity forward into gaps in the 2027 sprint schedule. Before the first known capacity, show capacity and balance as unknown, not zero. Keep Capacity and Estimates empty until their first imports.
- Preserve compatible assignments on CSV replacement. Preview affected assignments and require confirmation before discarding incompatible ones; cancellation leaves the project unchanged.
- Keep timestamped server-side JSON versions and support downloading and uploading full project snapshots. Save all dirty projects before logout; if saving fails, report it and keep the session and unsaved changes available for retry.

## Implementation tasks

1. **Scaffold the local application.** Set up FastAPI, static assets, Node.js tooling, test runners, and Windows lifecycle scripts. Document setup and verify that stopping the app targets only the process started by the script.
2. **Build the planning model.** Represent projects, features (Stream and Feature ID as the import identity), the canonical two-week sprint schedule beginning with S-001, role capacity, and feature-role assignments. Derive remaining estimates, task-card visibility, planned totals, and capacity balances from those records. Removing an assignment restores that role to the task pool. Use the documented role labels: Analysis, Build, and Testing.
3. **Implement CSV imports.** Validate capacity headers, sprint identifiers/dates, and nonnegative numeric values. Parse estimates with a header in any of the first three rows; handle the sample BOM, ignore extra columns, treat blank effort values as zero, and report skipped incomplete rows. Reject structurally invalid files without overwriting existing data. On replacement, keep assignments whose feature, positive role estimate, and sprint still exist; recalculate their effort from the new estimates and surface incompatible assignments before applying the import.
4. **Implement project API, login, and snapshots.** Support creating, listing, switching, saving, and loading projects and historical versions. Use versioned, validated JSON snapshots and atomic writes under an app-owned data directory. Validate snapshot uploads before changing the workspace. Expose JSON download and return actionable errors for failed saves, loads, and imports.
5. **Build the browser UI.** Add login, project selection and switching, and Plan, Capacity, and Estimates tabs. Build independently scrollable plan and task panes with drag auto-scroll, role-specific drop targets, removable assignment rows, remaining-effort cards, and sprint totals, capacities, and balances. Add a keyboard-accessible allocation alternative and light/dark themes with light as the default. Expose Save, Load Plan, version selection, JSON download, and import feedback.
6. **Verify behavior and document use.** Write focused unit tests for allocation, removal, totals, calendar gaps, CSV parsing and replacement, version round trips, and save-on-logout failures. Run API and browser checks with both sample CSVs, including dragging to off-screen sprints and verifying that deficits do not produce warnings. Enforce at least 80% line coverage for Python and browser JavaScript separately. Verify start/stop and update usage documentation with the CSV and JSON workflows.
