/* civicmetric-web: 100% client-side zero-dependency statistical audit engine.
 * Runs exclusively in the user's browser — no data is ever transmitted to any server.
 * Statistical screening indicators only; not legal proof of wrongdoing.
 */

const CivicEngine = (() => {
  const BENFORD_EXPECTED = {};
  for (let d = 1; d <= 9; d++) {
    BENFORD_EXPECTED[d] = Math.log10(1 + 1 / d);
  }
  const LEGAL_THRESHOLDS = [100_000_000, 200_000_000];

  function parseCurrency(val) {
    if (val === null || val === undefined) return null;
    if (typeof val === "number") return Number.isFinite(val) ? val : null;
    const text = String(val).trim();
    if (!text || /^(na|n\/a|null|none|-)$/i.test(text)) return null;
    const noPrefix = text.replace(/\b(rp|idr|usd)\b/gi, "").trim();
    if (/^[+-]?\d+(?:\.\d+)?[eE][+-]?\d+$/.test(noPrefix)) {
      const n = Number(noPrefix);
      return Number.isFinite(n) ? n : null;
    }
    let cleaned = noPrefix.replace(/[^\d,.\-]/g, "");
    if (!cleaned) return null;

    if (cleaned.includes(",") && cleaned.includes(".")) {
      if (cleaned.lastIndexOf(",") > cleaned.lastIndexOf(".")) {
        cleaned = cleaned.replace(/\./g, "").replace(",", ".");
      } else {
        cleaned = cleaned.replace(/,/g, "");
      }
    } else if (cleaned.includes(",")) {
      const parts = cleaned.split(",");
      if (parts.length === 2 && parts[1].length <= 2) {
        cleaned = cleaned.replace(",", ".");
      } else {
        cleaned = cleaned.replace(/,/g, "");
      }
    } else if (cleaned.includes(".")) {
      const parts = cleaned.split(".");
      if (parts.length > 2 || (parts.length === 2 && parts[1].length === 3)) {
        cleaned = cleaned.replace(/\./g, "");
      }
    }
    const n = Number(cleaned);
    return Number.isFinite(n) ? n : null;
  }

  function parseCSV(text) {
    const clean = text.replace(/^\uFEFF/, "");
    const rows = [];
    let row = [];
    let field = "";
    let inQuotes = false;

    for (let i = 0; i < clean.length; i++) {
      const ch = clean[i];
      if (inQuotes) {
        if (ch === '"') {
          if (clean[i + 1] === '"') {
            field += '"';
            i++;
          } else {
            inQuotes = false;
          }
        } else {
          field += ch;
        }
      } else if (ch === '"') {
        inQuotes = true;
      } else if (ch === ",") {
        row.push(field.trim());
        field = "";
      } else if (ch === "\n" || ch === "\r") {
        if (ch === "\r" && clean[i + 1] === "\n") i++;
        row.push(field.trim());
        if (row.some((c) => c !== "")) rows.push(row);
        row = [];
        field = "";
      } else {
        field += ch;
      }
    }
    row.push(field.trim());
    if (row.some((c) => c !== "")) rows.push(row);
    if (rows.length < 2) return [];

    const headers = rows[0].map((h) => h.trim().toLowerCase());
    return rows.slice(1).map((r) => {
      const obj = {};
      headers.forEach((h, idx) => {
        obj[h] = r[idx] !== undefined ? r[idx] : "";
      });
      return obj;
    });
  }

  function pick(obj, keys) {
    for (const k of keys) {
      const v = obj[k.toLowerCase()];
      if (v !== undefined && v !== null && String(v).trim() !== "") {
        return String(v).trim();
      }
    }
    return "";
  }

  function parseDJPKXml(xmlText) {
    const parser = new DOMParser();
    const doc = parser.parseFromString(xmlText, "application/xml");
    const rows = Array.from(doc.getElementsByTagName("Row"));
    const aggSet = new Set([
      "pendapatan daerah",
      "pad",
      "tkdd",
      "pendapatan lainnya",
      "belanja daerah",
      "belanja lainnya",
      "pembiayaan daerah",
      "penerimaan pembiayaan daerah",
      "pengeluaran pembiayaan daerah",
    ]);
    const seen = new Set();
    const txs = [];
    let idx = 0;

    for (const r of rows) {
      const dataNodes = Array.from(r.getElementsByTagName("Data"));
      const vals = dataNodes.map((n) => (n.textContent || "").trim());
      if (vals.length < 3) continue;
      if (vals[0].toLowerCase() === "akun") continue;
      const account = vals[0];
      const alloc = parseCurrency(vals[1]) || 0;
      const real = parseCurrency(vals[2]) || 0;
      const key = `${account.toLowerCase()}|${alloc}|${real}`;
      if (seen.has(key) || aggSet.has(account.toLowerCase()) || real <= 0) continue;
      seen.add(key);
      idx++;
      txs.push({
        tx_id: `DJPK-${String(idx).padStart(3, "0")}:${account.slice(0, 28)}`,
        institution: "APBD DJPK",
        category: account.toLowerCase().includes("belanja") ? "belanja" : "pendapatan",
        amount: real,
        hps_estimate: alloc > 0 ? alloc : null,
        month: 12,
        vendor_id: null,
        bidder_count: null,
        submission_days: null,
        procurement_method: null,
        unit_price: null,
      });
    }
    return { txs, granularity: "aggregate" };
  }

  function parseFiscalRecords(text, filename = "") {
    const trimmed = text.trim();
    if (
      filename.toLowerCase().endsWith(".xls") ||
      trimmed.startsWith("<?xml") ||
      trimmed.includes("urn:schemas-microsoft-com:office:spreadsheet")
    ) {
      return parseDJPKXml(text);
    }

    let rawRows = [];
    if (filename.toLowerCase().endsWith(".json") || trimmed.startsWith("[") || trimmed.startsWith("{")) {
      const parsed = JSON.parse(text);
      rawRows = Array.isArray(parsed)
        ? parsed
        : parsed.fiscal_transactions || parsed.data || parsed.rows || parsed.items || [];
    } else {
      rawRows = parseCSV(text);
    }

    const txs = [];
    rawRows.forEach((raw, i) => {
      const row = {};
      for (const [k, v] of Object.entries(raw)) row[k.toLowerCase()] = v;

      const amount = parseCurrency(
        pick(row, [
          "amount",
          "nilai_kontrak",
          "realisasi",
          "realisasi_anggaran",
          "nilai_paket",
          "pagu",
          "anggaran",
          "hps",
        ])
      );
      if (!amount || amount <= 0) return;

      const hps = parseCurrency(
        pick(row, ["hps_estimate", "hps", "pagu", "pagu_anggaran", "budget_allocated"])
      );
      const bidderRaw = pick(row, ["bidder_count", "jumlah_peserta", "peserta"]);
      const daysRaw = pick(row, ["submission_days", "lama_pemasukan_hari", "hari_tender"]);
      const monthRaw = pick(row, ["month", "bulan"]);

      txs.push({
        tx_id: pick(row, ["tx_id", "kode_paket", "id_paket", "id"]) || `TX-${i + 1}`,
        institution:
          pick(row, ["institution", "satker", "kementerian_lembaga", "kementerian", "instansi"]) ||
          "Instansi Publik",
        category: pick(row, ["category", "kategori", "jenis_belanja", "akun"]) || "umum",
        amount,
        hps_estimate: hps,
        month: monthRaw ? Math.max(1, Math.min(12, parseInt(monthRaw, 10) || 1)) : 6,
        vendor_id: pick(row, ["vendor_id", "pemenang", "nama_penyedia", "vendor"]) || null,
        bidder_count: bidderRaw ? parseInt(bidderRaw, 10) : null,
        submission_days: daysRaw ? parseInt(daysRaw, 10) : null,
        procurement_method: pick(row, ["procurement_method", "metode", "metode_pengadaan"]) || null,
        unit_price: parseCurrency(pick(row, ["unit_price", "harga_satuan"])),
      });
    });

    const hasVendors = txs.some((t) => t.vendor_id);
    const hasProcurementCols = txs.some((t) => t.bidder_count !== null || t.submission_days !== null);
    const granularity = !hasVendors && !hasProcurementCols && txs.length < 30 ? "aggregate" : "transaction";
    return { txs, granularity };
  }

  function benfordFirstDigit(amounts) {
    const counts = {};
    for (let d = 1; d <= 9; d++) counts[d] = 0;
    let total = 0;
    for (const a of amounts) {
      const v = Math.abs(a);
      if (v <= 0) continue;
      const digit = parseInt(v.toExponential().charAt(0), 10);
      if (digit >= 1 && digit <= 9) {
        counts[digit]++;
        total++;
      }
    }
    const observed = {};
    let mad = 0;
    for (let d = 1; d <= 9; d++) {
      observed[d] = total > 0 ? counts[d] / total : 0;
      mad += Math.abs(observed[d] - BENFORD_EXPECTED[d]);
    }
    mad /= 9;
    let conformity = "insufficient_sample";
    if (total >= 30) {
      if (mad <= 0.006) conformity = "close_conformity";
      else if (mad <= 0.012) conformity = "acceptable";
      else if (mad <= 0.015) conformity = "marginally_acceptable";
      else conformity = "nonconformity";
    }
    return { sample_size: total, mad: Number(mad.toFixed(4)), conformity, observed, expected: BENFORD_EXPECTED };
  }

  function vendorHHI(txs) {
    const byVendor = {};
    let total = 0;
    for (const t of txs) {
      if (!t.vendor_id || t.amount <= 0) continue;
      byVendor[t.vendor_id] = (byVendor[t.vendor_id] || 0) + t.amount;
      total += t.amount;
    }
    const entries = Object.entries(byVendor).sort((a, b) => b[1] - a[1]);
    if (entries.length === 0 || total <= 0) {
      return { hhi: 0, vendor_count: 0, level: "no_vendor_data", top_vendors: [] };
    }
    let hhi = 0;
    const top = entries.slice(0, 5).map(([name, val]) => {
      const share = (val / total) * 100;
      return { vendor: name, value: val, share_pct: Number(share.toFixed(1)) };
    });
    for (const [, val] of entries) {
      const s = (val / total) * 100;
      hhi += s * s;
    }
    const level =
      hhi >= 2500 ? "highly_concentrated" : hhi >= 1500 ? "moderately_concentrated" : "competitive";
    return { hhi: Math.round(hhi), vendor_count: entries.length, level, top_vendors: top };
  }

  function screenPretender(txs, shortWindowDays = 5) {
    const groupCounts = {};
    for (const t of txs) {
      const ceil = t.hps_estimate && t.hps_estimate > 0 ? t.hps_estimate : t.amount;
      for (const th of LEGAL_THRESHOLDS) {
        if (ceil >= th * 0.85 && ceil < th) {
          const key = `${t.institution}|${t.category}|${th}`;
          groupCounts[key] = (groupCounts[key] || 0) + 1;
        }
      }
    }

    let holdCount = 0;
    let reviewCount = 0;
    let passCount = 0;
    let valueAtRisk = 0;

    const packages = txs.map((t) => {
      const ceil = t.hps_estimate && t.hps_estimate > 0 ? t.hps_estimate : t.amount;
      let risk = 0;
      const reasons = [];

      for (const th of LEGAL_THRESHOLDS) {
        if (ceil >= th * 0.85 && ceil < th) {
          const g = groupCounts[`${t.institution}|${t.category}|${th}`] || 0;
          if (g >= 2) {
            risk += 45;
            reasons.push(`Indikasi pecah paket < Rp${th / 1e6} jt (${g} paket serupa)`);
          } else {
            risk += 20;
            reasons.push(`Pagu mendekati batas Rp${th / 1e6} jt`);
          }
        }
      }
      if (t.submission_days !== null && t.submission_days < shortWindowDays) {
        risk += t.submission_days <= 2 ? 35 : 25;
        reasons.push(`Jadwal pemasukan mepet (${t.submission_days} hari)`);
      }
      if (t.bidder_count !== null && t.bidder_count === 1) {
        risk += 25;
        reasons.push("Peserta tunggal (single bidding)");
      }
      if (t.hps_estimate && t.hps_estimate > 0 && t.amount / t.hps_estimate >= 0.985) {
        risk += 15;
        reasons.push(`Nilai kontrak sangat mepet HPS (${((t.amount / t.hps_estimate) * 100).toFixed(1)}%)`);
      }
      if (
        t.procurement_method &&
        t.procurement_method.toLowerCase().includes("langsung") &&
        LEGAL_THRESHOLDS.some((th) => ceil >= th * 0.85 && ceil < th)
      ) {
        risk += 20;
        reasons.push("Pengadaan langsung di batas ambang hukum");
      }

      risk = Math.min(100, risk);
      const decision = risk >= 60 ? "HOLD" : risk >= 25 ? "REVIEW" : "PASS";
      if (decision === "HOLD") {
        holdCount++;
        valueAtRisk += ceil;
      } else if (decision === "REVIEW") {
        reviewCount++;
        valueAtRisk += ceil;
      } else {
        passCount++;
      }
      return { ...t, ceiling: ceil, risk, decision, reasons };
    });

    packages.sort((a, b) => b.risk - a.risk || b.ceiling - a.ceiling);
    return { holdCount, reviewCount, passCount, valueAtRisk, packages };
  }

  function auditFiscal(txs, granularity = "transaction") {
    const totalAmount = txs.reduce((s, t) => s + t.amount, 0);
    const benford = benfordFirstDigit(txs.map((t) => t.amount));
    const hhi = vendorHHI(txs);
    const gate = screenPretender(txs);

    const monthTotals = {};
    for (const t of txs) monthTotals[t.month] = (monthTotals[t.month] || 0) + t.amount;
    const monthsCovered = Object.keys(monthTotals).length;
    const q4Sum = (monthTotals[10] || 0) + (monthTotals[11] || 0) + (monthTotals[12] || 0);
    const q4Share = totalAmount > 0 ? q4Sum / totalAmount : 0;

    let penalty = 0;
    const flags = [];
    if (granularity === "transaction") {
      if (benford.conformity === "nonconformity") {
        penalty += 20;
        flags.push(`Benford D1 menyimpang (MAD=${benford.mad})`);
      } else if (benford.conformity === "marginally_acceptable") {
        penalty += 8;
        flags.push(`Benford D1 marginal (MAD=${benford.mad})`);
      }
    } else {
      flags.push("Data makro/agregat — uji Benford mikro dinonaktifkan otomatis");
    }
    if (hhi.level === "highly_concentrated") {
      penalty += 22;
      flags.push(`Konsentrasi vendor tinggi (HHI=${hhi.hhi})`);
    } else if (hhi.level === "moderately_concentrated") {
      penalty += 10;
      flags.push(`Konsentrasi vendor moderat (HHI=${hhi.hhi})`);
    }
    if (monthsCovered >= 6 && q4Share > 0.45) {
      penalty += 15;
      flags.push(`Lonjakan belanja Q4 (${(q4Share * 100).toFixed(1)}% total tahunan)`);
    }
    if (gate.holdCount > 0) {
      penalty += Math.min(25, gate.holdCount * 10);
      flags.push(`${gate.holdCount} paket masuk status HOLD pada Ex-Ante Gate`);
    }

    const score = Math.max(0, Math.min(100, 100 - penalty));
    const tier = score >= 80 ? "LOW RISK" : score >= 60 ? "MODERATE RISK" : score >= 40 ? "ELEVATED RISK" : "HIGH RISK";

    return {
      mode: "fiscal",
      count: txs.length,
      granularity,
      totalAmount,
      score,
      tier,
      benford,
      hhi,
      q4Share,
      monthsCovered,
      gate,
      flags,
    };
  }

  function evaluateLHKPN(csvText) {
    const rawRows = parseCSV(csvText);
    const grouped = {};
    for (const r of rawRows) {
      const id = pick(r, ["official_id", "nhk", "nama", "name"]) || "PEJABAT-1";
      const year = parseInt(pick(r, ["tahun_lapor", "tahun", "year"]).slice(0, 4), 10) || 2024;
      const total = parseCurrency(pick(r, ["total_harta", "total_wealth", "harta_bersih"]));
      if (total === null) continue;
      const sec = parseCurrency(pick(r, ["surat_berharga", "securities_value"])) || 0;
      const annualIncome =
        parseCurrency(pick(r, ["penghasilan_tahunan", "annual_income"])) || 360_000_000;
      if (!grouped[id]) grouped[id] = [];
      grouped[id].push({
        id,
        name: pick(r, ["nama", "name"]) || id,
        year,
        total,
        sec,
        annualIncome,
      });
    }

    const results = [];
    for (const [id, snaps] of Object.entries(grouped)) {
      snaps.sort((a, b) => a.year - b.year);
      const first = snaps[0];
      const last = snaps[snaps.length - 1];
      const years = Math.max(1, last.year - first.year);
      const delta = last.total - first.total;
      const incomeTotal = last.annualIncome * years;
      const cagr =
        first.total > 0 && last.total > 0 ? Math.pow(last.total / first.total, 1 / years) - 1 : null;

      // Blended return for declared securities/business holdings (15% vs 6%)
      const maxW = Math.max(first.total, last.total);
      const secShare = maxW > 0 ? Math.min(1, last.sec / maxW) : 0;
      const effReturn = secShare * 0.15 + (1 - secShare) * 0.06;
      const expectedFromAssets = first.total * Math.pow(1 + effReturn, years);
      const expectedAssetGrowth = Math.max(0, expectedFromAssets - first.total);
      const capacity = incomeTotal + expectedAssetGrowth;
      const unexplained = last.total - expectedFromAssets - incomeTotal * 0.5;
      const capRatio = capacity > 0 ? unexplained / capacity : 0;

      let penalty = 0;
      const flags = [];
      if (capRatio > 1.0 && unexplained > incomeTotal) {
        penalty += Math.min(45, 18 + (capRatio - 1) * 14);
        flags.push(`Arus masuk tak terjelaskan (${capRatio.toFixed(2)}x kapasitas wajar)`);
      }
      if (cagr !== null && cagr > 0.25) {
        penalty += Math.min(25, (cagr - 0.25) * 80);
        flags.push(`Pertumbuhan tahunan tinggi (CAGR ${(cagr * 100).toFixed(1)}%/thn)`);
      }
      for (let i = 1; i < snaps.length; i++) {
        const p = snaps[i - 1];
        const c = snaps[i];
        const gap = Math.max(1, c.year - p.year);
        if (p.total > 0 && c.total > 0) {
          const ann = Math.pow(c.total / p.total, 1 / gap) - 1;
          if (ann > 0.5 && (c.total - p.total) / gap > 0.75 * last.annualIncome) {
            penalty += 15;
            flags.push(
              gap === 1
                ? `Lonjakan 1 tahun (${c.year}: +${(ann * 100).toFixed(1)}%)`
                : `Lonjakan cepat ${p.year}-${c.year} (+${(ann * 100).toFixed(1)}%/thn)`
            );
          }
        }
      }

      const score = Math.max(0, Math.min(100, 100 - penalty));
      results.push({
        id,
        name: last.name,
        years_span: `${first.year}–${last.year} (${years} thn)`,
        wealth_before: first.total,
        wealth_after: last.total,
        delta,
        cagr_pct: cagr !== null ? Number((cagr * 100).toFixed(1)) : null,
        securities_share_pct: Number((secShare * 100).toFixed(1)),
        score: Number(score.toFixed(1)),
        flags,
        verifiability: "self_reported",
      });
    }

    return { mode: "lhkpn", count: results.length, records: results };
  }

  function evaluateIndividual(input) {
    const domains = (input.institution_domains || "")
      .toLowerCase()
      .split(/[,;]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const eduFields = (input.education_fields || "")
      .toLowerCase()
      .split(/[,;]+/)
      .map((s) => s.trim())
      .filter(Boolean);

    // 1. Technocracy fit (domain Jaccard + education level + relevant career share)
    const setD = new Set(domains);
    const setE = new Set(eduFields);
    let overlap = 0;
    for (const x of setD) if (setE.has(x)) overlap++;
    const union = new Set([...setD, ...setE]).size;
    const domainFit = union > 0 ? (overlap / union) * 100 : 50;

    const levelScores = { diploma: 60, bachelor: 75, master: 88, doctorate: 100 };
    const eduScore = levelScores[input.education_level || "bachelor"] || 75;
    const relYears = Math.max(0, Number(input.relevant_years) || 0);
    const totYears = Math.max(relYears, Number(input.total_career_years) || 0);
    const expScore = totYears > 0 ? Math.min(100, (relYears / Math.max(10, totYears)) * 100) : 40;
    const techScore = Number((0.45 * domainFit + 0.25 * eduScore + 0.30 * expScore).toFixed(1));

    // 2. Wealth delta (LHKPN self-reported, securities-aware)
    const wBefore = parseCurrency(input.wealth_before);
    const wAfter = parseCurrency(input.wealth_after);
    const secVal = parseCurrency(input.securities_value) || 0;
    const years = Math.max(1, Number(input.years_in_office) || 1);
    const annualInc = parseCurrency(input.annual_income) || 360_000_000;

    let wealthScore = null;
    let cagrPct = null;
    const wealthFlags = [];
    if (wBefore !== null && wAfter !== null && wBefore >= 0 && wAfter >= 0) {
      const incomeTotal = annualInc * years;
      const maxW = Math.max(wBefore, wAfter);
      const secShare = maxW > 0 ? Math.min(1, secVal / maxW) : 0;
      const effReturn = secShare * 0.15 + (1 - secShare) * 0.06;
      const expectedFromAssets = wBefore * Math.pow(1 + effReturn, years);
      const expectedAssetGrowth = Math.max(0, expectedFromAssets - wBefore);
      const capacity = incomeTotal + expectedAssetGrowth;
      const unexplained = wAfter - expectedFromAssets - incomeTotal * 0.5;
      const capRatio = capacity > 0 ? unexplained / capacity : 0;
      const cagr = wBefore > 0 && wAfter > 0 ? Math.pow(wAfter / wBefore, 1 / years) - 1 : null;
      cagrPct = cagr !== null ? Number((cagr * 100).toFixed(1)) : null;

      let wPen = 0;
      if (capRatio > 1.0 && unexplained > incomeTotal) {
        wPen += Math.min(45, 18 + (capRatio - 1) * 14);
        wealthFlags.push(`Arus masuk tak terjelaskan (${capRatio.toFixed(2)}x kapasitas wajar)`);
      }
      if (cagr !== null && cagr > 0.25) {
        wPen += Math.min(25, (cagr - 0.25) * 80);
        wealthFlags.push(`Pertumbuhan tahunan tinggi (CAGR ${cagrPct}%/thn)`);
      }
      wealthScore = Number(Math.max(0, 100 - wPen).toFixed(1));
    }

    // 3. Pre-Appointment Gate (conflict link + background + technocracy + wealth)
    let risk = 0;
    const reasons = [];

    if (input.vendor_conflict === "direct") {
      risk += 65;
      reasons.push("Tautan konflik kepentingan langsung (1-hop) ke vendor aktif instansi");
    } else if (input.vendor_conflict === "indirect") {
      risk += 35;
      reasons.push("Tautan konflik kepentingan tidak langsung (2-hop) ke vendor aktif");
    }

    if (input.background_status === "conviction") {
      risk += 65;
      reasons.push("Catatan vonis hukum inkrah terverifikasi (Putusan MA)");
    } else if (input.background_status === "sanction") {
      risk += 35;
      reasons.push("Catatan sanksi etik / temuan audit resmi");
    }

    if (techScore < 45) {
      risk += 30;
      reasons.push(`Kesesuaian bidang teknokratis rendah (${techScore}/100)`);
    } else if (techScore < 60) {
      risk += 15;
      reasons.push(`Kesesuaian bidang teknokratis moderat (${techScore}/100)`);
    }

    if (wealthScore !== null && wealthScore < 60) {
      risk += 25;
      reasons.push(`Anomali pertumbuhan LHKPN perlu klarifikasi (skor ${wealthScore}/100)`);
    }

    risk = Math.min(100, risk);
    const decision = risk >= 60 ? "HOLD" : risk >= 25 ? "REVIEW" : "PASS";

    return {
      mode: "individual",
      name: input.name || "Subjek Uji Lokal",
      role: input.role || "Jabatan Publik",
      decision,
      risk,
      technocracy_score: techScore,
      wealth_score: wealthScore,
      cagr_pct: cagrPct,
      wealth_flags: wealthFlags,
      reasons,
      verifiability: {
        profile: "institutional_roster",
        wealth: "self_reported",
        background: input.background_status === "conviction" ? "verified_judicial" : "unspecified",
      },
    };
  }

  return {
    parseCurrency,
    parseCSV,
    parseFiscalRecords,
    auditFiscal,
    evaluateLHKPN,
    evaluateIndividual,
    BENFORD_EXPECTED,
  };
})();

if (typeof module !== "undefined" && module.exports) {
  module.exports = CivicEngine;
}
