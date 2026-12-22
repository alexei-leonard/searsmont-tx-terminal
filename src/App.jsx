import React, { useEffect, useMemo, useState } from "react";
import { createClient } from "@supabase/supabase-js";

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL || "";
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY || "";
const PUBLIC_VIEW = "tx_public_teaser";
const FULL_TABLE = "tx_tdlr_licenses";
const PAGE_CHUNK = 1000;
const DISPLAY_STEP = 250;

const srCookieStorage = (() => {
  const isProd =
    typeof window !== "undefined" &&
    /(^|\.)searsmontrisk\.com$/i.test(window.location.hostname);
  if (!isProd) return typeof window !== "undefined" ? window.localStorage : undefined;
  const attrs = "; domain=.searsmontrisk.com; path=/; max-age=2592000; SameSite=Lax; Secure";
  const delAttrs = "; domain=.searsmontrisk.com; path=/; max-age=0; SameSite=Lax; Secure";
  const readMap = () => {
    const out = {};
    for (const part of (document.cookie || "").split("; ")) {
      if (!part) continue;
      const eq = part.indexOf("=");
      if (eq > 0) out[part.slice(0, eq)] = part.slice(eq + 1);
    }
    return out;
  };
  return {
    getItem(key) {
      const m = readMap();
      if (m[key] !== undefined) return decodeURIComponent(m[key]);
      let joined = "";
      for (let i = 0; m[`${key}.${i}`] !== undefined; i++) joined += m[`${key}.${i}`];
      return joined ? decodeURIComponent(joined) : null;
    },
    setItem(key, value) {
      this.removeItem(key);
      const enc = encodeURIComponent(value);
      const CHUNK = 3000;
      if (enc.length <= CHUNK) {
        document.cookie = `${key}=${enc}${attrs}`;
      } else {
        for (let i = 0; i * CHUNK < enc.length; i++) {
          document.cookie = `${key}.${i}=${enc.slice(i * CHUNK, (i + 1) * CHUNK)}${attrs}`;
        }
      }
    },
    removeItem(key) {
      document.cookie = `${key}=${delAttrs}`;
      for (let i = 0; i < 12; i++) document.cookie = `${key}.${i}=${delAttrs}`;
    },
  };
})();

const supabase =
  SUPABASE_URL && SUPABASE_ANON_KEY
    ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
        auth: { storage: srCookieStorage, persistSession: true, autoRefreshToken: true },
      })
    : null;

const THEME = {
  bg: "#0B101D",
  surface: "#12192B",
  surfaceAlt: "#19233A",
  border: "rgba(214, 180, 118, 0.18)",
  borderStrong: "rgba(214, 180, 118, 0.38)",
  gold: "#E5C890",
  goldStrong: "#D6B476",
  goldSoft: "rgba(214, 180, 118, 0.13)",
  coral: "#E8836B",
  oxblood: "#7A2329",
  oxbloodSoft: "rgba(122, 35, 41, 0.28)",
  oxbloodText: "#F2A6AC",
  lapsedBg: "rgba(148, 163, 184, 0.12)",
  lapsedBorder: "rgba(148, 163, 184, 0.28)",
  lapsedText: "#94A3B8",
  text: "#F3EFE6",
  muted: "#9AA7BD",
};

function cleanStr(val) {
  if (val === null || val === undefined) return "";
  return String(val).trim().replace(/\.0$/, "");
}

