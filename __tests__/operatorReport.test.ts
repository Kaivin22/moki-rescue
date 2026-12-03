import {
  buildExcelReportXml,
  buildPlainTextReportSummary,
  buildReportFileName,
  buildWordReportHtml,
  resolveStatisticsOverview,
} from '../src/features/operator/reportExport';
import type { OperatorStatistics } from '../src/types/rescue';

const sampleStats: OperatorStatistics = {
  period: 'month',
  granularity: 'day',
  timezone: 'Asia/Ho_Chi_Minh',
  fromDate: '2026-11-01',
  toDate: '2026-11-30',
  summary: {
    openCases: 3,
    waitingCases: 1,
    verifiedTeams: 6,
    openAlerts: 0,
  },
  daily: [
    { date: '2026-11-01', count: 4, completed: 3, cancelled: 1 },
    { date: '2026-11-02', count: 6, completed: 5, cancelled: 0 },
  ],
  statuses: [
    { status: 'completed', count: 8 },
    { status: 'cancelled', count: 1 },
    { status: 'en_route', count: 1 },
  ],
  overview: {
    totalCases: 10,
    completedCases: 8,
    cancelledCases: 1,
    activeCases: 1,
    completionRate: 80.0,
    cancellationRate: 10.0,
    averageEtaMinutes: 12.5,
    averageRating: 4.85,
    reviewCount: 7,
    incidentCount: 1,
    openIncidents: 0,
    activeCustomers: 9,
    activeProviders: 4,
  },
  services: [
    {
      serviceCode: 'flat_tire',
      serviceLabel: 'Vá hoặc thay lốp',
      iconName: 'construct-outline',
      totalCount: 6,
      completedCount: 5,
      cancelledCount: 1,
      averageEtaMinutes: 11.2,
    },
    {
      serviceCode: 'out_of_fuel',
      serviceLabel: 'Hết xăng',
      iconName: 'water-outline',
      totalCount: 4,
      completedCount: 3,
      cancelledCount: 0,
      averageEtaMinutes: 14.0,
    },
  ],
  teams: [
    {
      teamId: '11111111-1111-4111-8111-111111111111',
      teamName: 'Đội Hải Châu & Sông Hàn <VIP>',
      status: 'verified',
      activeProviders: 4,
      totalCases: 10,
      completedCases: 8,
      cancelledCases: 1,
      averageRating: 4.85,
      ratingCount: 7,
    },
  ],
  cancellations: [{ code: 'changed_mind', count: 1 }],
};

describe('Operator statistics report exporters', () => {
  it('builds deterministic filenames for Word and Excel exports', () => {
    expect(buildReportFileName(sampleStats, 'doc')).toBe('moki-rescue-bao-cao-2026-11-01-den-2026-11-30.doc');
    expect(buildReportFileName(sampleStats, 'xls')).toBe('moki-rescue-bao-cao-2026-11-01-den-2026-11-30.xls');
  });

  it('generates valid Word HTML with escaped entities and all sections', () => {
    const html = buildWordReportHtml(sampleStats, {
      english: false,
      generatedAt: new Date('2026-12-02T09:00:00Z'),
      reporterName: 'Admin <Moki>',
    });
    expect(html).toContain('urn:schemas-microsoft-com:office:word');
    expect(html).toContain('BÁO CÁO THỐNG KÊ VẬN HÀNH');
    expect(html).toContain('Vá hoặc thay lốp');
    expect(html).toContain('Đội Hải Châu &amp; Sông Hàn &lt;VIP&gt;');
    expect(html).toContain('Admin &lt;Moki&gt;');
    expect(html).toContain('80.0%');
    expect(html).toContain('Khách đổi ý / không cần nữa');
  });

  it('generates valid 4-sheet Excel SpreadsheetML XML with escaped strings', () => {
    const xml = buildExcelReportXml(sampleStats, {
      english: false,
      generatedAt: new Date('2026-12-02T09:00:00Z'),
      reporterName: 'Quản trị viên',
    });
    expect(xml).toContain('<?mso-application progid="Excel.Sheet"?>');
    expect(xml).toContain('ss:Name="Tong_quan"');
    expect(xml).toContain('ss:Name="Theo_thoi_gian"');
    expect(xml).toContain('ss:Name="Theo_dich_vu"');
    expect(xml).toContain('ss:Name="Doi_cuu_ho"');
    expect(xml).toContain('Đội Hải Châu &amp; Sông Hàn &lt;VIP&gt;');
    expect(xml).toContain('<Data ss:Type="Number">10</Data>');
  });

  it('neutralizes spreadsheet formula triggers in user-supplied Excel strings', () => {
    const malicious: OperatorStatistics = {
      ...sampleStats,
      teams: [
        {
          ...sampleStats.teams![0],
          teamName: '=CMD|" /C calc"!A0',
        },
      ],
    };
    const xml = buildExcelReportXml(malicious, { english: true, reporterName: '+SUM(A1:A5)' });
    expect(xml).toContain('&apos;=CMD|&quot; /C calc&quot;!A0');
    expect(xml).not.toContain('<Data ss:Type="String">=CMD');
  });

  it('gracefully derives overview when backend omits enriched fields', () => {
    const legacyStats: OperatorStatistics = {
      timezone: 'Asia/Ho_Chi_Minh',
      fromDate: '2026-11-26',
      toDate: '2026-12-02',
      summary: { openCases: 1, waitingCases: 0, verifiedTeams: 2, openAlerts: 0 },
      daily: [{ date: '2026-12-02', count: 4 }],
      statuses: [
        { status: 'completed', count: 3 },
        { status: 'cancelled', count: 1 },
      ],
    };
    const overview = resolveStatisticsOverview(legacyStats);
    expect(overview.totalCases).toBe(4);
    expect(overview.completedCases).toBe(3);
    expect(overview.completionRate).toBe(75.0);
    expect(overview.cancellationRate).toBe(25.0);

    const summary = buildPlainTextReportSummary(legacyStats, { english: true });
    expect(summary).toContain('Total cases: 4');
    expect(summary).toContain('Completed: 3 (75.0%)');
  });
});
