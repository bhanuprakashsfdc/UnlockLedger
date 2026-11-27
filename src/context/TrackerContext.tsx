import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  User,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  CURATED_COMPANIES,
  CURATED_LOCKIN_EVENTS,
  DEFAULT_STARTER_ALERTS,
} from '../data/curatedFilings';
import {
  enrichLockinEvent,
  evaluateAlerts,
  getTodayIso,
} from '../lib/analytics';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  sanitizeDocId,
  truncateStr,
} from '../lib/firebase';
import {
  CustomWebsiteScanResponse,
  GroundingSource,
  LiveQuoteResult,
  fetchLiveLockinDiscovery,
  fetchLiveQuotes,
  scanFinancialWebsiteUrl,
} from '../lib/liveApi';
import {
  CompanyRecord,
  Country,
  EnrichedLockinEvent,
  LockinEventRecord,
  OperationType,
  TriggeredAlertItem,
  UserAlertRule,
} from '../types/lockin';

interface TrackerContextValue {
  user: User | null;
  authReady: boolean;
  signingIn: boolean;
  signInWithGoogle: () => Promise<void>;
  signOutUser: () => Promise<void>;
  theme: 'light' | 'dark';
  toggleTheme: () => void;
  todayIso: string;
  companies: CompanyRecord[];
  events: EnrichedLockinEvent[];
  alerts: UserAlertRule[];
  triggeredAlerts: TriggeredAlertItem[];
  loadingCloud: boolean;
  cloudCompanyCount: number;
  cloudEventCount: number;
  // Live Data Controls
  liveSyncing: boolean;
  liveQuotesSyncing: boolean;
  lastLiveSyncAt: string | null;
  liveError: string | null;
  liveCompanyCount: number;
  liveEventCount: number;
  groundingSources: GroundingSource[];
  includeBaselineArchive: boolean;
  setIncludeBaselineArchive: (val: boolean) => void;
  refreshLiveAll: (force?: boolean, market?: 'Both' | Country) => Promise<void>;
  refreshLiveQuotes: (force?: boolean) => Promise<void>;
  lookupCompanyLive: (queryText: string) => Promise<CompanyRecord | null>;
  scanWebsiteUrl: (url: string) => Promise<CustomWebsiteScanResponse | null>;
  persistLiveToFirestore: () => Promise<{ companiesWritten: number; eventsWritten: number }>;
  // CRUD
  saveCompany: (company: Omit<CompanyRecord, 'createdBy' | 'visibility'>, isNew?: boolean) => Promise<string>;
  saveLockinEvent: (
    event: Omit<LockinEventRecord, 'createdBy' | 'visibility'>,
    newCompanyIfNeeded?: Omit<CompanyRecord, 'createdBy' | 'visibility'>
  ) => Promise<void>;
  updateEventMarketOrAmendment: (
    eventId: string,
    updates: Partial<LockinEventRecord>
  ) => Promise<void>;
  deleteLockinEvent: (eventId: string) => Promise<void>;
  saveAlertRule: (rule: Omit<UserAlertRule, 'userId'>) => Promise<void>;
  toggleAlertRule: (ruleId: string, active: boolean) => Promise<void>;
  deleteAlertRule: (ruleId: string) => Promise<void>;
  syncCuratedToFirestore: () => Promise<{ companiesWritten: number; eventsWritten: number }>;
  toastMessage: string | null;
  showToast: (msg: string) => void;
}

const TrackerContext = createContext<TrackerContextValue | null>(null);

const LOCAL_COMPANIES_KEY = 'unlockledger_local_companies_v1';
const LOCAL_EVENTS_KEY = 'unlockledger_local_events_v1';
const LOCAL_ALERTS_KEY = 'unlockledger_local_alerts_v1';
const LIVE_CACHE_KEY = 'unlockledger_live_snapshot_v1';
const THEME_STORAGE_KEY = 'unlockledger_theme_v1';

interface PersistedLiveSnapshot {
  fetchedAt: string;
  companies: CompanyRecord[];
  events: LockinEventRecord[];
  groundingSources: GroundingSource[];
}

function readLocalJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function TrackerProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [loadingCloud, setLoadingCloud] = useState(true);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    return saved === 'light' ? 'light' : 'dark';
  });

  // Cloud (Firestore) records
  const [cloudCompanies, setCloudCompanies] = useState<CompanyRecord[]>([]);
  const [cloudEvents, setCloudEvents] = useState<LockinEventRecord[]>([]);
  const [cloudAlerts, setCloudAlerts] = useState<UserAlertRule[]>([]);

  // Local manual records (signed-out session edits)
  const [localCompanies, setLocalCompanies] = useState<CompanyRecord[]>(() =>
    readLocalJson<CompanyRecord[]>(LOCAL_COMPANIES_KEY, [])
  );
  const [localEvents, setLocalEvents] = useState<LockinEventRecord[]>(() =>
    readLocalJson<LockinEventRecord[]>(LOCAL_EVENTS_KEY, [])
  );
  const [localAlerts, setLocalAlerts] = useState<UserAlertRule[]>(() =>
    readLocalJson<UserAlertRule[]>(LOCAL_ALERTS_KEY, DEFAULT_STARTER_ALERTS)
  );

  // Live API records (Yahoo Finance + Gemini Google Search Grounding)
  const initialLive = useMemo(
    () =>
      readLocalJson<PersistedLiveSnapshot>(LIVE_CACHE_KEY, {
        fetchedAt: '',
        companies: [],
        events: [],
        groundingSources: [],
      }),
    []
  );

  const [liveCompanies, setLiveCompanies] = useState<CompanyRecord[]>(initialLive.companies);
  const [liveEvents, setLiveEvents] = useState<LockinEventRecord[]>(initialLive.events);
  const [liveQuotesById, setLiveQuotesById] = useState<Record<string, LiveQuoteResult>>({});
  const [groundingSources, setGroundingSources] = useState<GroundingSource[]>(
    initialLive.groundingSources
  );
  const [lastLiveSyncAt, setLastLiveSyncAt] = useState<string | null>(
    initialLive.fetchedAt || null
  );
  const [liveSyncing, setLiveSyncing] = useState(false);
  const [liveQuotesSyncing, setLiveQuotesSyncing] = useState(false);
  const [liveError, setLiveError] = useState<string | null>(null);

  // Keep baseline India+US archive merged by default when live feed only returns partial market coverage;
  // user can switch to strictly Live Feed anytime.
  const [includeBaselineArchive, setIncludeBaselineArchive] = useState<boolean>(true);

  const [todayIso, setTodayIso] = useState<string>(() => getTodayIso());
  const didInitialAutoSync = useRef(false);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    window.setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 4000);
  }, []);

  // Sync theme class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  }, [theme]);

  const toggleTheme = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    if (user) {
      void updateDoc(doc(db, 'users', user.uid), {
        theme: next,
        updatedAt: serverTimestamp(),
      }).catch(() => {
        // Non-blocking preference update
      });
    }
  };

  // Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);

      if (firebaseUser && firebaseUser.emailVerified) {
        const userRef = doc(db, 'users', firebaseUser.uid);
        try {
          const snap = await getDoc(userRef);
          if (!snap.exists()) {
            await setDoc(userRef, {
              uid: firebaseUser.uid,
              displayName: truncateStr(firebaseUser.displayName || 'Analyst', 100),
              email: truncateStr(firebaseUser.email || '', 160),
              theme,
              defaultCountry: 'Both',
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          } else {
            const data = snap.data();
            if (data.theme === 'light' || data.theme === 'dark') {
              setTheme(data.theme);
            }
          }
        } catch (err) {
          console.error('User profile sync error:', err);
        }
      }
    });
    return () => unsub();
  }, []);

  // Subscribe to public Firestore companies & lockin_events
  useEffect(() => {
    if (!authReady) return;
    setLoadingCloud(true);

    const companiesQuery = query(
      collection(db, 'companies'),
      where('visibility', '==', 'public')
    );
    const eventsQuery = query(
      collection(db, 'lockin_events'),
      where('visibility', '==', 'public')
    );

    const unsubCompanies = onSnapshot(
      companiesQuery,
      (snap) => {
        const rows: CompanyRecord[] = snap.docs.map((d) => ({
          ...(d.data() as Omit<CompanyRecord, 'id'>),
          id: d.id,
        }));
        setCloudCompanies(rows);
        setLoadingCloud(false);
      },
      (error) => {
        setLoadingCloud(false);
        console.warn('Firestore companies subscription error:', error.message);
      }
    );

    const unsubEvents = onSnapshot(
      eventsQuery,
      (snap) => {
        const rows: LockinEventRecord[] = snap.docs.map((d) => ({
          ...(d.data() as Omit<LockinEventRecord, 'id'>),
          id: d.id,
        }));
        setCloudEvents(rows);
      },
      (error) => {
        console.warn('Firestore events subscription error:', error.message);
      }
    );

    return () => {
      unsubCompanies();
      unsubEvents();
    };
  }, [authReady]);

  // Subscribe to private user alerts when authenticated
  useEffect(() => {
    if (!authReady || !user || !user.emailVerified) {
      setCloudAlerts([]);
      return;
    }

    const alertsPath = `users/${user.uid}/alerts`;
    const alertsQuery = query(
      collection(db, alertsPath),
      where('userId', '==', user.uid)
    );

    const unsubAlerts = onSnapshot(
      alertsQuery,
      (snap) => {
        const rows: UserAlertRule[] = snap.docs.map((d) => ({
          ...(d.data() as Omit<UserAlertRule, 'id'>),
          id: d.id,
        }));
        setCloudAlerts(rows);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, alertsPath);
      }
    );

    return () => unsubAlerts();
  }, [authReady, user]);

  // Helper to apply live quotes onto any CompanyRecord
  const applyLiveQuoteToCompany = useCallback(
    (c: CompanyRecord): CompanyRecord => {
      const q = liveQuotesById[c.id];
      if (!q) return c;
      const nextPrice = q.currentSharePrice ?? c.currentSharePrice;
      const nextVol = q.avgDailyVolume ?? c.avgDailyVolume;
      const computedMcap =
        q.marketCap ??
        (nextPrice != null && c.totalOutstandingShares != null
          ? Math.round(nextPrice * c.totalOutstandingShares)
          : c.marketCap);
      return {
        ...c,
        currentSharePrice: nextPrice,
        avgDailyVolume: nextVol,
        marketCap: computedMcap,
        dataVerifiedDate: q.priceTimestamp ? q.priceTimestamp.slice(0, 10) : c.dataVerifiedDate,
      };
    },
    [liveQuotesById]
  );

  // Determine whether baseline curated archive should be visible
  const showBaseline =
    includeBaselineArchive || (liveEvents.length === 0 && cloudEvents.length === 0);

  // Merge records: Live & Cloud & Local take precedence over optional Baseline archive
  const companies = useMemo(() => {
    const map = new Map<string, CompanyRecord>();
    if (showBaseline) {
      for (const c of CURATED_COMPANIES) map.set(c.id, c);
    }
    for (const c of liveCompanies) map.set(c.id, c);
    for (const c of localCompanies) map.set(c.id, c);
    for (const c of cloudCompanies) map.set(c.id, c);

    return Array.from(map.values())
      .map(applyLiveQuoteToCompany)
      .sort((a, b) => a.companyName.localeCompare(b.companyName));
  }, [showBaseline, liveCompanies, localCompanies, cloudCompanies, applyLiveQuoteToCompany]);

  const rawEvents = useMemo(() => {
    const eventMap = new Map<string, LockinEventRecord>();
    if (showBaseline) {
      for (const e of CURATED_LOCKIN_EVENTS) eventMap.set(e.id, e);
    }
    for (const e of liveEvents) eventMap.set(e.id, e);
    for (const e of localEvents) eventMap.set(e.id, e);
    for (const e of cloudEvents) eventMap.set(e.id, e);
    return Array.from(eventMap.values());
  }, [showBaseline, liveEvents, localEvents, cloudEvents]);

  const events = useMemo(() => {
    const companyMap = new Map(companies.map((c) => [c.id, c]));
    const enriched: EnrichedLockinEvent[] = [];

    for (const ev of rawEvents) {
      const comp = companyMap.get(ev.companyId);
      if (!comp) continue;

      // Overlay real Yahoo Finance historical OHLCV around expiry date when available
      const q = liveQuotesById[ev.companyId];
      const hist = q?.historicalByExpiry?.[ev.lockinExpiryDate];
      const mergedEv: LockinEventRecord = hist
        ? {
            ...ev,
            priceBefore30d: ev.priceBefore30d ?? hist.priceBefore30d,
            priceOnExpiry: ev.priceOnExpiry ?? hist.priceOnExpiry,
            priceAfter7d: ev.priceAfter7d ?? hist.priceAfter7d,
            priceAfter30d: ev.priceAfter30d ?? hist.priceAfter30d,
            volumeBeforeAvg: ev.volumeBeforeAvg ?? hist.volumeBeforeAvg,
            volumeAfterAvg: ev.volumeAfterAvg ?? hist.volumeAfterAvg,
          }
        : ev;

      enriched.push(enrichLockinEvent(mergedEv, comp, todayIso));
    }
    return enriched;
  }, [companies, rawEvents, liveQuotesById, todayIso]);

  const alerts = useMemo(() => {
    if (user && cloudAlerts.length > 0) return cloudAlerts;
    return localAlerts;
  }, [user, cloudAlerts, localAlerts]);

  const triggeredAlerts = useMemo(
    () => evaluateAlerts(alerts, events),
    [alerts, events]
  );

  // Refresh live exchange quotes + historical expiry OHLCV for a given list of companies/events
  const syncQuotesForSet = useCallback(
    async (
      targetCompanies: CompanyRecord[],
      targetEvents: LockinEventRecord[],
      force = false
    ) => {
      if (targetCompanies.length === 0) return;
      setLiveQuotesSyncing(true);
      try {
        const expiriesByComp = new Map<string, string[]>();
        for (const ev of targetEvents) {
          const arr = expiriesByComp.get(ev.companyId) || [];
          if (!arr.includes(ev.lockinExpiryDate)) arr.push(ev.lockinExpiryDate);
          expiriesByComp.set(ev.companyId, arr);
        }

        const batchSymbols = targetCompanies.slice(0, 60).map((c) => ({
          id: c.id,
          ticker: c.ticker,
          country: c.country,
          exchange: c.exchange,
          expiryDates: expiriesByComp.get(c.id) || [],
        }));

        const { quotes } = await fetchLiveQuotes(batchSymbols, force);
        setLiveQuotesById((prev) => {
          const next = { ...prev };
          for (const q of quotes) {
            next[q.id] = q;
          }
          return next;
        });
      } catch (err) {
        console.warn('Live quotes sync error:', err);
      } finally {
        setLiveQuotesSyncing(false);
      }
    },
    []
  );

  const refreshLiveQuotes = useCallback(
    async (force = true) => {
      await syncQuotesForSet(companies, rawEvents, force);
      showToast('Updated live NSE, BSE, NASDAQ & NYSE prices and volumes.');
    },
    [companies, rawEvents, syncQuotesForSet, showToast]
  );

  const refreshLiveAll = useCallback(
    async (force = false, market: 'Both' | Country = 'Both') => {
      setLiveSyncing(true);
      setLiveError(null);
      try {
        const discovered = await fetchLiveLockinDiscovery({ market, force });
        if (discovered.serverDate) {
          setTodayIso(discovered.serverDate);
        }

        let mergedCompanies: CompanyRecord[] = [];
        let mergedEvents: LockinEventRecord[] = [];

        setLiveCompanies((prev) => {
          const map = new Map<string, CompanyRecord>();
          if (!force) {
            for (const c of prev) map.set(c.id, c);
          }
          for (const c of discovered.companies) map.set(c.id, c);
          mergedCompanies = Array.from(map.values());
          return mergedCompanies;
        });

        setLiveEvents((prev) => {
          const map = new Map<string, LockinEventRecord>();
          if (!force) {
            for (const e of prev) map.set(e.id, e);
          }
          for (const e of discovered.events) map.set(e.id, e);
          mergedEvents = Array.from(map.values());
          return mergedEvents;
        });

        setGroundingSources(discovered.groundingSources);
        setLastLiveSyncAt(discovered.fetchedAt);
        if (discovered.advisory) {
          setLiveError(discovered.advisory);
        }

        // If live feed returned both India & US filings, auto-switch to pure Live Feed;
        // otherwise keep baseline merged so both markets have full coverage with live prices.
        const hasLiveIndia = discovered.events.some((e) => e.country === 'India');
        const hasLiveUs = discovered.events.some((e) => e.country === 'USA');
        if (hasLiveIndia && hasLiveUs) {
          setIncludeBaselineArchive(false);
        }

        try {
          const snapshot: PersistedLiveSnapshot = {
            fetchedAt: discovered.fetchedAt,
            companies: mergedCompanies.length > 0 ? mergedCompanies : discovered.companies,
            events: mergedEvents.length > 0 ? mergedEvents : discovered.events,
            groundingSources: discovered.groundingSources,
          };
          window.localStorage.setItem(LIVE_CACHE_KEY, JSON.stringify(snapshot));
        } catch {
          // Ignore storage quota errors
        }

        // Always refresh live NSE/BSE/NASDAQ/NYSE prices & historical OHLCV for ALL active companies
        const allForQuotesMap = new Map<string, CompanyRecord>();
        for (const c of CURATED_COMPANIES) allForQuotesMap.set(c.id, c);
        for (const c of discovered.companies) allForQuotesMap.set(c.id, c);
        for (const c of cloudCompanies) allForQuotesMap.set(c.id, c);

        const allEventsForHist = [
          ...CURATED_LOCKIN_EVENTS,
          ...discovered.events,
          ...cloudEvents,
        ];

        await syncQuotesForSet(
          Array.from(allForQuotesMap.values()),
          allEventsForHist,
          force
        );

        if (force) {
          showToast(
            `Scanned India & US websites — ${discovered.events.length} lock-in tranches & live quotes updated.`
          );
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to scan public financial websites.';
        setLiveError(msg);
        // Even if discovery errored, still refresh live quotes for existing companies
        await syncQuotesForSet(companies, rawEvents, force);
        if (force) {
          showToast(`Website scan error; exchange quotes refreshed.`);
        }
      } finally {
        setLiveSyncing(false);
      }
    },
    [cloudCompanies, cloudEvents, companies, rawEvents, syncQuotesForSet, showToast]
  );

  // Lookup any specific Indian or US company live via Google Search grounding + Yahoo Finance
  const lookupCompanyLive = useCallback(
    async (queryText: string): Promise<CompanyRecord | null> => {
      const cleaned = queryText.trim();
      if (!cleaned) return null;
      setLiveSyncing(true);
      setLiveError(null);
      try {
        const discovered = await fetchLiveLockinDiscovery({
          market: 'Both',
          query: cleaned,
          force: true,
        });
        if (discovered.companies.length === 0) {
          showToast(`No disclosed IPO lock-in schedule found for "${cleaned}".`);
          return null;
        }

        setLiveCompanies((prev) => {
          const map = new Map(prev.map((c) => [c.id, c]));
          for (const c of discovered.companies) map.set(c.id, c);
          const next = Array.from(map.values());
          try {
            const current = readLocalJson<PersistedLiveSnapshot>(LIVE_CACHE_KEY, {
              fetchedAt: discovered.fetchedAt,
              companies: [],
              events: [],
              groundingSources: [],
            });
            window.localStorage.setItem(
              LIVE_CACHE_KEY,
              JSON.stringify({ ...current, fetchedAt: discovered.fetchedAt, companies: next })
            );
          } catch {
            // ignore
          }
          return next;
        });

        setLiveEvents((prev) => {
          const map = new Map(prev.map((e) => [e.id, e]));
          for (const e of discovered.events) map.set(e.id, e);
          const next = Array.from(map.values());
          try {
            const current = readLocalJson<PersistedLiveSnapshot>(LIVE_CACHE_KEY, {
              fetchedAt: discovered.fetchedAt,
              companies: [],
              events: [],
              groundingSources: [],
            });
            window.localStorage.setItem(
              LIVE_CACHE_KEY,
              JSON.stringify({ ...current, fetchedAt: discovered.fetchedAt, events: next })
            );
          } catch {
            // ignore
          }
          return next;
        });

        setGroundingSources((prev) => {
          const seen = new Set(prev.map((s) => s.url));
          const merged = [...discovered.groundingSources.filter((s) => !seen.has(s.url)), ...prev];
          return merged.slice(0, 25);
        });
        setLastLiveSyncAt(discovered.fetchedAt);

        await syncQuotesForSet(discovered.companies, discovered.events, true);

        const primary = discovered.companies[0];
        showToast(
          `Scanned ${primary.companyName} (${primary.ticker}) — ${discovered.events.length} tranche${discovered.events.length === 1 ? '' : 's'} loaded.`
        );
        return primary;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Live website ticker scan failed.';
        setLiveError(msg);
        showToast(msg);
        return null;
      } finally {
        setLiveSyncing(false);
      }
    },
    [syncQuotesForSet, showToast]
  );

  // Direct on-demand scan of a specific public financial webpage URL
  const scanWebsiteUrl = useCallback(
    async (rawUrl: string): Promise<CustomWebsiteScanResponse | null> => {
      const cleaned = rawUrl.trim();
      if (!cleaned) return null;
      setLiveSyncing(true);
      setLiveError(null);
      try {
        const scanned = await scanFinancialWebsiteUrl(cleaned);
        if (scanned.serverDate) {
          setTodayIso(scanned.serverDate);
        }

        if (scanned.companies.length > 0) {
          setLiveCompanies((prev) => {
            const map = new Map(prev.map((c) => [c.id, c]));
            for (const c of scanned.companies) map.set(c.id, c);
            return Array.from(map.values());
          });
        }

        if (scanned.events.length > 0) {
          setLiveEvents((prev) => {
            const map = new Map(prev.map((e) => [e.id, e]));
            for (const e of scanned.events) map.set(e.id, e);
            return Array.from(map.values());
          });
        }

        if (scanned.groundingSources.length > 0) {
          setGroundingSources((prev) => {
            const map = new Map(prev.map((s) => [s.url, s]));
            for (const s of scanned.groundingSources) map.set(s.url, s);
            return Array.from(map.values()).slice(0, 25);
          });
        }

        setLastLiveSyncAt(scanned.fetchedAt);
        if (scanned.companies.length > 0) {
          await syncQuotesForSet(scanned.companies, scanned.events, true);
        }

        showToast(
          `Scanned ${scanned.pageTitle} — extracted ${scanned.companies.length} companies & ${scanned.events.length} lock-in rows.`
        );
        return scanned;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to scan webpage.';
        setLiveError(msg);
        showToast(msg);
        return null;
      } finally {
        setLiveSyncing(false);
      }
    },
    [syncQuotesForSet, showToast]
  );

  // Automatically fetch latest live data on every app load!
  useEffect(() => {
    if (didInitialAutoSync.current) return;
    didInitialAutoSync.current = true;
    void refreshLiveAll(false, 'Both');
  }, [refreshLiveAll]);

  const signInWithGoogle = async () => {
    setSigningIn(true);
    try {
      await signInWithPopup(auth, googleProvider);
      showToast('Signed in with Google — cloud persistence active.');
    } catch (err) {
      console.error('Google Sign-In failed:', err);
      showToast('Sign-in was cancelled or blocked by the browser.');
    } finally {
      setSigningIn(false);
    }
  };

  const signOutUser = async () => {
    await signOut(auth);
    showToast('Signed out.');
  };

  const buildCompanyPayload = (
    c: Omit<CompanyRecord, 'createdBy' | 'visibility'>,
    uid: string
  ) => ({
    companyName: truncateStr(c.companyName, 160),
    ticker: truncateStr(c.ticker.toUpperCase().replace(/[^A-Z0-9.-]/g, ''), 20) || 'UNLISTED',
    country: c.country,
    exchange: c.exchange,
    ipoType: c.ipoType,
    sector: truncateStr(c.sector || 'Not Disclosed', 80),
    ipoListingDate: truncateStr(c.ipoListingDate || 'Not Disclosed', 20),
    ipoOfferPrice: c.ipoOfferPrice ?? null,
    currency: c.currency,
    currentSharePrice: c.currentSharePrice ?? null,
    marketCap: c.marketCap ?? null,
    totalOutstandingShares: c.totalOutstandingShares ?? null,
    publicFloatShares: c.publicFloatShares ?? null,
    avgDailyVolume: c.avgDailyVolume ?? null,
    corporateActionFactor: c.corporateActionFactor > 0 ? c.corporateActionFactor : 1,
    corporateActionNotes: truncateStr(c.corporateActionNotes || 'None reported.', 300),
    officialIrUrl: truncateStr(c.officialIrUrl || '', 500),
    exchangeFilingUrl: truncateStr(c.exchangeFilingUrl || '', 500),
    dataVerifiedDate: truncateStr(c.dataVerifiedDate || todayIso, 20),
    visibility: 'public' as const,
    createdBy: uid,
  });

  const buildEventPayload = (
    ev: Omit<LockinEventRecord, 'createdBy' | 'visibility'>,
    uid: string
  ) => ({
    companyId: sanitizeDocId(ev.companyId),
    companyName: truncateStr(ev.companyName, 160),
    ticker: truncateStr(ev.ticker.toUpperCase(), 20),
    country: ev.country,
    exchange: ev.exchange,
    ipoListingDate: truncateStr(ev.ipoListingDate || 'Not Disclosed', 20),
    lockinExpiryDate: truncateStr(ev.lockinExpiryDate, 20),
    originalExpiryDate: truncateStr(ev.originalExpiryDate || '', 20),
    isAmended: Boolean(ev.isAmended),
    amendmentNote: truncateStr(ev.amendmentNote || '', 400),
    lockinDurationLabel: truncateStr(ev.lockinDurationLabel || 'Disclosed Lock-in Tranche', 80),
    investorCategory: ev.investorCategory,
    investorName: truncateStr(ev.investorName || 'Not Disclosed', 200),
    sharesLocked: ev.sharesLocked ?? null,
    sharesUnlocking: ev.sharesUnlocking ?? null,
    pctOutstandingDisclosed: ev.pctOutstandingDisclosed ?? null,
    pctFreeFloatDisclosed: ev.pctFreeFloatDisclosed ?? null,
    excludesAlreadyTradable: Boolean(ev.excludesAlreadyTradable),
    overlapExclusionNote: truncateStr(ev.overlapExclusionNote || '', 300),
    sourceDocument: truncateStr(ev.sourceDocument || 'Official Exchange Filing', 160),
    sourceUrl: truncateStr(ev.sourceUrl || '', 500),
    documentDate: truncateStr(ev.documentDate || 'Not Disclosed', 20),
    disclosureExcerpt: truncateStr(ev.disclosureExcerpt || '', 1000),
    verificationStatus: ev.verificationStatus,
    dataVerifiedDate: truncateStr(ev.dataVerifiedDate || todayIso, 20),
    historicalBehaviorNote: truncateStr(ev.historicalBehaviorNote || 'Not Disclosed', 300),
    priceBefore30d: ev.priceBefore30d ?? null,
    priceOnExpiry: ev.priceOnExpiry ?? null,
    priceAfter7d: ev.priceAfter7d ?? null,
    priceAfter30d: ev.priceAfter30d ?? null,
    volumeBeforeAvg: ev.volumeBeforeAvg ?? null,
    volumeAfterAvg: ev.volumeAfterAvg ?? null,
    visibility: 'public' as const,
    createdBy: uid,
  });

  const saveCompany = async (
    company: Omit<CompanyRecord, 'createdBy' | 'visibility'>,
    isNew = false
  ): Promise<string> => {
    const id = sanitizeDocId(company.id || `${company.country === 'India' ? 'in' : 'us'}_${company.ticker}`);

    if (!user || !user.emailVerified) {
      const record: CompanyRecord = {
        ...buildCompanyPayload(company, 'local_session'),
        id,
      };
      setLocalCompanies((prev) => {
        const next = [...prev.filter((c) => c.id !== id), record];
        window.localStorage.setItem(LOCAL_COMPANIES_KEY, JSON.stringify(next));
        return next;
      });
      showToast('Saved locally. Sign in with Google to sync changes to cloud database.');
      return id;
    }

    const ref = doc(db, 'companies', id);
    const payload = buildCompanyPayload(company, user.uid);
    try {
      const snap = await getDoc(ref);
      if (snap.exists() && !isNew) {
        const existingData = snap.data();
        await setDoc(ref, {
          ...payload,
          createdBy: existingData.createdBy,
          createdAt: existingData.createdAt,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(ref, {
          ...payload,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      showToast(`Saved ${payload.companyName} (${payload.ticker}) to cloud database.`);
      return id;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `companies/${id}`);
    }
  };

  const saveLockinEvent = async (
    event: Omit<LockinEventRecord, 'createdBy' | 'visibility'>,
    newCompanyIfNeeded?: Omit<CompanyRecord, 'createdBy' | 'visibility'>
  ): Promise<void> => {
    const eventId = sanitizeDocId(
      event.id || `ev_${event.ticker}_${event.lockinExpiryDate}_${Date.now().toString(36)}`
    );

    if (!user || !user.emailVerified) {
      if (newCompanyIfNeeded) {
        const compId = sanitizeDocId(newCompanyIfNeeded.id);
        const compRecord: CompanyRecord = {
          ...buildCompanyPayload(newCompanyIfNeeded, 'local_session'),
          id: compId,
        };
        setLocalCompanies((prev) => {
          const next = [...prev.filter((c) => c.id !== compId), compRecord];
          window.localStorage.setItem(LOCAL_COMPANIES_KEY, JSON.stringify(next));
          return next;
        });
      }
      const evRecord: LockinEventRecord = {
        ...buildEventPayload(event, 'local_session'),
        id: eventId,
      };
      setLocalEvents((prev) => {
        const next = [...prev.filter((e) => e.id !== eventId), evRecord];
        window.localStorage.setItem(LOCAL_EVENTS_KEY, JSON.stringify(next));
        return next;
      });
      showToast('Lock-in filing saved locally. Sign in with Google for cloud persistence.');
      return;
    }

    try {
      const batch = writeBatch(db);
      const companyId = sanitizeDocId(event.companyId);
      const companyRef = doc(db, 'companies', companyId);
      const existingCompanySnap = await getDoc(companyRef);

      if (!existingCompanySnap.exists()) {
        const compSource =
          newCompanyIfNeeded || companies.find((c) => c.id === companyId);
        if (compSource) {
          batch.set(companyRef, {
            ...buildCompanyPayload(compSource, user.uid),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      }

      const evRef = doc(db, 'lockin_events', eventId);
      const existingEvSnap = await getDoc(evRef);
      const evPayload = buildEventPayload({ ...event, companyId }, user.uid);

      if (existingEvSnap.exists()) {
        const existingData = existingEvSnap.data();
        batch.set(evRef, {
          ...evPayload,
          createdBy: existingData.createdBy,
          createdAt: existingData.createdAt,
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(evRef, {
          ...evPayload,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      await batch.commit();
      showToast(`Lock-in tranche saved for ${evPayload.ticker} (${evPayload.lockinExpiryDate}).`);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `lockin_events/${eventId}`);
    }
  };

  const updateEventMarketOrAmendment = async (
    eventId: string,
    updates: Partial<LockinEventRecord>
  ): Promise<void> => {
    const current = events.find((e) => e.id === eventId);
    if (!current) return;

    const merged: Omit<LockinEventRecord, 'createdBy' | 'visibility'> = {
      id: current.id,
      companyId: current.companyId,
      companyName: current.companyName,
      ticker: current.ticker,
      country: current.country,
      exchange: current.exchange,
      ipoListingDate: current.ipoListingDate,
      lockinExpiryDate: updates.lockinExpiryDate ?? current.lockinExpiryDate,
      originalExpiryDate: updates.originalExpiryDate ?? current.originalExpiryDate,
      isAmended: updates.isAmended ?? current.isAmended,
      amendmentNote: updates.amendmentNote ?? current.amendmentNote,
      lockinDurationLabel: updates.lockinDurationLabel ?? current.lockinDurationLabel,
      investorCategory: updates.investorCategory ?? current.investorCategory,
      investorName: updates.investorName ?? current.investorName,
      sharesLocked: updates.sharesLocked !== undefined ? updates.sharesLocked : current.sharesLocked,
      sharesUnlocking:
        updates.sharesUnlocking !== undefined ? updates.sharesUnlocking : current.sharesUnlocking,
      pctOutstandingDisclosed:
        updates.pctOutstandingDisclosed !== undefined
          ? updates.pctOutstandingDisclosed
          : current.pctOutstandingDisclosed,
      pctFreeFloatDisclosed:
        updates.pctFreeFloatDisclosed !== undefined
          ? updates.pctFreeFloatDisclosed
          : current.pctFreeFloatDisclosed,
      excludesAlreadyTradable: updates.excludesAlreadyTradable ?? current.excludesAlreadyTradable,
      overlapExclusionNote: updates.overlapExclusionNote ?? current.overlapExclusionNote,
      sourceDocument: updates.sourceDocument ?? current.sourceDocument,
      sourceUrl: updates.sourceUrl ?? current.sourceUrl,
      documentDate: updates.documentDate ?? current.documentDate,
      disclosureExcerpt: updates.disclosureExcerpt ?? current.disclosureExcerpt,
      verificationStatus: updates.verificationStatus ?? current.verificationStatus,
      dataVerifiedDate: updates.dataVerifiedDate ?? todayIso,
      historicalBehaviorNote: updates.historicalBehaviorNote ?? current.historicalBehaviorNote,
      priceBefore30d:
        updates.priceBefore30d !== undefined ? updates.priceBefore30d : current.priceBefore30d,
      priceOnExpiry:
        updates.priceOnExpiry !== undefined ? updates.priceOnExpiry : current.priceOnExpiry,
      priceAfter7d:
        updates.priceAfter7d !== undefined ? updates.priceAfter7d : current.priceAfter7d,
      priceAfter30d:
        updates.priceAfter30d !== undefined ? updates.priceAfter30d : current.priceAfter30d,
      volumeBeforeAvg:
        updates.volumeBeforeAvg !== undefined ? updates.volumeBeforeAvg : current.volumeBeforeAvg,
      volumeAfterAvg:
        updates.volumeAfterAvg !== undefined ? updates.volumeAfterAvg : current.volumeAfterAvg,
    };

    await saveLockinEvent(merged, current.company);
  };

  const deleteLockinEvent = async (eventId: string): Promise<void> => {
    if (!user || !user.emailVerified) {
      setLocalEvents((prev) => {
        const next = prev.filter((e) => e.id !== eventId);
        window.localStorage.setItem(LOCAL_EVENTS_KEY, JSON.stringify(next));
        return next;
      });
      showToast('Removed local entry.');
      return;
    }

    try {
      await deleteDoc(doc(db, 'lockin_events', eventId));
      showToast('Lock-in event deleted from cloud database.');
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `lockin_events/${eventId}`);
    }
  };

  const saveAlertRule = async (rule: Omit<UserAlertRule, 'userId'>): Promise<void> => {
    const id = sanitizeDocId(rule.id || `alert_${Date.now().toString(36)}`);
    const leadDays = rule.leadDays.length > 0 ? rule.leadDays.slice(0, 6).map(Number) : [7, 1, 0];

    if (!user || !user.emailVerified) {
      const localRule: UserAlertRule = {
        ...rule,
        id,
        userId: 'local_preview',
        leadDays,
        isLocalOnly: true,
      };
      setLocalAlerts((prev) => {
        const next = [...prev.filter((a) => a.id !== id), localRule];
        window.localStorage.setItem(LOCAL_ALERTS_KEY, JSON.stringify(next));
        return next;
      });
      showToast('Alert rule saved locally. Sign in with Google to sync alerts across devices.');
      return;
    }

    const path = `users/${user.uid}/alerts/${id}`;
    try {
      await setDoc(doc(db, 'users', user.uid, 'alerts', id), {
        userId: user.uid,
        label: truncateStr(rule.label, 120) || 'Custom Lock-in Alert',
        alertType: rule.alertType,
        companyId: truncateStr(rule.companyId, 128),
        ticker: truncateStr(rule.ticker.toUpperCase(), 20),
        investorFilter: truncateStr(rule.investorFilter, 160),
        countryFilter: rule.countryFilter,
        pctThreshold: rule.pctThreshold ?? null,
        valueThresholdUsd: rule.valueThresholdUsd ?? null,
        leadDays,
        notifyOnAmendment: Boolean(rule.notifyOnAmendment),
        active: Boolean(rule.active),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      showToast(`Alert "${rule.label}" saved to your account.`);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  };

  const toggleAlertRule = async (ruleId: string, active: boolean): Promise<void> => {
    const isCloud = user && cloudAlerts.some((a) => a.id === ruleId);
    if (!isCloud) {
      setLocalAlerts((prev) => {
        const next = prev.map((a) => (a.id === ruleId ? { ...a, active } : a));
        window.localStorage.setItem(LOCAL_ALERTS_KEY, JSON.stringify(next));
        return next;
      });
      return;
    }

    const path = `users/${user.uid}/alerts/${ruleId}`;
    try {
      await updateDoc(doc(db, 'users', user.uid, 'alerts', ruleId), {
        active,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  };

  const deleteAlertRule = async (ruleId: string): Promise<void> => {
    const isCloud = user && cloudAlerts.some((a) => a.id === ruleId);
    if (!isCloud) {
      setLocalAlerts((prev) => {
        const next = prev.filter((a) => a.id !== ruleId);
        window.localStorage.setItem(LOCAL_ALERTS_KEY, JSON.stringify(next));
        return next;
      });
      showToast('Alert rule removed.');
      return;
    }

    const path = `users/${user.uid}/alerts/${ruleId}`;
    try {
      await deleteDoc(doc(db, 'users', user.uid, 'alerts', ruleId));
      showToast('Alert rule deleted.');
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  };

  const persistRecordsToFirestore = async (
    targetCompanies: CompanyRecord[],
    targetEvents: LockinEventRecord[]
  ) => {
    if (!user || !user.emailVerified) {
      showToast('Sign in with Google first to save live filings to Firestore.');
      return { companiesWritten: 0, eventsWritten: 0 };
    }

    try {
      const existingCompIds = new Set(cloudCompanies.map((c) => c.id));
      const existingEvIds = new Set(cloudEvents.map((e) => e.id));

      const batch = writeBatch(db);
      let companiesWritten = 0;
      let eventsWritten = 0;
      let ops = 0;

      for (const rawComp of targetCompanies) {
        if (ops >= 420) break;
        const comp = applyLiveQuoteToCompany(rawComp);
        const compId = sanitizeDocId(comp.id);
        if (!existingCompIds.has(compId)) {
          batch.set(doc(db, 'companies', compId), {
            ...buildCompanyPayload(comp, user.uid),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          companiesWritten += 1;
          ops += 1;
        }
      }

      for (const ev of targetEvents) {
        if (ops >= 480) break;
        const evId = sanitizeDocId(ev.id);
        if (!existingEvIds.has(evId)) {
          batch.set(doc(db, 'lockin_events', evId), {
            ...buildEventPayload(ev, user.uid),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          eventsWritten += 1;
          ops += 1;
        }
      }

      if (companiesWritten > 0 || eventsWritten > 0) {
        await batch.commit();
        showToast(
          `Saved ${companiesWritten} companies and ${eventsWritten} lock-in filings to Firestore.`
        );
      } else {
        showToast('All current filings are already stored in Firestore.');
      }
      return { companiesWritten, eventsWritten };
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'companies+lockin_events');
    }
  };

  const persistLiveToFirestore = () =>
    persistRecordsToFirestore(liveCompanies, liveEvents);

  const syncCuratedToFirestore = () =>
    persistRecordsToFirestore(CURATED_COMPANIES, CURATED_LOCKIN_EVENTS);

  return (
    <TrackerContext.Provider
      value={{
        user,
        authReady,
        signingIn,
        signInWithGoogle,
        signOutUser,
        theme,
        toggleTheme,
        todayIso,
        companies,
        events,
        alerts,
        triggeredAlerts,
        loadingCloud,
        cloudCompanyCount: cloudCompanies.length,
        cloudEventCount: cloudEvents.length,
        liveSyncing,
        liveQuotesSyncing,
        lastLiveSyncAt,
        liveError,
        liveCompanyCount: liveCompanies.length,
        liveEventCount: liveEvents.length,
        groundingSources,
        includeBaselineArchive,
        setIncludeBaselineArchive,
        refreshLiveAll,
        refreshLiveQuotes,
        lookupCompanyLive,
        scanWebsiteUrl,
        persistLiveToFirestore,
        saveCompany,
        saveLockinEvent,
        updateEventMarketOrAmendment,
        deleteLockinEvent,
        saveAlertRule,
        toggleAlertRule,
        deleteAlertRule,
        syncCuratedToFirestore,
        toastMessage,
        showToast,
      }}
    >
      {children}
    </TrackerContext.Provider>
  );
}

export function useTracker() {
  const ctx = useContext(TrackerContext);
  if (!ctx) throw new Error('useTracker must be used within TrackerProvider');
  return ctx;
}
