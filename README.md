# Project Planning

Plan BA (Analysis), Dev (Build), and QA (Testing) work against the 2027 sprint calendar. The app is local-only; do not expose it on a shared network. It uses the demo login `user` / `password`.

## Start and stop on Windows

From the project folder, with Python 3.11+ installed:

```powershell
py -3 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\scripts\start.ps1
```

Open <http://127.0.0.1:8000>. Use `.\scripts\stop.ps1` to stop the recorded process. If your PowerShell execution policy blocks local scripts, follow your organization's policy for running them. Startup logs are under `data`.

## Plan a project

1. Create a project or choose an existing one. On **Capacity** and **Estimates**, upload the corresponding CSVs from [sample_inputs](inputs/sample_inputs) or your own files using those headers.
2. In **Plan**, drag a task card to a sprint's BA, Dev, or QA drop cell. The plan scrolls when you hold a dragged card near either vertical edge. Alternatively, use the card's role and sprint selectors and choose **Allocate**. **Remove** returns that role to the task card.
3. Each role can be allocated once and independently of the other roles. Deficits are shown in white on red and surpluses in white on green. Deficits do not block allocation. Uploaded capacity carries forward until the next uploaded sprint. Sprint capacity is unknown before the first uploaded value.
4. **Save** creates a timestamped JSON version on the server under `data\projects`. Use **Open version** to restore a previous version as a draft. **Download JSON** exports the current draft; **Load Plan** imports a JSON snapshot as a new project. **Save & Logout** saves all dirty drafts. Save before closing or refreshing the browser.

Estimate headers can be on row 1, 2, or 3. Extra columns are ignored, incomplete rows are reported and skipped, and blank effort fields are zero. An estimates replacement updates effort for compatible allocations and asks before removing incompatible ones. Sprint dates in the capacity CSV must match the 2027 calendar. See [requirements](docs/PLAN.md) and the [implementation plan](docs/IMPLEMENTATION_PLAN.md) for details.

## Run the tests

Node.js 24 and a Playwright Chromium installation are needed for the frontend suite.

```powershell
.\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt
.\.venv\Scripts\python.exe -m pytest --cov=planner --cov-fail-under=80
npm.cmd ci
npx.cmd playwright install chromium
npm.cmd run test:coverage
```

The JavaScript coverage command combines Node unit and Chromium browser coverage and enforces 80% line coverage across the browser modules. The browser tests use temporary project storage, not the app's saved projects.
