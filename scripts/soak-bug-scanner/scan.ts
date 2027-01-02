/**
 * Load a log, run every detector, and return a ScanReport.
 */
import { loadLog } from './loadLog';
import { runDetectors } from './detectors';
import { buildReport } from './report';
import type { LoadedLog, ScanReport } from './types';

export function scanLoadedLog(log: LoadedLog): ScanReport {
  return buildReport({
    source: log.source,
    format: log.format,
    mode: log.mode,
    turnCount: log.turns.length,
    findings: runDetectors(log),
    warnings: log.warnings,
  });
}

export function scanLogFile(inputPath: string): { log: LoadedLog; report: ScanReport } {
  const log = loadLog(inputPath);
  return { log, report: scanLoadedLog(log) };
}

export { loadLog } from './loadLog';
export { runDetectors } from './detectors';
export {
  detectChoiceBar,
  detectStatBar,
  detectInventory,
  detectQuests,
  detectConversation,
  detectRuntime,
  detectOpening,
} from './detectors';
export { formatPlainReport, formatMarkdownReport, formatJsonReport, buildReport } from './report';
export { emitRegressionTest, emitTopTests, pickTopTurns } from './emitTest';