function parseLocalDate(expRaw) {
  if (!expRaw) return null;
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec(expRaw);
  if (isoMatch) {
    const d = new Date(Number(isoMatch[1]), Number(isoMatch[2]) - 1, Number(isoMatch[3]));
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const parsed = new Date(expRaw);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function computeDaysUntil(dateObj) {
  if (!dateObj) return null;
  const now = new Date();
  const todayLocal = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const targetLocal = new Date(dateObj.getFullYear(), dateObj.getMonth(), dateObj.getDate());
  return Math.round((targetLocal.getTime() - todayLocal.getTime()) / (1000 * 60 * 60 * 24));
}

function formatClockLabel(days) {
  if (days === null) return "—";
  if (days < -365) return "Expired >1 yr";
  if (days < 0) return "Lapsed";
  if (days === 0) return "Expires today";
  return `${days}d`;
}

function formatDrawerClock(days) {
  if (days === null) return "Unavailable";
  if (days < -365) return `Expired >1 yr (${Math.abs(days)} days ago)`;
  if (days < 0) return `Lapsed (${Math.abs(days)} days ago)`;
  if (days === 0) return "Expires today";
  return `${days} days remaining`;
}

function formatPhone(raw) {
  const digits = cleanStr(raw).replace(/\D/g, "");
  if (digits.length === 10) {
    return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
  }
  return cleanStr(raw) || "—";
}

function normalizeRow(raw, idx, isAuthenticated) {
  const name = isAuthenticated
    ? cleanStr(raw.business_name) ||
      cleanStr(raw.name) ||
      cleanStr(raw.entity_name) ||
      `TDLR Account #${idx + 1}`
    : cleanStr(raw.masked_business_name) || "LOCKED ***";

  const licenseNo = isAuthenticated
    ? cleanStr(raw.license_number) || cleanStr(raw.id) || "—"
    : cleanStr(raw.masked_license_number) || "***";

  const vertical =
    cleanStr(raw.license_type) ||
    cleanStr(raw.vertical) ||
    cleanStr(raw.profession) ||
    "Specialty E&S";

  const countyRaw =
    cleanStr(raw.business_county) ||
    cleanStr(raw.county) ||
    cleanStr(raw.county_name) ||
    "UNSPECIFIED";
  const county = countyRaw.toUpperCase();

  const expRaw =
    cleanStr(raw.expiration_date) ||
    cleanStr(raw.exp_date) ||
    cleanStr(raw.expires_on) ||
    "";

  const parsedDate = parseLocalDate(expRaw);
  const daysUntilExp = computeDaysUntil(parsedDate);
  const expDate = parsedDate
    ? `${parsedDate.getFullYear()}-${String(parsedDate.getMonth() + 1).padStart(2, "0")}-${String(
        parsedDate.getDate()
      ).padStart(2, "0")}`
    : expRaw || "—";

  return {
    id: raw.id ?? `${licenseNo}-${idx}`,
    name,
    licenseNo,
    vertical,
    county,
    expDate,
    daysUntilExp,
    ownerName: isAuthenticated ? cleanStr(raw.owner_name) : "",
    businessAddress: isAuthenticated ? cleanStr(raw.business_address) : "",
    cityStateZip: isAuthenticated ? cleanStr(raw.business_city_state_zip) : "",
    businessPhone: isAuthenticated ? cleanStr(raw.business_phone) : "",
    ownerPhone: isAuthenticated ? cleanStr(raw.owner_phone) : "",
  };
}

function sortRecords(list) {
  return [...list].sort((a, b) => {
    const aUpcoming = a.daysUntilExp !== null && a.daysUntilExp >= 0;
    const bUpcoming = b.daysUntilExp !== null && b.daysUntilExp >= 0;
    if (aUpcoming && bUpcoming) return a.daysUntilExp - b.daysUntilExp;
    if (aUpcoming) return -1;
    if (bUpcoming) return 1;

    const aLapsed = a.daysUntilExp !== null && a.daysUntilExp < 0;
    const bLapsed = b.daysUntilExp !== null && b.daysUntilExp < 0;
    if (aLapsed && bLapsed) return b.daysUntilExp - a.daysUntilExp;
    if (aLapsed) return -1;
    if (bLapsed) return 1;

    return a.name.localeCompare(b.name);
  });
}

function exportCsv(rows) {
  const headers = [
    "Business Name",
    "License Number",
    "Vertical",
    "County",
    "Expiration Date",
    "Status / Clock",
    "Owner Name",
    "Business Phone",
    "Address",
    "City State Zip",
  ];
  const lines = [
    headers.join(","),
    ...rows.map((r) =>
      [
        `"${r.name.replace(/"/g, '""')}"`,
        `"${r.licenseNo.replace(/"/g, '""')}"`,
        `"${r.vertical.replace(/"/g, '""')}"`,
        `"${r.county.replace(/"/g, '""')}"`,
        `"${r.expDate}"`,
        `"${formatClockLabel(r.daysUntilExp)}"`,
        `"${(r.ownerName || "").replace(/"/g, '""')}"`,
        `"${formatPhone(r.businessPhone).replace(/"/g, '""')}"`,
        `"${(r.businessAddress || "").replace(/"/g, '""')}"`,
        `"${(r.cityStateZip || "").replace(/"/g, '""')}"`,
      ].join(",")
    ),
  ];
  const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `searsmont-tx-tdlr-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export default function App() {
  const [session, setSession] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [loginOpen, setLoginOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState("");

  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadedCount, setLoadedCount] = useState(0);
  const [errorMsg, setErrorMsg] = useState("");

  const [selectedVertical, setSelectedVertical] = useState("ALL");
  const [selectedCounty, setSelectedCounty] = useState("ALL");
  const [expiring90Only, setExpiring90Only] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [visibleLimit, setVisibleLimit] = useState(DISPLAY_STEP);
  const [activeRow, setActiveRow] = useState(null);

  const [authNotice, setAuthNotice] = useState("");
  const isAuthenticated = Boolean(session?.user?.app_metadata?.searsmont_broker === true);

  useEffect(() => {
    if (!supabase) {
      setAuthReady(true);
      return;
    }
    let mounted = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      setSession(data?.session ?? null);
      setAuthReady(true);
    });
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession ?? null);
      setActiveRow(null);
    });
    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!authReady) return;
    let mounted = true;

    async function loadData() {
      setLoading(true);
      setLoadedCount(0);
      setErrorMsg("");

      if (!supabase) {
        if (mounted) {
          setErrorMsg("Terminal data service is not configured.");
          setLoading(false);
        }
        return;
      }

      const sourceName = isAuthenticated ? FULL_TABLE : PUBLIC_VIEW;
      const fetched = [];
      let from = 0;

      while (mounted) {
        const { data, error } = await supabase
          .from(sourceName)
          .select("*")
          .order("id", { ascending: true })
          .range(from, from + PAGE_CHUNK - 1);

        if (!mounted) return;

        if (error) {
          setErrorMsg(`Unable to load Texas TDLR records: ${error.message}`);
          setRows([]);
          setLoading(false);
          return;
        }

        if (!data || data.length === 0) break;

        for (let i = 0; i < data.length; i++) {
          fetched.push(normalizeRow(data[i], fetched.length, isAuthenticated));
        }
        setLoadedCount(fetched.length);

        if (data.length < PAGE_CHUNK) break;
        from += PAGE_CHUNK;
      }

      if (!mounted) return;
      setRows(sortRecords(fetched));
      setVisibleLimit(DISPLAY_STEP);
      setLoading(false);
    }

    loadData();
    return () => {
      mounted = false;
    };
  }, [authReady, isAuthenticated]);

  useEffect(() => {
    setVisibleLimit(DISPLAY_STEP);
  }, [selectedVertical, selectedCounty, expiring90Only, searchQuery]);

  const verticals = useMemo(() => {
    const set = new Set(rows.map((r) => r.vertical).filter(Boolean));
    return ["ALL", ...Array.from(set).sort()];
  }, [rows]);

  const counties = useMemo(() => {
    const set = new Set(
      rows
        .map((r) => r.county)
        .filter((c) => Boolean(c) && c !== "UNSPECIFIED")
    );
    return ["ALL", ...Array.from(set).sort()];
  }, [rows]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return rows.filter((r) => {
      if (selectedVertical !== "ALL" && r.vertical !== selectedVertical) return false;
      if (selectedCounty !== "ALL" && r.county !== selectedCounty) return false;
      if (
        expiring90Only &&
        (r.daysUntilExp === null || r.daysUntilExp < 0 || r.daysUntilExp > 90)
      ) {
        return false;
      }
      if (q) {
        const hay = `${r.name} ${r.licenseNo} ${r.vertical} ${r.county}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [rows, selectedVertical, selectedCounty, expiring90Only, searchQuery]);

  const metrics = useMemo(() => {
    const total = rows.length;
    const exp30 = rows.filter(
      (r) => r.daysUntilExp !== null && r.daysUntilExp >= 0 && r.daysUntilExp <= 30
    ).length;
    const exp90 = rows.filter(
      (r) => r.daysUntilExp !== null && r.daysUntilExp >= 0 && r.daysUntilExp <= 90
    ).length;
    const verticalCount = Math.max(0, verticals.length - 1);
    const countyCount = Math.max(0, counties.length - 1);
    return { total, exp30, exp90, verticalCount, countyCount };
  }, [rows, verticals, counties]);

  async function handleSignIn(e) {
    e.preventDefault();
    if (!supabase) return;
    setAuthBusy(true);
    setAuthError("");
    setAuthNotice("");
    const { error } = await supabase.auth.signInWithOtp({
      email: email.trim(),
      options: { shouldCreateUser: false, emailRedirectTo: window.location.origin },
    });
    setAuthBusy(false);
    if (error) {
      setAuthError(error.message || "Unable to send login link.");
      return;
    }
    setAuthNotice("Magic link sent — check your inbox and click the link to unlock this terminal.");
  }

  async function handleSignOut() {
    if (!supabase) return;
    await supabase.auth.signOut();
  }

  const displayedRows = filteredRows.slice(0, visibleLimit);

  return (
    <div
      style={{
        minHeight: "100vh",
        backgroundColor: THEME.bg,
        color: THEME.text,
        fontFamily: "Inter, system-ui, -apple-system, sans-serif",
      }}
    >
      {/* Top Command Header */}
      <header
        style={{
          backgroundColor: THEME.surface,
          borderBottom: `1px solid ${THEME.border}`,
          padding: "14px 24px",
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "12px",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "14px" }}>
          <div
            style={{
              width: "4px",
              height: "32px",
              backgroundColor: THEME.goldStrong,
              borderRadius: "2px",
            }}
          />
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
              <a
                href="https://searsmontrisk.com"
                style={{
                  fontSize: "11px",
                  letterSpacing: "0.14em",
                  textTransform: "uppercase",
                  color: THEME.gold,
                  fontWeight: 700,
                  textDecoration: "none",
                }}
              >
                Searsmont Risk
              </a>
              <span
                style={{
                  fontSize: "11px",
                  padding: "2px 8px",
                  borderRadius: "4px",
                  backgroundColor: isAuthenticated ? THEME.goldSoft : THEME.oxbloodSoft,
                  color: isAuthenticated ? THEME.gold : THEME.oxbloodText,
                  border: `1px solid ${isAuthenticated ? THEME.borderStrong : THEME.oxblood}`,
                  fontWeight: 600,
                  whiteSpace: "nowrap",
                }}
              >
                {isAuthenticated ? "BROKER DESK UNLOCKED" : "MASKED TEASER"}
              </span>
            </div>
            <h1 style={{ margin: "2px 0 0", fontSize: "19px", fontWeight: 700 }}>
              Texas Specialty E&amp;S{" "}
              <span
                style={{
                  fontFamily: "Georgia, 'Times New Roman', serif",
                  fontStyle: "italic",
                  fontWeight: 400,
                  color: THEME.coral,
                }}
              >
                Renewal Ledger
              </span>
            </h1>
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
          {isAuthenticated ? (
            <>
              <span style={{ fontSize: "12px", color: THEME.muted }}>
                {session.user.email}
              </span>
              <button
                type="button"
                onClick={handleSignOut}
                style={{
                  backgroundColor: "transparent",
                  color: THEME.text,
                  border: `1px solid ${THEME.borderStrong}`,
                  borderRadius: "6px",
                  padding: "7px 13px",
                  fontSize: "12px",
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                Sign Out
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => {
                  setAuthError("");
                  setLoginOpen(true);
                }}
                style={{
                  backgroundColor: THEME.gold,
                  color: THEME.bg,
                  border: "none",
                  borderRadius: "6px",
                  padding: "8px 15px",
                  fontSize: "12px",
                  fontWeight: 700,
                  cursor: "pointer",
                }}
              >
                Broker Login
              </button>
              <a
                href="https://searsmontrisk.com/#request-access"
                style={{
                  backgroundColor: "transparent",
                  color: THEME.gold,
                  border: `1px solid ${THEME.borderStrong}`,
                  borderRadius: "6px",
                  padding: "7px 13px",
                  fontSize: "12px",
                  fontWeight: 600,
                  textDecoration: "none",
                }}
              >
                Request Access
              </a>
            </>
          )}
        </div>
      </header>

      <main style={{ maxWidth: "1360px", margin: "0 auto", padding: "20px 24px 48px" }}>
        {/* 5-Card KPI Strip */}
        <section
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(175px, 1fr))",
            gap: "12px",
            marginBottom: "18px",
          }}
        >
          <KpiCard
            label="Synced TX Records"
            value={metrics.total.toLocaleString()}
            sub="TDLR Dataset 7358-krk7"
          />
          <KpiCard
            label="Expiring Within 30d"
            value={metrics.exp30.toLocaleString()}
            sub="Upcoming 0–30 day window"
            accent={metrics.exp30 > 0 ? "oxblood" : "gold"}
          />
          <KpiCard
            label="Expiring Within 90d"
            value={metrics.exp90.toLocaleString()}
            sub="Upcoming 0–90 day window"
            accent="gold"
          />
          <KpiCard
            label="Tracked E&S Verticals"
            value={metrics.verticalCount.toLocaleString()}
            sub="Specialty classes"
          />
          <KpiCard
            label="TX Counties & Zones"
            value={metrics.countyCount.toLocaleString()}
            sub="Geographic coverage"
          />
        </section>

        {/* Filter & Action Bar */}
        <section
          style={{
            backgroundColor: THEME.surface,
            border: `1px solid ${THEME.border}`,
            borderRadius: "8px",
            padding: "14px 16px",
            marginBottom: "16px",
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "12px",
          }}
        >
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "10px" }}>
            <input
              type="text"
              placeholder={
                isAuthenticated
                  ? "Search business, license #, county..."
                  : "Search county or vertical..."
              }
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              style={{
                backgroundColor: THEME.surfaceAlt,
                color: THEME.text,
                border: `1px solid ${THEME.border}`,
                borderRadius: "6px",
                padding: "8px 12px",
                fontSize: "13px",
                minWidth: "230px",
              }}
            />

            <select
              value={selectedVertical}
              onChange={(e) => setSelectedVertical(e.target.value)}
              style={{
                backgroundColor: THEME.surfaceAlt,
                color: THEME.text,
                border: `1px solid ${THEME.border}`,
                borderRadius: "6px",
                padding: "8px 12px",
                fontSize: "13px",
              }}
            >
              {verticals.map((v) => (
                <option key={v} value={v}>
                  {v === "ALL" ? "All E&S Verticals" : v}
                </option>
              ))}
            </select>

            <select
              value={selectedCounty}
              onChange={(e) => setSelectedCounty(e.target.value)}
              style={{
                backgroundColor: THEME.surfaceAlt,
                color: THEME.text,
                border: `1px solid ${THEME.border}`,
                borderRadius: "6px",
                padding: "8px 12px",
                fontSize: "13px",
              }}
            >
              {counties.map((c) => (
                <option key={c} value={c}>
                  {c === "ALL" ? `All TX Counties (${metrics.countyCount})` : c}
                </option>
              ))}
            </select>

            <label
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "7px",
                fontSize: "13px",
                color: THEME.text,
                cursor: "pointer",
                padding: "6px 10px",
                borderRadius: "6px",
                backgroundColor: expiring90Only ? THEME.oxbloodSoft : THEME.surfaceAlt,
                border: `1px solid ${expiring90Only ? THEME.oxblood : THEME.border}`,
                whiteSpace: "nowrap",
              }}
            >
              <input
                type="checkbox"
                checked={expiring90Only}
                onChange={(e) => setExpiring90Only(e.target.checked)}
              />
              Expiring in 90 Days
            </label>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <span style={{ fontSize: "12px", color: THEME.muted, whiteSpace: "nowrap" }}>
              Showing{" "}
              <strong style={{ color: THEME.gold }}>
                {displayedRows.length.toLocaleString()}
              </strong>{" "}
              of {filteredRows.length.toLocaleString()}
            </span>
            <button
              type="button"
              onClick={() => {
                if (!isAuthenticated) {
                  setAuthError("");
                  setLoginOpen(true);
                  return;
                }
                exportCsv(filteredRows);
              }}
              style={{
                backgroundColor: THEME.surfaceAlt,
                color: THEME.gold,
                border: `1px solid ${THEME.borderStrong}`,
                borderRadius: "6px",
                padding: "8px 13px",
                fontSize: "12px",
                fontWeight: 600,
                cursor: "pointer",
                whiteSpace: "nowrap",
              }}
            >
              {isAuthenticated ? "Export CSV" : "Sign in to Export"}
            </button>
          </div>
        </section>

        {/* Error Banner */}
        {errorMsg && (
          <div
            style={{
              backgroundColor: THEME.oxbloodSoft,
              border: `1px solid ${THEME.oxblood}`,
              color: THEME.oxbloodText,
              padding: "12px 16px",
              borderRadius: "8px",
              marginBottom: "16px",
              fontSize: "13px",
            }}
          >
            {errorMsg}
          </div>
        )}

        {/* Ledger Table */}
        <section
          style={{
            backgroundColor: THEME.surface,
            border: `1px solid ${THEME.border}`,
            borderRadius: "8px",
            overflow: "hidden",
          }}
        >
          <div style={{ overflowX: "auto" }}>
            <table
              style={{
                width: "100%",
                borderCollapse: "collapse",
                fontSize: "13px",
                textAlign: "left",
              }}
            >
              <thead>
                <tr
                  style={{
                    backgroundColor: THEME.surfaceAlt,
                    borderBottom: `1px solid ${THEME.borderStrong}`,
                    color: THEME.gold,
                    fontSize: "11px",
                    letterSpacing: "0.08em",
                    textTransform: "uppercase",
                  }}
                >
                  <th style={{ padding: "12px 14px", whiteSpace: "nowrap" }}>Business Name</th>
                  <th style={{ padding: "12px 14px", whiteSpace: "nowrap" }}>License #</th>
                  <th style={{ padding: "12px 14px", whiteSpace: "nowrap" }}>E&amp;S Vertical</th>
                  <th style={{ padding: "12px 14px", whiteSpace: "nowrap" }}>County</th>
                  <th style={{ padding: "12px 14px", whiteSpace: "nowrap" }}>Expiration</th>
                  <th style={{ padding: "12px 14px", whiteSpace: "nowrap" }}>Clock</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={6} style={{ padding: "28px", textAlign: "center", color: THEME.muted }}>
                      Loading live Texas TDLR records
                      {loadedCount > 0 ? ` (${loadedCount.toLocaleString()} synced)...` : "..."}
                    </td>
                  </tr>
                ) : filteredRows.length === 0 ? (
                  <tr>
                    <td colSpan={6} style={{ padding: "28px", textAlign: "center", color: THEME.muted }}>
                      No accounts match the active filters.
                    </td>
                  </tr>
                ) : (
                  displayedRows.map((row) => {
                    const isLapsed = row.daysUntilExp !== null && row.daysUntilExp < 0;
                    const isUrgent =
                      row.daysUntilExp !== null && row.daysUntilExp >= 0 && row.daysUntilExp <= 30;
                    const isSelected = activeRow && activeRow.id === row.id;

                    const pillBg = isLapsed
                      ? THEME.lapsedBg
                      : isUrgent
                      ? THEME.oxbloodSoft
                      : THEME.goldSoft;
                    const pillColor = isLapsed
                      ? THEME.lapsedText
                      : isUrgent
                      ? THEME.oxbloodText
                      : THEME.gold;
                    const pillBorder = isLapsed
                      ? THEME.lapsedBorder
                      : isUrgent
                      ? THEME.oxblood
                      : THEME.border;

                    return (
                      <tr
                        key={row.id}
                        onClick={() => setActiveRow(row)}
                        style={{
                          cursor: "pointer",
                          backgroundColor: isSelected ? THEME.surfaceAlt : "transparent",
                          borderBottom: `1px solid ${THEME.border}`,
                        }}
                      >
                        <td style={{ padding: "11px 14px", fontWeight: 600 }}>{row.name}</td>
                        <td
                          style={{
                            padding: "11px 14px",
                            fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
                            color: THEME.gold,
                            whiteSpace: "nowrap",
                          }}
                        >
                          {row.licenseNo}
                        </td>
                        <td style={{ padding: "11px 14px" }}>{row.vertical}</td>
                        <td style={{ padding: "11px 14px", color: THEME.muted, whiteSpace: "nowrap" }}>
                          {row.county}
                        </td>
                        <td
                          style={{
                            padding: "11px 14px",
                            fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
                            whiteSpace: "nowrap",
                          }}
                        >
                          <span
                            style={{
                              display: "inline-block",
                              padding: "3px 8px",
                              borderRadius: "4px",
                              fontSize: "12px",
                              whiteSpace: "nowrap",
                              backgroundColor: pillBg,
                              color: pillColor,
                              border: `1px solid ${pillBorder}`,
                            }}
                          >
                            {row.expDate}
                          </span>
                        </td>
                        <td
                          style={{
                            padding: "11px 14px",
                            fontSize: "12px",
                            whiteSpace: "nowrap",
                            fontVariantNumeric: "tabular-nums",
                            color: isLapsed
                              ? THEME.lapsedText
                              : isUrgent
                              ? THEME.oxbloodText
                              : THEME.muted,
                          }}
                        >
                          {formatClockLabel(row.daysUntilExp)}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {!loading && filteredRows.length > visibleLimit && (
            <div
              style={{
                padding: "14px 16px",
                borderTop: `1px solid ${THEME.border}`,
                display: "flex",
                justifyContent: "center",
                alignItems: "center",
                gap: "12px",
                backgroundColor: THEME.surfaceAlt,
              }}
            >
              <button
                type="button"
                onClick={() => setVisibleLimit((n) => n + DISPLAY_STEP)}
                style={{
                  backgroundColor: "transparent",
                  color: THEME.gold,
                  border: `1px solid ${THEME.borderStrong}`,
                  borderRadius: "6px",
                  padding: "7px 16px",
                  fontSize: "12px",
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                Load {Math.min(DISPLAY_STEP, filteredRows.length - visibleLimit).toLocaleString()} More
                ({(filteredRows.length - visibleLimit).toLocaleString()} remaining)
              </button>
            </div>
          )}
        </section>
      </main>

      {/* Broker Login Modal */}
      {loginOpen && (
        <div
          onClick={() => setLoginOpen(false)}
          style={{
            position: "fixed",
            inset: 0,
            backgroundColor: "rgba(5, 8, 16, 0.72)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "16px",
            zIndex: 60,
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: "min(400px, 100%)",
              backgroundColor: THEME.surface,
              border: `1px solid ${THEME.borderStrong}`,
              borderRadius: "10px",
              padding: "22px",
              boxShadow: "0 20px 50px rgba(0, 0, 0, 0.6)",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span
                style={{
                  fontSize: "11px",
                  letterSpacing: "0.12em",
                  textTransform: "uppercase",
                  color: THEME.gold,
                  fontWeight: 700,
                }}
              >
                Broker Desk Access
              </span>
              <button
                type="button"
                onClick={() => setLoginOpen(false)}
                style={{
                  backgroundColor: "transparent",
                  color: THEME.muted,
                  border: `1px solid ${THEME.border}`,
                  borderRadius: "6px",
                  padding: "3px 9px",
                  fontSize: "12px",
                  cursor: "pointer",
                }}
              >
                Close
              </button>
            </div>

            <h2 style={{ margin: "10px 0 6px", fontSize: "18px" }}>Passwordless Broker Login</h2>
            <p style={{ margin: "0 0 16px", fontSize: "13px", color: THEME.muted }}>
              Enter your authorized broker email and click the 1-click Magic Link sent to your
              inbox. Unmasks legal business names, full TDLR licenses, owner contacts, and CSV
              exports.
            </p>

            {authNotice && (
              <div
                style={{
                  backgroundColor: "rgba(16, 185, 129, 0.14)",
                  border: "1px solid rgba(52, 211, 153, 0.4)",
                  color: "#6EE7B7",
                  padding: "9px 12px",
                  borderRadius: "6px",
                  fontSize: "12px",
                  marginBottom: "12px",
                }}
              >
                {authNotice}
              </div>
            )}

            {authError && (
              <div
                style={{
                  backgroundColor: THEME.oxbloodSoft,
                  border: `1px solid ${THEME.oxblood}`,
                  color: THEME.oxbloodText,
                  padding: "9px 12px",
                  borderRadius: "6px",
                  fontSize: "12px",
                  marginBottom: "12px",
                }}
              >
                {authError}
              </div>
            )}

            <form onSubmit={handleSignIn} style={{ display: "grid", gap: "10px" }}>
              <input
                type="email"
                required
                placeholder="Authorized broker email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                style={{
                  backgroundColor: THEME.surfaceAlt,
                  color: THEME.text,
                  border: `1px solid ${THEME.border}`,
                  borderRadius: "6px",
                  padding: "10px 12px",
                  fontSize: "13px",
                  width: "100%",
                }}
              />
              <button
                type="submit"
                disabled={authBusy}
                style={{
                  backgroundColor: THEME.gold,
                  color: THEME.bg,
                  border: "none",
                  borderRadius: "6px",
                  padding: "10px 14px",
                  fontSize: "13px",
                  fontWeight: 700,
                  cursor: authBusy ? "wait" : "pointer",
                  marginTop: "4px",
                }}
              >
                {authBusy ? "Sending link..." : "Send Magic Login Link"}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Slide-Out Account Dossier Drawer */}
      {activeRow && (
        <aside
          style={{
            position: "fixed",
            top: 0,
            right: 0,
            width: "min(420px, 100vw)",
            height: "100vh",
            backgroundColor: THEME.surface,
            borderLeft: `1px solid ${THEME.borderStrong}`,
            padding: "20px",
            overflowY: "auto",
            zIndex: 50,
            boxShadow: "-12px 0 32px rgba(0,0,0,0.55)",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span
              style={{
                fontSize: "11px",
                letterSpacing: "0.12em",
                textTransform: "uppercase",
                color: THEME.gold,
                fontWeight: 700,
              }}
            >
              Account Brief
            </span>
            <button
              type="button"
              onClick={() => setActiveRow(null)}
              style={{
                backgroundColor: THEME.surfaceAlt,
                color: THEME.text,
                border: `1px solid ${THEME.border}`,
                borderRadius: "6px",
                padding: "4px 10px",
                cursor: "pointer",
                fontSize: "12px",
              }}
            >
              Close
            </button>
          </div>

          <h2 style={{ margin: "12px 0 4px", fontSize: "20px" }}>{activeRow.name}</h2>
          <p style={{ margin: "0 0 16px", color: THEME.muted, fontSize: "13px" }}>
            {activeRow.vertical} — {activeRow.county}
          </p>

          <div
            style={{
              backgroundColor: THEME.surfaceAlt,
              border: `1px solid ${THEME.border}`,
              borderRadius: "8px",
              padding: "14px",
              display: "grid",
              gap: "10px",
              fontSize: "13px",
            }}
          >
            <div>
              <span style={{ color: THEME.muted }}>License #: </span>
              <strong style={{ color: THEME.gold }}>{activeRow.licenseNo}</strong>
            </div>
            <div>
              <span style={{ color: THEME.muted }}>Expiration Date: </span>
              <strong>{activeRow.expDate}</strong>
            </div>
            <div>
              <span style={{ color: THEME.muted }}>Renewal Status: </span>
              <strong>{formatDrawerClock(activeRow.daysUntilExp)}</strong>
            </div>

            {isAuthenticated ? (
              <>
                {activeRow.ownerName && (
                  <div>
                    <span style={{ color: THEME.muted }}>Owner / Principal: </span>
                    <strong>{activeRow.ownerName}</strong>
                  </div>
                )}
                {(activeRow.businessPhone || activeRow.ownerPhone) && (
                  <div>
                    <span style={{ color: THEME.muted }}>Direct Phone: </span>
                    <strong>{formatPhone(activeRow.businessPhone || activeRow.ownerPhone)}</strong>
                  </div>
                )}
                {(activeRow.businessAddress || activeRow.cityStateZip) && (
                  <div>
                    <span style={{ color: THEME.muted }}>Address: </span>
                    <strong>
                      {[activeRow.businessAddress, activeRow.cityStateZip]
                        .filter(Boolean)
                        .join(", ")}
                    </strong>
                  </div>
                )}
              </>
            ) : (
              <div
                style={{
                  marginTop: "6px",
                  paddingTop: "10px",
                  borderTop: `1px solid ${THEME.border}`,
                  color: THEME.muted,
                  fontSize: "12px",
                }}
              >
                Full legal entity name, license number, principal contact, phone, and mailing
                address are server-gated to active broker accounts.
              </div>
            )}
          </div>

          <div style={{ marginTop: "18px", display: "flex", flexDirection: "column", gap: "10px" }}>
            {!isAuthenticated && (
              <button
                type="button"
                onClick={() => {
                  setAuthError("");
                  setLoginOpen(true);
                }}
                style={{
                  backgroundColor: THEME.gold,
                  color: THEME.bg,
                  border: "none",
                  borderRadius: "6px",
                  padding: "10px 14px",
                  fontWeight: 700,
                  fontSize: "13px",
                  cursor: "pointer",
                }}
              >
                Sign In to Unlock Account Brief
              </button>
            )}
            <a
              href="https://www.tdlr.texas.gov/LicenseSearch/"
              target="_blank"
              rel="noreferrer"
              style={{
                display: "block",
                textAlign: "center",
                backgroundColor: isAuthenticated ? THEME.gold : THEME.surfaceAlt,
                color: isAuthenticated ? THEME.bg : THEME.gold,
                border: isAuthenticated ? "none" : `1px solid ${THEME.borderStrong}`,
                textDecoration: "none",
                padding: "10px 14px",
                borderRadius: "6px",
                fontWeight: 700,
                fontSize: "13px",
              }}
            >
              Verify on TDLR Official Lookup
            </a>
          </div>
        </aside>
      )}
    </div>
  );
}

function KpiCard({ label, value, sub, accent = "gold" }) {
  const isOxblood = accent === "oxblood";
  return (
    <div
      style={{
        backgroundColor: THEME.surface,
        border: `1px solid ${isOxblood ? THEME.oxblood : THEME.border}`,
        borderRadius: "8px",
        padding: "14px 16px",
      }}
    >
      <div
        style={{
          fontSize: "11px",
          textTransform: "uppercase",
          letterSpacing: "0.09em",
          color: THEME.muted,
          marginBottom: "6px",
        }}
      >
        {label}
      </div>
      <div
        style={{
          fontSize: "24px",
          fontWeight: 700,
          fontVariantNumeric: "tabular-nums",
          color: isOxblood ? THEME.oxbloodText : THEME.gold,
          lineHeight: 1.15,
        }}
      >
        {value}
      </div>
      <div style={{ fontSize: "12px", color: THEME.muted, marginTop: "6px" }}>{sub}</div>
    </div>
  );
}
