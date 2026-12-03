import { Colors } from '@/src/constants/colors';
import type { OperatorPeriodOverview, OperatorStatistics } from '@/src/types/rescue';
import { statusSlices } from './statisticsCharts';

export type ReportFormat = 'doc' | 'xls';

export interface ReportExportOptions {
  english: boolean;
  generatedAt?: Date;
  reporterName?: string | null;
}

function escapeXml(value: string | number | null | undefined): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function escapeHtml(value: string | number | null | undefined): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function percentage(part: number, total: number): number {
  if (total <= 0 || part <= 0) return 0;
  return Math.round((part * 1000) / total) / 10;
}

export function resolveStatisticsOverview(data: OperatorStatistics): OperatorPeriodOverview {
  if (data.overview) return data.overview;
  const totalCases = data.statuses.reduce((sum, item) => sum + item.count, 0);
  const completedCases = data.statuses.find((item) => item.status === 'completed')?.count ?? 0;
  const cancelledCases = data.statuses.find((item) => item.status === 'cancelled')?.count ?? 0;
  const activeCases = Math.max(0, totalCases - completedCases - cancelledCases);
  return {
    totalCases,
    completedCases,
    cancelledCases,
    activeCases,
    completionRate: percentage(completedCases, totalCases),
    cancellationRate: percentage(cancelledCases, totalCases),
    averageEtaMinutes: null,
    averageRating: null,
    reviewCount: 0,
    incidentCount: 0,
    openIncidents: 0,
    activeCustomers: 0,
    activeProviders: 0,
  };
}

export function formatIsoDateVn(isoDate: string): string {
  if (!isoDate || isoDate.length < 10) return isoDate;
  return `${isoDate.slice(8, 10)}/${isoDate.slice(5, 7)}/${isoDate.slice(0, 4)}`;
}

export function formatBucketLabel(isoDate: string, granularity: OperatorStatistics['granularity']): string {
  if (granularity === 'month' && isoDate.length >= 7) {
    return `${isoDate.slice(5, 7)}/${isoDate.slice(0, 4)}`;
  }
  return formatIsoDateVn(isoDate);
}

export function formatVietnamTimestamp(date: Date): string {
  const vn = new Date(date.getTime() + 7 * 60 * 60 * 1000);
  const dd = String(vn.getUTCDate()).padStart(2, '0');
  const mm = String(vn.getUTCMonth() + 1).padStart(2, '0');
  const yyyy = vn.getUTCFullYear();
  const hh = String(vn.getUTCHours()).padStart(2, '0');
  const min = String(vn.getUTCMinutes()).padStart(2, '0');
  return `${dd}/${mm}/${yyyy} ${hh}:${min} (UTC+7)`;
}

export function formatReportPeriodLabel(data: OperatorStatistics, english: boolean): string {
  if (data.period === 'year') {
    return english ? `Year ${data.fromDate.slice(0, 4)}` : `Năm ${data.fromDate.slice(0, 4)}`;
  }
  if (data.period === 'month') {
    const month = Number.parseInt(data.fromDate.slice(5, 7), 10);
    const year = data.fromDate.slice(0, 4);
    return english ? `Month ${month}/${year}` : `Tháng ${month}/${year}`;
  }
  return `${formatIsoDateVn(data.fromDate)} – ${formatIsoDateVn(data.toDate)}`;
}

export function teamStatusLabel(status: string, english: boolean): string {
  if (status === 'verified') return english ? 'Verified' : 'Đã xác minh';
  if (status === 'suspended') return english ? 'Suspended' : 'Tạm đình chỉ';
  return english ? 'Pending' : 'Chờ xác minh';
}

export function cancellationReasonLabel(code: string, english: boolean): string {
  const labels: Record<string, { vi: string; en: string }> = {
    issue_resolved: { vi: 'Xe đã tự khắc phục được', en: 'Vehicle issue resolved' },
    changed_mind: { vi: 'Khách đổi ý / không cần nữa', en: 'Customer changed mind' },
    wrong_location: { vi: 'Chọn nhầm vị trí', en: 'Wrong location selected' },
    duplicate_request: { vi: 'Tạo trùng yêu cầu', en: 'Duplicate request' },
    provider_not_present: { vi: 'Không thấy cứu hộ viên tại điểm hẹn', en: 'Provider not present' },
    provider_unavailable: { vi: 'Cứu hộ viên không thể tiếp tục', en: 'Provider unavailable' },
    safety_issue: { vi: 'Vấn đề an toàn hiện trường', en: 'Safety concern' },
    customer_unreachable: { vi: 'Không liên lạc được với khách', en: 'Customer unreachable' },
    duplicate_or_fraud: { vi: 'Yêu cầu trùng hoặc bất thường', en: 'Duplicate or invalid case' },
    other: { vi: 'Lý do khác / Không hoàn thành ca', en: 'Other / Case not completed' },
    unspecified: { vi: 'Chưa ghi nhận mã lý do', en: 'Unspecified reason' },
  };
  const found = labels[code];
  if (!found) return code;
  return english ? found.en : found.vi;
}

export function buildReportFileName(data: OperatorStatistics, format: ReportFormat): string {
  const from = (data.fromDate || 'report').replace(/[^0-9-]/g, '');
  const to = (data.toDate || 'now').replace(/[^0-9-]/g, '');
  return `moki-rescue-bao-cao-${from}-den-${to}.${format}`;
}

