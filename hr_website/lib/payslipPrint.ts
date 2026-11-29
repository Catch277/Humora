import type { PayslipDetail } from "@/lib/domain/entities/PayslipDetail";
import type { PayslipStatus } from "@/lib/domain/entities/Payslip";

export type PrintPayslipOptions = {
  detail: PayslipDetail;
  organizationName: string;
  employeeName: string;
  branchName: string;
};

const STATUS_LABELS: Record<PayslipStatus, string> = {
  PUBLISHED: "Đã phát hành",
  DRAFT: "Bản nháp",
  VOID: "Đã huỷ",
};

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function fmtMoney(amount: number): string {
  return new Intl.NumberFormat("vi-VN").format(Math.round(amount));
}

function fmtNumber(value: number): string {
  return new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 2 }).format(
    value,
  );
}

function fmtDateVi(isoDate: string | null | undefined): string {
  if (!isoDate) return "—";
  const parts = isoDate.slice(0, 10).split("-");
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

function sanitizeFilename(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .replace(/[^a-zA-Z0-9]+/g, "_")
    .replace(/^_|_$/g, "");
}

/** Đọc số nguyên (VNĐ) thành chữ tiếng Việt chuẩn cho dòng "Số tiền viết bằng chữ". */
function numberToVietnameseWords(raw: number): string {
  const n = Math.max(0, Math.round(raw));
  if (n === 0) return "Không đồng";

  const digits = [
    "không",
    "một",
    "hai",
    "ba",
    "bốn",
    "năm",
    "sáu",
    "bảy",
    "tám",
    "chín",
  ];
  const scales = ["", "nghìn", "triệu", "tỷ", "nghìn tỷ"];

  function readTriple(num: number, showZeroHundred: boolean): string {
    const h = Math.floor(num / 100);
    const t = Math.floor((num % 100) / 10);
    const u = num % 10;
    const parts: string[] = [];

    if (h > 0 || showZeroHundred) {
      parts.push(`${digits[h]} trăm`);
    }

    if (t > 1) {
      parts.push(`${digits[t]} mươi`);
      if (u === 1) parts.push("mốt");
      else if (u === 4) parts.push("tư");
      else if (u === 5) parts.push("lăm");
      else if (u > 0) parts.push(digits[u]);
    } else if (t === 1) {
      parts.push("mười");
      if (u === 5) parts.push("lăm");
      else if (u > 0) parts.push(digits[u]);
    } else if (u > 0) {
      if (h > 0 || showZeroHundred) parts.push("lẻ");
      parts.push(digits[u]);
    }

    return parts.join(" ");
  }

  const groups: number[] = [];
  let temp = n;
  while (temp > 0) {
    groups.push(temp % 1000);
    temp = Math.floor(temp / 1000);
  }

  const words: string[] = [];
  for (let i = groups.length - 1; i >= 0; i -= 1) {
    const g = groups[i];
    if (g === 0) continue;
    const showZeroHundred = i < groups.length - 1;
    const chunk = readTriple(g, showZeroHundred);
    const scale = scales[i] ?? "";
    words.push(scale ? `${chunk} ${scale}` : chunk);
  }

  const sentence = `${words.join(" ").trim()} đồng`;
  return sentence.charAt(0).toUpperCase() + sentence.slice(1);
}

type SalaryLineRow = {
  description: string;
  unit: string;
  quantity: string;
  unitPrice: string;
  amount: string;
  isDeduction?: boolean;
};

function buildSalaryRows(detail: PayslipDetail): SalaryLineRow[] {
  const { payslip, work_lines: workLines, items } = detail;
  const rows: SalaryLineRow[] = [];

  // Tách tổng tiền ca thường và ca tăng ca (KHÔNG liệt kê từng ca lẻ)
  const regularAmount = workLines
    .filter((w) => !w.is_overtime)
    .reduce((sum, w) => sum + Number(w.amount ?? 0), 0);
  const overtimeAmount = workLines
    .filter((w) => w.is_overtime)
    .reduce((sum, w) => sum + Number(w.amount ?? 0), 0);

  const regularHours = Math.round((payslip.regular_minutes / 60) * 100) / 100;
  const overtimeHours = Math.round((payslip.overtime_minutes / 60) * 100) / 100;

  // Lấy đơn giá đại diện nếu đồng nhất
  const firstRegular = workLines.find((w) => !w.is_overtime);
  const firstOvertime = workLines.find((w) => w.is_overtime);

  // Nếu không có work_lines chi tiết nhưng vẫn có work_amount thì hiển thị 1 dòng Lương chính
  if (payslip.regular_minutes > 0 || (payslip.work_amount > 0 && overtimeHours === 0)) {
    const amount = regularAmount > 0 ? regularAmount : payslip.work_amount - overtimeAmount;
    rows.push({
      description: `Lương hành chính tháng ${payslip.period_start.slice(5, 7)}/${payslip.period_start.slice(0, 4)}`,
      unit: "Giờ",
      quantity: fmtNumber(regularHours),
      unitPrice: firstRegular ? fmtMoney(firstRegular.hourly_rate) : "—",
      amount: fmtMoney(Math.max(0, amount)),
    });
  }

  if (payslip.overtime_minutes > 0 || overtimeAmount > 0) {
    rows.push({
      description: `Lương giờ tăng ca tháng ${payslip.period_start.slice(5, 7)}/${payslip.period_start.slice(0, 4)}`,
      unit: "Giờ",
      quantity: fmtNumber(overtimeHours),
      unitPrice: firstOvertime
        ? `${fmtMoney(firstOvertime.hourly_rate)} (×${firstOvertime.multiplier})`
        : "—",
      amount: fmtMoney(overtimeAmount),
    });
  }

  // Các khoản phụ cấp & thưởng (EARNING)
  items
    .filter((i) => i.kind === "EARNING")
    .forEach((item) => {
      rows.push({
        description: `${item.label} (${item.code})`,
        unit: "Khoản",
        quantity: "1",
        unitPrice: fmtMoney(item.amount),
        amount: fmtMoney(item.amount),
      });
    });

  // Các khoản khấu trừ (DEDUCTION)
  items
    .filter((i) => i.kind === "DEDUCTION")
    .forEach((item) => {
      rows.push({
        description: `Khấu trừ: ${item.label} (${item.code})`,
        unit: "Khoản",
        quantity: "1",
        unitPrice: fmtMoney(item.amount),
        amount: `-${fmtMoney(item.amount)}`,
        isDeduction: true,
      });
    });

  if (rows.length === 0) {
    rows.push({
      description: `Lương kỳ ${payslip.period_start.slice(5, 7)}/${payslip.period_start.slice(0, 4)}`,
      unit: "Kỳ",
      quantity: "1",
      unitPrice: fmtMoney(payslip.net_amount),
      amount: fmtMoney(payslip.net_amount),
    });
  }

  return rows;
}

function buildPayslipHtml(opts: PrintPayslipOptions): string {
  const { detail, organizationName, employeeName, branchName } = opts;
  const { payslip } = detail;

  const now = new Date();
  const vnParts = new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
    timeZone: "Asia/Bangkok",
  }).formatToParts(now);

  const part = (type: string) =>
    vnParts.find((p) => p.type === type)?.value ?? "";
  const dayStr = part("day");
  const monthStr = part("month");
  const yearStr = part("year");
  const signedTimestamp = `${yearStr}.${monthStr}.${dayStr} ${part("hour")}:${part("minute")}:${part("second")} +07:00`;

  const serialCode = `HR-${payslip.period_start.slice(0, 4)}${payslip.period_start.slice(5, 7)}`;
  const slipNo = payslip.id.replace(/-/g, "").slice(0, 8).toUpperCase();
  const empCode = payslip.employee_id.replace(/-/g, "").slice(0, 8).toUpperCase();
  const statusLabel = STATUS_LABELS[payslip.status] ?? payslip.status;
  const logoUrl = `${window.location.origin}/humora-logo.png`;
  const words = numberToVietnameseWords(payslip.net_amount);

  const salaryRows = buildSalaryRows(detail);
  const rowsHtml = salaryRows
    .map(
      (row, idx) => `
      <tr>
        <td class="c-center">${idx + 1}</td>
        <td>${escapeHtml(row.description)}</td>
        <td class="c-center">${escapeHtml(row.unit)}</td>
        <td class="c-center">${escapeHtml(row.quantity)}</td>
        <td class="c-right">${escapeHtml(row.unitPrice)}</td>
        <td class="c-right ${row.isDeduction ? "txt-deduct" : ""}">${escapeHtml(row.amount)}</td>
      </tr>`,
    )
    .join("");

  return `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8" />
  <title>Phieu_luong_${escapeHtml(sanitizeFilename(employeeName))}_${escapeHtml(payslip.period_start.slice(0, 7))}</title>
  <style>
    @page {
      size: A4 portrait;
      margin: 14mm 15mm 14mm 15mm;
    }
    * {
      box-sizing: border-box;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    body {
      margin: 0;
      padding: 0;
      font-family: "Times New Roman", "Be Vietnam Pro", Georgia, serif;
      color: #111827;
      background: #ffffff;
      font-size: 13px;
      line-height: 1.45;
    }
    .page {
      width: 100%;
      max-width: 780px;
      margin: 0 auto;
      padding: 6px 4px;
    }

    /* ── Header đơn vị ── */
    .top-header {
      display: flex;
      align-items: center;
      gap: 16px;
      padding-bottom: 10px;
      border-bottom: 1.5px solid #1f2937;
    }
    .logo-wrap img {
      width: 68px;
      height: 68px;
      object-fit: contain;
    }
    .org-info {
      flex: 1;
    }
    .org-title {
      margin: 0;
      font-size: 16px;
      font-weight: 700;
      text-transform: uppercase;
      color: #111827;
      letter-spacing: 0.02em;
    }
    .org-line {
      margin: 2px 0 0;
      font-size: 12px;
      color: #1f2937;
    }
    .org-line em {
      color: #374151;
    }

    /* ── Tiêu đề phiếu lương ── */
    .title-row {
      display: grid;
      grid-template-columns: 120px 1fr 150px;
      align-items: start;
      margin-top: 12px;
      margin-bottom: 10px;
    }
    .title-center {
      text-align: center;
    }
    .main-title {
      margin: 0;
      font-size: 20px;
      font-weight: 700;
      color: #b91c1c;
      letter-spacing: 0.03em;
      text-transform: uppercase;
    }
    .sub-title {
      margin: 1px 0 0;
      font-size: 13px;
      font-weight: 700;
      color: #b91c1c;
    }
    .electronic-note {
      margin: 2px 0 0;
      font-size: 11.5px;
      font-style: italic;
      color: #374151;
    }
    .date-line {
      margin: 4px 0 0;
      font-size: 12px;
      font-style: italic;
      color: #111827;
    }
    .serial-box {
      text-align: right;
      font-size: 12px;
      line-height: 1.6;
    }
    .serial-code {
      font-weight: 700;
      color: #111827;
    }
    .serial-no {
      font-weight: 700;
      font-size: 14px;
      color: #b91c1c;
    }

    /* ── Thông tin nhân viên ── */
    .info-section {
      margin-top: 8px;
      padding: 10px 0;
      border-top: 1px solid #d1d5db;
      font-size: 12.5px;
    }
    .info-row {
      display: flex;
      justify-content: space-between;
      gap: 16px;
      margin-bottom: 4px;
    }
    .info-row:last-child {
      margin-bottom: 0;
    }
    .info-cell {
      flex: 1;
    }
    .info-cell-right {
      min-width: 230px;
      text-align: left;
    }
    .lbl {
      color: #1f2937;
    }
    .lbl-en {
      font-style: italic;
      color: #4b5563;
      font-size: 11.5px;
    }
    .val {
      font-weight: 700;
      color: #111827;
    }

    /* ── Bảng lương chính kèm watermark ── */
    .table-wrap {
      position: relative;
      margin-top: 10px;
    }
    .watermark {
      position: absolute;
      inset: 0;
      display: flex;
      align-items: center;
      justify-content: center;
      pointer-events: none;
      z-index: 0;
    }
    .watermark img {
      width: 210px;
      height: 210px;
      object-fit: contain;
      opacity: 0.08;
    }
    table.salary-table {
      position: relative;
      z-index: 1;
      width: 100%;
      border-collapse: collapse;
      font-size: 12.5px;
      background: transparent;
    }
    table.salary-table th,
    table.salary-table td {
      border: 1px solid #374151;
      padding: 6px 8px;
    }
    table.salary-table thead tr.head-titles th {
      background: #f8fafc;
      text-align: center;
      font-weight: 700;
      font-size: 12px;
    }
    table.salary-table thead tr.head-nums th {
      background: #ffffff;
      text-align: center;
      font-weight: 400;
      font-style: italic;
      font-size: 11px;
      padding: 3px 6px;
      color: #4b5563;
    }
    table.salary-table tbody td {
      vertical-align: top;
      border-top: none;
      border-bottom: none;
      padding-top: 7px;
      padding-bottom: 7px;
    }
    table.salary-table tbody tr.spacer-row td {
      height: 110px;
      border-top: none;
      border-bottom: 1px solid #374151;
    }
    table.salary-table tfoot td {
      padding: 6px 8px;
      background: #ffffff;
    }
    table.salary-table tfoot tr.grand-total td {
      background: #f8fafc;
      font-weight: 700;
      font-size: 13.5px;
    }
    .c-center { text-align: center; }
    .c-right { text-align: right; font-variant-numeric: tabular-nums; }
    .txt-deduct { color: #b91c1c; }
    .words-row {
      font-size: 12.5px;
    }
    .words-val {
      font-style: italic;
      font-weight: 700;
    }

    /* ── Chữ ký & Dấu xác nhận điện tử ── */
    .signatures {
      margin-top: 22px;
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 24px;
      text-align: center;
      page-break-inside: avoid;
    }
    .sig-title {
      font-size: 13px;
      font-weight: 700;
      color: #111827;
    }
    .sig-sub {
      font-size: 11.5px;
      font-style: italic;
      color: #4b5563;
      margin-top: 2px;
    }
    .sig-emp-space {
      height: 76px;
    }
    .sig-emp-name {
      font-weight: 700;
      font-size: 13px;
    }
    .digital-stamp {
      display: inline-flex;
      align-items: center;
      gap: 10px;
      margin-top: 12px;
      padding: 8px 12px;
      border: 1.5px solid #16a34a;
      border-radius: 6px;
      background: #f0fdf4;
      text-align: left;
      max-width: 270px;
    }
    .stamp-check {
      width: 28px;
      height: 28px;
      flex-shrink: 0;
      color: #16a34a;
    }
    .stamp-text {
      font-family: Arial, Helvetica, sans-serif;
      font-size: 10px;
      line-height: 1.35;
      color: #14532d;
    }
    .stamp-org {
      font-weight: 700;
      text-transform: uppercase;
    }

    /* ── Chân trang ── */
    .doc-footer {
      margin-top: 26px;
      padding-top: 8px;
      border-top: 1px dashed #9ca3af;
      text-align: center;
      font-size: 10.5px;
      font-style: italic;
      color: #4b5563;
      line-height: 1.5;
    }
    .doc-footer strong {
      font-style: normal;
      color: #111827;
    }
  </style>
</head>
<body>
  <div class="page">
    <!-- Header đơn vị -->
    <header class="top-header">
      <div class="logo-wrap">
        <img src="${escapeHtml(logoUrl)}" alt="Humora" />
      </div>
      <div class="org-info">
        <h2 class="org-title">${escapeHtml(organizationName)}</h2>
        <p class="org-line"><strong>Hệ thống:</strong> <em>Humora HR — Quản lý nhân sự &amp; Tiền lương</em></p>
        <p class="org-line"><strong>Chi nhánh:</strong> ${escapeHtml(branchName || "Toàn tổ chức")} &nbsp;|&nbsp; <strong>Website:</strong> https://www.humoraa.id.vn</p>
      </div>
    </header>

    <!-- Tiêu đề chính -->
    <div class="title-row">
      <div></div>
      <div class="title-center">
        <h1 class="main-title">PHIẾU LƯƠNG NHÂN VIÊN</h1>
        <p class="sub-title">(EMPLOYEE PAYSLIP)</p>
        <p class="electronic-note">(Bản thể hiện của phiếu lương điện tử)</p>
        <p class="date-line">
          Ngày <em>(day)</em> <strong>${escapeHtml(dayStr)}</strong>
          tháng <em>(month)</em> <strong>${escapeHtml(monthStr)}</strong>
          năm <em>(year)</em> <strong>${escapeHtml(yearStr)}</strong>
        </p>
      </div>
      <div class="serial-box">
        <div>Ký hiệu <em>(Serial)</em>: <span class="serial-code">${escapeHtml(serialCode)}</span></div>
        <div>Số <em>(No.)</em>: <span class="serial-no">${escapeHtml(slipNo)}</span></div>
      </div>
    </div>

    <!-- Thông tin nhân viên -->
    <section class="info-section">
      <div class="info-row">
        <div class="info-cell">
          <span class="lbl">Họ tên nhân viên</span> <span class="lbl-en">(Employee&apos;s name)</span>:
          <span class="val">${escapeHtml(employeeName)}</span>
        </div>
        <div class="info-cell-right">
          <span class="lbl">Mã NV</span> <span class="lbl-en">(ID)</span>:
          <span class="val">${escapeHtml(empCode)}</span>
        </div>
      </div>
      <div class="info-row">
        <div class="info-cell">
          <span class="lbl">Chi nhánh làm việc</span> <span class="lbl-en">(Branch)</span>:
          <span class="val">${escapeHtml(branchName || "—")}</span>
        </div>
        <div class="info-cell-right">
          <span class="lbl">Trạng thái</span> <span class="lbl-en">(Status)</span>:
          <span class="val">${escapeHtml(statusLabel)}</span>
        </div>
      </div>
      <div class="info-row">
        <div class="info-cell">
          <span class="lbl">Kỳ tính lương</span> <span class="lbl-en">(Pay period)</span>:
          <span class="val">${escapeHtml(fmtDateVi(payslip.period_start))} – ${escapeHtml(fmtDateVi(payslip.period_end))}</span>
        </div>
        <div class="info-cell-right">
          <span class="lbl">Hình thức chi trả</span> <span class="lbl-en">(Payment)</span>:
          <span class="val">Chuyển khoản</span>
        </div>
      </div>
    </section>

    <!-- Bảng tổng hợp lương (không liệt kê từng ca lẻ) -->
    <section class="table-wrap">
      <div class="watermark">
        <img src="${escapeHtml(logoUrl)}" alt="" />
      </div>

      <table class="salary-table">
        <thead>
          <tr class="head-titles">
            <th style="width:42px;">Stt<br/><span class="lbl-en">(No.)</span></th>
            <th>Nội dung khoản lương<br/><span class="lbl-en">(Description)</span></th>
            <th style="width:74px;">Đơn vị tính<br/><span class="lbl-en">(Unit)</span></th>
            <th style="width:72px;">Số lượng<br/><span class="lbl-en">(Quantity)</span></th>
            <th style="width:110px;">Đơn giá (VNĐ)<br/><span class="lbl-en">(Unit price)</span></th>
            <th style="width:118px;">Thành tiền (VNĐ)<br/><span class="lbl-en">(Amount)</span></th>
          </tr>
          <tr class="head-nums">
            <th>1</th>
            <th>2</th>
            <th>3</th>
            <th>4</th>
            <th>5</th>
            <th>6</th>
          </tr>
        </thead>
        <tbody>
          ${rowsHtml}
          <tr class="spacer-row">
            <td></td><td></td><td></td><td></td><td></td><td></td>
          </tr>
        </tbody>
        <tfoot>
          <tr>
            <td colspan="5" class="c-right">Tổng thu nhập <span class="lbl-en">(Gross total)</span>:</td>
            <td class="c-right"><strong>${escapeHtml(fmtMoney(payslip.gross_amount))}</strong></td>
          </tr>
          <tr>
            <td colspan="5" class="c-right">Tổng khấu trừ <span class="lbl-en">(Deductions)</span>:</td>
            <td class="c-right ${payslip.deduction_amount > 0 ? "txt-deduct" : ""}">
              <strong>${payslip.deduction_amount > 0 ? `-${escapeHtml(fmtMoney(payslip.deduction_amount))}` : "0"}</strong>
            </td>
          </tr>
          <tr class="grand-total">
            <td colspan="5" class="c-right">Thực nhận <span class="lbl-en">(Net pay)</span>:</td>
            <td class="c-right">${escapeHtml(fmtMoney(payslip.net_amount))} VNĐ</td>
          </tr>
          <tr class="words-row">
            <td colspan="6">
              Số tiền viết bằng chữ <span class="lbl-en">(In words)</span>:
              <span class="words-val">${escapeHtml(words)}</span>
            </td>
          </tr>
        </tfoot>
      </table>
    </section>

    <!-- Chữ ký -->
    <section class="signatures">
      <div>
        <div class="sig-title">Người nhận lương <span class="lbl-en">(Employee)</span></div>
        <div class="sig-sub">(Ký và ghi rõ họ tên)</div>
        <div class="sig-emp-space"></div>
        <div class="sig-emp-name">${escapeHtml(employeeName)}</div>
      </div>
      <div>
        <div class="sig-title">Đơn vị chi trả <span class="lbl-en">(Employer)</span></div>
        <div class="sig-sub">(Ký và ghi rõ họ tên)</div>
        <div class="digital-stamp">
          <svg class="stamp-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M5 13l4 4L19 7" />
          </svg>
          <div class="stamp-text">
            <div>Digitally signed by</div>
            <div class="stamp-org">${escapeHtml(organizationName)}</div>
            <div>Date: ${escapeHtml(signedTimestamp)}</div>
          </div>
        </div>
      </div>
    </section>

    <!-- Chân trang -->
    <footer class="doc-footer">
      <div>Giải pháp quản lý nhân sự và tính lương điện tử được cung cấp bởi <strong>Humora HR</strong> — Website: https://www.humoraa.id.vn</div>
      <div>Mã tra cứu phiếu lương: <strong>${escapeHtml(payslip.id)}</strong></div>
    </footer>
  </div>
</body>
</html>`;
}

