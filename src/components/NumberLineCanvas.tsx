import React from 'react';
import type {
  HeaderStyle,
  HostTier,
  MathProblem,
  NumberLineRange,
  OperationMode,
  PaperConfig,
  ThemeId,
  ThemeOption,
} from '../types/print';
import { computeAnswer } from '../utils/problemGenerator';

export const THEME_OPTIONS: ThemeOption[] = [
  {
    id: 'ink-saver',
    name: 'Ink Saver',
    description: 'Crisp black & white for everyday printing',
    isPro: false,
    swatchClasses: ['bg-[#FFFFFF]', 'bg-[#18181B]', 'bg-[#71717A]'],
  },
  {
    id: 'color-pop',
    name: 'Color Pop',
    description: 'Vibrant pink, orange, teal & violet rows',
    isPro: true,
    swatchClasses: ['bg-[#D81B60]', 'bg-[#F57C00]', 'bg-[#26949B]'],
  },
  {
    id: 'classroom-pastel',
    name: 'Classroom Pastel',
    description: 'Soft warm cream with calming pastel hues',
    isPro: true,
    swatchClasses: ['bg-[#FDFBF7]', 'bg-[#4A836B]', 'bg-[#CE6D65]'],
  },
  {
    id: 'classic-navy',
    name: 'Classic Navy',
    description: 'Deep navy workbook numerals & gold arcs',
    isPro: true,
    swatchClasses: ['bg-[#FFFFFF]', 'bg-[#1B365D]', 'bg-[#A6864B]'],
  },
];

interface NumberLineThemePalette {
  pageFill: string;
  headingFill: string;
  metaFill: string;
  rowIndexFill: string;
  operatorFill: string;
  boxFill: string;
  boxStroke: string;
  axisStroke: string;
  tickLabelFill: string;
  ruleStroke: string;
  rowAccents: [string, string, string, string];
  arcOverride: string | null;
  headingFont: string;
  numberFont: string;
  metaFont: string;
}

const THEME_PALETTES: Record<ThemeId, NumberLineThemePalette> = {
  'ink-saver': {
    pageFill: '#FFFFFF',
    headingFill: '#111111',
    metaFill: '#555555',
    rowIndexFill: '#777777',
    operatorFill: '#111111',
    boxFill: '#FFFFFF',
    boxStroke: '#1A1A1A',
    axisStroke: '#222222',
    tickLabelFill: '#1A1A1A',
    ruleStroke: '#CCCCCC',
    rowAccents: ['#111111', '#111111', '#111111', '#111111'],
    arcOverride: '#222222',
    headingFont: '"Helvetica", Arial, sans-serif',
    numberFont: '"Helvetica", Arial, sans-serif',
    metaFont: '"Helvetica", Arial, sans-serif',
  },
  'color-pop': {
    pageFill: '#FFFFFF',
    headingFill: '#1E293B',
    metaFill: '#64748B',
    rowIndexFill: '#94A3B8',
    operatorFill: '#1E293B',
    boxFill: '#FFFFFF',
    boxStroke: '#1E293B',
    axisStroke: '#334155',
    tickLabelFill: '#1E293B',
    ruleStroke: '#E2E8F0',
    rowAccents: ['#D81B60', '#F57C00', '#26949B', '#7E57C2'],
    arcOverride: null,
    headingFont: '"Helvetica", Arial, sans-serif',
    numberFont: '"Helvetica", Arial, sans-serif',
    metaFont: '"Helvetica", Arial, sans-serif',
  },
  'classroom-pastel': {
    pageFill: '#FDFBF7',
    headingFill: '#2C3A35',
    metaFill: '#69756E',
    rowIndexFill: '#96A09A',
    operatorFill: '#33413C',
    boxFill: '#FFFFFF',
    boxStroke: '#4B5B54',
    axisStroke: '#52625B',
    tickLabelFill: '#33413C',
    ruleStroke: '#E3DED3',
    rowAccents: ['#4A836B', '#CE6D65', '#4B7BA3', '#C08636'],
    arcOverride: null,
    headingFont: '"Helvetica", Arial, sans-serif',
    numberFont: '"Helvetica", Arial, sans-serif',
    metaFont: '"Helvetica", Arial, sans-serif',
  },
  'classic-navy': {
    pageFill: '#FFFFFF',
    headingFill: '#1B365D',
    metaFill: '#566A86',
    rowIndexFill: '#8B9BB2',
    operatorFill: '#1B365D',
    boxFill: '#FFFFFF',
    boxStroke: '#1B365D',
    axisStroke: '#3B5274',
    tickLabelFill: '#1B365D',
    ruleStroke: '#D5DCE6',
    rowAccents: ['#1B365D', '#1B365D', '#1B365D', '#1B365D'],
    arcOverride: '#A6864B',
    headingFont: '"Times", Georgia, serif',
    numberFont: '"Helvetica", Arial, sans-serif',
    metaFont: '"Times", Georgia, serif',
  },
};