export function buildWordReportHtml(data: OperatorStatistics, options: ReportExportOptions): string {
  const { english, generatedAt = new Date(), reporterName } = options;
  const overview = resolveStatisticsOverview(data);
  const slices = statusSlices(data, english);
  const services = data.services ?? [];
  const teams = data.teams ?? [];
  const cancellations = data.cancellations ?? [];
  const periodLabel = formatReportPeriodLabel(data, english);
  const timestamp = formatVietnamTimestamp(generatedAt);
  const vnNow = new Date(generatedAt.getTime() + 7 * 60 * 60 * 1000);
  const day = vnNow.getUTCDate();
  const month = vnNow.getUTCMonth() + 1;
  const year = vnNow.getUTCFullYear();

  const statusRows = slices
    .map((slice) => {
      const share = percentage(slice.count, overview.totalCases);
      return `<tr>
        <td>${escapeHtml(slice.label)}</td>
        <td class="num">${slice.count}</td>
        <td class="num">${share.toFixed(1)}%</td>
      </tr>`;
    })
    .join('');

  const serviceRows =
    services.length > 0
      ? services
          .map((service) => {
            const share = percentage(service.totalCount, overview.totalCases);
            const rate = percentage(service.completedCount, service.totalCount);
            const eta =
              service.averageEtaMinutes != null
                ? `${service.averageEtaMinutes.toFixed(1)} ${english ? 'min' : 'phút'}`
                : '—';
            return `<tr>
              <td>${escapeHtml(service.serviceLabel)}</td>
              <td class="num">${service.totalCount}</td>
              <td class="num">${service.completedCount}</td>
              <td class="num">${service.cancelledCount}</td>
              <td class="num">${share.toFixed(1)}%</td>
              <td class="num">${rate.toFixed(1)}%</td>
              <td class="num">${escapeHtml(eta)}</td>
            </tr>`;
          })
          .join('')
      : `<tr><td colspan="7" class="muted">${escapeHtml(
          english ? 'No service breakdown data available.' : 'Chưa có dữ liệu phân bổ theo dịch vụ.',
        )}</td></tr>`;

  const teamRows =
    teams.length > 0
      ? teams
          .map((team, idx) => {
            const rate = percentage(team.completedCases, team.totalCases);
            const ratingText =
              team.averageRating != null ? `${team.averageRating.toFixed(2)} (${team.ratingCount})` : '—';
            return `<tr>
              <td class="num">${idx + 1}</td>
              <td>${escapeHtml(team.teamName)}</td>
              <td>${escapeHtml(teamStatusLabel(team.status, english))}</td>
              <td class="num">${team.activeProviders}</td>
              <td class="num">${team.totalCases}</td>
              <td class="num">${team.completedCases}</td>
              <td class="num">${team.cancelledCases}</td>
              <td class="num">${rate.toFixed(1)}%</td>
              <td class="num">${escapeHtml(ratingText)}</td>
            </tr>`;
          })
          .join('')
      : `<tr><td colspan="9" class="muted">${escapeHtml(
          english ? 'No partner team data available.' : 'Chưa có dữ liệu đội cứu hộ đối tác.',
        )}</td></tr>`;

  const dailyRows = data.daily
    .map((bucket) => {
      const completed = bucket.completed ?? 0;
      const cancelled = bucket.cancelled ?? 0;
      const rate = percentage(completed, bucket.count);
      return `<tr>
        <td>${escapeHtml(formatBucketLabel(bucket.date, data.granularity))}</td>
        <td class="num">${bucket.count}</td>
        <td class="num">${completed}</td>
        <td class="num">${cancelled}</td>
        <td class="num">${rate.toFixed(1)}%</td>
      </tr>`;
    })
    .join('');

  const cancellationSection =
    cancellations.length > 0
      ? `<h2>${escapeHtml(english ? 'VI. Cancellation Reasons' : 'VI. Phân tích lý do hủy ca')}</h2>
      <table>
        <thead>
          <tr>
            <th>${escapeHtml(english ? 'Reason' : 'Lý do hủy')}</th>
            <th class="num">${escapeHtml(english ? 'Cases' : 'Số ca')}</th>
            <th class="num">${escapeHtml(english ? 'Share' : 'Tỷ trọng')}</th>
          </tr>
        </thead>
        <tbody>
          ${cancellations
            .map(
              (item) => `<tr>
                <td>${escapeHtml(cancellationReasonLabel(item.code, english))}</td>
                <td class="num">${item.count}</td>
                <td class="num">${percentage(item.count, overview.cancelledCases).toFixed(1)}%</td>
              </tr>`,
            )
            .join('')}
        </tbody>
      </table>`
      : '';

  const avgEtaText =
    overview.averageEtaMinutes != null
      ? `${overview.averageEtaMinutes.toFixed(1)} ${english ? 'min' : 'phút'}`
      : '—';
  const avgRatingText =
    overview.averageRating != null
      ? `${overview.averageRating.toFixed(2)} / 5 (${overview.reviewCount})`
      : '—';

  return `<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office"
      xmlns:w="urn:schemas-microsoft-com:office:word"
      xmlns="http://www.w3.org/TR/REC-html40"
      lang="${english ? 'en' : 'vi'}">
<head>
  <meta http-equiv="Content-Type" content="text/html; charset=utf-8" />
  <title>${escapeHtml(english ? 'Moki Rescue Operations Report' : 'Báo cáo thống kê vận hành Moki Rescue')}</title>
  <!--[if gte mso 9]><xml><w:WordDocument><w:View>Print</w:View><w:Zoom>100</w:Zoom><w:DoNotOptimizeForBrowser/></w:WordDocument></xml><![endif]-->
  <style>
    @page { size: A4; margin: 1.8cm 1.8cm 1.8cm 1.8cm; }
    body { font-family: 'Segoe UI', Calibri, Arial, sans-serif; color: ${Colors.textPrimary}; font-size: 10.5pt; line-height: 1.45; }
    .banner { border-bottom: 2.5pt solid ${Colors.primaryDeep}; padding-bottom: 10pt; margin-bottom: 14pt; }
    .org { font-size: 10pt; font-weight: bold; color: ${Colors.primaryDeep}; text-transform: uppercase; letter-spacing: 0.4pt; }
    h1 { font-size: 17pt; color: ${Colors.primaryDeep}; margin: 4pt 0 6pt 0; }
    .meta { font-size: 9.5pt; color: ${Colors.textSecondary}; margin: 2pt 0; }
    h2 { font-size: 12pt; color: ${Colors.primaryDeep}; background: ${Colors.primarySoft}; padding: 5pt 8pt; border-left: 3pt solid ${Colors.primaryDeep}; margin: 16pt 0 8pt 0; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 10pt; font-size: 9.5pt; }
    th { background: ${Colors.primaryDeep}; color: ${Colors.cardBg}; text-align: left; padding: 6pt 7pt; border: 1px solid ${Colors.borderStrong}; font-weight: bold; }
    td { padding: 5.5pt 7pt; border: 1px solid ${Colors.borderStrong}; vertical-align: top; }
    tr:nth-child(even) td { background: ${Colors.surfaceMuted}; }
    .num { text-align: right; }
    .muted { color: ${Colors.textSecondary}; font-style: italic; text-align: center; }
    .kpi-grid td { width: 25%; background: ${Colors.surface}; border: 1px solid ${Colors.borderStrong}; padding: 8pt; }
    .kpi-label { font-size: 8.5pt; color: ${Colors.textSecondary}; text-transform: uppercase; }
    .kpi-val { font-size: 14pt; font-weight: bold; color: ${Colors.primaryDeep}; margin-top: 3pt; }
    .signature { margin-top: 22pt; width: 100%; border: none; }
    .signature td { border: none; background: transparent; text-align: center; width: 50%; padding-top: 8pt; }
  </style>
</head>
<body>
  <div class="banner">
    <div class="org">${escapeHtml(english ? 'MOKI RESCUE — DA NANG MOTORCYCLE RESCUE NETWORK' : 'HỆ THỐNG CỨU HỘ XE MÁY MOKI RESCUE — ĐÀ NẴNG')}</div>
    <h1>${escapeHtml(english ? 'OPERATIONS STATISTICS REPORT' : 'BÁO CÁO THỐNG KÊ VẬN HÀNH')}</h1>
    <div class="meta"><strong>${escapeHtml(english ? 'Reporting period:' : 'Kỳ báo cáo:')}</strong> ${escapeHtml(periodLabel)} (${escapeHtml(formatIsoDateVn(data.fromDate))} – ${escapeHtml(formatIsoDateVn(data.toDate))})</div>
    <div class="meta"><strong>${escapeHtml(english ? 'Generated at:' : 'Thời điểm xuất báo cáo:')}</strong> ${escapeHtml(timestamp)}</div>
    ${reporterName ? `<div class="meta"><strong>${escapeHtml(english ? 'Prepared by:' : 'Người lập báo cáo:')}</strong> ${escapeHtml(reporterName)}</div>` : ''}
  </div>

  <h2>${escapeHtml(english ? 'I. Executive Summary & Period KPIs' : 'I. Tổng quan vận hành & chỉ số kỳ báo cáo')}</h2>
  <table class="kpi-grid">
    <tr>
      <td><div class="kpi-label">${escapeHtml(english ? 'Total cases in period' : 'Tổng ca trong kỳ')}</div><div class="kpi-val">${overview.totalCases}</div></td>
      <td><div class="kpi-label">${escapeHtml(english ? 'Completion rate' : 'Tỷ lệ hoàn thành')}</div><div class="kpi-val">${overview.completionRate.toFixed(1)}%</div></td>
      <td><div class="kpi-label">${escapeHtml(english ? 'Average ETA' : 'ETA trung bình')}</div><div class="kpi-val">${escapeHtml(avgEtaText)}</div></td>
      <td><div class="kpi-label">${escapeHtml(english ? 'Average rating' : 'Đánh giá trung bình')}</div><div class="kpi-val">${escapeHtml(avgRatingText)}</div></td>
    </tr>
  </table>
  <table>
    <thead>
      <tr>
        <th>${escapeHtml(english ? 'Indicator' : 'Chỉ tiêu')}</th>
        <th class="num">${escapeHtml(english ? 'Value' : 'Giá trị')}</th>
        <th>${escapeHtml(english ? 'Indicator' : 'Chỉ tiêu')}</th>
        <th class="num">${escapeHtml(english ? 'Value' : 'Giá trị')}</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td>${escapeHtml(english ? 'Completed cases (period)' : 'Ca hoàn thành (trong kỳ)')}</td>
        <td class="num">${overview.completedCases}</td>
        <td>${escapeHtml(english ? 'Currently open cases (live)' : 'Ca đang mở (hiện tại)')}</td>
        <td class="num">${data.summary.openCases}</td>
      </tr>
      <tr>
        <td>${escapeHtml(english ? 'Cancelled cases (period)' : 'Ca đã hủy (trong kỳ)')}</td>
        <td class="num">${overview.cancelledCases} (${overview.cancellationRate.toFixed(1)}%)</td>
        <td>${escapeHtml(english ? 'Awaiting provider (live)' : 'Chờ đội tiếp nhận (hiện tại)')}</td>
        <td class="num">${data.summary.waitingCases}</td>
      </tr>
      <tr>
        <td>${escapeHtml(english ? 'Unique customers served' : 'Khách hàng phát sinh yêu cầu')}</td>
        <td class="num">${overview.activeCustomers}</td>
        <td>${escapeHtml(english ? 'Verified partner teams (live)' : 'Đội đối tác đã xác minh')}</td>
        <td class="num">${data.summary.verifiedTeams}</td>
      </tr>
      <tr>
        <td>${escapeHtml(english ? 'Active providers assigned' : 'Cứu hộ viên tham gia xử lý')}</td>
        <td class="num">${overview.activeProviders}</td>
        <td>${escapeHtml(english ? 'Open operational alerts / Incidents' : 'Cảnh báo mở / Khiếu nại trong kỳ')}</td>
        <td class="num">${data.summary.openAlerts} / ${overview.incidentCount}</td>
      </tr>
    </tbody>
  </table>

  <h2>${escapeHtml(english ? 'II. Case Status Distribution' : 'II. Phân bố trạng thái ca cứu hộ')}</h2>
  <table>
    <thead>
      <tr>
        <th>${escapeHtml(english ? 'Status group' : 'Nhóm trạng thái')}</th>
        <th class="num">${escapeHtml(english ? 'Cases' : 'Số ca')}</th>
        <th class="num">${escapeHtml(english ? 'Share' : 'Tỷ lệ')}</th>
      </tr>
    </thead>
    <tbody>${statusRows}</tbody>
  </table>

  <h2>${escapeHtml(english ? 'III. Breakdown by Service Type' : 'III. Thống kê theo loại dịch vụ')}</h2>
  <table>
    <thead>
      <tr>
        <th>${escapeHtml(english ? 'Service type' : 'Loại dịch vụ')}</th>
        <th class="num">${escapeHtml(english ? 'Total' : 'Tổng ca')}</th>
        <th class="num">${escapeHtml(english ? 'Done' : 'Hoàn thành')}</th>
        <th class="num">${escapeHtml(english ? 'Cancelled' : 'Đã hủy')}</th>
        <th class="num">${escapeHtml(english ? 'Share' : 'Tỷ trọng')}</th>
        <th class="num">${escapeHtml(english ? 'Completion %' : 'Tỷ lệ HT')}</th>
        <th class="num">${escapeHtml(english ? 'Avg ETA' : 'ETA TB')}</th>
      </tr>
    </thead>
    <tbody>${serviceRows}</tbody>
  </table>

  <h2>${escapeHtml(english ? 'IV. Partner Team Performance' : 'IV. Hiệu suất các đội cứu hộ đối tác')}</h2>
  <table>
    <thead>
      <tr>
        <th class="num">#</th>
        <th>${escapeHtml(english ? 'Partner team' : 'Đội cứu hộ')}</th>
        <th>${escapeHtml(english ? 'Status' : 'Trạng thái')}</th>
        <th class="num">${escapeHtml(english ? 'Staff' : 'Nhân sự')}</th>
        <th class="num">${escapeHtml(english ? 'Total' : 'Tổng ca')}</th>
        <th class="num">${escapeHtml(english ? 'Done' : 'Hoàn thành')}</th>
        <th class="num">${escapeHtml(english ? 'Cancelled' : 'Hủy')}</th>
        <th class="num">${escapeHtml(english ? 'Rate' : 'Tỷ lệ HT')}</th>
        <th class="num">${escapeHtml(english ? 'Rating' : 'Đánh giá')}</th>
      </tr>
    </thead>
    <tbody>${teamRows}</tbody>
  </table>

  <h2>${escapeHtml(
    data.granularity === 'month'
      ? english
        ? 'V. Monthly Case Volume'
        : 'V. Chi tiết số liệu theo tháng'
      : english
        ? 'V. Daily Case Volume'
        : 'V. Chi tiết số liệu theo ngày',
  )}</h2>
  <table>
    <thead>
      <tr>
        <th>${escapeHtml(data.granularity === 'month' ? (english ? 'Month' : 'Tháng') : english ? 'Date' : 'Ngày')}</th>
        <th class="num">${escapeHtml(english ? 'Total requests' : 'Tổng yêu cầu')}</th>
        <th class="num">${escapeHtml(english ? 'Completed' : 'Hoàn thành')}</th>
        <th class="num">${escapeHtml(english ? 'Cancelled' : 'Đã hủy')}</th>
        <th class="num">${escapeHtml(english ? 'Completion %' : 'Tỷ lệ hoàn thành')}</th>
      </tr>
    </thead>
    <tbody>${dailyRows}</tbody>
  </table>

  ${cancellationSection}

  <table class="signature">
    <tr>
      <td></td>
      <td>
        <em>${escapeHtml(english ? `Da Nang, ${day}/${month}/${year}` : `Đà Nẵng, ngày ${day} tháng ${month} năm ${year}`)}</em><br/>
        <strong>${escapeHtml(english ? 'OPERATIONS ADMINISTRATOR' : 'QUẢN TRỊ VẬN HÀNH')}</strong><br/><br/><br/>
        <span>${escapeHtml(reporterName || (english ? '(Signature & full name)' : '(Ký và ghi rõ họ tên)'))}</span>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function neutralizeSpreadsheetFormula(value: string | number | null | undefined): string {
  const text = String(value ?? '');
  if (!text) return text;
  // Prevent Excel/Calc formula execution when a user-supplied label begins with formula triggers.
  if (/^[=+\-@\t\r]/.test(text)) {
    return `'${text}`;
  }
  return text;
}

