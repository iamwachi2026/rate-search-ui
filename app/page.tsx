"use client";

import React, { useEffect, useMemo, useState } from "react";
import { supabase } from "../lib/supabaseClient";

type Row = {
  carrier: string;
  pol_code: string;
  pol_name: string;
  pod_code: string;
  pod_name: string;
  container_type: string;
  currency: string;
  ocean_freight: number;
  transit_time_days: number | null;
  service: string | null;
  route_type: string | null;
  free_time: string | null;
  valid_from: string;
  valid_to: string;
  surcharge_text: string | null;
  remark: string | null;
};

type Port = { code: string; name: string };

const CONTAINER_OPTIONS = ["ALL", "20GP", "40HQ", "20RF", "40RH"] as const;
const POL_OPTIONS = ["ALL", "THBKK", "THLCH"] as const;

export default function Page() {
  const [ports, setPorts] = useState<Port[]>([]);
  const [podCode, setPodCode] = useState<string>("");
  const [polCode, setPolCode] = useState<(typeof POL_OPTIONS)[number]>("ALL");
  const [containerType, setContainerType] =
    useState<(typeof CONTAINER_OPTIONS)[number]>("ALL");
  const [onDate, setOnDate] = useState<string>(() => {
    const d = new Date();
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    return `${yyyy}-${mm}-${dd}`;
  });

  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState<string>("");

  // Load ports for POD dropdown
  useEffect(() => {
    (async () => {
      const { data, error } = await supabase
        .from("ports")
        .select("code,name")
        .eq("is_active", true)
        .order("code", { ascending: true });

      if (error) {
        setMsg(`โหลดรายชื่อพอร์ตไม่สำเร็จ: ${error.message}`);
        return;
      }
      setPorts((data ?? []) as Port[]);
    })();
  }, []);

  const podDisplay = useMemo(() => {
    const found = ports.find((p) => p.code === podCode);
    return found ? `${found.code} — ${found.name}` : "";
  }, [ports, podCode]);

  async function onSearch() {
    if (!podCode) {
      setMsg("กรุณาเลือก POD ก่อนครับ");
      return;
    }

    setLoading(true);
    setMsg("");

    const args: any = {
      p_pod_code: podCode,
      p_on_date: onDate,
    };
    if (polCode !== "ALL") args.p_pol_code = polCode;
    if (containerType !== "ALL") args.p_container_type = containerType;

    const { data, error } = await supabase.rpc("search_cost_rates", args);

    if (error) {
      setRows([]);
      setMsg(`ค้นหาไม่สำเร็จ: ${error.message}`);
    } else {
      setRows((data ?? []) as Row[]);
      if ((data ?? []).length === 0) {
        setMsg("ไม่พบเรตตามเงื่อนไขที่เลือก (ลองเปลี่ยนวันที่ หรือ POD/POL/Container)");
      }
    }
    setLoading(false);
  }

  const selectedPodLabel = podDisplay || (podCode ? podCode : "—");

  return (
    <div style={{ padding: 16, fontFamily: "Arial, sans-serif" }}>
      <h2 style={{ margin: 0 }}>Rate Search / Compare (Cost)</h2>
      <p style={{ marginTop: 6, color: "#444" }}>
        เลือก POD แล้วกด Search เพื่อดูเรตจากทุกสายเรือ (เรียงราคาถูก→แพง)
      </p>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "1fr 180px 180px 180px 140px",
          gap: 12,
          alignItems: "end",
          border: "1px solid #ddd",
          padding: 12,
          borderRadius: 8,
          marginTop: 12,
        }}
      >
        <div>
          <label style={{ display: "block", marginBottom: 6 }}>
            POD (Destination Port)
          </label>
          <select
            value={podCode}
            onChange={(e) => setPodCode(e.target.value)}
            style={{ width: "100%", padding: 8 }}
          >
            <option value="">— Select POD —</option>
            {ports.map((p) => (
              <option key={p.code} value={p.code}>
                {p.code} — {p.name}
              </option>
            ))}
          </select>
          <div style={{ marginTop: 6, color: "#666", fontSize: 12 }}>
            Selected: {selectedPodLabel}
          </div>
        </div>

        <div>
          <label style={{ display: "block", marginBottom: 6 }}>POL</label>
          <select
            value={polCode}
            onChange={(e) => setPolCode(e.target.value as any)}
            style={{ width: "100%", padding: 8 }}
          >
            {POL_OPTIONS.map((x) => (
              <option key={x} value={x}>
                {x}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label style={{ display: "block", marginBottom: 6 }}>
            Container Type
          </label>
          <select
            value={containerType}
            onChange={(e) => setContainerType(e.target.value as any)}
            style={{ width: "100%", padding: 8 }}
          >
            {CONTAINER_OPTIONS.map((x) => (
              <option key={x} value={x}>
                {x}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label style={{ display: "block", marginBottom: 6 }}>Valid on</label>
          <input
            type="date"
            value={onDate}
            onChange={(e) => setOnDate(e.target.value)}
            style={{ width: "100%", padding: 8 }}
          />
        </div>

        <div>
          <button
            onClick={onSearch}
            disabled={loading}
            style={{
              width: "100%",
              padding: 10,
              borderRadius: 8,
              border: "1px solid #333",
              background: loading ? "#eee" : "#fff",
              cursor: loading ? "not-allowed" : "pointer",
              fontWeight: 700,
            }}
          >
            {loading ? "Searching..." : "Search"}
          </button>
        </div>
      </div>

      {msg && (
        <div
          style={{
            marginTop: 12,
            padding: 10,
            background: "#fff7e6",
            border: "1px solid #ffd591",
            borderRadius: 8,
          }}
        >
          {msg}
        </div>
      )}

      <div style={{ marginTop: 14 }}>
        <div style={{ marginBottom: 8, color: "#444" }}>
          Results: <b>{rows.length}</b> row(s)
        </div>

        <div style={{ overflowX: "auto", border: "1px solid #ddd", borderRadius: 8 }}>
          <table style={{ borderCollapse: "collapse", width: "100%", minWidth: 1100 }}>
            <thead>
              <tr style={{ background: "#f6f6f6" }}>
                {[
                  "Carrier",
                  "POL",
                  "POD",
                  "Cont",
                  "Freight",
                  "Cur",
                  "T/T",
                  "Service",
                  "Route",
                  "Free Time",
                  "Valid From",
                  "Valid To",
                  "Remark",
                ].map((h) => (
                  <th
                    key={h}
                    style={{
                      textAlign: "left",
                      padding: 10,
                      borderBottom: "1px solid #ddd",
                      fontSize: 13,
                      whiteSpace: "nowrap",
                    }}
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, idx) => (
                <tr key={idx}>
                  <td style={cell}>{r.carrier}</td>
                  <td style={cell}>{r.pol_code}</td>
                  <td style={cell}>
                    {r.pod_code} — {r.pod_name}
                  </td>
                  <td style={cell}>{r.container_type}</td>
                  <td style={cell}>{Number(r.ocean_freight).toLocaleString()}</td>
                  <td style={cell}>{r.currency}</td>
                  <td style={cell}>{r.transit_time_days ?? ""}</td>
                  <td style={cell}>{r.service ?? ""}</td>
                  <td style={cell}>{r.route_type ?? ""}</td>
                  <td style={cell}>{r.free_time ?? ""}</td>
                  <td style={cell}>{r.valid_from}</td>
                  <td style={cell}>{r.valid_to}</td>
                  <td style={cell}>{r.remark ?? ""}</td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr>
                  <td style={{ padding: 12, color: "#666" }} colSpan={13}>
                    ยังไม่มีผลลัพธ์ (เลือก POD แล้วกด Search)
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div style={{ marginTop: 10, color: "#666", fontSize: 12 }}>
          * เรียงราคาถูก→แพงอัตโนมัติ (มาจากฟังก์ชัน search_cost_rates)
        </div>
      </div>
    </div>
  );
}

const cell: React.CSSProperties = {
  padding: 10,
  borderBottom: "1px solid #eee",
  fontSize: 13,
  whiteSpace: "nowrap",
};