function clampText(text: string, maxChars: number): string {
  const cleaned = text.trim();
  if (cleaned.length <= maxChars) {
    return cleaned;
  }
  return `${cleaned.slice(0, maxChars - 1).trimEnd()}…`;
}

function getOperationLabel(mode: OperationMode): string {
  if (mode === 'addition') return 'Addition';
  if (mode === 'subtraction') return 'Subtraction';
  return 'Mixed Addition & Subtraction';
}

function buildArrowheadPoints(
  fromX: number,
  fromY: number,
  tipX: number,
  tipY: number,
  length = 6.2,
  halfWidth = 3.1
): string {
  const dx = tipX - fromX;
  const dy = tipY - fromY;
  const mag = Math.hypot(dx, dy) || 1;
  const ux = dx / mag;
  const uy = dy / mag;
  const baseX = tipX - ux * length;
  const baseY = tipY - uy * length;
  const px = -uy;
  const py = ux;
  const p1x = (baseX + px * halfWidth).toFixed(2);
  const p1y = (baseY + py * halfWidth).toFixed(2);
  const p2x = (baseX - px * halfWidth).toFixed(2);
  const p2y = (baseY - py * halfWidth).toFixed(2);
  return `${tipX.toFixed(2)},${tipY.toFixed(2)} ${p1x},${p1y} ${p2x},${p2y}`;
}

export interface NumberLineCanvasProps {
  title: string;
  headerStyle: HeaderStyle;
  operationMode: OperationMode;
  maxRange: NumberLineRange;
  problems: MathProblem[];
  showWorkedExample: boolean;
  includeAnswerKey: boolean;
  paper: PaperConfig;
  themeId: ThemeId;
  hostTier?: HostTier;
  sheetWidthClass?: string;
  onRegisterSvg: (pageIndex: number, el: SVGSVGElement | null) => void;
}

