import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { MiddlePanel, type ExperienceView, type PanelEvent } from "./middle-panel";
import { rendererFor, type Block } from "./renderers";

type Workspace = ExperienceView & {
  token: string; version: number; fixtureOnly: true; profiles: string[]; profile: number;
  scenario: string; checkpointOutcome: string | null; remediation: boolean;
  canStartRemediation: boolean; canReturn: boolean; savedPreference: string | null;
};
const STORAGE = "notch.person2.workspace.fixture";
const Checkpoint = rendererFor("practice_checkpoint", 1)!;

function WorkspaceApp() {
  const [view, setView] = useState<Workspace>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(true);
  const [dark, setDark] = useState(false);
  const [hint, setHint] = useState(false);
  const lock = useRef(false);

  async function request(body: Record<string, unknown>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/workspace-state", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: view?.token, version: view?.version, revision: view?.revision, ...body }),
      });
      const next = await response.json();
      if (!response.ok) throw new Error(next.error || "The learning experience could not load.");
      if (!next.fixtureOnly) throw new Error("This prototype only accepts synthetic experiences.");
      localStorage.setItem(STORAGE, JSON.stringify({ token: next.token, version: next.version }));
      setView(next);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "The learning experience could not load.");
    } finally {
      setBusy(false);
      lock.current = false;
    }
  }

  useEffect(() => {
    const task = setTimeout(() => {
      try {
        const saved = localStorage.getItem(STORAGE);
        if (saved) { void request({ ...JSON.parse(saved), operation: "resume" }); return; }
      } catch {
        setError("The saved experience is invalid. Start a new fixture.");
        setBusy(false);
        return;
      }
      void request({ operation: "start", profile: 0 });
    }, 0);
    return () => clearTimeout(task);
    // A reload restores this browser's development handle once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const send = (event: PanelEvent) => { void request(event); };
  const concept = view?.remediation ? "Identify actual positives" : "Calculate recall";
  return <div className="workspace-shell" data-notch-theme={dark ? "dark" : "light"}>
    <header className="workspace-header"><strong>Notch <span>/</span> Learning</strong>
      <span className="synthetic">Development prototype · Synthetic data</span>
      <button aria-pressed={dark} onClick={() => setDark(!dark)}>{dark ? "Light mode" : "Dark mode"}</button>
    </header>
    <main className="workspace-main">
      <div className="workspace-grid">
        <nav className="panel roadmap" aria-label="Mock lecture roadmap">
          <p className="workspace-kicker">CET351</p><h2>Lecture roadmap</h2>
          <ol><li>Classification outcomes</li><li aria-current={view?.remediation ? "location" : undefined}>Actual positives</li>
            <li aria-current={!view?.remediation ? "location" : undefined}>Calculate recall</li></ol>
        </nav>
        <MiddlePanel concept={concept} objectiveLabel={view?.remediation
          ? "Distinguish actual positives from predicted positives."
          : "Find the fraction of actual positives correctly detected."} view={view} busy={busy} error={error}
          onEvent={send} checkpoint={view?.block && <Checkpoint block={view.block as Block}
            state={null} mode="guided" busy={busy || view.review} send={() => undefined}
            checkpoint={(outcome) => { void request({ operation: "checkpoint", outcome }); }} outcome={view.checkpointOutcome ?? ""} />} />
        <aside className="panel workspace-support" aria-labelledby="support-title">
          <p className="workspace-kicker">Mock support</p><h2 id="support-title">Study support</h2>
          <p>{view?.remediation ? "Start with the actual class before considering any prediction." : "Need help finding the denominator?"}</p>
          <button aria-expanded={hint} onClick={() => setHint(!hint)}>{hint ? "Hide hint" : "Show a hint"}</button>
          {hint && <p role="status">{view?.remediation ? "Look at the actual class label." : "Add the detected and missed actual positives."}</p>}
          {view?.canStartRemediation && <button disabled={busy} onClick={() => { void request({ operation: "remediation" }); }}>Open prerequisite review</button>}
          {view?.canReturn && <button disabled={busy} onClick={() => { void request({ operation: "return" }); }}>Mock clearance · Return to recall</button>}
        </aside>
      </div>
      <details className="panel fixture-controls">
        <summary>Development controls</summary>
        {!view && <button disabled={busy} onClick={() => { void request({ operation: "start", profile: 0 }); }}>Start new fixture</button>}
        {view && <>
          <label>Synthetic profile<select value={view.profile} disabled={busy} onChange={(event) => {
            setHint(false);
            void request({ operation: "start", profile: Number(event.target.value) });
          }}>{view.profiles.map((name, id) => <option key={name} value={id}>{name}</option>)}</select></label>
          <p>Saved presentation · {view.savedPreference ?? "unknown"}</p>
          <div className="actions">
            <button disabled={busy} onClick={() => { void request({ operation: "academic" }); }}>Update mock academic context</button>
            <button disabled={busy} onClick={() => { void request({ operation: "difficulty" }); }}>Record mock difficulty</button>
            <button disabled={busy} onClick={() => { void request({ operation: "authorization", scenario: "revoked" }); }}>Revoke source access</button>
            <button disabled={busy} onClick={() => { void request({ operation: "authorization", scenario: "ready", newRelease: true }); }}>Load new release</button>
          </div>
        </>}
        {/* This standalone workspace runs outside the Next.js router. */}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <p><a href="/">Open Activity Lab</a></p>
      </details>
    </main>
  </div>;
}

createRoot(document.getElementById("root")!).render(<WorkspaceApp />);