/**
 * Mở hộp thoại In / Lưu PDF (A4) cho phiếu lương cá nhân qua iframe ẩn:
 * - Không bị trình duyệt chặn popup.
 * - Giữ trọn font tiếng Việt có dấu và định dạng biểu mẫu (`print-color-adjust: exact`).
 */
export function printPayslipPdf(opts: PrintPayslipOptions): void {
  const html = buildPayslipHtml(opts);
  const iframe = document.createElement("iframe");
  iframe.style.position = "fixed";
  iframe.style.right = "0";
  iframe.style.bottom = "0";
  iframe.style.width = "0";
  iframe.style.height = "0";
  iframe.style.border = "0";
  iframe.setAttribute("aria-hidden", "true");
  document.body.appendChild(iframe);

  const doc = iframe.contentDocument ?? iframe.contentWindow?.document;
  if (!doc || !iframe.contentWindow) {
    document.body.removeChild(iframe);
    return;
  }

  const prevTitle = document.title;
  const pdfTitle = `Phieu_luong_${sanitizeFilename(opts.employeeName)}_${opts.detail.payslip.period_start.slice(0, 7)}`;

  doc.open();
  doc.write(html);
  doc.close();

  let cleaned = false;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    document.title = prevTitle;
    if (iframe.parentNode) {
      iframe.parentNode.removeChild(iframe);
    }
  };

  // Chỉ khôi phục tiêu đề sau khi đóng hộp thoại in (`afterprint`), tránh bị reset tên file sớm
  iframe.contentWindow.addEventListener("afterprint", cleanup, { once: true });
  window.addEventListener("afterprint", cleanup, { once: true });

  // Đợi logo tải xong rồi mở hộp thoại in/lưu PDF với tên file đặt sẵn
  window.setTimeout(() => {
    document.title = pdfTitle;
    iframe.contentWindow?.focus();
    iframe.contentWindow?.print();
    // Dự phòng nếu trình duyệt không bắn `afterprint`
    window.setTimeout(cleanup, 60_000);
  }, 350);
}
