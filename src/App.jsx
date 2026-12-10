import React, { useEffect, useMemo, useState } from "react";
import { createClient } from "@supabase/supabase-js";

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL || "";
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY || "";
const TABLE_NAME = "tx_tdlr_licenses"; // Change if your table is named differently

const supabase =
  SUPABASE_URL && SUPABASE_ANON_KEY
    ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY)
    : null;

const THEME = {
  bg: "#0F1623",
  surface: "#141D2E",
  surfaceAlt: "#1B263B",
  border: "rgba(213, 184, 147, 0.18)",
  borderStrong: "rgba(213, 184, 147, 0.38)",
  bronze: "#D5B893",
  bronzeSoft: "rgba(213, 184, 147, 0.14)",
  oxblood: "#7A2329",
  oxbloodSoft: "rgba(122, 35, 41, 0.28)",
  oxbloodText: "#F2A6AC",
  text: "#F3EFE6",
  muted: "#9AA7BD",
};

function cleanStr(val) {
  if (val === null || val === undefined) return "";
  return String(val).trim().replace(/\.0$/, "");
}

function normalizeRow(raw, idx) {
  const name =
    cleanStr(raw.business_name) ||
    cleanStr(raw.name) ||
    cleanStr(raw.entity_name) ||
    cleanStr(raw.company_name) ||
    `TDLR Account #${idx + 1}`;

  const licenseNo =
    cleanStr(raw.license_number) ||
    cleanStr(raw.license_no) ||
    cleanStr(raw.lic_num) ||
    cleanStr(raw.id) ||
    "—";

  const vertical =
    cleanStr(raw.vertical) ||
    cleanStr(raw.license_type) ||
    cleanStr(raw.profession) ||
    cleanStr(raw.category) ||
    "Specialty E&S";

  const countyRaw =
    cleanStr(raw.county) ||
    cleanStr(raw.county_name) ||
    "UNSPECIFIED";
  const county = countyRaw.toUpperCase();

  const expRaw =
    cleanStr(raw.expiration_date) ||
    cleanStr(raw.exp_date) ||
    cleanStr(raw.expires_on) ||
    cleanStr(raw.expiration) ||
    "";

  const parsedDate = expRaw ? new Date(expRaw) : null;
  const isValidDate = parsedDate && !Number.isNaN(parsedDate.getTime());
  const now = new Date();
  const daysUntilExp = isValidDate
    ? Math.ceil((parsedDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24))
    : null;

  return {
    id: raw.id ?? `${licenseNo}-${idx}`,
    name,
    licenseNo,
    vertical,
    county,
    expDate: isValidDate ? parsedDate.toISOString().slice(0, 10) : expRaw || "—",
    daysUntilExp,
    raw,
  };
}

function maskName(name) {
  const parts = name.split(/\s+/).filter(Boolean);
  if (!parts.length) return "***";
  return `${parts[0].slice(0, 3).toUpperCase()} ***`;
}

function maskLicense(lic) {
  const digits = lic.replace(/[^A-Za-z0-9]/g, "");
  if (digits.length <= 3) return `***${digits}`;
  return `***${digits.slice(-3)}`;
}

