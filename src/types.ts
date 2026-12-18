export type LanguageCode =
  | "EN"
  | "FR"
  | "DE"
  | "ES"
  | "AR"
  | "RU"
  | "ZH"
  | "JA"
  | "KO"
  | "TR"
  | "HI"
  | "ID"
  | "PT"
  | "IT"
  | "UK"
  | "FA"
  | "HE";

export type WireSector =
  | "News"
  | "Maritime"
  | "Energy"
  | "CentralBank"
  | "Cyber"
  | "Markets"
  | "SupplyChain"
  | "Filings"
  | "Health"
  | "Agriculture"
  | "Sanctions"
  | "Hazards";

export type FocusLens =
  | "all"
  | "geopolitics-logistics"
  | "energy-maritime"
  | "sovereign-finance"
  | "tech-dual-use"
  | "climate-infrastructure";

export interface WireDispatch {
  id: string;
  sourceId: string;
  sourceName: string;
  language: LanguageCode;
  languageLabel: string;
  region: string;
  sector: WireSector;
  title: string;
  summary: string;
  titleEn?: string;
  summaryEn?: string;
  translated?: boolean;
  link: string;
  publishedAt: string;
}

export interface BureauFetchStatus {
  sourceId: string;
  sourceName: string;
  language: LanguageCode;
  region: string;
  sector: WireSector;
  status: "ok" | "error";
  itemCount: number;
  error?: string;
}

export interface WireSnapshot {
  fetchedAt: string;
  cached: boolean;
  dispatches: WireDispatch[];
  bureaus: BureauFetchStatus[];
}

export type AircraftMissionClass =
  | "Tanker / Refueling"
  | "ISR / Recon / AWACS"
  | "Heavy Airlift"
  | "Executive / Command"
  | "LADD Masked"
  | "Other Military";

export interface AircraftWakeTrack {
  hex: string;
  callsign: string;
  registration: string;
  aircraftType: string;
  missionClass: AircraftMissionClass;
  theater: string;
  lat: number;
  lon: number;
  altitudeFt: number | null;
  groundSpeedKt: number | null;
  trackDeg: number | null;
  squawk: string;
  isLadd: boolean;
}

export interface InternetBlackoutWake {
  entityCode: string;
  entityName: string;
  entityType: string;
  datasource: string;
  level: "critical" | "warning";
  dropPercent: number;
  currentValue: number;
  baselineValue: number;
  timestamp: string;
  ripeVerified?: {
    announcedPrefixesV4: number;
    risPeersSeeing: number;
    visibilityStatus: "Zero / Dark" | "Degraded" | "Visible" | "Unverified";
  };
}

export interface GeophysicalWake {
  id: string;
  domain: "Seismic" | "Thermal / Natural" | "Airspace SIGMET" | "Space Weather" | "Airport Status";
  title: string;
  detail: string;
  lat?: number;
  lon?: number;
  severity: "High" | "Moderate" | "Info";
  timestamp: string;
  url?: string;
}

export interface WikiPreTremor {
  project: string;
  language: LanguageCode;
  article: string;
  articleEn?: string;
  views: number;
  rank: number;
  date: string;
  url: string;
}

export interface SignalFeedStatus {
  id: string;
  name: string;
  domain: string;
  status: "ok" | "error";
  count: number;
  error?: string;
}

export interface BlipOffEvent {
  hex: string;
  callsign: string;
  aircraftType: string;
  missionClass: AircraftMissionClass;
  theater: string;
  lastLat: number;
  lastLon: number;
  lastAltitudeFt: number;
  lastSpeedKt: number | null;
  lastSeenAt: string;
  goneSinceMinutes: number;
}

export interface OrbitWakeEvent {
  hex: string;
  callsign: string;
  aircraftType: string;
  missionClass: AircraftMissionClass;
  theater: string;
  centerLat: number;
  centerLon: number;
  cumulativeTurnDeg: number;
  sampleCount: number;
  durationMinutes: number;
}

export interface SilenceSpike {
  bureauId: string;
  sourceName: string;
  language: LanguageCode;
  currentCount: number;
  baselineMedian: number;
  dropPercent: number;
  detectedAt: string;
}

export interface ConvergentAnomaly {
  id: string;
  title: string;
  corridor: string;
  domains: string[];
  evidence: string[];
  severity: "High" | "Moderate";
  detectedAt: string;
}

export interface HistoricalEventItem {
  id: string;
  date: string;
  category: string;
  corridor: string;
  summary: string;
  sourceLabel?: string;
}