function xmlRow(
  cells: { value: string | number; type?: 'String' | 'Number'; styleId?: string; mergeAcross?: number }[],
): string {
  const rendered = cells
    .map((cell) => {
      const styleAttr = cell.styleId ? ` ss:StyleID="${cell.styleId}"` : '';
      const mergeAttr = cell.mergeAcross ? ` ss:MergeAcross="${cell.mergeAcross}"` : '';
      const type = cell.type ?? (typeof cell.value === 'number' ? 'Number' : 'String');
      const safeValue = type === 'String' ? neutralizeSpreadsheetFormula(cell.value) : cell.value;
      return `<Cell${styleAttr}${mergeAttr}><Data ss:Type="${type}">${escapeXml(safeValue)}</Data></Cell>`;
    })
    .join('');
  return `<Row>${rendered}</Row>`;
}

export function buildExcelReportXml(data: OperatorStatistics, options: ReportExportOptions): string {
  const { english, generatedAt = new Date(), reporterName } = options;
  const overview = resolveStatisticsOverview(data);
  const slices = statusSlices(data, english);
  const services = data.services ?? [];
  const teams = data.teams ?? [];
  const cancellations = data.cancellations ?? [];
  const periodLabel = formatReportPeriodLabel(data, english);
  const timestamp = formatVietnamTimestamp(generatedAt);

  const overviewSheetRows = [
    xmlRow([
      {
        value: english
          ? 'MOKI RESCUE DA NANG — OPERATIONS STATISTICS REPORT'
          : 'MOKI RESCUE ĐÀ NẴNG — BÁO CÁO THỐNG KÊ VẬN HÀNH',
        styleId: 'Title',
        mergeAcross: 3,
      },
    ]),
    xmlRow([
      {
        value: `${english ? 'Period' : 'Kỳ báo cáo'}: ${periodLabel} (${formatIsoDateVn(data.fromDate)} - ${formatIsoDateVn(data.toDate)}) | ${english ? 'Exported' : 'Xuất lúc'}: ${timestamp}${reporterName ? ` | ${reporterName}` : ''}`,
        styleId: 'Subtitle',
        mergeAcross: 3,
      },
    ]),
    xmlRow([]),
    xmlRow([
      {
        value: english ? '1. Period KPIs & Live Summary' : '1. Chỉ số kỳ báo cáo & trạng thái hiện tại',
        styleId: 'Section',
        mergeAcross: 3,
      },
    ]),
    xmlRow([
      { value: english ? 'Metric' : 'Chỉ tiêu', styleId: 'Header' },
      { value: english ? 'Value' : 'Giá trị', styleId: 'Header' },
      { value: english ? 'Scope' : 'Phạm vi', styleId: 'Header' },
      { value: english ? 'Note' : 'Ghi chú', styleId: 'Header' },
    ]),
    xmlRow([
      { value: english ? 'Total cases' : 'Tổng số ca trong kỳ', styleId: 'Cell' },
      { value: overview.totalCases, type: 'Number', styleId: 'Num' },
      { value: periodLabel, styleId: 'Cell' },
      { value: '', styleId: 'Cell' },
    ]),
    xmlRow([
      { value: english ? 'Completed cases' : 'Ca hoàn thành', styleId: 'Cell' },
      { value: overview.completedCases, type: 'Number', styleId: 'Num' },
      { value: periodLabel, styleId: 'Cell' },
      { value: `${overview.completionRate.toFixed(1)}%`, styleId: 'Cell' },
    ]),
    xmlRow([
      { value: english ? 'Cancelled cases' : 'Ca đã hủy', styleId: 'Cell' },
      { value: overview.cancelledCases, type: 'Number', styleId: 'Num' },
      { value: periodLabel, styleId: 'Cell' },
      { value: `${overview.cancellationRate.toFixed(1)}%`, styleId: 'Cell' },
    ]),
    xmlRow([
      { value: english ? 'Average ETA (min)' : 'ETA trung bình (phút)', styleId: 'Cell' },
      {
        value: overview.averageEtaMinutes ?? '—',
        type: overview.averageEtaMinutes != null ? 'Number' : 'String',
        styleId: 'Num',
      },
      { value: periodLabel, styleId: 'Cell' },
      { value: '', styleId: 'Cell' },
    ]),
    xmlRow([
      { value: english ? 'Average rating' : 'Đánh giá trung bình', styleId: 'Cell' },
      {
        value: overview.averageRating ?? '—',
        type: overview.averageRating != null ? 'Number' : 'String',
        styleId: 'Num',
      },
      { value: periodLabel, styleId: 'Cell' },
      { value: `${overview.reviewCount} ${english ? 'reviews' : 'lượt đánh giá'}`, styleId: 'Cell' },
    ]),
    xmlRow([
      { value: english ? 'Incident reports (open)' : 'Khiếu nại sự cố (đang mở)', styleId: 'Cell' },
      { value: overview.incidentCount, type: 'Number', styleId: 'Num' },
      { value: periodLabel, styleId: 'Cell' },
      { value: `${overview.openIncidents} ${english ? 'open' : 'chưa đóng'}`, styleId: 'Cell' },
    ]),
    xmlRow([
      {
        value: english ? 'Active customers / providers' : 'Khách hàng / Cứu hộ viên phát sinh',
        styleId: 'Cell',
      },
      { value: `${overview.activeCustomers} / ${overview.activeProviders}`, styleId: 'Cell' },
      { value: periodLabel, styleId: 'Cell' },
      { value: '', styleId: 'Cell' },
    ]),
    xmlRow([
      { value: english ? 'Open cases (live)' : 'Ca đang mở (hiện tại)', styleId: 'Cell' },
      { value: data.summary.openCases, type: 'Number', styleId: 'Num' },
      { value: english ? 'Live' : 'Hiện tại', styleId: 'Cell' },
      { value: `${data.summary.waitingCases} ${english ? 'waiting' : 'chờ tiếp nhận'}`, styleId: 'Cell' },
    ]),
    xmlRow([
      { value: english ? 'Verified teams (live)' : 'Đội đã xác minh (hiện tại)', styleId: 'Cell' },
      { value: data.summary.verifiedTeams, type: 'Number', styleId: 'Num' },
      { value: english ? 'Live' : 'Hiện tại', styleId: 'Cell' },
      { value: `${data.summary.openAlerts} ${english ? 'open alerts' : 'cảnh báo mở'}`, styleId: 'Cell' },
    ]),
    xmlRow([]),
    xmlRow([
      {
        value: english ? '2. Case Status Distribution' : '2. Phân bố trạng thái ca trong kỳ',
        styleId: 'Section',
        mergeAcross: 3,
      },
    ]),
    xmlRow([
      { value: english ? 'Status group' : 'Nhóm trạng thái', styleId: 'Header' },
      { value: english ? 'Cases' : 'Số ca', styleId: 'Header' },
      { value: english ? 'Share (%)' : 'Tỷ lệ (%)', styleId: 'Header' },
      { value: '', styleId: 'Header' },
    ]),
    ...slices.map((slice) =>
      xmlRow([
        { value: slice.label, styleId: 'Cell' },
        { value: slice.count, type: 'Number', styleId: 'Num' },
        { value: percentage(slice.count, overview.totalCases), type: 'Number', styleId: 'Num' },
        { value: '', styleId: 'Cell' },
      ]),
    ),
    ...(cancellations.length > 0
      ? [
          xmlRow([]),
          xmlRow([
            {
              value: english ? '3. Cancellation Reasons' : '3. Thống kê lý do hủy ca',
              styleId: 'Section',
              mergeAcross: 3,
            },
          ]),
          xmlRow([
            { value: english ? 'Reason' : 'Lý do hủy', styleId: 'Header' },
            { value: english ? 'Cases' : 'Số ca', styleId: 'Header' },
            { value: english ? 'Share (%)' : 'Tỷ trọng (%)', styleId: 'Header' },
            { value: english ? 'Code' : 'Mã lý do', styleId: 'Header' },
          ]),
          ...cancellations.map((item) =>
            xmlRow([
              { value: cancellationReasonLabel(item.code, english), styleId: 'Cell' },
              { value: item.count, type: 'Number', styleId: 'Num' },
              { value: percentage(item.count, overview.cancelledCases), type: 'Number', styleId: 'Num' },
              { value: item.code, styleId: 'Cell' },
            ]),
          ),
        ]
      : []),
  ].join('');

  const dailyTotal = data.daily.reduce((sum, item) => sum + item.count, 0);
  const dailyCompleted = data.daily.reduce((sum, item) => sum + (item.completed ?? 0), 0);
  const dailyCancelled = data.daily.reduce((sum, item) => sum + (item.cancelled ?? 0), 0);

  const timeSheetRows = [
    xmlRow([
      {
        value: data.granularity === 'month' ? (english ? 'Month' : 'Tháng') : english ? 'Date' : 'Ngày',
        styleId: 'Header',
      },
      { value: english ? 'Total requests' : 'Tổng yêu cầu', styleId: 'Header' },
      { value: english ? 'Completed' : 'Hoàn thành', styleId: 'Header' },
      { value: english ? 'Cancelled' : 'Đã hủy', styleId: 'Header' },
      { value: english ? 'Completion (%)' : 'Tỷ lệ hoàn thành (%)', styleId: 'Header' },
    ]),
    ...data.daily.map((bucket) =>
      xmlRow([
        { value: formatBucketLabel(bucket.date, data.granularity), styleId: 'Cell' },
        { value: bucket.count, type: 'Number', styleId: 'Num' },
        { value: bucket.completed ?? 0, type: 'Number', styleId: 'Num' },
        { value: bucket.cancelled ?? 0, type: 'Number', styleId: 'Num' },
        { value: percentage(bucket.completed ?? 0, bucket.count), type: 'Number', styleId: 'Num' },
      ]),
    ),
    xmlRow([
      { value: english ? 'TOTAL' : 'TỔNG CỘNG', styleId: 'Total' },
      { value: dailyTotal, type: 'Number', styleId: 'Total' },
      { value: dailyCompleted, type: 'Number', styleId: 'Total' },
      { value: dailyCancelled, type: 'Number', styleId: 'Total' },
      { value: percentage(dailyCompleted, dailyTotal), type: 'Number', styleId: 'Total' },
    ]),
  ].join('');

  const serviceSheetRows = [
    xmlRow([
      { value: english ? 'Service code' : 'Mã dịch vụ', styleId: 'Header' },
      { value: english ? 'Service name' : 'Tên dịch vụ', styleId: 'Header' },
      { value: english ? 'Total' : 'Tổng ca', styleId: 'Header' },
      { value: english ? 'Completed' : 'Hoàn thành', styleId: 'Header' },
      { value: english ? 'Cancelled' : 'Đã hủy', styleId: 'Header' },
      { value: english ? 'Share (%)' : 'Tỷ trọng (%)', styleId: 'Header' },
      { value: english ? 'Completion (%)' : 'Tỷ lệ HT (%)', styleId: 'Header' },
      { value: english ? 'Avg ETA (min)' : 'ETA TB (phút)', styleId: 'Header' },
    ]),
    ...services.map((service) =>
      xmlRow([
        { value: service.serviceCode, styleId: 'Cell' },
        { value: service.serviceLabel, styleId: 'Cell' },
        { value: service.totalCount, type: 'Number', styleId: 'Num' },
        { value: service.completedCount, type: 'Number', styleId: 'Num' },
        { value: service.cancelledCount, type: 'Number', styleId: 'Num' },
        { value: percentage(service.totalCount, overview.totalCases), type: 'Number', styleId: 'Num' },
        { value: percentage(service.completedCount, service.totalCount), type: 'Number', styleId: 'Num' },
        {
          value: service.averageEtaMinutes ?? '—',
          type: service.averageEtaMinutes != null ? 'Number' : 'String',
          styleId: 'Num',
        },
      ]),
    ),
  ].join('');

  const teamSheetRows = [
    xmlRow([
      { value: '#', styleId: 'Header' },
      { value: english ? 'Partner team' : 'Đội cứu hộ', styleId: 'Header' },
      { value: english ? 'Status' : 'Trạng thái', styleId: 'Header' },
      { value: english ? 'Active staff' : 'Nhân sự hoạt động', styleId: 'Header' },
      { value: english ? 'Total cases' : 'Tổng ca', styleId: 'Header' },
      { value: english ? 'Completed' : 'Hoàn thành', styleId: 'Header' },
      { value: english ? 'Cancelled' : 'Đã hủy', styleId: 'Header' },
      { value: english ? 'Completion (%)' : 'Tỷ lệ HT (%)', styleId: 'Header' },
      { value: english ? 'Avg rating' : 'Điểm đánh giá', styleId: 'Header' },
      { value: english ? 'Reviews' : 'Số đánh giá', styleId: 'Header' },
    ]),
    ...teams.map((team, idx) =>
      xmlRow([
        { value: idx + 1, type: 'Number', styleId: 'Num' },
        { value: team.teamName, styleId: 'Cell' },
        { value: teamStatusLabel(team.status, english), styleId: 'Cell' },
        { value: team.activeProviders, type: 'Number', styleId: 'Num' },
        { value: team.totalCases, type: 'Number', styleId: 'Num' },
        { value: team.completedCases, type: 'Number', styleId: 'Num' },
        { value: team.cancelledCases, type: 'Number', styleId: 'Num' },
        { value: percentage(team.completedCases, team.totalCases), type: 'Number', styleId: 'Num' },
        {
          value: team.averageRating ?? '—',
          type: team.averageRating != null ? 'Number' : 'String',
          styleId: 'Num',
        },
        { value: team.ratingCount, type: 'Number', styleId: 'Num' },
      ]),
    ),
  ].join('');

  return `<?xml version="1.0" encoding="UTF-8"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
  xmlns:o="urn:schemas-microsoft-com:office:office"
  xmlns:x="urn:schemas-microsoft-com:office:excel"
  xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"
  xmlns:html="http://www.w3.org/TR/REC-html40">
  <Styles>
    <Style ss:ID="Default" ss:Name="Normal">
      <Font ss:FontName="Calibri" ss:Size="11" ss:Color="${Colors.textPrimary}"/>
    </Style>
    <Style ss:ID="Title">
      <Font ss:FontName="Calibri" ss:Size="14" ss:Bold="1" ss:Color="${Colors.primaryDeep}"/>
    </Style>
    <Style ss:ID="Subtitle">
      <Font ss:FontName="Calibri" ss:Size="10" ss:Italic="1" ss:Color="${Colors.textSecondary}"/>
    </Style>
    <Style ss:ID="Section">
      <Font ss:FontName="Calibri" ss:Size="11" ss:Bold="1" ss:Color="${Colors.primaryDeep}"/>
      <Interior ss:Color="${Colors.primarySoft}" ss:Pattern="Solid"/>
    </Style>
    <Style ss:ID="Header">
      <Font ss:FontName="Calibri" ss:Size="10" ss:Bold="1" ss:Color="${Colors.cardBg}"/>
      <Interior ss:Color="${Colors.primaryDeep}" ss:Pattern="Solid"/>
      <Borders>
        <Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="${Colors.borderStrong}"/>
        <Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="${Colors.borderStrong}"/>
        <Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="${Colors.borderStrong}"/>
        <Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="${Colors.borderStrong}"/>
      </Borders>
    </Style>
    <Style ss:ID="Cell">
      <Font ss:FontName="Calibri" ss:Size="10" ss:Color="${Colors.textPrimary}"/>
      <Borders>
        <Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="${Colors.borderStrong}"/>
        <Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="${Colors.borderStrong}"/>
        <Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="${Colors.borderStrong}"/>
        <Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="${Colors.borderStrong}"/>
      </Borders>
    </Style>
    <Style ss:ID="Num">
      <Alignment ss:Horizontal="Right"/>
      <Font ss:FontName="Calibri" ss:Size="10" ss:Color="${Colors.textPrimary}"/>
      <Borders>
        <Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="${Colors.borderStrong}"/>
        <Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="${Colors.borderStrong}"/>
        <Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="${Colors.borderStrong}"/>
        <Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="${Colors.borderStrong}"/>
      </Borders>
    </Style>
    <Style ss:ID="Total">
      <Font ss:FontName="Calibri" ss:Size="10" ss:Bold="1" ss:Color="${Colors.primaryDeep}"/>
      <Interior ss:Color="${Colors.surfaceMuted}" ss:Pattern="Solid"/>
      <Borders>
        <Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="${Colors.borderStrong}"/>
        <Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="${Colors.borderStrong}"/>
        <Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="${Colors.borderStrong}"/>
        <Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="${Colors.borderStrong}"/>
      </Borders>
    </Style>
  </Styles>
  <Worksheet ss:Name="Tong_quan">
    <Table>
      <Column ss:Width="210"/>
      <Column ss:Width="110"/>
      <Column ss:Width="130"/>
      <Column ss:Width="180"/>
      ${overviewSheetRows}
    </Table>
  </Worksheet>
  <Worksheet ss:Name="Theo_thoi_gian">
    <Table>
      <Column ss:Width="110"/>
      <Column ss:Width="110"/>
      <Column ss:Width="110"/>
      <Column ss:Width="100"/>
      <Column ss:Width="130"/>
      ${timeSheetRows}
    </Table>
  </Worksheet>
  <Worksheet ss:Name="Theo_dich_vu">
    <Table>
      <Column ss:Width="120"/>
      <Column ss:Width="180"/>
      <Column ss:Width="80"/>
      <Column ss:Width="90"/>
      <Column ss:Width="80"/>
      <Column ss:Width="90"/>
      <Column ss:Width="95"/>
      <Column ss:Width="95"/>
      ${serviceSheetRows}
    </Table>
  </Worksheet>
  <Worksheet ss:Name="Doi_cuu_ho">
    <Table>
      <Column ss:Width="40"/>
      <Column ss:Width="190"/>
      <Column ss:Width="105"/>
      <Column ss:Width="95"/>
      <Column ss:Width="80"/>
      <Column ss:Width="90"/>
      <Column ss:Width="80"/>
      <Column ss:Width="90"/>
      <Column ss:Width="90"/>
      <Column ss:Width="85"/>
      ${teamSheetRows}
    </Table>
  </Worksheet>
</Workbook>`;
}

