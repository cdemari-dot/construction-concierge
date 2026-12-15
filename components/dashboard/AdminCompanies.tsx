"use client";

import { useMemo, useState } from "react";
import { Tag } from "@/components/ui/Tag";
import { AccessButtons } from "./AccessButtons";

export interface AdminCompany {
  id: string;
  access_status: "active" | "paused" | "cancelled";
  is_mine: boolean;
  name: string;
  created_at: string;
  people: number;
  logins: number;
  jobs: number;
  punches_7d: number;
  last_punch: string | null;
}

const DAY = 86400000;
const PAGE = 25;
const th: React.CSSProperties = { padding: "6px 8px", textAlign: "left", color: "var(--mute)", fontSize: 10.5, letterSpacing: 1, textTransform: "uppercase", cursor: "pointer", whiteSpace: "nowrap" };
const td: React.CSSProperties = { padding: "10px 8px", verticalAlign: "top" };
const when = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString("en-CA", { timeZone: "America/Toronto", dateStyle: "medium", timeStyle: "short" }) : "never";

type Flag = { key: "new" | "stuck" | "quiet" | "healthy"; label: string; color: "lime" | "amber" | "red" | "mute" };

// Health is worked out from what the overview already knows: age, jobs, and recent punches.
function health(c: AdminCompany, now: number): Flag[] {
  if (c.access_status !== "active") return [];
  const age = (now - new Date(c.created_at).getTime()) / DAY;
  const idle = c.last_punch ? (now - new Date(c.last_punch).getTime()) / DAY : Infinity;
  const flags: Flag[] = [];
  if (age < 7) flags.push({ key: "new", label: "new", color: "mute" });
  if (age >= 3 && (c.jobs === 0 || (!c.last_punch && age >= 7))) flags.push({ key: "stuck", label: c.jobs === 0 ? "no jobs yet" : "never punched in", color: "amber" });
  if (c.last_punch && idle >= 14) flags.push({ key: "quiet", label: `quiet ${Math.floor(idle)} days`, color: "red" });
  if (c.punches_7d > 0) flags.push({ key: "healthy", label: "active", color: "lime" });
  return flags;
}

const FILTERS = [
  { key: "all", label: "All" },
  { key: "attention", label: "Needs attention" },
  { key: "healthy", label: "Active" },
  { key: "new", label: "New" },
  { key: "paused", label: "Paused" },
  { key: "cancelled", label: "Cancelled" },
] as const;
type FilterKey = (typeof FILTERS)[number]["key"];
type SortKey = "name" | "created_at" | "jobs" | "punches_7d" | "last_punch";

