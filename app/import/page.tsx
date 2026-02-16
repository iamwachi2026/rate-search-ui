"use client";

import React, { useMemo, useState } from "react";

type ImportError = {
  row: number;
  field?: string;
  message: string;
};

type ImportResult = {
  ok: boolean;
  message?: string;
  source_file?: string;
  total_excel_rows?: number;
  generated_rate_rows?: number;
  inserted_rows?: number;
  errors?: ImportError[];
};

export default function ImportPage() {
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ImportResult | null>(null);

  const errorCount = useMemo(() => result?.errors?.length ?? 0, [result]);

  async function onImport() {
    if (!file) {
      alert("กรุณาเลือกไฟล์ Excel ก่อนครับ");
      return;
    }

    setBusy(true);
    setResult(null);

    try {
      const fd = new FormData();
      fd.append("file", file);

      const res = await fetch("/api/import-rate-sheet", {
  method: "POST",
  body: fd,
});

const contentType = res.headers.get("content-type") || "";
let json: ImportResult | null = null;

if (contentType.includes("application/json")) {
  json = (await res.json()) as ImportResult;
} else {
  const text = await res.text();
  // โชว์ข้อความจริงที่ server ส่งกลับมา (มักเป็น error page/stack)
  setResult({
    ok: false,
    message: `Server returned non-JSON response (HTTP ${res.status}).\n${text.slice(0, 600)}`,
  });
  setBusy(false);
  return;
}

if (!res.ok || !json.ok) {
  setResult({
    ok: false,
    message: json.message || `Import failed (HTTP ${res.status})`,
  });
} else {
  setResult(json);
}


      if (!res.ok || !json.ok) {
        setResult({
          ok: false,
          message: json.message || `Import failed (HTTP ${res.status})`,
        });
      } else {
        setResult(json);
      }
    } catch (e: any) {
      setResult({ ok: false, message: e?.message ?? String(e) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={{ padding: 16, fontFamily: "Arial, sans-serif", maxWidth: 980 }}>
      <h2 style={{ margin: 0 }}>Import Rate Sheet (Excel)</h2>
      <p style={{ marginTop: 6, color: "#444" }}>
        อัปโหลดไฟล์ Excel Template แล้วกด Import ระบบจะสร้าง POD อัตโนมัติ (ถ้าไม่มีใน Port Master) แต่ Carrier ต้องมีใน master ก่อน
      </p>

      <div
        style={{
          border: "1px solid #ddd",
          borderRadius: 10,
          padding: 14,
          marginTop: 12,
          display: "grid",
          gap: 10,
        }}
      >
        <div>
          <div style={{ marginBottom: 6, fontWeight: 700 }}>เลือกไฟล์ Excel</div>
          <input
            type="file"
            accept=".xlsx,.xls"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          />
          <div style={{ marginTop: 6, color: "#666", fontSize: 12 }}>
            {file ? `Selected: ${file.name}` : "No file selected"}
          </div>
        </div>

        <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
          <button
            onClick={onImport}
            disabled={busy}
            style={{
              padding: "10px 14px",
              borderRadius: 10,
              border: "1px solid #333",
              background: busy ? "#eee" : "#fff",
              cursor: busy ? "not-allowed" : "pointer",
              fontWeight: 700,
            }}
          >
            {busy ? "Importing..." : "Import"}
          </button>

          <a href="/" style={{ color: "#1677ff", textDecoration: "none" }}>
            ← ไปหน้า Rate Search
          </a>
        </div>
      </div>

      {result && (
        <div style={{ marginTop: 14 }}>
          <div
            style={{
              padding: 12,
              borderRadius: 10,
              border: "1px solid",
              borderColor: result.ok ? "#b7eb8f" : "#ffccc7",
              background: result.ok ? "#f6ffed" : "#fff2f0",
            }}
          >
            <div style={{ fontWeight: 800, marginBottom: 6 }}>
              {result.ok ? "✅ Import Success" : "❌ Import Failed"}
            </div>

            {result.message && <div style={{ marginBottom: 6 }}>{result.message}</div>}

            {result.ok && (
              <div style={{ color: "#333" }}>
                <div>
                  <b>File:</b> {result.source_file}
                </div>
                <div>
                  <b>Total Excel rows:</b> {result.total_excel_rows}
                </div>
                <div>
                  <b>Generated rate rows:</b> {result.generated_rate_rows}
                </div>
                <div>
                  <b>Inserted rows:</b> {result.inserted_rows}
                </div>
                <div>
                  <b>Errors:</b> {errorCount}
                </div>
              </div>
            )}
          </div>

          {errorCount > 0 && (
            <div style={{ marginTop: 12 }}>
              <div style={{ fontWeight: 800, marginBottom: 8 }}>
                รายการ Error (แนะนำให้แก้ใน Excel แล้ว Import ใหม่)
              </div>

              <div style={{ overflowX: "auto", border: "1px solid #ddd", borderRadius: 10 }}>
                <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 700 }}>
                  <thead>
                    <tr style={{ background: "#fafafa" }}>
                      <th style={th}>Excel Row</th>
                      <th style={th}>Field</th>
                      <th style={th}>Message</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.errors!.slice(0, 200).map((e, i) => (
                      <tr key={i}>
                        <td style={td}>{e.row}</td>
                        <td style={td}>{e.field ?? ""}</td>
                        <td style={td}>{e.message}</td>
                      </tr>
                    ))}
                    {result.errors!.length > 200 && (
                      <tr>
                        <td style={td} colSpan={3}>
                          แสดง 200 รายการแรกเท่านั้น (error ทั้งหมด {result.errors!.length})
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              <div style={{ marginTop: 8, color: "#666", fontSize: 12 }}>
                * ถ้าขึ้น “Carrier not found” ให้ไปเพิ่ม Carrier ใน Carrier Master ก่อน แล้ว Import ใหม่
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

const th: React.CSSProperties = {
  textAlign: "left",
  padding: 10,
  borderBottom: "1px solid #ddd",
  fontSize: 13,
  whiteSpace: "nowrap",
};

const td: React.CSSProperties = {
  padding: 10,
  borderBottom: "1px solid #eee",
  fontSize: 13,
  verticalAlign: "top",
};
