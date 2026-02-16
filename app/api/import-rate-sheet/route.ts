export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import * as XLSX from "xlsx";
import { supabaseAdmin } from "@/lib/supabaseAdmin";

type ImportError = {
  row: number;
  field?: string;
  message: string;
};

function normalizeText(v: any) {
  return String(v ?? "").trim();
}

function toNumber(v: any): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(String(v).replace(/,/g, "").trim());
  return Number.isFinite(n) ? n : null;
}

function toDateISO(v: any): string | null {
  if (!v) return null;

  if (v instanceof Date && !isNaN(v.getTime())) {
    return v.toISOString().slice(0, 10);
  }
  if (typeof v === "number") {
    const d = XLSX.SSF.parse_date_code(v);
    if (!d) return null;
    const yyyy = String(d.y).padStart(4, "0");
    const mm = String(d.m).padStart(2, "0");
    const dd = String(d.d).padStart(2, "0");
    return `${yyyy}-${mm}-${dd}`;
  }

  const s = String(v).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;

  const m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (m) {
    const dd = m[1].padStart(2, "0");
    const mm = m[2].padStart(2, "0");
    const yyyy = m[3];
    return `${yyyy}-${mm}-${dd}`;
  }
  return null;
}

export async function POST(req: Request) {
  try {
    const form = await req.formData();
    const file = form.get("file") as File | null;

    if (!file) {
      return NextResponse.json({ ok: false, message: "No file uploaded" }, { status: 400 });
    }

    const buf = Buffer.from(await file.arrayBuffer());
    const wb = XLSX.read(buf, { type: "buffer" });
    const ws = wb.Sheets[wb.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json<any>(ws, { defval: "" });

    // Load carriers master
    const { data: carrierRows, error: carrierErr } = await supabaseAdmin
      .from("carriers")
      .select("id,name")
      .eq("is_active", true);

    if (carrierErr) throw carrierErr;

    const carrierMap = new Map<string, number>();
    (carrierRows ?? []).forEach((c: any) => carrierMap.set(String(c.name).toUpperCase(), c.id));

    // Load ports master
    const { data: portRows, error: portErr } = await supabaseAdmin
      .from("ports")
      .select("id,code,name,country,is_active");

    if (portErr) throw portErr;

    const portMap = new Map<string, any>();
    (portRows ?? []).forEach((p: any) => portMap.set(String(p.code).toUpperCase(), p));

    const polBkk = portMap.get("THBKK");
    const polLch = portMap.get("THLCH");
    if (!polBkk || !polLch) {
      return NextResponse.json({
        ok: false,
        message: "Missing POL ports: please create ports THBKK and THLCH in Port Master first.",
      }, { status: 400 });
    }

    const errors: ImportError[] = [];
    const portUpserts: any[] = [];

    // Prepare POD ports auto-create
    rows.forEach((r, idx) => {
      const excelRowNo = idx + 2;
      const podCode = normalizeText(r["POD COD"]).toUpperCase();
      const podName = normalizeText(r["POD"]);
      const country = normalizeText(r["Country"]);

      if (!podCode) {
        errors.push({ row: excelRowNo, field: "POD COD", message: "Missing POD code" });
        return;
      }
      if (!podName) {
        errors.push({ row: excelRowNo, field: "POD", message: "Missing POD name" });
        return;
      }
      if (!portMap.has(podCode)) {
        portUpserts.push({
          code: podCode,
          name: podName,
          country: country || null,
          is_active: true,
        });
      }
    });

    if (portUpserts.length > 0) {
      const { error: upPortErr } = await supabaseAdmin
        .from("ports")
        .upsert(portUpserts, { onConflict: "code" });
      if (upPortErr) throw upPortErr;

      // reload ports
      const { data: portsReload, error: portReloadErr } = await supabaseAdmin
        .from("ports")
        .select("id,code,name,country,is_active");
      if (portReloadErr) throw portReloadErr;

      portMap.clear();
      (portsReload ?? []).forEach((p: any) => portMap.set(String(p.code).toUpperCase(), p));
    }

    // Build inserts for cost_rates
    const inserts: any[] = [];

    for (let idx = 0; idx < rows.length; idx++) {
      const r = rows[idx];
      const excelRowNo = idx + 2;

      const carrierName = normalizeText(r["Carrier"]).toUpperCase();
      if (!carrierName) {
        errors.push({ row: excelRowNo, field: "Carrier", message: "Missing carrier" });
        continue;
      }
      const carrierId = carrierMap.get(carrierName);
      if (!carrierId) {
        errors.push({ row: excelRowNo, field: "Carrier", message: `Carrier not found in master: ${carrierName}` });
        continue;
      }

      const podCode = normalizeText(r["POD COD"]).toUpperCase();
      const pod = portMap.get(podCode);
      if (!pod) {
        errors.push({ row: excelRowNo, field: "POD COD", message: `POD not found/created: ${podCode}` });
        continue;
      }

      const validFrom = toDateISO(r["Valid From"]);
      const validTo = toDateISO(r["Valid To"]);
      if (!validFrom || !validTo) {
        errors.push({ row: excelRowNo, field: "Valid From/To", message: "Invalid valid_from/valid_to" });
        continue;
      }

      const service = normalizeText(r["Service"]) || null;
      const tt = toNumber(r["T/T (days)"]) ?? null;
      const routeType = normalizeText(r["Route (d/ts)"]) || null;
      const freeTime = normalizeText(r["Free Time (day)"]) || null;
      const surchargeText = normalizeText(r["Surcharge"]) || null;
      const remark = normalizeText(r["Remark"]) || null;

      const bkk20 = toNumber(r["Rate BKK 20GP"]);
      const bkk40 = toNumber(r["Rate BKK 40HQ"]);
      const lch20 = toNumber(r["Rate LCH 20GP"]);
      const lch40 = toNumber(r["Rate LCH 40HQ"]);

      const sourceFile = file.name;

      const add = (polId: number, container: string, freight: number | null) => {
        if (freight === null) return;
        inserts.push({
          carrier_id: carrierId,
          pol_id: polId,
          pod_id: pod.id,
          container_type_code: container,
          currency: "USD",
          ocean_freight: freight,
          service,
          transit_time_days: tt,
          route_type: routeType,
          free_time: freeTime,
          valid_from: validFrom,
          valid_to: validTo,
          surcharge_text: surchargeText,
          remark,
          source_file_name: sourceFile,
          source_row_no: excelRowNo,
        });
      };

      add(polBkk.id, "20GP", bkk20);
      add(polBkk.id, "40HQ", bkk40);
      add(polLch.id, "20GP", lch20);
      add(polLch.id, "40HQ", lch40);
    }

    let insertedCount = 0;
    if (inserts.length > 0) {
      const { data: upData, error: upErr } = await supabaseAdmin
        .from("cost_rates")
        .upsert(inserts, {
          onConflict: "carrier_id,pol_id,pod_id,container_type_code,valid_from,valid_to,ocean_freight",
          ignoreDuplicates: true,
        })
        .select("id");

      if (upErr) throw upErr;
      insertedCount = (upData ?? []).length;
    }

    return NextResponse.json({
      ok: true,
      source_file: file.name,
      total_excel_rows: rows.length,
      generated_rate_rows: inserts.length,
      inserted_rows: insertedCount,
      errors,
    });
  } catch (e: any) {
    return NextResponse.json({ ok: false, message: e?.message ?? String(e) }, { status: 500 });
  }
}