export interface RecurringOutageEntity {
  entityCode: string;
  entityName: string;
  hitCount: number;
  maxDropPercent: number;
  datasources: string[];
  lastSeen: string;
}

export interface WikiAccelerationSignal {
  article: string;
  language: LanguageCode;
  daysInTop: number;
  peakViews: number;
  latestViews: number;
  url: string;
}

export interface HistoricalBackfillSnapshot {
  fetchedAt: string;
  daysCovered: number;
  worldEvents: HistoricalEventItem[];
  recurringBlackouts: RecurringOutageEntity[];
  seismic30d: GeophysicalWake[];
  wikiAccelerations: WikiAccelerationSignal[];
}

export interface PersistentTimelineEvent {
  id: string;
  fingerprint: string;
  kind:
    | "Convergent"
    | "BlipOff"
    | "Orbit"
    | "BlackoutDark"
    | "SilenceSpike"
    | "HistoricalPrecursor";
  corridor: string;
  title: string;
  detail: string;
  severity: "High" | "Moderate" | "Info";
  firstSeenAt: string;
  lastSeenAt: string;
  occurrenceCount: number;
}

export interface MacroEscalationChain {
  id: string;
  corridor: string;
  title: string;
  synthesis: string;
  spanDays: number;
  domainsInvolved: string[];
  linkedEvents: Array<{
    date: string;
    kind: string;
    summary: string;
  }>;
  severity: "High" | "Moderate";
}

export type DomainAxis =
  | "maritime_chokepoint"
  | "military_airspace"
  | "telecom_bgp"
  | "energy_supply"
  | "central_bank_fx"
  | "cyber_infrastructure"
  | "sanctions_trade"
  | "diplomatic_rupture"
  | "civil_unrest"
  | "seismic_climate";

export interface HistoricalCorpusStats {
  totalEvents: number;
  daysIndexed: number;
  oldestDate: string | null;
  newestDate: string | null;
  lastIndexedAt: string | null;
  archetypesCount: number;
  byCorridor: Array<{ corridor: string; count: number }>;
}

export interface PrecedentAnalogMatch {
  id: string;
  sourceType: "Archetype" | "CorpusWindow";
  historicalTitle: string;
  historicalWindow: string;
  corridor: string;
  similarityScore: number;
  sharedRelativePoints: string[];
  divergentDeltaToday: string;
  historicalOutcome: string;
  projectedAngleSeed: string;
}

export interface NovelAnomalySignal {
  id: string;
  title: string;
  corridor: string;
  noveltyScore: number;
  observedAxes: DomainAxis[];
  rawTelemetrySignature: string[];
  corpusCoOccurrences: number;
  vocabularyGapReason: string;
  matchedLearnedDialect?: {
    term: string;
    definition: string;
    coinedAt: string;
  };
}

export interface LearnedDialectEntry {
  id: string;
  coinedTerm: string;
  plainDefinition: string;
  whyStandardDialectFails: string;
  signatureAxes: DomainAxis[];
  corridor: string;
  coinedAt: string;
  usageCount: number;
}

export interface PrecedentAnalogOutput {
  historicalPrecedent: string;
  historicalWindow: string;
  sharedRelativePoints: string[];
  deltaInTodaysSignal: string;
  inferredNewAngle: string;
}

export interface NovelPhenomenonOutput {
  anomalyCluster: string;
  whyStandardDialectFails: string;
  coinedOperationalTerm: string;
  plainDefinition: string;
  structuralMechanics: string;
  watchIndicators: string[];
}

export interface TrackerStateSummary {
  daemonActive: boolean;
  pollIntervalSeconds: number;
  totalPollsRecorded: number;
  lastPollAt: string | null;
  trackedHexCount: number;
  blipOffEvents: BlipOffEvent[];
  orbitEvents: OrbitWakeEvent[];
  silenceSpikes: SilenceSpike[];
  convergentAnomalies: ConvergentAnomaly[];
  eventTimelineCount: number;
  macroChains: MacroEscalationChain[];
  historicalReady: boolean;
  historicalFetchedAt: string | null;
  corpusStats: HistoricalCorpusStats;
  precedentMatches: PrecedentAnalogMatch[];
  noveltyAlerts: NovelAnomalySignal[];
  learnedDialects: LearnedDialectEntry[];
}

export interface MacroMarketWake {
  id: string;
  symbol: string;
  label: string;
  category:
    | "Commodities"
    | "Sovereign Rates"
    | "FX & Carry"
    | "Volatility & Fiscal"
    | "Liquidity & Plumbing"
    | "Corporate Filings"
    | "Credit & Labor";
  value: number;
  unit: string;
  changePercent?: number;
  zScore?: number;
  baseline20dMean?: number;
  detail: string;
  stressLevel: "High" | "Moderate" | "Info";
  timestamp: string;
}