export function buildPlainTextReportSummary(data: OperatorStatistics, options: ReportExportOptions): string {
  const { english, generatedAt = new Date() } = options;
  const overview = resolveStatisticsOverview(data);
  const periodLabel = formatReportPeriodLabel(data, english);
  const lines = [
    english ? 'MOKI RESCUE — OPERATIONS REPORT' : 'MOKI RESCUE — BÁO CÁO THỐNG KÊ VẬN HÀNH',
    `${english ? 'Period' : 'Kỳ báo cáo'}: ${periodLabel} (${formatIsoDateVn(data.fromDate)} – ${formatIsoDateVn(data.toDate)})`,
    `${english ? 'Generated' : 'Thời gian xuất'}: ${formatVietnamTimestamp(generatedAt)}`,
    '',
    `${english ? 'Total cases' : 'Tổng số ca'}: ${overview.totalCases}`,
    `${english ? 'Completed' : 'Hoàn thành'}: ${overview.completedCases} (${overview.completionRate.toFixed(1)}%)`,
    `${english ? 'Cancelled' : 'Đã hủy'}: ${overview.cancelledCases} (${overview.cancellationRate.toFixed(1)}%)`,
    `${english ? 'Average ETA' : 'ETA trung bình'}: ${overview.averageEtaMinutes != null ? `${overview.averageEtaMinutes.toFixed(1)} min` : '—'}`,
    `${english ? 'Average rating' : 'Đánh giá TB'}: ${overview.averageRating != null ? `${overview.averageRating.toFixed(2)}/5 (${overview.reviewCount})` : '—'}`,
    `${english ? 'Incidents' : 'Khiếu nại sự cố'}: ${overview.incidentCount} (${overview.openIncidents} ${english ? 'open' : 'đang mở'})`,
  ];
  const services = (data.services ?? []).filter((s) => s.totalCount > 0);
  if (services.length > 0) {
    lines.push('', english ? 'Top services:' : 'Theo loại dịch vụ:');
    for (const s of services) {
      lines.push(
        `- ${s.serviceLabel}: ${s.totalCount} (${s.completedCount} ${english ? 'done' : 'hoàn thành'})`,
      );
    }
  }
  const teams = (data.teams ?? []).filter((t) => t.totalCases > 0).slice(0, 5);
  if (teams.length > 0) {
    lines.push('', english ? 'Top partner teams:' : 'Hiệu suất đội đối tác:');
    for (const t of teams) {
      lines.push(`- ${t.teamName}: ${t.completedCases}/${t.totalCases}`);
    }
  }
  return lines.join('\n');
}