function exportCsv(rows) {
  const headers = [
    "Business Name",
    "License Number",
    "Vertical",
    "County",
    "Expiration Date",
    "Days Remaining",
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
        r.daysUntilExp ?? "",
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
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState("");
  const [unlocked, setUnlocked] = useState(true); // Default preview unlocked for live demo clarity
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const [selectedVertical, setSelectedVertical] = useState("ALL");
  const [selectedCounty, setSelectedCounty] = useState("ALL");
  const [expiring90Only, setExpiring90Only] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [activeRow, setActiveRow] = useState(null);

  useEffect(() => {
    let mounted = true;
    async function loadData() {
      setLoading(true);
      setErrorMsg("");

      if (!supabase) {
        if (mounted) {
          setErrorMsg("Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY in environment.");
          setLoading(false);
        }
        return;
      }

      const { data, error } = await supabase
        .from(TABLE_NAME)
        .select("*")
        .limit(5000);

      if (!mounted) return;

      if (error) {
        setErrorMsg(`Supabase query failed (${TABLE_NAME}): ${error.message}`);
        setRows([]);
      } else {
        const normalized = (data || []).map(normalizeRow);
        normalized.sort((a, b) => {
          if (a.daysUntilExp === null && b.daysUntilExp === null) return 0;
          if (a.daysUntilExp === null) return 1;
          if (b.daysUntilExp === null) return -1;
          return a.daysUntilExp - b.daysUntilExp;
        });
        setRows(normalized);
      }
      setLoading(false);
    }

    loadData();
    return () => {
      mounted = false;
    };
  }, []);

  const verticals = useMemo(() => {
    const set = new Set(rows.map((r) => r.vertical).filter(Boolean));
    return ["ALL", ...Array.from(set).sort()];
  }, [rows]);

  const counties = useMemo(() => {
    const set = new Set(rows.map((r) => r.county).filter(Boolean));
    return ["ALL", ...Array.from(set).sort()];
  }, [rows]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return rows.filter((r) => {
      if (selectedVertical !== "ALL" && r.vertical !== selectedVertical) return false;
      if (selectedCounty !== "ALL" && r.county !== selectedCounty) return false;
      if (expiring90Only && (r.daysUntilExp === null || r.daysUntilExp > 90)) return false;
      if (q) {
        const hay = `${r.name} ${r.licenseNo} ${r.vertical} ${r.county}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [rows, selectedVertical, selectedCounty, expiring90Only, searchQuery]);

  const metrics = useMemo(() => {
    const total = rows.length;
    const exp30 = rows.filter((r) => r.daysUntilExp !== null && r.daysUntilExp <= 30).length;
    const exp90 = rows.filter((r) => r.daysUntilExp !== null && r.daysUntilExp <= 90).length;
    const verticalCount = Math.max(0, verticals.length - 1);
    const countyCount = Math.max(0, counties.length - 1);
    return { total, exp30, exp90, verticalCount, countyCount };
  }, [rows, verticals, counties]);

  function handleUnlockSubmit(e) {
    e.preventDefault();
    setUnlocked(true);
  }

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
              width: "10px",
              height: "28px",
              backgroundColor: THEME.bronze,
              borderRadius: "2px",
            }}
          />
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
              <span
                style={{
                  fontSize: "11px",
                  letterSpacing: "0.14em",
                  textTransform: "uppercase",
                  color: THEME.bronze,
                  fontWeight: 700,
                }}
              >
                Searsmont Risk Co.
              </span>
              <span
                style={{
                  fontSize: "11px",
                  padding: "2px 8px",
                  borderRadius: "4px",
                  backgroundColor: unlocked ? THEME.bronzeSoft : THEME.oxbloodSoft,
                  color: unlocked ? THEME.bronze : THEME.oxbloodText,
                  border: `1px solid ${unlocked ? THEME.borderStrong : THEME.oxblood}`,
                  fontWeight: 600,
                }}
              >
                {unlocked ? "BROKER PREVIEW ACTIVE" : "MASKED / LOCKED"}
              </span>
            </div>
            <h1 style={{ margin: "2px 0 0", fontSize: "19px", fontWeight: 700 }}>
              Texas Specialty E&amp;S Renewal &amp; Licensing Ledger
            </h1>
          </div>
        </div>

        <form
          onSubmit={handleUnlockSubmit}
          style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px" }}
        >
          <input
            type="email"
            placeholder="Broker email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            style={{
              backgroundColor: THEME.surfaceAlt,
              color: THEME.text,
              border: `1px solid ${THEME.border}`,
              borderRadius: "6px",
              padding: "7px 10px",
              fontSize: "12px",
              width: "165px",
            }}
          />
          <input
            type="password"
            placeholder="Access key"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            style={{
              backgroundColor: THEME.surfaceAlt,
              color: THEME.text,
              border: `1px solid ${THEME.border}`,
              borderRadius: "6px",
              padding: "7px 10px",
              fontSize: "12px",
              width: "130px",
            }}
          />
          <button
            type="submit"
            style={{
              backgroundColor: THEME.bronze,
              color: THEME.surface,
              border: "none",
              borderRadius: "6px",
              padding: "7px 14px",
              fontSize: "12px",
              fontWeight: 700,
              cursor: "pointer",
            }}
          >
            Unlock Full View
          </button>
          <button
            type="button"
            onClick={() => setUnlocked((v) => !v)}
            style={{
              backgroundColor: "transparent",
              color: THEME.muted,
              border: `1px solid ${THEME.border}`,
              borderRadius: "6px",
              padding: "7px 11px",
              fontSize: "12px",
              cursor: "pointer",
            }}
          >
            {unlocked ? "Mask Rows" : "Preview Unmasked"}
          </button>
        </form>
      </header>

      <main style={{ maxWidth: "1360px", margin: "0 auto", padding: "20px 24px 48px" }}>
        {/* 5-Card KPI Strip */}
        <section
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))",
            gap: "12px",
            marginBottom: "18px",
          }}
        >
          <KpiCard label="Synced TX Records" value={metrics.total.toLocaleString()} sub="TDLR Dataset 7358-krk7" />
          <KpiCard
            label="Expiring Within 30d"
            value={metrics.exp30.toLocaleString()}
            sub="Immediate renewal clock"
            accent={metrics.exp30 > 0 ? "oxblood" : "bronze"}
          />
          <KpiCard
            label="Expiring Within 90d"
            value={metrics.exp90.toLocaleString()}
            sub="90-day submission window"
            accent="bronze"
          />
          <KpiCard label="Tracked E&S Verticals" value={metrics.verticalCount} sub="Specialty classes" />
          <KpiCard label="TX Counties & Zones" value={metrics.countyCount} sub="Geographic coverage" />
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
              placeholder="Search business or license #..."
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
            <span style={{ fontSize: "12px", color: THEME.muted }}>
              Showing <strong style={{ color: THEME.bronze }}>{filteredRows.length}</strong> of{" "}
              {rows.length}
            </span>
            <button
              type="button"
              onClick={() => exportCsv(filteredRows)}
              style={{
                backgroundColor: THEME.surfaceAlt,
                color: THEME.bronze,
                border: `1px solid ${THEME.borderStrong}`,
                borderRadius: "6px",
                padding: "8px 13px",
                fontSize: "12px",
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              Export CSV
            </button>
          </div>
        </section>

        {/* Error or Loading Banner */}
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
                    color: THEME.bronze,
                    fontSize: "11px",
                    letterSpacing: "0.08em",
                    textTransform: "uppercase",
                  }}
                >
                  <th style={{ padding: "12px 14px" }}>Business Name</th>
                  <th style={{ padding: "12px 14px" }}>License #</th>
                  <th style={{ padding: "12px 14px" }}>E&amp;S Vertical</th>
                  <th style={{ padding: "12px 14px" }}>County</th>
                  <th style={{ padding: "12px 14px" }}>Expiration</th>
                  <th style={{ padding: "12px 14px" }}>Clock</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={6} style={{ padding: "28px", textAlign: "center", color: THEME.muted }}>
                      Loading live Texas TDLR records from Supabase...
                    </td>
                  </tr>
                ) : filteredRows.length === 0 ? (
                  <tr>
                    <td colSpan={6} style={{ padding: "28px", textAlign: "center", color: THEME.muted }}>
                      No accounts match the active filters.
                    </td>
                  </tr>
                ) : (
                  filteredRows.slice(0, 250).map((row) => {
                    const isUrgent = row.daysUntilExp !== null && row.daysUntilExp <= 30;
                    const isSelected = activeRow && activeRow.id === row.id;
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
                        <td style={{ padding: "11px 14px", fontWeight: 600 }}>
                          {unlocked ? row.name : maskName(row.name)}
                        </td>
                        <td
                          style={{
                            padding: "11px 14px",
                            fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
                            color: THEME.bronze,
                          }}
                        >
                          {unlocked ? row.licenseNo : maskLicense(row.licenseNo)}
                        </td>
                        <td style={{ padding: "11px 14px" }}>{row.vertical}</td>
                        <td style={{ padding: "11px 14px", color: THEME.muted }}>{row.county}</td>
                        <td
                          style={{
                            padding: "11px 14px",
                            fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
                          }}
                        >
                          <span
                            style={{
                              padding: "3px 8px",
                              borderRadius: "4px",
                              fontSize: "12px",
                              backgroundColor: isUrgent ? THEME.oxbloodSoft : THEME.bronzeSoft,
                              color: isUrgent ? THEME.oxbloodText : THEME.bronze,
                              border: `1px solid ${isUrgent ? THEME.oxblood : THEME.border}`,
                            }}
                          >
                            {row.expDate}
                          </span>
                        </td>
                        <td
                          style={{
                            padding: "11px 14px",
                            fontSize: "12px",
                            color: isUrgent ? THEME.oxbloodText : THEME.muted,
                          }}
                        >
                          {row.daysUntilExp === null ? "—" : `${row.daysUntilExp}d`}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>
      </main>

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
                color: THEME.bronze,
                fontWeight: 700,
              }}
            >
              Account Dossier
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

          <h2 style={{ margin: "12px 0 4px", fontSize: "20px" }}>
            {unlocked ? activeRow.name : maskName(activeRow.name)}
          </h2>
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
              <strong style={{ color: THEME.bronze }}>
                {unlocked ? activeRow.licenseNo : maskLicense(activeRow.licenseNo)}
              </strong>
            </div>
            <div>
              <span style={{ color: THEME.muted }}>Expiration Date: </span>
              <strong>{activeRow.expDate}</strong>
            </div>
            <div>
              <span style={{ color: THEME.muted }}>Renewal Countdown: </span>
              <strong>
                {activeRow.daysUntilExp !== null ? `${activeRow.daysUntilExp} days` : "Unavailable"}
              </strong>
            </div>
          </div>

          <div style={{ marginTop: "18px", display: "flex", flexDirection: "column", gap: "10px" }}>
            <a
              href="https://www.tdlr.texas.gov/LicenseSearch/"
              target="_blank"
              rel="noreferrer"
              style={{
                display: "block",
                textAlign: "center",
                backgroundColor: THEME.bronze,
                color: THEME.surface,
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

function KpiCard({ label, value, sub, accent = "bronze" }) {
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
          color: isOxblood ? THEME.oxbloodText : THEME.bronze,
          lineHeight: 1.15,
        }}
      >
        {value}
      </div>
      <div style={{ fontSize: "12px", color: THEME.muted, marginTop: "6px" }}>{sub}</div>
    </div>
  );
}