export interface MacroLeadLagCorrelation {
  id: string;
  leaderSymbol: string;
  leaderLabel: string;
  followerSymbol: string;
  followerLabel: string;
  lagDays: number;
  pearsonR: number;
  sampleDays: number;
  interpretation: string;
}

export interface SecCorporatePulse {
  window7dCount: number;
  window30dCount: number;
  baselineWeeklyAvg: number;
  velocityDeltaPct: number;
  queryTerms: string;
  topRecentFilings: Array<{
    entity: string;
    form: string;
    items: string[];
    fileDate: string;
    adsh: string;
  }>;
}

export interface LiquidityPlumbingSnapshot {
  sofrRate?: number;
  sofrVolumeB?: number;
  sofrDispersionBps?: number;
  sofrDate?: string;
  rrpBalanceB?: number;
  rrpDelta5dB?: number;
  rrpDate?: string;
  spread10y3mBps?: number;
  yield3m?: number;
  yield10y?: number;
  yield30y?: number;
  latestAuctionTerm?: string;
  latestAuctionDate?: string;
  latestAuctionBtc?: number;
  latestAuctionDealerPct?: number;
}

export interface GpsJammingWake {
  hex: string;
  callsign: string;
  aircraftType: string;
  theater: string;
  lat: number;
  lon: number;
  nacP: number | null;
  nic: number | null;
  gpsLostAt?: string;
  severity: "High" | "Moderate";
}

export interface MaritimeChokepointWake {
  id: string;
  name: string;
  corridor: string;
  lat: number;
  lon: number;
  waveHeightM: number;
  windWaveM: number;
  currentVelocityMs: number;
  seaState: "Rough / Delay Risk" | "Moderate Swell" | "Calm";
  timestamp: string;
}

export interface CyberExploitPulse {
  recent10dKevCount: number;
  totalCatalogCount: number;
  ransomwareLinkedCount: number;
  secItem105Count30d: number;
  topRecentCves: Array<{
    cveId: string;
    vendor: string;
    product: string;
    dateAdded: string;
    ransomwareUse: string;
  }>;
  recentItem105Filings: Array<{
    entity: string;
    fileDate: string;
  }>;
}

export interface MacroReturnCone {
  id: string;
  symbol: string;
  label: string;
  triggerCondition: string;
  historicalSamples: number;
  medianNext30dPct: number;
  p25Next30dPct: number;
  p75Next30dPct: number;
  positiveRatePct: number;
}

export interface GlobalEventWake {
  id: string;
  title: string;
  url: string;
  domain: string;
  country: string;
  language: string;
  seenAt: string;
}

export interface NegativeSpaceSnapshot {
  fetchedAt: string;
  cached: boolean;
  feeds: SignalFeedStatus[];
  airspaceSummary: {
    totalMilitary: number;
    totalLaddMasked: number;
    tankersActive: number;
    isrActive: number;
    airliftActive: number;
    emergencySquawks: number;
    gpsJammingCount?: number;
    byTheater: Array<{ theater: string; count: number; tankers: number; isr: number; ladd: number }>;
  };
  aircraftTracks: AircraftWakeTrack[];
  gpsJammingWakes?: GpsJammingWake[];
  maritimeChokepoints?: MaritimeChokepointWake[];
  internetBlackouts: InternetBlackoutWake[];
  geophysicalWakes: GeophysicalWake[];
  wikiPreTremors: WikiPreTremor[];
  globalEvents?: GlobalEventWake[];
  macroIndicators: MacroMarketWake[];
  macroLeadLag?: MacroLeadLagCorrelation[];
  macroReturnCones?: MacroReturnCone[];
  secCorporatePulse?: SecCorporatePulse;
  cyberExploitPulse?: CyberExploitPulse;
  liquidityPlumbing?: LiquidityPlumbingSnapshot;
  zeroAiSignalMatrix?: CrossLingualCluster[];
  tracker?: TrackerStateSummary;
}

export interface LedgerIndicatorCheck {
  indicator: string;
  symbol?: string;
  operator?: ">" | ">=" | "<" | "<=";
  threshold?: number;
  liveValue?: number;
  liveLabel?: string;
  met: boolean | null;
  firstHitAt?: string;
  note: string;
}

