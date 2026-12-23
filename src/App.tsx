import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Download, Loader2, Lock, Shuffle } from 'lucide-react';
import { WorkspaceLayout } from './components/WorkspaceLayout';
import { NumberLineCanvas, THEME_OPTIONS } from './components/NumberLineCanvas';
import type {
  HeaderStyle,
  HostContext,
  HostTier,
  MathProblem,
  NumberLineRange,
  OperationMode,
  PaperSize,
  ThemeId,
  ToastNotice,
} from './types/print';
import {
  DEFAULT_HOST_CONTEXT,
  EXPORT_FALLBACK_TIMEOUT_MS,
  PAPER_CONFIGS,
  createExportRequestId,
  exportSvgStream,
  formatBytes,
  hasReceivedHostInit,
  isStandaloneWindow,
  subscribeExportComplete,
  subscribeHostInit,
} from './utils/printBridge';
import { buildStorageKey, usePersistedFormState } from './utils/formStorage';
import {
  DEFAULT_PROBLEMS,
  clampInt,
  clampProblem,
  computeAnswer,
  generateProblems,
  sanitizeProblems,
  toggleProblemOperator,
} from './utils/problemGenerator';

interface WorksheetFormState extends Record<string, unknown> {
  title: string;
  headerStyle: HeaderStyle;
  operationMode: OperationMode;
  maxRange: NumberLineRange;
  showWorkedExample: boolean;
  includeAnswerKey: boolean;
  problems: MathProblem[];
  paperSize: PaperSize;
  themeId: ThemeId;
}

const TOOL_SLUG = 'number-line-math-worksheet-generator';
const FORM_STORAGE_KEY = buildStorageKey(TOOL_SLUG, 1);

const DEFAULT_FORM_STATE: WorksheetFormState = {
  title: 'Number Line Math Practice',
  headerStyle: 'title',
  operationMode: 'addition',
  maxRange: 10,
  showWorkedExample: true,
  includeAnswerKey: false,
  problems: DEFAULT_PROBLEMS,
  paperSize: 'letter',
  themeId: 'ink-saver',
};

const VALID_THEME_IDS = new Set<ThemeId>(THEME_OPTIONS.map((option) => option.id));

const OPERATION_OPTIONS: Array<{ id: OperationMode; label: string }> = [
  { id: 'addition', label: 'Addition (+)' },
  { id: 'subtraction', label: 'Subtraction (−)' },
  { id: 'mixed', label: 'Mixed' },
];

const RANGE_OPTIONS: Array<{ value: NumberLineRange; label: string }> = [
  { value: 10, label: '0–10' },
  { value: 20, label: '0–20' },
];

const HEADER_OPTIONS: Array<{ id: HeaderStyle; label: string }> = [
  { id: 'none', label: 'None' },
  { id: 'title', label: 'Title' },
  { id: 'classroom', label: 'Classroom' },
];

function sanitizeFormState(
  raw: Record<string, unknown>,
  defaults: WorksheetFormState
): WorksheetFormState {
  const title =
    typeof raw.title === 'string' ? raw.title.slice(0, 60) : defaults.title;
  const headerStyle: HeaderStyle =
    raw.headerStyle === 'none' ||
    raw.headerStyle === 'title' ||
    raw.headerStyle === 'classroom'
      ? raw.headerStyle
      : defaults.headerStyle;
  const operationMode: OperationMode =
    raw.operationMode === 'addition' ||
    raw.operationMode === 'subtraction' ||
    raw.operationMode === 'mixed'
      ? raw.operationMode
      : defaults.operationMode;
  const maxRange: NumberLineRange =
    raw.maxRange === 10 || raw.maxRange === 20 ? raw.maxRange : defaults.maxRange;
  const showWorkedExample =
    typeof raw.showWorkedExample === 'boolean'
      ? raw.showWorkedExample
      : defaults.showWorkedExample;
  const includeAnswerKey =
    typeof raw.includeAnswerKey === 'boolean'
      ? raw.includeAnswerKey
      : defaults.includeAnswerKey;
  const problems = sanitizeProblems(raw.problems, maxRange);
  const paperSize: PaperSize =
    raw.paperSize === 'letter' || raw.paperSize === 'a4'
      ? raw.paperSize
      : defaults.paperSize;
  const themeId: ThemeId =
    typeof raw.themeId === 'string' && VALID_THEME_IDS.has(raw.themeId as ThemeId)
      ? (raw.themeId as ThemeId)
      : defaults.themeId;

  return {
    title,
    headerStyle,
    operationMode,
    maxRange,
    showWorkedExample,
    includeAnswerKey,
    problems,
    paperSize,
    themeId,
  };
}

