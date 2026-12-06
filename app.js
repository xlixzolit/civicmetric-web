/* civicmetric-web UI controller — zero external dependencies, strict HTML escaping. */

(() => {
  let activeTab = "fiscal";
  let lastResult = null;
  let lastTitle = "";

  const canvas = document.getElementById("main-canvas");
  const fiscalControls = document.getElementById("fiscal-controls");
  const lhkpnControls = document.getElementById("lhkpn-controls");
  const controlRail = document.getElementById("control-rail");

  function esc(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function fmtRp(val) {
    if (val === null || val === undefined || !Number.isFinite(val)) return "—";
    const abs = Math.abs(val);
    const sign = val < 0 ? "-" : "";
    if (abs >= 1e12) return `${sign}Rp ${(abs / 1e12).toFixed(2)} T`;
    if (abs >= 1e9) return `${sign}Rp ${(abs / 1e9).toFixed(2)} M`;
    if (abs >= 1e6) return `${sign}Rp ${(abs / 1e6).toFixed(1)} jt`;
    return `${sign}Rp ${Math.round(abs).toLocaleString("id-ID")}`;
  }

  function renderBenfordSVG(benford) {
    const W = 560;
    const H = 190;
    const padL = 36;
    const padB = 26;
    const padT = 16;
    const plotW = W - padL - 16;
    const plotH = H - padT - padB;
    const maxVal = 0.40;
    const slotW = plotW / 9;

    let bars = "";
    let linePts = [];

    for (let d = 1; d <= 9; d++) {
      const obs = benford.observed[d] || 0;
      const exp = benford.expected[d] || 0;
      const cx = padL + (d - 0.5) * slotW;
      const barW = slotW * 0.54;
      const barH = Math.min(plotH, (obs / maxVal) * plotH);
      const barY = padT + plotH - barH;
      const expY = padT + plotH - Math.min(plotH, (exp / maxVal) * plotH);

      const dev = Math.abs(obs - exp);
      const fill = dev > 0.04 ? "#9e2a2b" : "#1a538a";
      bars += `<rect x="${(cx - barW / 2).toFixed(1)}" y="${barY.toFixed(1)}" width="${barW.toFixed(1)}" height="${barH.toFixed(1)}" fill="${fill}" opacity="0.88" />`;
      bars += `<text x="${cx.toFixed(1)}" y="${H - 8}" text-anchor="middle" font-size="11" fill="#102236" font-family="monospace">${d}</text>`;
      linePts.push(`${cx.toFixed(1)},${expY.toFixed(1)}`);
    }

    let grid = "";
    [0.1, 0.2, 0.3, 0.4].forEach((tick) => {
      const y = padT + plotH - (tick / maxVal) * plotH;
      grid += `<line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - 12}" y2="${y.toFixed(1)}" stroke="#d8e1ea" stroke-dasharray="3,3" />`;
      grid += `<text x="${padL - 6}" y="${(y + 3).toFixed(1)}" text-anchor="end" font-size="10" fill="#4a5d70" font-family="monospace">${Math.round(tick * 100)}%</text>`;
    });

    const dots = linePts
      .map((pt) => {
        const [x, y] = pt.split(",");
        return `<circle cx="${x}" cy="${y}" r="3.2" fill="#102236" />`;
      })
      .join("");

    return `
      <div class="chart-wrap">
        <div class="chart-legend">
          <span><i class="legend-dot" style="background:#1a538a"></i>Frekuensi teramati</span>
          <span><i class="legend-dot" style="background:#9e2a2b"></i>Deviasi &gt; 4%</span>
          <span><i class="legend-dot" style="background:#102236"></i>Kurva teoritis Benford</span>
        </div>
        <svg viewBox="0 0 ${W} ${H}" width="100%" style="max-width:${W}px;display:block" role="img" aria-label="Grafik distribusi digit pertama Benford">
          ${grid}
          ${bars}
          <polyline fill="none" stroke="#102236" stroke-width="1.8" points="${linePts.join(" ")}" />
          ${dots}
        </svg>
      </div>
    `;
  }

  function renderEmptyState() {
    if (activeTab === "legal") {
      renderLegalTab();
      return;
    }
    const isFiscal = activeTab === "fiscal";
    canvas.innerHTML = `
      <article class="empty-ledger">
        <h2>${isFiscal ? "Meja audit anggaran & pengadaan" : "Penyaringan lokal e-LHKPN"}</h2>
        <p>
          ${
            isFiscal
              ? "Masukkan berkas resmi APBD DJPK (.xls), APBN Kemenkeu (.csv/.json), atau paket LPSE/SIRUP (.csv/.json). Seluruh perhitungan statistik dilakukan langsung di browser Anda tanpa mengirim data ke server."
              : "Masukkan berkas CSV ringkasan publik e-Announcement LHKPN multi-tahun. Rumus memperhitungkan porsi surat berharga dan jeda tahun antar-pelaporan agar tidak memicu false positive pada pejabat berlatar usaha."
          }
        </p>
        <ol class="step-list">
          <li>Unduh berkas terbuka dari portal resmi (<code>djpk.kemenkeu.go.id</code>, <code>data-apbn.kemenkeu.go.id</code>, <code>lpse</code>/<code>sirup</code>, atau <code>elhkpn.kpk.go.id</code>).</li>
          <li>Jatuhkan berkas ke kotak di sebelah kiri, atau klik tombol demo fiktif untuk melihat cara kerja kalkulator.</li>
          <li>Unduh ringkasan hasil dalam format JSON atau Markdown untuk dokumentasi verifikasi lanjutan.</li>
        </ol>
      </article>
    `;
  }

  function renderLegalTab() {
    canvas.innerHTML = `
      <article class="legal-doc">
        <h2>Batasan Hukum &amp; Prinsip Penggunaan Bertanggung Jawab</h2>
        <p><em>Ringkasan edukatif koridor hukum Indonesia (per 2026), bukan nasihat resmi advokat.</em></p>

        <h3>1. Status perangkat lunak</h3>
        <p>
          CivicMetric adalah kalkulator statistik sumber terbuka (Lisensi MIT, <em>AS IS</em>) yang berjalan 100% di sisi klien (browser). Situs ini tidak menyimpan database pejabat, tidak menampung berkas pengguna di server, dan tidak mempublikasikan tuduhan terhadap siapa pun.
        </p>

        <h3>2. Dasar legalitas pengolahan data terbuka</h3>
        <ul>
          <li><strong>UU No. 14 Tahun 2008 (UU KIP):</strong> APBN, APBD, dokumen pengadaan publik, dan pengumuman LHKPN adalah informasi publik yang sah diolah warga negara (kecuali informasi dikecualikan Pasal 17).</li>
          <li><strong>Pasal 41 UU Tipikor jo. PP No. 43 Tahun 2018:</strong> Menjamin peran serta masyarakat dalam pencegahan tindak pidana korupsi.</li>
          <li><strong>UU No. 1 Tahun 2024 (UU ITE) &amp; Putusan MK No. 105/PUU-XXII/2024:</strong> Lembaga pemerintah, instansi, korporasi, profesi, dan jabatan tidak memiliki kedudukan hukum untuk melaporkan pidana pencemaran nama baik Pasal 27A UU ITE.</li>
          <li><strong>UU No. 1 Tahun 2023 (KUHP Baru):</strong> Pasal 433 ayat (3) dan Pasal 218 ayat (2) mengecualikan kritik objektif demi kepentingan umum.</li>
        </ul>

        <h3>3. Garis merah yang wajib dipatuhi pengguna</h3>
        <ul>
          <li><strong>UU No. 27 Tahun 2022 (UU PDP):</strong> Dilarang memproses atau menyebarkan data pribadi non-publik (NIK, alamat rumah, nomor telepon, rekening) tanpa dasar hukum.</li>
          <li><strong>Pasal 1365 &amp; 1372 KUHPerdata:</strong> Individu maupun perusahaan/vendor tetap dapat mengajukan gugatan perdata atas klaim tidak terverifikasi yang merugikan reputasi. Jangan pernah mempublikasikan label "korup/bersalah" hanya dari skor statistik.</li>
          <li><strong>Pasal 30 &amp; 32 UU ITE:</strong> Jangan melakukan akses ilegal, bypass login/captcha, atau scraping agresif ke server pemerintah.</li>
        </ul>
      </article>
    `;
  }

  function renderFiscalReport(res, title) {
    lastResult = res;
    lastTitle = title;
    const toneClass =
      res.score >= 80 ? "tone-low" : res.score >= 60 ? "tone-mod" : "tone-high";

    const flagsHtml = res.flags.length
      ? res.flags.map((f) => `<li>${esc(f)}</li>`).join("")
      : `<li class="clean-flag">Tidak ada anomali statistik utama yang terpicu pada berkas ini.</li>`;

    const pkgRows = res.gate.packages
      .slice(0, 40)
      .map((p) => {
        const cls =
          p.decision === "HOLD"
            ? "stamp-hold"
            : p.decision === "REVIEW"
            ? "stamp-review"
            : "stamp-pass";
        const reasons = p.reasons.length ? p.reasons.map(esc).join("; ") : "Tidak ada sinyal risiko";
        return `
          <tr>
            <td><code>${esc(p.tx_id)}</code></td>
            <td>${esc(p.institution)}<br><small style="color:#4a5d70">${esc(p.category)}</small></td>
            <td class="num">${esc(fmtRp(p.ceiling))}</td>
            <td><span class="stamp ${cls}">${esc(p.decision)}</span></td>
            <td class="num">${p.risk}</td>
            <td>${reasons}</td>
          </tr>
        `;
      })
      .join("");

    const vendorSection = res.hhi.vendor_count
      ? `
        <div class="ledger-section">
          <h3>Konsentrasi penyedia (HHI: ${res.hhi.hhi})</h3>
          <div class="table-wrap">
            <table>
              <thead><tr><th>Penyedia</th><th class="num">Total nilai</th><th class="num">Pangsa</th></tr></thead>
              <tbody>
                ${res.hhi.top_vendors
                  .map(
                    (v) =>
                      `<tr><td>${esc(v.vendor)}</td><td class="num">${esc(fmtRp(v.value))}</td><td class="num">${v.share_pct}%</td></tr>`
                  )
                  .join("")}
              </tbody>
            </table>
          </div>
        </div>
      `
      : "";

    canvas.innerHTML = `
      <article class="report-sheet">
        <div class="report-top">
          <h2>${esc(title)}</h2>
          <div class="export-bar">
            <button class="btn btn-ghost" id="btn-dl-json" type="button">Unduh JSON</button>
            <button class="btn btn-ghost" id="btn-dl-md" type="button">Unduh Markdown</button>
          </div>
        </div>

        <div class="kpi-strip">
          <div class="kpi-cell">
            <div class="kpi-label">Skor kesehatan fiskal</div>
            <div class="kpi-value ${toneClass}">${res.score.toFixed(1)}/100</div>
            <div class="kpi-sub">${esc(res.tier)}</div>
          </div>
          <div class="kpi-cell">
            <div class="kpi-label">Total nilai teraudit</div>
            <div class="kpi-value">${esc(fmtRp(res.totalAmount))}</div>
            <div class="kpi-sub">${res.count} baris (${esc(res.granularity)})</div>
          </div>
          <div class="kpi-cell">
            <div class="kpi-label">Ex-Ante Gate (HOLD / REVIEW)</div>
            <div class="kpi-value">${res.gate.holdCount} / ${res.gate.reviewCount}</div>
            <div class="kpi-sub">Nilai ditandai: ${esc(fmtRp(res.gate.valueAtRisk))}</div>
          </div>
          <div class="kpi-cell">
            <div class="kpi-label">Porsi Q4 / Benford MAD</div>
            <div class="kpi-value">${(res.q4Share * 100).toFixed(1)}%</div>
            <div class="kpi-sub">MAD: ${res.benford.mad} (${esc(res.benford.conformity)})</div>
          </div>
        </div>

        <div class="ledger-section">
          <h3>Sinyal utama</h3>
          <ul class="flag-list">${flagsHtml}</ul>
        </div>

        <div class="ledger-section">
          <h3>Distribusi digit pertama (Hukum Benford)</h3>
          ${renderBenfordSVG(res.benford)}
        </div>

        ${vendorSection}

        <div class="ledger-section">
          <h3>Daftar paket Ex-Ante Gate (maks. 40 teratas)</h3>
          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Kode</th>
                  <th>Instansi / Kategori</th>
                  <th class="num">Pagu / Nilai</th>
                  <th>Gate</th>
                  <th class="num">Risiko</th>
                  <th>Alasan penyaringan</th>
                </tr>
              </thead>
              <tbody>${pkgRows}</tbody>
            </table>
          </div>
        </div>
      </article>
    `;

    bindExportButtons();
  }

  function renderIndividualReport(res) {
    lastResult = res;
    lastTitle = `Screening Individu: ${res.name}`;
    const cls =
      res.decision === "HOLD"
        ? "stamp-hold"
        : res.decision === "REVIEW"
        ? "stamp-review"
        : "stamp-pass";

    const allFlags = [...res.reasons, ...res.wealth_flags];
    const flagsHtml = allFlags.length
      ? allFlags.map((f) => `<li>${esc(f)}</li>`).join("")
      : `<li class="clean-flag">Tidak ada sinyal risiko utama yang terpicu dari data yang dimasukkan.</li>`;

    canvas.innerHTML = `
      <article class="report-sheet">
        <div class="report-top">
          <div>
            <h2>${esc(res.name)}</h2>
            <p class="subtitle">${esc(res.role)}</p>
          </div>
          <div class="export-bar">
            <span class="stamp ${cls}" style="font-size:0.9rem;padding:5px 12px">${esc(res.decision)}</span>
            <button class="btn btn-ghost" id="btn-dl-json" type="button">Unduh JSON</button>
          </div>
        </div>

        <div class="kpi-strip">
          <div class="kpi-cell">
            <div class="kpi-label">Keputusan Pre-Appointment Gate</div>
            <div class="kpi-value">${esc(res.decision)}</div>
            <div class="kpi-sub">Skor risiko: ${res.risk}/100</div>
          </div>
          <div class="kpi-cell">
            <div class="kpi-label">Kesesuaian Teknokrasi</div>
            <div class="kpi-value">${res.technocracy_score}/100</div>
            <div class="kpi-sub">Sumber: <code>${esc(res.verifiability.profile)}</code></div>
          </div>
          <div class="kpi-cell">
            <div class="kpi-label">Skor LHKPN</div>
            <div class="kpi-value">${res.wealth_score !== null ? `${res.wealth_score}/100` : "n/a"}</div>
            <div class="kpi-sub">${res.cagr_pct !== null ? `CAGR ${res.cagr_pct}%/thn` : "Belum diisi"} · <code>self_reported</code></div>
          </div>
          <div class="kpi-cell">
            <div class="kpi-label">Status Hukum / Konflik</div>
            <div class="kpi-value">${res.risk >= 60 ? "Perlu tahan" : res.risk >= 25 ? "Perlu telaah" : "Lanjut"}</div>
            <div class="kpi-sub">Verifikasi manusia wajib</div>
          </div>
        </div>

        <div class="ledger-section">
          <h3>Alasan &amp; catatan penyaringan</h3>
          <ul class="flag-list">${flagsHtml}</ul>
        </div>
      </article>
    `;
    bindExportButtons();
  }

  function renderLHKPNReport(res, title) {
    lastResult = res;
    lastTitle = title;

    const rows = res.records
      .map((r) => {
        const cls = r.score >= 80 ? "stamp-pass" : r.score >= 60 ? "stamp-review" : "stamp-hold";
        const flags = r.flags.length ? r.flags.map(esc).join("; ") : "Dalam kisaran kapasitas wajar";
        return `
          <tr>
            <td><strong>${esc(r.name)}</strong><br><small style="color:#4a5d70">${esc(r.years_span)}</small></td>
            <td class="num">${esc(fmtRp(r.wealth_before))}</td>
            <td class="num">${esc(fmtRp(r.wealth_after))}</td>
            <td class="num">${r.cagr_pct !== null ? `${r.cagr_pct}%/thn` : "—"}</td>
            <td class="num">${r.securities_share_pct}%</td>
            <td><span class="stamp ${cls}">${r.score}/100</span></td>
            <td>${flags}</td>
          </tr>
        `;
      })
      .join("");

    canvas.innerHTML = `
      <article class="report-sheet">
        <div class="report-top">
          <h2>${esc(title)}</h2>
          <div class="export-bar">
            <button class="btn btn-ghost" id="btn-dl-json" type="button">Unduh JSON</button>
          </div>
        </div>
        <p class="hint">
          Status verifikasi bukti: <code>self_reported</code> (LHKPN dilaporkan sendiri). Hasil ini adalah penyaringan awal dan tidak membuktikan pelanggaran maupun kebersihan harta.
        </p>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Subjek &amp; Periode</th>
                <th class="num">Harta awal</th>
                <th class="num">Harta akhir</th>
                <th class="num">CAGR</th>
                <th class="num">Porsi surat berharga</th>
                <th>Skor</th>
                <th>Catatan statistik</th>
              </tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
      </article>
    `;

    bindExportButtons();
  }

  function renderIndividualReport(res) {
    lastResult = res;
    lastTitle = `Screening Individu: ${res.name}`;
    const cls =
      res.decision === "HOLD"
        ? "stamp-hold"
        : res.decision === "REVIEW"
        ? "stamp-review"
        : "stamp-pass";

    const allFlags = [...res.reasons, ...res.wealth_flags];
    const flagsHtml = allFlags.length
      ? allFlags.map((f) => `<li>${esc(f)}</li>`).join("")
      : `<li class="clean-flag">Tidak ada sinyal risiko utama yang terpicu dari data yang dimasukkan.</li>`;

    canvas.innerHTML = `
      <article class="report-sheet">
        <div class="report-top">
          <div>
            <h2>${esc(res.name)}</h2>
            <p class="subtitle">${esc(res.role)}</p>
          </div>
          <div class="export-bar">
            <span class="stamp ${cls}" style="font-size:0.9rem;padding:5px 12px">${esc(res.decision)}</span>
            <button class="btn btn-ghost" id="btn-dl-json" type="button">Unduh JSON</button>
          </div>
        </div>

        <div class="kpi-strip">
          <div class="kpi-cell">
            <div class="kpi-label">Keputusan Pre-Appointment Gate</div>
            <div class="kpi-value">${esc(res.decision)}</div>
            <div class="kpi-sub">Skor risiko: ${res.risk}/100</div>
          </div>
          <div class="kpi-cell">
            <div class="kpi-label">Kesesuaian Teknokrasi</div>
            <div class="kpi-value">${res.technocracy_score}/100</div>
            <div class="kpi-sub">Sumber: <code>${esc(res.verifiability.profile)}</code></div>
          </div>
          <div class="kpi-cell">
            <div class="kpi-label">Skor LHKPN</div>
            <div class="kpi-value">${res.wealth_score !== null ? `${res.wealth_score}/100` : "n/a"}</div>
            <div class="kpi-sub">${res.cagr_pct !== null ? `CAGR ${res.cagr_pct}%/thn` : "Belum diisi"} · <code>self_reported</code></div>
          </div>
          <div class="kpi-cell">
            <div class="kpi-label">Status Hukum / Konflik</div>
            <div class="kpi-value">${res.risk >= 60 ? "Perlu tahan" : res.risk >= 25 ? "Perlu telaah" : "Lanjut"}</div>
            <div class="kpi-sub">Verifikasi manusia wajib</div>
          </div>
        </div>

        <div class="ledger-section">
          <h3>Alasan &amp; catatan penyaringan</h3>
          <ul class="flag-list">${flagsHtml}</ul>
        </div>
      </article>
    `;
    bindExportButtons();
  }

  function downloadBlob(content, filename, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }

  function bindExportButtons() {
    const btnJson = document.getElementById("btn-dl-json");
    if (btnJson) {
      btnJson.addEventListener("click", () => {
        downloadBlob(JSON.stringify(lastResult, null, 2), "civicmetric-report.json", "application/json");
      });
    }
    const btnMd = document.getElementById("btn-dl-md");
    if (btnMd && lastResult && lastResult.mode === "fiscal") {
      btnMd.addEventListener("click", () => {
        const lines = [
          `# CivicMetric Report: ${lastTitle}`,
          "",
          `- **Skor Fiskal:** ${lastResult.score.toFixed(1)}/100 (${lastResult.tier})`,
          `- **Total Nilai:** ${fmtRp(lastResult.totalAmount)} (${lastResult.count} baris)`,
          `- **Ex-Ante Gate:** HOLD ${lastResult.gate.holdCount}, REVIEW ${lastResult.gate.reviewCount}, PASS ${lastResult.gate.passCount}`,
          "",
          "## Sinyal Utama",
          ...(lastResult.flags.length ? lastResult.flags.map((f) => `- ${f}`) : ["- Tidak ada sinyal utama."]),
          "",
          "> Catatan: Indikator anomali statistik untuk verifikasi lanjutan — bukan bukti hukum.",
        ];
        downloadBlob(lines.join("\n"), "civicmetric-report.md", "text/markdown");
      });
    }
  }

  function handleFiscalText(text, filename) {
    try {
      const { txs, granularity } = CivicEngine.parseFiscalRecords(text, filename);
      if (!txs.length) {
        canvas.innerHTML = `<article class="empty-ledger"><h2>Berkas tidak terbaca sebagai data anggaran</h2><p>Pastikan berkas CSV/JSON memiliki kolom nilai (seperti <code>amount</code>, <code>nilai_kontrak</code>, atau <code>realisasi</code>), atau unggah berkas <code>.xls</code> SpreadsheetML resmi DJPK.</p></article>`;
        return;
      }
      const res = CivicEngine.auditFiscal(txs, granularity);
      renderFiscalReport(res, `Audit: ${filename}`);
    } catch (err) {
      canvas.innerHTML = `<article class="empty-ledger"><h2>Gagal memproses berkas</h2><p>${esc(err.message)}</p></article>`;
    }
  }

  function handleLHKPNText(text, filename) {
    try {
      const res = CivicEngine.evaluateLHKPN(text);
      if (!res.records.length) {
        canvas.innerHTML = `<article class="empty-ledger"><h2>Data LHKPN kosong</h2><p>Pastikan CSV memiliki kolom <code>nama</code>, <code>tahun_lapor</code>, dan <code>total_harta</code>.</p></article>`;
        return;
      }
      renderLHKPNReport(res, `Screening LHKPN: ${filename}`);
    } catch (err) {
      canvas.innerHTML = `<article class="empty-ledger"><h2>Gagal memproses CSV LHKPN</h2><p>${esc(err.message)}</p></article>`;
    }
  }

  // Synthetic fictional demos (strictly synthetic names/IDs)
  const DEMO_FISCAL_CSV = [
    "kode_paket,satker,kategori,hps,nilai_kontrak,pemenang,jumlah_peserta,lama_pemasukan_hari,metode,bulan",
    "DEMO-01,Dinas Prasarana Kota Fiktif,pemeliharaan_jalan,198000000,197200000,CV. Angin Barat,1,2,Pengadaan Langsung,11",
    "DEMO-02,Dinas Prasarana Kota Fiktif,pemeliharaan_jalan,196500000,195800000,CV. Angin Barat,1,2,Pengadaan Langsung,11",
    "DEMO-03,Dinas Prasarana Kota Fiktif,pemeliharaan_jalan,194000000,193100000,CV. Angin Barat,1,3,Pengadaan Langsung,12",
    "DEMO-04,Dinas Prasarana Kota Fiktif,jembatan,1450000000,1280000000,PT. Karya Nusantara Fiktif,6,14,Tender,4",
    "DEMO-05,Dinas Prasarana Kota Fiktif,drainase,820000000,740000000,PT. Beton Timur Fiktif,5,12,Tender,6",
    "DEMO-06,Dinas Prasarana Kota Fiktif,gedung,2150000000,1980000000,PT. Cipta Fiktif,4,15,Tender,8",
    "DEMO-07,Dinas Prasarana Kota Fiktif,atk,97000000,96500000,CV. Angin Barat,1,2,Pengadaan Langsung,12",
    "DEMO-08,Dinas Prasarana Kota Fiktif,atk,95000000,94800000,CV. Angin Barat,1,2,Pengadaan Langsung,12",
  ].join("\n");

  const DEMO_LHKPN_CSV = [
    "official_id,nama,tahun_lapor,total_harta,surat_berharga,penghasilan_tahunan",
    "FIKTIF-01,Pejabat Fiktif A (ASN),2021,1800000000,0,360000000",
    "FIKTIF-01,Pejabat Fiktif A (ASN),2023,11500000000,0,360000000",
    "FIKTIF-02,Pejabat Fiktif B (Latar Usaha),2021,45000000000,38000000000,400000000",
    "FIKTIF-02,Pejabat Fiktif B (Latar Usaha),2023,58000000000,49000000000,400000000",
    "FIKTIF-03,Pejabat Fiktif C (Stabil),2021,2100000000,200000000,360000000",
    "FIKTIF-03,Pejabat Fiktif C (Stabil),2023,2650000000,250000000,360000000",
  ].join("\n");

  function setupDropzone(zoneId, inputId, handler) {
    const zone = document.getElementById(zoneId);
    const input = document.getElementById(inputId);
    const read = (file) => {
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => handler(String(reader.result || ""), file.name);
      reader.readAsText(file, "utf-8");
    };
    input.addEventListener("change", () => read(input.files[0]));
    zone.addEventListener("dragover", (e) => {
      e.preventDefault();
      zone.classList.add("dragover");
    });
    zone.addEventListener("dragleave", () => zone.classList.remove("dragover"));
    zone.addEventListener("drop", (e) => {
      e.preventDefault();
      zone.classList.remove("dragover");
      read(e.dataTransfer.files[0]);
    });
  }

  document.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      activeTab = btn.dataset.tab;
      document.querySelectorAll(".tab-btn").forEach((b) => b.classList.toggle("active", b === btn));
      fiscalControls.classList.toggle("hidden", activeTab !== "fiscal");
      lhkpnControls.classList.toggle("hidden", activeTab !== "lhkpn");
      controlRail.classList.toggle("hidden", activeTab === "legal");
      renderEmptyState();
    });
  });

  setupDropzone("fiscal-dropzone", "fiscal-file", handleFiscalText);
  setupDropzone("lhkpn-dropzone", "lhkpn-file", handleLHKPNText);

  document.getElementById("btn-demo-fiscal").addEventListener("click", () => {
    handleFiscalText(DEMO_FISCAL_CSV, "demo_pengadaan_fiktif.csv");
  });
  document.getElementById("btn-clear-fiscal").addEventListener("click", () => {
    document.getElementById("fiscal-file").value = "";
    renderEmptyState();
  });
  document.getElementById("btn-demo-lhkpn").addEventListener("click", () => {
    handleLHKPNText(DEMO_LHKPN_CSV, "demo_lhkpn_fiktif.csv");
  });
  document.getElementById("btn-clear-lhkpn").addEventListener("click", () => {
    document.getElementById("lhkpn-file").value = "";
    renderEmptyState();
  });

  document.getElementById("individual-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const res = CivicEngine.evaluateIndividual({
      name: document.getElementById("ind-name").value.trim(),
      role: document.getElementById("ind-role").value.trim(),
      institution_domains: document.getElementById("ind-domains").value,
      education_fields: document.getElementById("ind-edu-fields").value,
      education_level: document.getElementById("ind-edu-level").value,
      relevant_years: document.getElementById("ind-rel-years").value,
      total_career_years: Number(document.getElementById("ind-rel-years").value) + 2,
      wealth_before: document.getElementById("ind-w-before").value,
      wealth_after: document.getElementById("ind-w-after").value,
      securities_value: document.getElementById("ind-sec").value,
      years_in_office: document.getElementById("ind-years").value,
      vendor_conflict: document.getElementById("ind-conflict").value,
      background_status: document.getElementById("ind-bg").value,
    });
    renderIndividualReport(res);
  });

  document.getElementById("btn-demo-individual").addEventListener("click", () => {
    document.getElementById("ind-name").value = "Kandidat Fiktif PPK";
    document.getElementById("ind-role").value = "Pejabat Pembuat Komitmen (Dinas PU)";
    document.getElementById("ind-domains").value = "teknik_sipil, jalan";
    document.getElementById("ind-edu-fields").value = "sastra";
    document.getElementById("ind-edu-level").value = "bachelor";
    document.getElementById("ind-rel-years").value = "1";
    document.getElementById("ind-w-before").value = "1.500.000.000";
    document.getElementById("ind-w-after").value = "9.800.000.000";
    document.getElementById("ind-sec").value = "0";
    document.getElementById("ind-years").value = "2";
    document.getElementById("ind-conflict").value = "direct";
    document.getElementById("ind-bg").value = "sanction";
    document.getElementById("individual-form").requestSubmit();
  });

  renderEmptyState();
})();