export function AdminCompanies({ companies }: { companies: AdminCompany[] }) {
  const [now] = useState(() => Date.now());
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<FilterKey>("all");
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "created_at", dir: -1 });
  const [page, setPage] = useState(0);

  const rows = useMemo(() => companies.map((c) => ({ c, flags: health(c, now) })), [companies, now]);
  const matches = (r: (typeof rows)[number], f: FilterKey) => {
    if (f === "all") return true;
    if (f === "paused" || f === "cancelled") return r.c.access_status === f;
    if (f === "attention") return r.flags.some((x) => x.key === "stuck" || x.key === "quiet");
    return r.flags.some((x) => x.key === f);
  };
  const counts = Object.fromEntries(FILTERS.map((f) => [f.key, rows.filter((r) => matches(r, f.key)).length])) as Record<FilterKey, number>;

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const list = rows.filter((r) => matches(r, filter) && (!needle || r.c.name.toLowerCase().includes(needle)));
    const val = (c: AdminCompany): number | string => (sort.key === "name" ? c.name.toLowerCase() : sort.key === "last_punch" ? (c.last_punch ? new Date(c.last_punch).getTime() : 0) : sort.key === "created_at" ? new Date(c.created_at).getTime() : c[sort.key]);
    return list.sort((a, b) => (val(a.c) < val(b.c) ? -1 : val(a.c) > val(b.c) ? 1 : 0) * sort.dir);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, q, filter, sort]);

  const pages = Math.max(1, Math.ceil(shown.length / PAGE));
  const at = Math.min(page, pages - 1);
  const visible = shown.slice(at * PAGE, at * PAGE + PAGE);
  const head = (key: SortKey, label: string) => (
    <th style={th} onClick={() => { setSort((s) => ({ key, dir: s.key === key ? (-s.dir as 1 | -1) : key === "name" ? 1 : -1 })); setPage(0); }}>
      {label}{sort.key === key ? (sort.dir === 1 ? " ▲" : " ▼") : ""}
    </th>
  );

  return (
    <div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 12 }}>
        <input
          type="search"
          value={q}
          onChange={(e) => { setQ(e.target.value); setPage(0); }}
          placeholder={`Search ${companies.length} companies`}
          aria-label="Search companies"
          style={{ background: "var(--panel)", border: "1px solid var(--line2)", borderRadius: 10, color: "var(--text)", padding: "8px 12px", fontSize: 13.5, minWidth: 220 }}
        />
        {FILTERS.map((f) => (
          <button key={f.key} type="button" className={`cc-btn sm ${filter === f.key ? "" : "ghost"}`} onClick={() => { setFilter(f.key); setPage(0); }}>
            {f.label} · {counts[f.key]}
          </button>
        ))}
      </div>

      <div style={{ overflowX: "auto" }}>
        <table style={{ width: "100%", fontSize: 13, borderCollapse: "collapse" }}>
          <thead>
            <tr>
              {head("name", "Company")}{head("created_at", "Created")}<th style={th}>Health</th>{head("jobs", "Jobs")}
              <th style={th}>People</th>{head("punches_7d", "Punches (7d)")}{head("last_punch", "Last punch")}<th style={th}>Access</th>
            </tr>
          </thead>
          <tbody key={`${filter}-${q}-${at}-${sort.key}-${sort.dir}`}>
            {visible.map(({ c, flags }, i) => (
              <tr key={c.id} className="cc-in" style={{ borderTop: "1px solid var(--line)", "--i": Math.min(i, 10) } as React.CSSProperties}>
                <td style={td}><b>{c.name}</b></td>
                <td style={td}>{when(c.created_at)}</td>
                <td style={td}>
                  <span style={{ display: "inline-flex", gap: 4, flexWrap: "wrap" }}>
                    {flags.length === 0 ? <span style={{ color: "var(--mute)" }}>-</span> : flags.map((f) => <Tag key={f.key} color={f.color}>{f.label}</Tag>)}
                  </span>
                </td>
                <td style={td}>{c.jobs}</td>
                <td style={td}>{c.people}</td>
                <td style={td}>{c.punches_7d}</td>
                <td style={td}>{when(c.last_punch)}</td>
                <td style={td}>
                  <div style={{ marginBottom: 6 }}>
                    <Tag color={c.access_status === "active" ? "lime" : c.access_status === "paused" ? "amber" : "red"}>{c.access_status}</Tag>
                  </div>
                  <AccessButtons companyId={c.id} name={c.name} status={c.access_status} isMine={c.is_mine} />
                </td>
              </tr>
            ))}
            {visible.length === 0 && (
              <tr><td colSpan={8} style={{ ...td, color: "var(--mute)" }}>No companies match.</td></tr>
            )}
          </tbody>
        </table>
      </div>

      {pages > 1 && (
        <div style={{ display: "flex", gap: 10, alignItems: "center", marginTop: 12, fontSize: 12.5, color: "var(--mute)" }}>
          <button type="button" className="cc-btn ghost sm" disabled={at === 0} onClick={() => setPage(at - 1)}>Previous</button>
          <span>Page {at + 1} of {pages} · {shown.length} companies</span>
          <button type="button" className="cc-btn ghost sm" disabled={at >= pages - 1} onClick={() => setPage(at + 1)}>Next</button>
        </div>
      )}
    </div>
  );
}
