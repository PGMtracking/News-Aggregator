export function RoadmapView() {
  const phases = [
    {
      phase: "Phase 01 · Live Foundation (Implemented)",
      title: "Zero-Cost Multilingual Wire Ingestion & On-Demand Inference",
      summary:
        "Replaces raw telemetry walls with a direct 8-language reputable RSS/Atom collector (EN, FR, DE, ES, AR, RU, ZH, JA) paired with on-demand free LLM inference (Kilo Gateway anonymous by default), automatic English translation of non-English dispatches, and 15–20 minute server-side TTL caching.",
      modules: [
        "server/sources.ts — Curated reputable wire registry and domain focus lenses",
        "server/feeds.ts — Parallel XML/RSS/Atom parser with 15-minute memory cache",
        "server/llm.ts — Free OpenAI-compatible LLM layer (Kilo Gateway anonymous default, Groq/OpenRouter/Gemini-free optional) + free grounded news/Wikipedia cross-check",
      ],
    },
    {
      phase: "Phase 02 · Next Iteration",
      title: "Temporal Silence Baselines & GDELT / AIS Corroboration",
      summary:
        "Track historical mention velocity per language bureau over 72-hour rolling windows so sudden drops in reporting ('silence spikes') trigger automatically before spending any LLM tokens.",
      modules: [
        "Baseline velocity tracker (GDELT DOC 2.0 API + RSS delta snapshots)",
        "Adjacent hard-data connectors (USGS, NASA FIRMS, maritime chokepoint advisories)",
        "Pre-filter clustering via embeddings before synthesis to cut prompt tokens by 60%",
      ],
    },
    {
      phase: "Phase 03 · Persistence & Calibration",
      title: "Prediction Ledger & Falsifiable Forward-Angle Scoring",
      summary:
        "Persist generated 7-Day, 14-Day, and 30-Day forward angles alongside their watch indicators, then score whether predicted trajectories materialized against later wire snapshots.",
      modules: [
        "Persistent datastore (Firestore or SQLite/Postgres) for longitudinal brief history",
        "Watch-indicator verification sweep against subsequent multilingual dispatches",
        "Custom regional bureau bundles (Korean, Portuguese, Turkish, Hindi, Persian)",
      ],
    },
  ];

  const handoffNotes = [
    {
      label: "Free-Tier Quota Strategy",
      detail:
        "Raw wire loading uses zero LLM calls. Scans default to free Kilo Gateway models (anonymous, no key, 200 requests/hour per IP) with a 20-minute response cache. Optional free keys for Groq, OpenRouter, or Gemini free tier can be set in .env.local. The grounded cross-check uses free Google News RSS and Wikipedia APIs.",
    },
    {
      label: "Distinction from OSIRIS / Horus",
      detail:
        "OSIRIS and Horus focus on visual GEOINT (live flights, cameras, port scanners, maps). Horus Lens focuses on narrative asymmetry: comparing what reputable outlets in 17 languages report adjacently versus what global English wires omit.",
    },
    {
      label: "Multi-Turn & Repo Handoff",
      detail:
        "Backend ingestion, source config, translation, and LLM synthesis live in isolated TypeScript files under server/, making it clean to push to GitHub, divide feature branches across turns, or swap in new data connectors without touching the UI.",
    },
  ];

  return (
    <div className="space-y-10 max-w-5xl">
      <section className="border-b border-[#1E2736] pb-6">
        <p className="font-mono text-xs text-amber-400 mb-2">
          System Blueprint · Multi-Turn Collaboration Map
        </p>
        <h1 className="text-2xl font-semibold text-slate-100 tracking-tight mb-3">
          Evolution Plan &amp; Free-Tier Architecture
        </h1>
        <p className="text-sm text-slate-400 leading-relaxed max-w-3xl">
          Designed for incremental multi-day development across turns and GitHub handoffs. Each
          layer separates zero-cost signal collection from selective Gemini inference so daily API
          quotas stretch across deep analytical sessions.
        </p>
      </section>

      <section className="space-y-6">
        <h2 className="text-base font-semibold text-slate-100">Phased Roadmap</h2>
        <div className="divide-y divide-[#1E2736] border border-[#1E2736] rounded-lg bg-[#11161F]">
          {phases.map((item) => (
            <div key={item.phase} className="p-6 space-y-3">
              <div className="font-mono text-xs text-amber-400">{item.phase}</div>
              <h3 className="text-lg font-semibold text-slate-100">{item.title}</h3>
              <p className="text-sm text-slate-300 leading-relaxed">{item.summary}</p>
              <ul className="pt-2 space-y-1.5">
                {item.modules.map((mod) => (
                  <li key={mod} className="font-mono text-xs text-slate-400">
                    - {mod}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>

      <section className="space-y-4">
        <h2 className="text-base font-semibold text-slate-100">Operating Principles</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {handoffNotes.map((note) => (
            <div
              key={note.label}
              className="p-5 border border-[#1E2736] rounded-lg bg-[#11161F] space-y-2"
            >
              <h3 className="text-sm font-semibold text-slate-100">{note.label}</h3>
              <p className="text-xs text-slate-400 leading-relaxed">{note.detail}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
