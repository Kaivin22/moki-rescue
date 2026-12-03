import { Platform, Share } from 'react-native';
import type { OperatorStatistics } from '@/src/types/rescue';
import {
  buildExcelReportXml,
  buildPlainTextReportSummary,
  buildReportFileName,
  buildWordReportHtml,
  type ReportExportOptions,
  type ReportFormat,
} from './reportExport';

export interface ExportResult {
  delivered: 'download' | 'share';
  filename: string;
}

export async function exportStatisticsReport(
  data: OperatorStatistics,
  format: ReportFormat,
  options: ReportExportOptions,
): Promise<ExportResult> {
  const filename = buildReportFileName(data, format);
  const content = format === 'doc' ? buildWordReportHtml(data, options) : buildExcelReportXml(data, options);
  const mime =
    format === 'doc' ? 'application/msword;charset=utf-8' : 'application/vnd.ms-excel;charset=utf-8';

  if (Platform.OS === 'web' && typeof document !== 'undefined' && typeof Blob !== 'undefined') {
    const blob = new Blob(['\uFEFF', content], { type: mime });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return { delivered: 'download', filename };
  }

  const summary = buildPlainTextReportSummary(data, options);
  await Share.share({
    title: filename,
    message: summary,
  });
  return { delivered: 'share', filename };
}