function toSafeFilename(rawTitle: string): string {
  const slug = rawTitle
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return `${slug || TOOL_SLUG}.pdf`;
}

export default function App() {
  const [formState, setFormState] = usePersistedFormState(
    FORM_STORAGE_KEY,
    DEFAULT_FORM_STATE,
    sanitizeFormState
  );
  const {
    title,
    headerStyle,
    operationMode,
    maxRange,
    showWorkedExample,
    includeAnswerKey,
    problems,
    paperSize,
    themeId,
  } = formState;

  const pageCount = includeAnswerKey ? 2 : 1;

  const updateFormField = useCallback(
    <K extends keyof WorksheetFormState>(field: K, value: WorksheetFormState[K]) => {
      setFormState((prev) =>
        prev[field] === value ? prev : { ...prev, [field]: value }
      );
    },
    [setFormState]
  );

  const [hostContext, setHostContext] = useState<HostContext>(DEFAULT_HOST_CONTEXT);
  const showDevTierToggle = useMemo(
    () => import.meta.env.DEV && isStandaloneWindow(),
    []
  );
  const [devTierOverride, setDevTierOverride] = useState<HostTier | null>(null);
  const [toast, setToast] = useState<ToastNotice | null>(null);
  const [isExporting, setIsExporting] = useState(false);

  const svgRefs = useRef<(SVGSVGElement | null)[]>([]);
  const toastTimerRef = useRef<number | null>(null);
  const isExportingRef = useRef(false);
  const activeExportRef = useRef<{
    requestId: string;
    filename: string;
    pageCount: number;
    paperLabel: string;
  } | null>(null);
  const exportTimerRef = useRef<number | null>(null);
  const exportRafRef = useRef<number | null>(null);
  const afterPrintCleanupRef = useRef<(() => void) | null>(null);

  const clearExportPending = useCallback(() => {
    if (exportTimerRef.current !== null) {
      window.clearTimeout(exportTimerRef.current);
      exportTimerRef.current = null;
    }
    if (exportRafRef.current !== null) {
      window.cancelAnimationFrame(exportRafRef.current);
      exportRafRef.current = null;
    }
    if (afterPrintCleanupRef.current) {
      afterPrintCleanupRef.current();
      afterPrintCleanupRef.current = null;
    }
  }, []);

  useEffect(() => {
    return subscribeHostInit((incoming) => {
      setHostContext(incoming);
    });
  }, []);

  // Keep ref array trimmed cleanly when pageCount toggles between 1 and 2
  useEffect(() => {
    svgRefs.current.length = pageCount;
  }, [pageCount]);

  useEffect(() => {
    return () => {
      clearExportPending();
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, [clearExportPending]);

  const showToast = useCallback((notice: Omit<ToastNotice, 'id'>) => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    setToast({ id: Date.now(), ...notice });
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 5500);
  }, []);

  const dismissToast = useCallback(() => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    setToast(null);
  }, []);

  const finishExport = useCallback(
    (notice?: Omit<ToastNotice, 'id'>) => {
      clearExportPending();
      activeExportRef.current = null;
      isExportingRef.current = false;
      setIsExporting(false);
      if (notice) {
        showToast(notice);
      }
    },
    [clearExportPending, showToast]
  );

  useEffect(() => {
    return subscribeExportComplete((event) => {
      if (!isExportingRef.current) {
        return;
      }
      const active = activeExportRef.current;
      if (event.requestId && active?.requestId && event.requestId !== active.requestId) {
        return;
      }

      if (event.status === 'error') {
        finishExport({
          tone: 'error',
          title: 'PDF export failed',
          detail:
            event.message ?? 'Unable to generate your vector PDF. Please try again.',
        });
        return;
      }

      if (event.status === 'cancelled') {
        finishExport(
          event.message
            ? {
                tone: 'info',
                title: 'Export cancelled',
                detail: event.message,
              }
            : undefined
        );
        return;
      }

      const pageWord = active?.pageCount === 1 ? 'page' : 'pages';
      finishExport({
        tone: 'success',
        title: 'Vector PDF downloaded',
        detail:
          event.message ??
          (active
            ? `${active.filename} · ${active.pageCount} ${pageWord} · ${active.paperLabel}`
            : 'Your vector PDF is ready.'),
      });
    });
  }, [finishExport]);

  const handleRegisterSvg = useCallback((pageIndex: number, el: SVGSVGElement | null) => {
    svgRefs.current[pageIndex] = el;
  }, []);

  const handleOperationChange = useCallback(
    (nextMode: OperationMode) => {
      setFormState((prev) => {
        if (prev.operationMode === nextMode) return prev;
        return {
          ...prev,
          operationMode: nextMode,
          problems: generateProblems(nextMode, prev.maxRange),
        };
      });
    },
    [setFormState]
  );

  const handleRangeChange = useCallback(
    (nextRange: NumberLineRange) => {
      setFormState((prev) => {
        if (prev.maxRange === nextRange) return prev;
        return {
          ...prev,
          maxRange: nextRange,
          problems: generateProblems(prev.operationMode, nextRange),
        };
      });
    },
    [setFormState]
  );

  const handleShuffleProblems = useCallback(() => {
    setFormState((prev) => ({
      ...prev,
      problems: generateProblems(prev.operationMode, prev.maxRange),
    }));
    showToast({
      tone: 'info',
      title: 'Problems shuffled',
      detail: `Generated 10 fresh ${operationMode} problems for 0–${maxRange}.`,
    });
  }, [setFormState, showToast, operationMode, maxRange]);

  const handleOperandChange = useCallback(
    (index: number, side: 'left' | 'right', rawValue: string) => {
      const parsed = rawValue.trim() === '' ? 0 : Number.parseInt(rawValue, 10);
      if (Number.isNaN(parsed)) return;

      setFormState((prev) => {
        const current = prev.problems[index];
        if (!current) return prev;
        const nextProblem =
          side === 'left'
            ? clampProblem(
                { ...current, left: clampInt(parsed, 0, prev.maxRange) },
                prev.maxRange
              )
            : clampProblem(
                { ...current, right: clampInt(parsed, 0, prev.maxRange) },
                prev.maxRange
              );
        const nextProblems = prev.problems.slice();
        nextProblems[index] = nextProblem;
        return { ...prev, problems: nextProblems };
      });
    },
    [setFormState]
  );

  const handleToggleRowOperator = useCallback(
    (index: number) => {
      setFormState((prev) => {
        const current = prev.problems[index];
        if (!current) return prev;
        const nextProblems = prev.problems.slice();
        nextProblems[index] = toggleProblemOperator(current, prev.maxRange);
        return { ...prev, problems: nextProblems };
      });
    },
    [setFormState]
  );

  const handleReset = useCallback(() => {
    setFormState(DEFAULT_FORM_STATE);
    showToast({
      tone: 'info',
      title: 'Worksheet reset',
      detail: 'Restored default 0–10 addition problems, US Letter paper, and Ink Saver theme.',
    });
  }, [setFormState, showToast]);

  const paper = PAPER_CONFIGS[paperSize];
  const activeTheme =
    THEME_OPTIONS.find((option) => option.id === themeId) ?? THEME_OPTIONS[0];
  const effectiveTier: HostTier =
    showDevTierToggle && devTierOverride !== null ? devTierOverride : hostContext.tier;
  const showProLock = activeTheme.isPro && effectiveTier === 'free';

  const handleExport = () => {
    if (isExportingRef.current) {
      return;
    }

    const requestId = createExportRequestId();
    const filename = toSafeFilename(headerStyle === 'none' ? TOOL_SLUG : title);
    const activePaper = paper;
    const isProTheme = activeTheme.isPro;

    isExportingRef.current = true;
    setIsExporting(true);
    activeExportRef.current = {
      requestId,
      filename,
      pageCount,
      paperLabel: activePaper.shortLabel,
    };

    // Wait two frames so the loading spinner and disabled button paint before synchronous
    // SVG serialization or window.print() runs.
    exportRafRef.current = window.requestAnimationFrame(() => {
      exportRafRef.current = window.requestAnimationFrame(() => {
        exportRafRef.current = null;
        if (!isExportingRef.current || activeExportRef.current?.requestId !== requestId) {
          return;
        }

        let result;
        try {
          const activeRefs = svgRefs.current.slice(0, pageCount);
          result = exportSvgStream(activeRefs, {
            pageSize: activePaper.id,
            widthPt: activePaper.widthPt,
            heightPt: activePaper.heightPt,
            filename,
            isProTheme,
            requestId,
          });
        } catch {
          finishExport({
            tone: 'error',
            title: 'PDF export failed',
            detail: 'Unable to serialize vector sheets for export. Please try again.',
          });
          return;
        }

        if (!isExportingRef.current || activeExportRef.current?.requestId !== requestId) {
          return;
        }

        if (result.pageCount === 0) {
          finishExport({
            tone: 'error',
            title: 'No printable vector sheets found',
            detail: 'Unable to serialize SVG stream from the preview stage.',
          });
          return;
        }

        const sizeLabel = formatBytes(result.totalBytes);
        const proFlag = isProTheme ? 'Pro theme' : 'Free theme';
        const pageWord = result.pageCount === 1 ? 'page' : 'pages';

        const shouldUseDevPdfDownload =
          import.meta.env.DEV &&
          (result.mode === 'standalone' ||
            (result.mode === 'iframe' && !hasReceivedHostInit()));

        if (import.meta.env.DEV && shouldUseDevPdfDownload) {
          void (async () => {
            try {
              const { exportDevVectorPdf } = await import('./utils/devPdfExport');
              const pdfResult = await exportDevVectorPdf(result.payload);
              if (!isExportingRef.current || activeExportRef.current?.requestId !== requestId) {
                return;
              }
              finishExport({
                tone: 'success',
                title: 'Vector PDF downloaded',
                detail: `${pdfResult.filename} · ${pdfResult.pageCount} ${pageWord} · ${activePaper.shortLabel} · ${formatBytes(pdfResult.pdfBytes)}`,
              });
            } catch {
              if (!isExportingRef.current || activeExportRef.current?.requestId !== requestId) {
                return;
              }
              finishExport({
                tone: 'error',
                title: 'PDF export failed',
                detail: 'Unable to compile your vector PDF in dev mode. Please try again.',
              });
            }
          })();
          return;
        }

        if (result.mode === 'standalone') {
          const completeStandalone = () => {
            finishExport({
              tone: 'success',
              title: 'Vector SVG stream generated',
              detail: `${result.pageCount} ${pageWord} · ${activePaper.shortLabel} · ${proFlag} · ${sizeLabel}`,
            });
          };

          const handleAfterPrint = () => {
            completeStandalone();
          };
          window.addEventListener('afterprint', handleAfterPrint, { once: true });
          afterPrintCleanupRef.current = () => {
            window.removeEventListener('afterprint', handleAfterPrint);
          };

          if (typeof window.print === 'function') {
            window.print();
          }

          exportTimerRef.current = window.setTimeout(() => {
            completeStandalone();
          }, 500);
          return;
        }

        const bridgeTitle =
          result.mode === 'iframe'
            ? 'Sent to PrintReady host'
            : result.mode === 'android'
              ? 'Sent to Android print bridge'
              : 'Sent to iOS print bridge';

        exportTimerRef.current = window.setTimeout(() => {
          finishExport({
            tone: 'info',
            title: bridgeTitle,
            detail: `${result.pageCount} ${pageWord} · ${activePaper.shortLabel} · ${sizeLabel}`,
          });
        }, EXPORT_FALLBACK_TIMEOUT_MS);
      });
    });
  };

  const headerActions = (
    <>
      <span className="text-xs font-medium text-slate-500 sm:hidden">Paper Size</span>

      <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
        {showDevTierToggle ? (
          <div
            role="group"
            aria-label="Simulate host tier"
            className="inline-flex items-center gap-0.5 p-1 bg-slate-200/70 sm:bg-slate-100 border border-slate-200/90 sm:border-slate-200/80 rounded-xl shrink-0"
          >
            {(['free', 'pro'] as const).map((tierValue) => {
              const active = effectiveTier === tierValue;
              return (
                <button
                  key={tierValue}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setDevTierOverride(tierValue)}
                  className={`min-h-[28px] sm:min-h-[30px] px-2.5 py-1 rounded-lg text-xs font-medium capitalize transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-slate-900 ${
                    active
                      ? 'bg-white text-slate-900 shadow-[0_1px_2px_rgba(15,23,42,0.08)]'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tierValue}
                </button>
              );
            })}
          </div>
        ) : null}

        {/* Paper Size Selector (top bar across desktop & mobile) */}
        <div
          role="group"
          aria-label="Paper size"
          className="inline-flex items-center gap-0.5 p-1 bg-slate-200/70 sm:bg-slate-100 border border-slate-200/90 sm:border-slate-200/80 rounded-xl shrink-0"
        >
          {(['letter', 'a4'] as PaperSize[]).map((sizeKey) => {
            const cfg = PAPER_CONFIGS[sizeKey];
            const isSelected = paperSize === sizeKey;
            return (
              <button
                key={sizeKey}
                type="button"
                aria-pressed={isSelected}
                onClick={() => updateFormField('paperSize', sizeKey)}
                className={`min-h-[28px] sm:min-h-[30px] px-2.5 sm:px-3 py-1 rounded-lg text-xs font-medium whitespace-nowrap transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-slate-900 ${
                  isSelected
                    ? 'bg-white text-slate-900 shadow-[0_1px_2px_rgba(15,23,42,0.08)]'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {cfg.shortLabel}
              </button>
            );
          })}
        </div>
      </div>
    </>
  );

  const primaryAction = (
    <button
      type="button"
      onClick={handleExport}
      disabled={isExporting}
      aria-busy={isExporting}
      className="w-full lg:w-auto lg:min-w-[204px] min-h-[42px] lg:min-h-[40px] px-4 py-2 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 active:bg-slate-950 disabled:bg-slate-900/75 disabled:text-white/90 disabled:hover:bg-slate-900/75 disabled:cursor-not-allowed shadow-xs transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap touch-manipulation cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
    >
      {isExporting ? (
        <Loader2 className="w-4 h-4 text-slate-200 shrink-0 animate-spin" aria-hidden="true" />
      ) : showProLock ? (
        <Lock className="w-4 h-4 text-slate-300 shrink-0" aria-hidden="true" />
      ) : (
        <Download className="w-4 h-4 text-slate-200 shrink-0" aria-hidden="true" />
      )}
      <span className="truncate">
        {isExporting ? 'Generating PDF...' : 'Download Vector PDF'}
      </span>
    </button>
  );

  const controls = (
    <>
      {/* 1. Worksheet Setup */}
      <section aria-labelledby="section-setup" className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2 id="section-setup" className="text-xs font-semibold text-slate-900">
            1. Worksheet Setup
          </h2>
          <button
            type="button"
            onClick={handleReset}
            className="text-xs font-medium text-slate-400 hover:text-slate-900 transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-slate-900 rounded px-1 py-0.5"
          >
            Reset
          </button>
        </div>

        {/* Operation Mode */}
        <div className="space-y-1.5">
          <span className="text-xs font-medium text-slate-700 block">Operation</span>
          <div
            role="group"
            aria-label="Math operation"
            className="grid grid-cols-3 gap-1 p-1 bg-slate-100 border border-slate-200/80 rounded-xl"
          >
            {OPERATION_OPTIONS.map((option) => {
              const active = operationMode === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => handleOperationChange(option.id)}
                  className={`min-h-[34px] px-2 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-slate-900 ${
                    active
                      ? 'bg-white text-slate-900 shadow-[0_1px_2px_rgba(15,23,42,0.08)]'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Number Line Range & Header Style */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <span className="text-xs font-medium text-slate-700 block">Number Line</span>
            <div
              role="group"
              aria-label="Number line range"
              className="grid grid-cols-2 gap-1 p-1 bg-slate-100 border border-slate-200/80 rounded-xl"
            >
              {RANGE_OPTIONS.map((option) => {
                const active = maxRange === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => handleRangeChange(option.value)}
                    className={`min-h-[34px] px-2 py-1.5 rounded-lg text-xs font-medium font-tabular whitespace-nowrap transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-slate-900 ${
                      active
                        ? 'bg-white text-slate-900 shadow-[0_1px_2px_rgba(15,23,42,0.08)]'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-1.5">
            <span className="text-xs font-medium text-slate-700 block">Header Style</span>
            <div
              role="group"
              aria-label="Header style"
              className="grid grid-cols-3 gap-1 p-1 bg-slate-100 border border-slate-200/80 rounded-xl"
            >
              {HEADER_OPTIONS.map((option) => {
                const active = headerStyle === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => updateFormField('headerStyle', option.id)}
                    className={`min-h-[34px] px-1.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-slate-900 ${
                      active
                        ? 'bg-white text-slate-900 shadow-[0_1px_2px_rgba(15,23,42,0.08)]'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Conditional Worksheet Title Input */}
        {headerStyle !== 'none' ? (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="sheet-title" className="text-xs font-medium text-slate-700">
                Worksheet Title
              </label>
              <span className="text-[11px] text-slate-400 font-mono font-tabular">
                {title.length}/60
              </span>
            </div>
            <input
              id="sheet-title"
              type="text"
              value={title}
              maxLength={60}
              onChange={(e) => updateFormField('title', e.target.value)}
              placeholder="Number Line Math Practice"
              className="w-full min-h-[40px] px-3 py-2 text-base lg:text-sm text-slate-900 bg-slate-50/70 border border-slate-300 rounded-xl placeholder:text-slate-400 hover:border-slate-400 focus:bg-white focus:border-slate-900 focus:ring-2 focus:ring-slate-900/10 focus:outline-none transition-colors"
            />
          </div>
        ) : null}

        {/* Worksheet Display Toggles */}
        <div className="space-y-2 pt-0.5">
          <label className="flex items-center gap-2.5 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={showWorkedExample}
              onChange={(e) => updateFormField('showWorkedExample', e.target.checked)}
              className="w-4 h-4 rounded border-slate-300 accent-slate-900 cursor-pointer shrink-0"
            />
            <span className="text-xs text-slate-700 leading-snug">
              Show Row 1 worked example with jump arcs
            </span>
          </label>

          <label className="flex items-center gap-2.5 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={includeAnswerKey}
              onChange={(e) => updateFormField('includeAnswerKey', e.target.checked)}
              className="w-4 h-4 rounded border-slate-300 accent-slate-900 cursor-pointer shrink-0"
            />
            <span className="text-xs text-slate-700 leading-snug">
              Include Answer Key page (Page 2)
            </span>
          </label>
        </div>
      </section>

      <div className="border-t border-slate-100" />

      {/* 2. Practice Problems */}
      <section aria-labelledby="section-problems" className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 id="section-problems" className="text-xs font-semibold text-slate-900">
            2. Practice Problems
          </h2>
          <button
            type="button"
            onClick={handleShuffleProblems}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200/80 text-slate-800 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-slate-900"
          >
            <Shuffle className="w-3.5 h-3.5 text-slate-600 shrink-0" aria-hidden="true" />
            <span>Shuffle</span>
          </button>
        </div>

        <div className="space-y-1.5">
          {problems.map((problem, index) => {
            const answer = computeAnswer(problem);
            const maxRight =
              problem.op === '+' ? maxRange - problem.left : problem.left;
            const isExampleRow = showWorkedExample && index === 0;

            return (
              <div
                key={problem.id}
                className="flex items-center gap-1.5 py-1"
              >
                <span className="w-7 text-[11px] font-medium text-slate-400 font-tabular shrink-0">
                  {index + 1}.
                </span>

                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={maxRange}
                  value={problem.left}
                  aria-label={`Problem ${index + 1} first number`}
                  onChange={(e) => handleOperandChange(index, 'left', e.target.value)}
                  className="w-16 min-h-[36px] px-2 py-1 text-center font-tabular text-base lg:text-sm font-medium text-slate-900 bg-slate-50/70 border border-slate-300 rounded-lg hover:border-slate-400 focus:bg-white focus:border-slate-900 focus:ring-2 focus:ring-slate-900/10 focus:outline-none transition-colors"
                />

                <button
                  type="button"
                  onClick={() => handleToggleRowOperator(index)}
                  aria-label={`Toggle operator for problem ${index + 1}, currently ${problem.op === '+' ? 'addition' : 'subtraction'}`}
                  title="Click to switch between + and −"
                  className="w-9 min-h-[36px] rounded-lg border border-slate-200 bg-white hover:border-slate-400 hover:bg-slate-50 text-slate-900 text-sm font-bold flex items-center justify-center shrink-0 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-slate-900"
                >
                  {problem.op === '-' ? '−' : '+'}
                </button>

                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={maxRight}
                  value={problem.right}
                  aria-label={`Problem ${index + 1} second number`}
                  onChange={(e) => handleOperandChange(index, 'right', e.target.value)}
                  className="w-16 min-h-[36px] px-2 py-1 text-center font-tabular text-base lg:text-sm font-medium text-slate-900 bg-slate-50/70 border border-slate-300 rounded-lg hover:border-slate-400 focus:bg-white focus:border-slate-900 focus:ring-2 focus:ring-slate-900/10 focus:outline-none transition-colors"
                />

                <span
                  aria-hidden="true"
                  className="text-xs font-semibold text-slate-400 px-0.5 shrink-0"
                >
                  =
                </span>

                <span className="w-7 text-xs font-semibold text-slate-700 font-tabular shrink-0">
                  {answer}
                </span>

                {isExampleRow ? (
                  <span className="text-[11px] text-slate-500 ml-auto whitespace-nowrap">
                    Example
                  </span>
                ) : null}
              </div>
            );
          })}
        </div>

        <p className="text-[11px] text-slate-500 leading-relaxed">
          Click <strong className="font-medium text-slate-700">+ / −</strong> on any row to flip
          its operation. Numbers stay automatically within 0–{maxRange}.
        </p>
      </section>

      <div className="border-t border-slate-100" />

      {/* 3. Print Themes */}
      <section aria-labelledby="section-theme" className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 id="section-theme" className="text-xs font-semibold text-slate-900">
            3. Print Themes
          </h2>
          <span className="text-[11px] text-slate-500 whitespace-nowrap">
            Live preview
          </span>
        </div>

        <div role="radiogroup" aria-label="Print theme" className="space-y-2.5">
          {THEME_OPTIONS.map((option) => {
            const isSelected = themeId === option.id;
            return (
              <button
                key={option.id}
                type="button"
                role="radio"
                aria-checked={isSelected}
                onClick={() => updateFormField('themeId', option.id)}
                className={`w-full p-3 rounded-xl border-2 text-left transition-colors flex items-center gap-3 cursor-pointer focus-visible:outline-2 focus-visible:outline-slate-900 ${
                  isSelected
                    ? 'border-slate-900 bg-slate-50/90 shadow-[0_1px_2px_rgba(15,23,42,0.06)]'
                    : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/50'
                }`}
              >
                {/* Left Swatch Preview Tile */}
                <div
                  className="w-10 h-10 rounded-lg border border-slate-200 bg-white flex items-center justify-center shrink-0"
                  aria-hidden="true"
                >
                  <div className="flex items-center gap-1">
                    {option.swatchClasses.map((bgClass, idx) => (
                      <span
                        key={idx}
                        className={`w-2 h-5 rounded-xs border border-slate-900/10 block ${bgClass}`}
                      />
                    ))}
                  </div>
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 text-xs">
                    <span className="font-semibold text-slate-900 whitespace-nowrap">
                      {option.name}
                    </span>
                    <span aria-hidden="true" className="text-slate-300">
                      ·
                    </span>
                    <span
                      className={`text-[11px] font-medium whitespace-nowrap ${
                        option.isPro ? 'text-slate-700' : 'text-slate-500'
                      }`}
                    >
                      {option.isPro ? 'Pro' : 'Free'}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-slate-500 leading-snug">
                    {option.description}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </section>
    </>
  );

  const proNotice = showProLock ? (
    <div className="bg-amber-50/90 border-b border-amber-200/90 px-4 sm:px-6 py-2 flex items-center gap-2 text-xs text-amber-950">
      <Lock className="w-3.5 h-3.5 text-amber-700 shrink-0" aria-hidden="true" />
      <p className="leading-snug min-w-0">
        <span className="font-semibold">Pro Theme</span>
        <span aria-hidden="true" className="mx-1.5 text-amber-400">
          ·
        </span>
        <span>Free to preview, Pro required to download.</span>
      </p>
    </div>
  ) : undefined;

  const printGuide = (
    <section
      aria-labelledby="print-guide-heading"
      className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 text-xs text-slate-600"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-3 border-b border-slate-100">
        <h2 id="print-guide-heading" className="text-sm font-semibold text-slate-900">
          Print &amp; Classroom Guide
        </h2>
        <span className="text-[11px] text-slate-500 font-tabular">
          Recommended · 24–28 lb (90–105 gsm) paper
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 leading-relaxed">
        <div>
          <strong className="text-slate-900 font-semibold block mb-0.5">
            1. Print at 100% / Actual Size
          </strong>
          Choose &ldquo;Actual Size&rdquo; in your PDF viewer so tick spacing, answer boxes, and
          36 pt safe margins print accurately on every home or school copier.
        </div>
        <div>
          <strong className="text-slate-900 font-semibold block mb-0.5">
            2. Sharp Vector Number Lines
          </strong>
          Every tick mark, numeral, and jump arc exports as scalable vector paths, keeping fine
          0–20 labels crisp even on high-speed black-and-white laser printers.
        </div>
        <div>
          <strong className="text-slate-900 font-semibold block mb-0.5">
            3. Reuse in Dry-Erase Sleeves
          </strong>
          Slip printed sheets into clear dry-erase pockets so students can draw jump arcs with
          fine-tip whiteboard markers and practice repeatedly.
        </div>
      </div>
    </section>
  );

  return (
    <WorkspaceLayout
      toolTitle="Number Line Math Worksheet Generator"
      toolSubtitle="Customize operations, number range, equations & print themes"
      paper={paper}
      pageCount={pageCount}
      controls={controls}
      headerActions={headerActions}
      primaryAction={primaryAction}
      proNotice={proNotice}
      printGuide={printGuide}
      toast={toast}
      onDismissToast={dismissToast}
      renderPreview={(sheetWidthClass) => (
        <NumberLineCanvas
          title={title}
          headerStyle={headerStyle}
          operationMode={operationMode}
          maxRange={maxRange}
          problems={problems}
          showWorkedExample={showWorkedExample}
          includeAnswerKey={includeAnswerKey}
          paper={paper}
          themeId={themeId}
          hostTier={effectiveTier}
          sheetWidthClass={sheetWidthClass}
          onRegisterSvg={handleRegisterSvg}
        />
      )}
    />
  );
}