export interface PredictionLedgerEntry {
  id: string;
  createdAt: string;
  horizon: "7-Day" | "14-Day" | "30-Day";
  trajectoryTitle: string;
  inferredMechanism: string;
  watchIndicators: string[];
  confidence: "High" | "Medium" | "Low";
  focusLens: FocusLens;
  customQuery?: string;
  status: "Active" | "Corroborated" | "Invalidated";
  matchedSignals: string[];
  autoScoreSummary?: string;
  lastCheckedAt?: string;
  indicatorChecks?: LedgerIndicatorCheck[];
  thresholdMetCount?: number;
  thresholdTotal?: number;
  ageDays?: number;
  horizonDays?: number;
  expired?: boolean;
  firstThresholdHitAt?: string;
  thresholdEverHitCount?: number;
  resolvedAt?: string;
  outcomeNote?: string;
}

export interface OmissionSignal {
  topic: string;
  reportingBureaus: LanguageCode[];
  silentBureaus: LanguageCode[];
  whatIsReported: string;
  whatIsOmitted: string;
  omissionSignificance: string;
  confidence: "High" | "Medium" | "Low";
}

export interface AdjacentAnomaly {
  headline: string;
  adjacentIndicators: string[];
  languagesInvolved: LanguageCode[];
  divergenceMechanism: string;
  whyItMatters: string;
}

export interface ForwardAngle {
  horizon: "7-Day" | "14-Day" | "30-Day";
  trajectoryTitle: string;
  inferredMechanism: string;
  watchIndicators: string[];
  confidence: "High" | "Medium" | "Low";
}

export interface CrossLingualCluster {
  narrative: string;
  languagesPresent: LanguageCode[];
  languagesAbsent: LanguageCode[];
  framingDelta: string;
  asymmetryLevel: "High" | "Moderate" | "Low";
}

export interface GroundedSource {
  title?: string;
  url: string;
}

export interface IntelligenceBrief {
  generatedAt: string;
  cached: boolean;
  model: string;
  focusLens: FocusLens;
  customQuery?: string;
  executiveThesis: string;
  bureausResponded: number;
  bureausTotal: number;
  dispatchesAnalyzed: number;
  omissions: OmissionSignal[];
  adjacentAnomalies: AdjacentAnomaly[];
  forwardAngles: ForwardAngle[];
  signalMatrix: CrossLingualCluster[];
  precedentAnalogs?: PrecedentAnalogOutput[];
  novelPhenomena?: NovelPhenomenonOutput[];
  groundedSources: GroundedSource[];
}

export const FOCUS_LENS_OPTIONS: Array<{
  id: FocusLens;
  label: string;
  description: string;
}> = [
  {
    id: "all",
    label: "Global Full Spectrum",
    description: "Compare all 17 language bureaus + maritime, energy, central-bank, cyber, health, agriculture, sanctions, and hazard wires.",
  },
  {
    id: "geopolitics-logistics",
    label: "Geopolitics & Logistics",
    description: "Diplomatic friction, airspace notices, border shifts, and freight rerouting.",
  },
  {
    id: "energy-maritime",
    label: "Energy & Maritime",
    description: "Refinery outages, tanker diversions, LNG reroutes, and chokepoint risk.",
  },
  {
    id: "sovereign-finance",
    label: "Sovereign & Monetary",
    description: "Central bank liquidity swaps, FX controls, and sovereign bond stress.",
  },
  {
    id: "tech-dual-use",
    label: "Tech & Dual-Use",
    description: "Export curbs, semiconductor bottlenecks, subsea cables, and grid cyber events.",
  },
  {
    id: "climate-infrastructure",
    label: "Climate & Infrastructure",
    description: "Grain export bans, reservoir depletion, power rationing, and port queues.",
  },
];

export const ALL_LANGUAGES: Array<{ code: LanguageCode; name: string }> = [
  { code: "EN", name: "English" },
  { code: "FR", name: "French" },
  { code: "DE", name: "German" },
  { code: "ES", name: "Spanish" },
  { code: "AR", name: "Arabic" },
  { code: "RU", name: "Russian" },
  { code: "ZH", name: "Chinese" },
  { code: "JA", name: "Japanese" },
  { code: "KO", name: "Korean" },
  { code: "TR", name: "Turkish" },
  { code: "HI", name: "Hindi" },
  { code: "ID", name: "Indonesian" },
  { code: "PT", name: "Portuguese" },
  { code: "IT", name: "Italian" },
  { code: "UK", name: "Ukrainian" },
  { code: "FA", name: "Persian" },
  { code: "HE", name: "Hebrew" },
];