export function NumberLineCanvas({
  title,
  headerStyle,
  operationMode,
  maxRange,
  problems,
  showWorkedExample,
  includeAnswerKey,
  paper,
  themeId,
  hostTier = 'free',
  sheetWidthClass = 'sheet-fit-letter',
  onRegisterSvg,
}: NumberLineCanvasProps) {
  const palette = THEME_PALETTES[themeId];
  const activeTheme =
    THEME_OPTIONS.find((option) => option.id === themeId) ?? THEME_OPTIONS[0];
  const showFreeWatermark = hostTier !== 'pro' && !activeTheme.isPro;

  const { widthPt, heightPt, marginPt } = paper;
  const innerX = marginPt;
  const innerY = marginPt;
  const innerW = widthPt - marginPt * 2;
  const innerH = heightPt - marginPt * 2;
  const centerX = widthPt / 2;

  const displayTitle = clampText(title || 'Number Line Math Practice', 46);
  const operationSummary = `0–${maxRange}  ·  ${getOperationLabel(operationMode)}`;

  const pages: Array<{ pageNumber: number; isAnswerKey: boolean }> = [
    { pageNumber: 1, isAnswerKey: false },
  ];
  if (includeAnswerKey) {
    pages.push({ pageNumber: 2, isAnswerKey: true });
  }
  const pageCount = pages.length;

  const aspectClass =
    paper.id === 'a4' ? 'aspect-[595.28/841.89]' : 'aspect-[612/792]';

  // Horizontal layout geometry (pure point coordinates)
  const isRange20 = maxRange === 20;
  const eqColW = isRange20 ? 182 : 172;
  const colGap = isRange20 ? 20 : 24;
  const nlStartX = innerX + eqColW + colGap;
  const nlEndX = innerX + innerW - 4;
  const nlWidth = nlEndX - nlStartX;
  const tickStep = nlWidth / maxRange;

  const boxW = isRange20 ? 44 : 40;
  const boxH = 34;
  const boxX = innerX + eqColW - boxW;
  const eqSignX = boxX - 15;
  const rightNumX = eqSignX - (isRange20 ? 26 : 25);
  const opSignX = rightNumX - (isRange20 ? 26 : 25);
  const leftNumX = opSignX - (isRange20 ? 26 : 25);
  const rowIndexX = innerX + 2;

  const eqFontSize = isRange20 ? 20 : 22.5;
  const boxFontSize = isRange20 ? 19.5 : 22;
  const tickFontSize = isRange20 ? 8.5 : 11;

  const tickValues = Array.from({ length: maxRange + 1 }, (_, i) => i);

  return (
    <>
      {pages.map(({ pageNumber, isAnswerKey }, pageIndex) => {
        const footerY = innerY + innerH - 5;

        // Compute header height per page so all 10 rows distribute smoothly with zero crowding.
        const effectiveHeaderStyle: HeaderStyle =
          isAnswerKey && headerStyle === 'none' ? 'title' : headerStyle;

        const headerHeight =
          effectiveHeaderStyle === 'none'
            ? 8
            : effectiveHeaderStyle === 'title'
              ? 38
              : 62;

        const bodyTop = innerY + headerHeight;
        const bodyBottom = footerY - 16;
        const bodyHeight = bodyBottom - bodyTop;
        const rowHeight = bodyHeight / problems.length;

        const sheetAriaTitle = isAnswerKey
          ? `${displayTitle} - Answer Key (Page ${pageNumber} of ${pageCount})`
          : `${displayTitle} - Worksheet (Page ${pageNumber} of ${pageCount})`;

        return (
          <div
            key={`${paper.id}-${pageNumber}-${isAnswerKey ? 'key' : 'sheet'}`}
            className={`print-sheet-frame mx-auto shrink-0 overflow-hidden ${aspectClass} ${sheetWidthClass} bg-white shadow-[0_12px_32px_rgba(15,23,42,0.12),0_2px_6px_rgba(15,23,42,0.06)] ring-1 ring-slate-900/8`}
          >
            <svg
              ref={(el) => onRegisterSvg(pageIndex, el)}
              xmlns="http://www.w3.org/2000/svg"
              width={widthPt}
              height={heightPt}
              viewBox={`0 0 ${widthPt} ${heightPt}`}
              preserveAspectRatio="xMidYMid meet"
              className="w-full h-auto block"
              role="img"
              aria-label={sheetAriaTitle}
            >
              {/* Full-bleed flat paper background */}
              <rect
                x={0}
                y={0}
                width={widthPt}
                height={heightPt}
                fill={palette.pageFill}
              />

              {/* Optional Worksheet Header */}
              {effectiveHeaderStyle === 'title' ? (
                <g>
                  <text
                    x={innerX}
                    y={innerY + 18}
                    fill={palette.headingFill}
                    fontFamily={palette.headingFont}
                    fontSize={16.5}
                    fontWeight={700}
                    dominantBaseline="alphabetic"
                  >
                    {isAnswerKey
                      ? `${displayTitle} — Answer Key`
                      : displayTitle}
                  </text>
                  <text
                    x={innerX + innerW}
                    y={innerY + 17}
                    fill={palette.metaFill}
                    fontFamily={palette.metaFont}
                    fontSize={9}
                    fontWeight={400}
                    textAnchor="end"
                    dominantBaseline="alphabetic"
                  >
                    {isAnswerKey ? `Answer Key  ·  0–${maxRange}` : operationSummary}
                  </text>
                  <line
                    x1={innerX}
                    y1={innerY + 28}
                    x2={innerX + innerW}
                    y2={innerY + 28}
                    stroke={palette.ruleStroke}
                    strokeWidth={0.85}
                  />
                </g>
              ) : null}

              {effectiveHeaderStyle === 'classroom' ? (
                <g>
                  {/* Top row: Title & Score / Answer Key */}
                  <text
                    x={innerX}
                    y={innerY + 17}
                    fill={palette.headingFill}
                    fontFamily={palette.headingFont}
                    fontSize={16.5}
                    fontWeight={700}
                    dominantBaseline="alphabetic"
                  >
                    {isAnswerKey
                      ? `${displayTitle} — Answer Key`
                      : displayTitle}
                  </text>

                  {isAnswerKey ? (
                    <text
                      x={innerX + innerW}
                      y={innerY + 16}
                      fill={palette.arcOverride ?? palette.rowAccents[0]}
                      fontFamily={palette.headingFont}
                      fontSize={10.5}
                      fontWeight={700}
                      textAnchor="end"
                      dominantBaseline="alphabetic"
                    >
                      ANSWER KEY
                    </text>
                  ) : (
                    <g>
                      <text
                        x={innerX + innerW - 74}
                        y={innerY + 16}
                        fill={palette.metaFill}
                        fontFamily={palette.metaFont}
                        fontSize={10}
                        fontWeight={700}
                        textAnchor="end"
                        dominantBaseline="alphabetic"
                      >
                        Score:
                      </text>
                      <line
                        x1={innerX + innerW - 70}
                        y1={innerY + 18}
                        x2={innerX + innerW - 26}
                        y2={innerY + 18}
                        stroke={palette.axisStroke}
                        strokeWidth={0.8}
                      />
                      <text
                        x={innerX + innerW}
                        y={innerY + 16}
                        fill={palette.metaFill}
                        fontFamily={palette.metaFont}
                        fontSize={10}
                        fontWeight={400}
                        textAnchor="end"
                        dominantBaseline="alphabetic"
                      >
                        / 10
                      </text>
                    </g>
                  )}

                  {/* Second row: Name & Date writing lines */}
                  <text
                    x={innerX}
                    y={innerY + 42}
                    fill={palette.metaFill}
                    fontFamily={palette.metaFont}
                    fontSize={10}
                    fontWeight={700}
                    dominantBaseline="alphabetic"
                  >
                    Name:
                  </text>
                  <line
                    x1={innerX + 38}
                    y1={innerY + 44}
                    x2={innerX + innerW * 0.62}
                    y2={innerY + 44}
                    stroke={palette.axisStroke}
                    strokeWidth={0.8}
                  />

                  <text
                    x={innerX + innerW * 0.68}
                    y={innerY + 42}
                    fill={palette.metaFill}
                    fontFamily={palette.metaFont}
                    fontSize={10}
                    fontWeight={700}
                    dominantBaseline="alphabetic"
                  >
                    Date:
                  </text>
                  <line
                    x1={innerX + innerW * 0.68 + 32}
                    y1={innerY + 44}
                    x2={innerX + innerW}
                    y2={innerY + 44}
                    stroke={palette.axisStroke}
                    strokeWidth={0.8}
                  />

                  <line
                    x1={innerX}
                    y1={innerY + 54}
                    x2={innerX + innerW}
                    y2={innerY + 54}
                    stroke={palette.ruleStroke}
                    strokeWidth={0.8}
                  />
                </g>
              ) : null}

              {/* 10 Practice Problem Rows */}
              {problems.map((problem, rowIndex) => {
                const rowTop = bodyTop + rowIndex * rowHeight;
                const lineY = rowTop + rowHeight * 0.56;
                const eqCenterY = lineY + 3;
                const boxY = eqCenterY - boxH / 2;

                const rowColor = palette.rowAccents[rowIndex % palette.rowAccents.length];
                const arcColor = palette.arcOverride ?? rowColor;
                const answer = computeAnswer(problem);
                const showSolution =
                  isAnswerKey || (showWorkedExample && rowIndex === 0);

                const majorTickHalfH = isRange20 ? 7.2 : 6.5;
                const minorTickHalfH = isRange20 ? 4.8 : 6.5;
                const arcBaseY = lineY - majorTickHalfH - 3;
                const maxPeakH = Math.max(10, Math.min(24, arcBaseY - (rowTop + 4)));

                const tickX = (val: number) => nlStartX + val * tickStep;

                const renderArc = (
                  fromVal: number,
                  toVal: number,
                  keySuffix: string
                ) => {
                  if (fromVal === toVal) return null;
                  const x1 = tickX(fromVal);
                  const x2 = tickX(toVal);
                  const midX = (x1 + x2) / 2;
                  const span = Math.abs(x2 - x1);
                  const peakH = Math.min(
                    maxPeakH,
                    Math.max(10.5, span * 0.23 + 6.5)
                  );
                  const ctrlY = arcBaseY - peakH * 2;

                  const tipX = x2;
                  const tipY = arcBaseY;
                  const dx = tipX - midX;
                  const dy = tipY - ctrlY;
                  const mag = Math.hypot(dx, dy) || 1;
                  const ux = dx / mag;
                  const uy = dy / mag;
                  // Terminate stroke cleanly inside the arrowhead base so the tip stays razor-sharp
                  const curveEndX = tipX - ux * 3.2;
                  const curveEndY = tipY - uy * 3.2;

                  return (
                    <g key={keySuffix}>
                      <path
                        d={`M ${x1.toFixed(2)} ${arcBaseY.toFixed(2)} Q ${midX.toFixed(2)} ${ctrlY.toFixed(2)} ${curveEndX.toFixed(2)} ${curveEndY.toFixed(2)}`}
                        fill="none"
                        stroke={arcColor}
                        strokeWidth={1.85}
                        strokeLinecap="round"
                      />
                      <polygon
                        points={buildArrowheadPoints(midX, ctrlY, tipX, tipY, 5.8, 2.85)}
                        fill={arcColor}
                      />
                    </g>
                  );
                };

                const opDisplay = problem.op === '-' ? '−' : '+';

                return (
                  <g key={problem.id}>
                    {/* Subtle row index number */}
                    <text
                      x={rowIndexX}
                      y={eqCenterY + 3.5}
                      fill={palette.rowIndexFill}
                      fontFamily={palette.metaFont}
                      fontSize={8.5}
                      fontWeight={400}
                      dominantBaseline="alphabetic"
                    >
                      {`${rowIndex + 1}.`}
                    </text>

                    {/* Equation: Left Operand */}
                    <text
                      x={leftNumX}
                      y={eqCenterY + eqFontSize * 0.34}
                      fill={rowColor}
                      fontFamily={palette.numberFont}
                      fontSize={eqFontSize}
                      fontWeight={700}
                      textAnchor="middle"
                      dominantBaseline="alphabetic"
                    >
                      {problem.left}
                    </text>

                    {/* Equation: Operator (+ / −) */}
                    <text
                      x={opSignX}
                      y={eqCenterY + eqFontSize * 0.32}
                      fill={palette.operatorFill}
                      fontFamily={palette.numberFont}
                      fontSize={eqFontSize * 0.92}
                      fontWeight={700}
                      textAnchor="middle"
                      dominantBaseline="alphabetic"
                    >
                      {opDisplay}
                    </text>

                    {/* Equation: Right Operand */}
                    <text
                      x={rightNumX}
                      y={eqCenterY + eqFontSize * 0.34}
                      fill={rowColor}
                      fontFamily={palette.numberFont}
                      fontSize={eqFontSize}
                      fontWeight={700}
                      textAnchor="middle"
                      dominantBaseline="alphabetic"
                    >
                      {problem.right}
                    </text>

                    {/* Equation: Equals Sign */}
                    <text
                      x={eqSignX}
                      y={eqCenterY + eqFontSize * 0.32}
                      fill={palette.operatorFill}
                      fontFamily={palette.numberFont}
                      fontSize={eqFontSize * 0.92}
                      fontWeight={700}
                      textAnchor="middle"
                      dominantBaseline="alphabetic"
                    >
                      =
                    </text>

                    {/* Rounded Answer Box */}
                    <rect
                      x={boxX}
                      y={boxY}
                      width={boxW}
                      height={boxH}
                      rx={5}
                      ry={5}
                      fill={palette.boxFill}
                      stroke={palette.boxStroke}
                      strokeWidth={1.35}
                    />

                    {/* Filled Answer (Row 1 Worked Example or Answer Key Page) */}
                    {showSolution ? (
                      <text
                        x={boxX + boxW / 2}
                        y={eqCenterY + boxFontSize * 0.34}
                        fill={rowColor}
                        fontFamily={palette.numberFont}
                        fontSize={boxFontSize}
                        fontWeight={700}
                        textAnchor="middle"
                        dominantBaseline="alphabetic"
                      >
                        {answer}
                      </text>
                    ) : null}

                    {/* Jump Arcs (Row 1 Worked Example or Answer Key Page) */}
                    {showSolution ? (
                      problem.op === '+' ? (
                        <g>
                          <circle
                            cx={tickX(0)}
                            cy={lineY}
                            r={3}
                            fill={arcColor}
                          />
                          {renderArc(0, problem.left, `add-1-${rowIndex}`)}
                          {renderArc(problem.left, answer, `add-2-${rowIndex}`)}
                        </g>
                      ) : (
                        <g>
                          <circle
                            cx={tickX(problem.left)}
                            cy={lineY}
                            r={3}
                            fill={arcColor}
                          />
                          {renderArc(problem.left, answer, `sub-1-${rowIndex}`)}
                        </g>
                      )
                    ) : null}

                    {/* Horizontal Number Line Axis */}
                    <line
                      x1={nlStartX}
                      y1={lineY}
                      x2={nlEndX}
                      y2={lineY}
                      stroke={palette.axisStroke}
                      strokeWidth={1.15}
                      strokeLinecap="butt"
                    />

                    {/* Vertical Tick Marks & Integer Labels */}
                    {tickValues.map((val) => {
                      const x = tickX(val);
                      const isAnchor = val % 5 === 0;
                      const halfH = isAnchor ? majorTickHalfH : minorTickHalfH;
                      return (
                        <g key={val}>
                          <line
                            x1={x}
                            y1={lineY - halfH}
                            x2={x}
                            y2={lineY + halfH}
                            stroke={palette.axisStroke}
                            strokeWidth={isAnchor && isRange20 ? 1.25 : 0.95}
                          />
                          <text
                            x={x}
                            y={lineY + majorTickHalfH + (isRange20 ? 11.5 : 12.5)}
                            fill={palette.tickLabelFill}
                            fontFamily={palette.numberFont}
                            fontSize={tickFontSize}
                            fontWeight={isAnchor && isRange20 ? 700 : 400}
                            textAnchor="middle"
                            dominantBaseline="alphabetic"
                          >
                            {val}
                          </text>
                        </g>
                      );
                    })}
                  </g>
                );
              })}

              {/* Minimal Footer Metadata & Conditional Centered Free Watermark */}
              <text
                x={innerX}
                y={footerY}
                fill={palette.metaFill}
                fontFamily={palette.metaFont}
                fontSize={7.5}
                fontWeight={400}
                dominantBaseline="alphabetic"
              >
                {isAnswerKey
                  ? `Answer Key  ·  0–${maxRange}`
                  : `${paper.shortLabel}  ·  0–${maxRange} Number Line`}
              </text>

              {showFreeWatermark ? (
                <text
                  x={centerX}
                  y={footerY}
                  fill="#999999"
                  fontFamily={palette.numberFont}
                  fontSize={8}
                  fontWeight={400}
                  letterSpacing={0.4}
                  textAnchor="middle"
                  dominantBaseline="alphabetic"
                >
                  PrintReadyTool.com
                </text>
              ) : null}

              <text
                x={innerX + innerW}
                y={footerY}
                fill={palette.metaFill}
                fontFamily={palette.metaFont}
                fontSize={7.5}
                fontWeight={700}
                textAnchor="end"
                dominantBaseline="alphabetic"
              >
                {pageCount > 1
                  ? `Page ${pageNumber} of ${pageCount}`
                  : '10 Problems'}
              </text>
            </svg>
          </div>
        );
      })}
    </>
  );
}
