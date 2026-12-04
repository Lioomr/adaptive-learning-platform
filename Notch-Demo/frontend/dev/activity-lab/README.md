# Activity Lab

Person 2’s standalone development harness uses synthetic CET351 content and learner profiles.

## Compatible fixture contract

The guided exercise uses the existing `guided_exercise` v1 registry configuration with an `exercise_ref`. The Phase 3A internal content contract gains a matching `guided_exercise` strategy backed by the existing validated text sections payload. It is a reviewed fixture strategy and is unavailable to the fixture generation adapter. Existing preference identifiers and production renderer availability stay as they are. Guided, exploratory, and challenge are activity modes scoped to the recall instance.

The development transport sends a revision reference, template version, fixture release, structured payload, and allowed modes. State and lifecycle feedback are separate from the academic revision. Snapshots contain development exploration state. Person 1 retains practice authorization, grading, and evidence collection.

## Run

Install the repository Python dependencies in `.venv` and install the locked frontend and engine dependencies with `npm ci` in their respective directories. Run from the repository root in PowerShell:

```powershell
.venv/Scripts/python.exe -m scripts.activity_lab
```

Open [the Activity Lab](http://127.0.0.1:3064/). The loopback server bundles the React entry point using the engine lockfile's existing esbuild dependency. It uses in-memory fixtures and requires no database connection or provider key. Choose a profile to see the Phase 2 plan, then select a block or another eligible fixture revision. Copy a snapshot from the inspector and paste it back to test restoration under the same profile, content revision, template, and mode. The invalid, obsolete, and revoked scenarios exercise controlled unavailable states.

To run the Chromium checks while the lab is running:

```powershell
node Notch-Demo/frontend/dev/activity-lab/browser.mjs
```

Screenshots are saved in `.venv/activity-lab-evidence/`.
