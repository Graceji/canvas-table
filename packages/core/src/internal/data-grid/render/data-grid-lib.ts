/* eslint-disable unicorn/no-for-loop */
import type { FullTheme } from "../../../common/styles.js";
import {
    type Item,
    type GridSelection,
    type InnerGridCell,
    type InnerGridColumn,
    type Rectangle,
    type BaseGridCell,
} from "../data-grid-types.js";
import { direction } from "../../../common/utils.js";
import React from "react";
import type { BaseDrawArgs, PrepResult } from "../../../cells/cell-types.js";
import { split as splitText, clearCache } from "canvas-hypertxt";
import type { FullyDefined } from "../../../common/support.js";

export interface MappedGridColumn extends FullyDefined<InnerGridColumn> {
    sourceIndex: number;
    sticky: boolean;
    stickyRight?: boolean;
    /** 屏幕坐标和右侧裁剪边界，仅为可见列赋值 */
    stickyX?: number;
    clipRight?: number;
}

export function useMappedColumns(
    columns: readonly InnerGridColumn[],
    freezeColumns: number,
    freezeTrailingColumns = 0
): readonly MappedGridColumn[] {
    return React.useMemo(
        () =>
            columns.map(
                (c, i): MappedGridColumn => ({
                    ...c,
                    resizable: c.resizable,
                    group: c.group,
                    grow: c.grow,
                    hasMenu: c.hasMenu,
                    icon: c.icon,
                    id: c.id,
                    menuIcon: c.menuIcon,
                    overlayIcon: c.overlayIcon,
                    sourceIndex: i,
                    sticky: i < freezeColumns,
                    stickyRight: i >= Math.max(freezeColumns, columns.length - freezeTrailingColumns),
                    indicatorIcon: c.indicatorIcon,
                    style: c.style,
                    themeOverride: c.themeOverride,
                    title: c.title,
                    trailingRowOptions: c.trailingRowOptions,
                    width: c.width,
                    growOffset: c.growOffset,
                    rowMarker: c.rowMarker,
                    rowMarkerChecked: c.rowMarkerChecked,
                    headerRowMarkerTheme: c.headerRowMarkerTheme,
                    headerRowMarkerAlwaysVisible: c.headerRowMarkerAlwaysVisible,
                    headerRowMarkerDisabled: c.headerRowMarkerDisabled,
                    minWidth: c.minWidth,
                    maxWidth: c.maxWidth,
                    customHeaderCell: c.customHeaderCell,
                    align: c.align,
                })
            ),
        [columns, freezeColumns, freezeTrailingColumns]
    );
}

export function gridSelectionHasItem(sel: GridSelection, item: Item): boolean {
    const [col, row] = item;
    if (sel.columns.hasIndex(col) || sel.rows.hasIndex(row)) return true;
    if (sel.current !== undefined) {
        if (itemsAreEqual(sel.current.cell, item)) return true;
        const toCheck = [sel.current.range, ...sel.current.rangeStack]; // FIXME: pointless alloc
        for (const r of toCheck) {
            // dont we have a function for this?
            if (col >= r.x && col < r.x + r.width && row >= r.y && row < r.y + r.height) return true;
        }
    }
    return false;
}

export function isGroupEqual(left: string | undefined, right: string | undefined): boolean {
    return (left ?? "") === (right ?? "");
}

export function cellIsSelected(location: Item, cell: InnerGridCell, selection: GridSelection): boolean {
    if (selection.current === undefined) return false;

    const selCell = selection.current.cell;
    const [col, row] = location;

    // Handle rowSpan: check if the selected cell's row falls within this cell's row span
    if (cell.rowSpan !== undefined && cell.rowSpan > 1) {
        const anchorRow = row - (cell.rowSpanOffset ?? 0);
        const rowInSpan = selCell[1] >= anchorRow && selCell[1] < anchorRow + cell.rowSpan;
        if (!rowInSpan) return false;
        if (cell.span === undefined) {
            return selCell[0] === col;
        }
        return selCell[0] >= cell.span[0] && selCell[0] <= cell.span[1];
    }

    if (row !== selCell[1]) return false;

    if (cell.span === undefined) {
        return selCell[0] === col;
    }

    return selCell[0] >= cell.span[0] && selCell[0] <= cell.span[1];
}

export function itemIsInRect(location: Item, rect: Rectangle): boolean {
    const [x, y] = location;

    return x >= rect.x && x < rect.x + rect.width && y >= rect.y && y < rect.y + rect.height;
}

export function itemsAreEqual(a: Item | undefined, b: Item | undefined): boolean {
    return a?.[0] === b?.[0] && a?.[1] === b?.[1];
}

export function rectBottomRight(rect: Rectangle): Item {
    return [rect.x + rect.width - 1, rect.y + rect.height - 1];
}

export function getEffectiveCurrentRange(
    current: NonNullable<GridSelection["current"]>,
    getCellContent: (cell: Item) => BaseGridCell,
    maxRows?: number
): Rectangle {
    if (current.range.width !== 1 || current.range.height !== 1) {
        return current.range;
    }

    const [col, row] = current.cell;
    if (row < 0) {
        return current.range;
    }

    try {
        const cell = getCellContent([col, row]);
        const rowSpan = cell.rowSpan ?? 1;

        if (rowSpan <= 1) {
            return current.range;
        }

        let anchorRow = row - (cell.rowSpanOffset ?? 0);
        if (maxRows !== undefined) {
            anchorRow = Math.max(0, Math.min(anchorRow, Math.max(0, maxRows - 1)));
        }

        const height = maxRows === undefined ? rowSpan : Math.min(rowSpan, Math.max(0, maxRows - anchorRow));

        return {
            ...current.range,
            y: anchorRow,
            height,
        };
    } catch {
        return current.range;
    }
}

function cellIsInRect(location: Item, cell: InnerGridCell, rect: Rectangle): boolean {
    const startX = rect.x;
    const endX = rect.x + rect.width - 1;
    const startY = rect.y;
    const endY = rect.y + rect.height - 1;

    const [cellCol, cellRow] = location;

    // Handle rowSpan: a row-spanning cell overlaps the rect if any of its rows fall within [startY, endY]
    if (cell.rowSpan !== undefined && cell.rowSpan > 1) {
        const anchorRow = cellRow - (cell.rowSpanOffset ?? 0);
        const cellEndRow = anchorRow + cell.rowSpan - 1;
        if (anchorRow > endY || cellEndRow < startY) return false;
    } else {
        if (cellRow < startY || cellRow > endY) return false;
    }

    if (cell.span === undefined) {
        return cellCol >= startX && cellCol <= endX;
    }

    const [spanStart, spanEnd] = cell.span;
    return (
        (spanStart >= startX && spanStart <= endX) ||
        (spanEnd >= startX && spanStart <= endX) ||
        (spanStart < startX && spanEnd > endX)
    );
}

export function cellIsInRange(
    location: Item,
    cell: InnerGridCell,
    selection: GridSelection,
    includeSingleSelection: boolean
): number {
    let result = 0;
    if (selection.current === undefined) return result;

    const range = selection.current.range;

    if ((includeSingleSelection || range.height * range.width > 1) && cellIsInRect(location, cell, range)) {
        result++;
    }
    for (const r of selection.current.rangeStack) {
        if (cellIsInRect(location, cell, r)) {
            result++;
        }
    }
    return result;
}

export function remapForDnDState(
    columns: readonly MappedGridColumn[],
    dndState?: {
        src: number;
        dest: number;
    }
) {
    let mappedCols = columns;
    if (dndState !== undefined) {
        let writable = [...columns];
        const temp = mappedCols[dndState.src];

        const srcCol = writable[dndState.src];
        const target = writable[dndState.dest];

        if (srcCol.group !== target.group) {
            (srcCol as any).group = target.group;
        }

        if (dndState.src > dndState.dest) {
            writable.splice(dndState.src, 1);
            writable.splice(dndState.dest, 0, temp);
        } else {
            writable.splice(dndState.dest + 1, 0, temp);
            writable.splice(dndState.src, 1);
        }

        writable = writable.map((c, i) => ({
            ...c,
            sticky: columns[i].sticky,
            stickyRight: columns[i].stickyRight,
        }));
        mappedCols = writable;
    }
    return mappedCols;
}

export function getStickyWidth(
    columns: readonly MappedGridColumn[],
    dndState?: {
        src: number;
        dest: number;
    }
): number {
    let result = 0;
    const remapped = remapForDnDState(columns, dndState);
    for (let i = 0; i < remapped.length; i++) {
        const c = remapped[i];
        if (c.sticky) result += c.width;
        else break;
    }

    return result;
}

/** 右侧固定列的总宽度不受当前横向滚动偏移影响 */
export function getTrailingStickyWidth(columns: readonly MappedGridColumn[]): number {
    let result = 0;
    for (let i = columns.length - 1; i >= 0 && columns[i].stickyRight === true; i--) {
        result += columns[i].width;
    }
    return result;
}

export function getTrailingStickyStart(columns: readonly MappedGridColumn[]): number {
    let start = columns.length;
    while (start > 0 && columns[start - 1].stickyRight === true) start--;
    return start;
}

export function sameColumnRegion(a: MappedGridColumn, b: MappedGridColumn): boolean {
    return a.sticky === b.sticky && (a.stickyRight === true) === (b.stickyRight === true);
}

export function getFreezeTrailingHeight(
    rows: number,
    freezeTrailingRows: number,
    getRowHeight: number | ((row: number) => number)
): number {
    if (typeof getRowHeight === "number") {
        return freezeTrailingRows * getRowHeight;
    } else {
        let result = 0;
        for (let i = rows - freezeTrailingRows; i < rows; i++) {
            result += getRowHeight(i);
        }
        return result;
    }
}

export function getEffectiveColumns(
    columns: readonly MappedGridColumn[],
    cellXOffset: number,
    width: number,
    dndState?: {
        src: number;
        dest: number;
    },
    tx?: number
): readonly MappedGridColumn[] {
    const mappedCols = remapForDnDState(columns, dndState);
    // 未启用右固定时保留原有虚拟窗口范围
    if (getTrailingStickyStart(mappedCols) === mappedCols.length) {
        const sticky: MappedGridColumn[] = [];
        for (const c of mappedCols) {
            if (c.sticky) {
                sticky.push(c);
            } else {
                break;
            }
        }
        if (sticky.length > 0) {
            for (const c of sticky) {
                width -= c.width;
            }
        }
        let endIndex = cellXOffset;
        let curX = tx ?? 0;

        while (curX <= width && endIndex < mappedCols.length) {
            curX += mappedCols[endIndex].width;
            endIndex++;
        }

        for (let i = cellXOffset; i < endIndex; i++) {
            const c = mappedCols[i];
            if (!c.sticky) {
                sticky.push(c);
            }
        }

        return sticky;
    }
    const rightStart = getTrailingStickyStart(mappedCols);
    const rightWidth = getTrailingStickyWidth(mappedCols);
    const rightEdge = Math.max(0, width - rightWidth);
    const result: MappedGridColumn[] = [];
    let leftWidth = 0;
    for (const c of mappedCols) {
        if (!c.sticky) break;
        result.push(c);
        leftWidth += c.width;
    }
    let x = leftWidth + (tx ?? 0);
    for (let i = Math.max(result.length, cellXOffset); i < rightStart && x <= rightEdge; i++) {
        const c = mappedCols[i];
        result.push(rightWidth > 0 ? { ...c, clipRight: rightEdge } : c);
        x += c.width;
    }
    x = rightEdge;
    for (let i = rightStart; i < mappedCols.length; i++) {
        const c = mappedCols[i];
        result.push({ ...c, stickyX: x, clipRight: width });
        x += c.width;
    }
    return result;
}

export function getColumnIndexForX(
    targetX: number,
    effectiveColumns: readonly MappedGridColumn[],
    translateX?: number
): number {
    // 优先检测固定区域，避免命中被固定列遮挡的滚动列
    for (const c of effectiveColumns) {
        if (c.stickyRight === true && c.stickyX !== undefined && targetX >= c.stickyX && targetX < c.stickyX + c.width)
            return c.sourceIndex;
    }
    let x = 0;
    for (const c of effectiveColumns) {
        if (c.stickyRight === true) continue;
        const cx = c.sticky ? x : x + (translateX ?? 0);
        if (
            (c.clipRight === undefined || targetX >= cx) &&
            targetX <= cx + c.width &&
            targetX < (c.clipRight ?? Number.POSITIVE_INFINITY)
        ) {
            return c.sourceIndex;
        }
        x += c.width;
    }
    return -1;
}

export function getRowIndexForY(
    targetY: number,
    height: number,
    hasGroups: boolean,
    headerHeight: number,
    groupHeaderHeight: number,
    filterHeight: number,
    rows: number,
    rowHeight: number | ((index: number) => number),
    cellYOffset: number,
    translateY: number,
    freezeTrailingRows: number
): number | undefined {
    const innerHeaderHeight = headerHeight + groupHeaderHeight;
    const totalHeaderHeight = innerHeaderHeight + filterHeight;
    if (hasGroups && targetY <= groupHeaderHeight) return -2;
    if (targetY <= innerHeaderHeight) return -1;
    // filter area
    if (filterHeight > 0 && targetY > innerHeaderHeight && targetY <= totalHeaderHeight) return -3;

    let y = height;
    for (let fr = 0; fr < freezeTrailingRows; fr++) {
        const row = rows - 1 - fr;
        const rh = typeof rowHeight === "number" ? rowHeight : rowHeight(row);
        y -= rh;
        if (targetY >= y) {
            return row;
        }
    }

    const effectiveRows = rows - freezeTrailingRows;

    const ty = targetY - (translateY ?? 0);
    if (typeof rowHeight === "number") {
        const target = Math.floor((ty - totalHeaderHeight) / rowHeight) + cellYOffset;
        if (target >= effectiveRows) return undefined;
        return target;
    } else {
        let curY = totalHeaderHeight;
        for (let i = cellYOffset; i < effectiveRows; i++) {
            const rh = rowHeight(i);
            if (ty <= curY + rh) return i;
            curY += rh;
        }
        return undefined;
    }
}

let metricsSize = 0;
let metricsCache: Record<string, TextMetrics | undefined> = {};
const isSSR = typeof window === "undefined";

async function clearCacheOnLoad() {
    if (isSSR || document?.fonts?.ready === undefined) return;
    await document.fonts.ready;
    metricsSize = 0;
    metricsCache = {};
    clearCache();
}

void clearCacheOnLoad();

function makeCacheKey(
    s: string,
    ctx: CanvasRenderingContext2D | undefined,
    baseline: "alphabetic" | "middle",
    font?: string
) {
    return `${s}_${font ?? ctx?.font}_${baseline}`;
}

/** @category Drawing */
export function measureTextCached(
    s: string,
    ctx: CanvasRenderingContext2D,
    font?: string,
    baseline: "middle" | "alphabetic" = "middle"
): TextMetrics {
    const key = makeCacheKey(s, ctx, baseline, font);
    let metrics = metricsCache[key];
    if (metrics === undefined) {
        metrics = ctx.measureText(s);
        metricsCache[key] = metrics;
        metricsSize++;
    }

    if (metricsSize > 10_000) {
        metricsCache = {};
        metricsSize = 0;
    }

    return metrics;
}

export function getMeasuredTextCache(s: string, font: string): TextMetrics | undefined {
    const key = makeCacheKey(s, undefined, "middle", font);
    return metricsCache[key];
}

/** @category Drawing */
export function getMiddleCenterBias(ctx: CanvasRenderingContext2D, font: string | FullTheme): number {
    if (typeof font !== "string") {
        font = font.baseFontFull;
    }
    return getMiddleCenterBiasInner(ctx, font);
}

function loadMetric(ctx: CanvasRenderingContext2D, baseline: "alphabetic" | "middle") {
    const sample = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

    ctx.save();
    ctx.textBaseline = baseline;
    const result = ctx.measureText(sample);

    ctx.restore();

    return result;
}

const biasCache: { key: string; val: number }[] = [];

function getMiddleCenterBiasInner(ctx: CanvasRenderingContext2D, font: string): number {
    for (const x of biasCache) {
        if (x.key === font) return x.val;
    }

    const alphabeticMetrics = loadMetric(ctx, "alphabetic");
    const middleMetrics = loadMetric(ctx, "middle");

    const bias =
        -(middleMetrics.actualBoundingBoxDescent - alphabeticMetrics.actualBoundingBoxDescent) +
        alphabeticMetrics.actualBoundingBoxAscent / 2;

    biasCache.push({
        key: font,
        val: bias,
    });

    return bias;
}

export function drawLastUpdateUnderlay(
    args: BaseDrawArgs,
    lastUpdate: number | undefined,
    frameTime: number,
    lastPrep: PrepResult | undefined,
    isLastCol: boolean,
    isLastRow: boolean
) {
    const { ctx, rect, theme } = args;
    let progress = Number.MAX_SAFE_INTEGER;
    const animTime = 500;
    if (lastUpdate !== undefined) {
        progress = frameTime - lastUpdate;

        if (progress < animTime) {
            const fade = 1 - progress / animTime;
            ctx.globalAlpha = fade;
            ctx.fillStyle = theme.bgSearchResult;
            ctx.fillRect(rect.x + 1, rect.y + 1, rect.width - (isLastCol ? 2 : 1), rect.height - (isLastRow ? 2 : 1));
            ctx.globalAlpha = 1;
            if (lastPrep !== undefined) {
                lastPrep.fillStyle = theme.bgSearchResult;
            }
        }
    }

    return progress < animTime;
}

export function prepTextCell(
    args: BaseDrawArgs,
    lastPrep: PrepResult | undefined,
    overrideColor?: string
): Partial<PrepResult> {
    const { ctx, theme, highlighted } = args;
    const result: Partial<PrepResult> = lastPrep ?? {};

    const newFill = overrideColor ?? (highlighted === true ? theme.textDarkAccent : theme.textDark);
    if (newFill !== result.fillStyle) {
        ctx.fillStyle = newFill;
        result.fillStyle = newFill;
    }
    return result;
}

/** @category Drawing */
export function drawTextCellExternal(
    args: BaseDrawArgs,
    data: string,
    contentAlign?: BaseGridCell["contentAlign"],
    allowWrapping?: boolean,
    hyperWrapping?: boolean
) {
    const { rect, ctx, theme } = args;

    ctx.fillStyle = theme.textDark;
    drawTextCell(
        {
            ctx: ctx,
            rect,
            theme: theme,
        },
        data,
        contentAlign,
        allowWrapping,
        hyperWrapping
    );
}

function drawSingleTextLine(
    ctx: CanvasRenderingContext2D,
    data: string,
    x: number,
    y: number,
    w: number,
    h: number,
    bias: number,
    theme: FullTheme,
    contentAlign?: BaseGridCell["contentAlign"]
) {
    if (contentAlign === "right") {
        ctx.fillText(data, x + w - (theme.cellHorizontalPadding + 0.5), y + h / 2 + bias);
    } else if (contentAlign === "center") {
        ctx.fillText(data, x + w / 2, y + h / 2 + bias);
    } else {
        ctx.fillText(data, x + theme.cellHorizontalPadding + 0.5, y + h / 2 + bias);
    }
}

export function getEmHeight(ctx: CanvasRenderingContext2D, fontStyle: string): number {
    const textMetrics = measureTextCached("ABCi09jgqpy", ctx, fontStyle); // do not question the magic string
    return textMetrics.actualBoundingBoxAscent + textMetrics.actualBoundingBoxDescent;
}

export function extractFontSizeNumber(baseFontStyle: string): number | null {
    const match = baseFontStyle.match(/(\d+(?:\.\d+)?)px/);
    return match ? Number(match[1]) : null;
}

export function truncateTextToFit(ctx: CanvasRenderingContext2D, text: string, maxWidth: number) {
    let truncatedText = "";
    for (let i = 0; i < text.length; i++) {
        const width = measureTextCached(truncatedText + text[i], ctx).width;
        if (width <= maxWidth) {
            truncatedText += text[i];
        } else {
            break;
        }
    }
    return truncatedText;
}

function truncateString(data: string, w: number): string {
    if (data.includes("\n")) {
        // new lines are rare and split is relatively expensive compared to the search
        // it pays off to not do the split contantly. More accurately... it pays off not to run the regex.
        // what even is the point of this? So what if there is a /r at the end of a line? It wont be drawn anyway.
        data = data.split(/\r?\n/, 1)[0];
    }
    const max = w / 4; // no need to round, slice will just truncate this
    if (data.length > max) {
        data = data.slice(0, max);
    }
    return data;
}

function drawMultiLineText(
    ctx: CanvasRenderingContext2D,
    data: string,
    x: number,
    y: number,
    w: number,
    h: number,
    bias: number,
    theme: FullTheme,
    contentAlign?: BaseGridCell["contentAlign"],
    hyperWrapping?: boolean,
    splitNum?: number
) {
    let truncated = false;
    const fontStyle = theme.baseFontFull;
    const fontSize = extractFontSizeNumber(fontStyle);
    // 在需求截断的情况下，若w - theme.cellHorizontalPadding * 2小于字体宽度大小，截断将会很耗时，卡死页面
    // 原因：
    // 13px 微软雅黑字体宽度远大于 12px（尤其是中文字符一个可能宽到 13~15px，英文字符也不会太窄）
    // 于是 split() 可能始终测不出能放得下的字符，就会陷入无限尝试测量每个字符是否能“放下”的循环
    // 最终造成 CPU 占用激增，浏览器冻结
    const canTruncateWidth =
        fontSize !== null && w - theme.cellHorizontalPadding * 2 < fontSize + 2
            ? fontSize + 2
            : w - theme.cellHorizontalPadding * 2;
    const split = splitText(ctx, data, fontStyle, canTruncateWidth, hyperWrapping ?? false);

    const emHeight = getEmHeight(ctx, fontStyle);
    const lineHeight = theme.lineHeight * emHeight;

    let lineNum = 0;
    let newSplit = split;
    const canTruncate = splitNum !== undefined && typeof splitNum === "number" && splitNum > 1;

    if (canTruncate && split.length > splitNum) {
        newSplit = [...split.slice(0, splitNum - 1), split.slice(splitNum - 1).join("")];
    }

    const actualHeight = emHeight + lineHeight * (newSplit.length - 1);
    const mustClip = actualHeight + theme.cellVerticalPadding > h;

    if (mustClip) {
        // well now we have to clip because we might render outside the cell vertically
        ctx.save();
        ctx.rect(x, y, w, h);
        ctx.clip();
    }

    const optimalY = y + h / 2 - actualHeight / 2;
    let drawY = Math.max(y + theme.cellVerticalPadding, optimalY);

    for (let line of newSplit) {
        lineNum++;

        if (canTruncate && lineNum > splitNum - 1) {
            const textWidth = measureTextCached(line, ctx).width;
            const padding = theme.cellHorizontalPadding * 2;
            if (textWidth > w - padding) {
                const ellipsisWidth = measureTextCached("...", ctx).width;
                const truncatedText = truncateTextToFit(ctx, line, w - padding - ellipsisWidth);
                line = truncatedText + "...";
                truncated = true;
            }
        }

        drawSingleTextLine(ctx, line, x, drawY, w, emHeight, bias, theme, contentAlign);
        drawY += lineHeight;

        if (drawY > y + h && (canTruncate ? lineNum > splitNum - 1 : true)) break;
    }
    if (mustClip) {
        ctx.restore();
    }

    return truncated;
}

/** @category Drawing */
export function drawTextCell(
    args: Pick<BaseDrawArgs, "rect" | "ctx" | "theme">,
    data: string,
    contentAlign?: BaseGridCell["contentAlign"],
    allowWrapping?: boolean,
    hyperWrapping?: boolean,
    striked?: boolean,
    splitNum?: number
): boolean {
    let truncated = false;
    if (!data) {
        return truncated;
    }

    const { ctx, rect, theme } = args;

    const { x, y, width: w, height: h } = rect;

    allowWrapping = allowWrapping ?? false;

    if (!allowWrapping) {
        data = truncateString(data, w);
    }

    const bias = getMiddleCenterBias(ctx, theme);

    const isRtl = direction(data) === "rtl";

    if (contentAlign === undefined && isRtl) {
        contentAlign = "right";
    }

    if (isRtl) {
        ctx.direction = "rtl";
    }

    if (data.length > 0) {
        let changed = false;
        if (contentAlign === "right") {
            // Use right alignment as default for RTL text
            ctx.textAlign = "right";
            changed = true;
        } else if (contentAlign !== undefined && contentAlign !== "left") {
            // Since default is start (=left), only apply if alignment is center or right
            ctx.textAlign = contentAlign;
            changed = true;
        }

        if (!allowWrapping) {
            const textWidth = measureTextCached(data, ctx).width;
            let truncatedText = data;
            let ellipsisWidth = 0;
            const padding = theme.cellHorizontalPadding * 2;
            if (textWidth > rect.width - padding) {
                ellipsisWidth = measureTextCached("...", ctx).width;
                truncatedText = truncateTextToFit(ctx, data, rect.width - padding - ellipsisWidth);
                data = truncatedText + "...";
                truncated = true;
            }
            drawSingleTextLine(ctx, data, x, y, w, h, bias, theme, contentAlign);
            if (striked === true) {
                // 绘制文字删除线
                const truncatedTextWidth = truncated ? measureTextCached(truncatedText, ctx).width : textWidth;

                let startX = x;
                const startY = y + h / 2 + bias;

                if (contentAlign === "right") {
                    startX =
                        x +
                        (truncated
                            ? w - (theme.cellHorizontalPadding + 0.5) - ellipsisWidth
                            : w - (theme.cellHorizontalPadding + 0.5));
                } else if (contentAlign === "center") {
                    startX =
                        x + (truncated ? (w - truncatedTextWidth - ellipsisWidth) / 2 : (w - truncatedTextWidth) / 2);
                } else {
                    startX = x + theme.cellHorizontalPadding + 0.5;
                }

                ctx.moveTo(startX, startY);
                ctx.lineTo(
                    contentAlign === "right" ? startX - truncatedTextWidth : startX + truncatedTextWidth,
                    startY
                );
                ctx.strokeStyle = theme.textDark;
                ctx.stroke();
            }
        } else {
            truncated = drawMultiLineText(ctx, data, x, y, w, h, bias, theme, contentAlign, hyperWrapping, splitNum);
        }

        if (changed) {
            // Reset alignment to default
            ctx.textAlign = "start";
        }

        if (isRtl) {
            ctx.direction = "inherit";
        }
    }
    return truncated;
}

interface CornerRadius {
    tl: number;
    tr: number;
    bl: number;
    br: number;
}

export function roundedRect(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    width: number,
    height: number,
    radius: number | CornerRadius
) {
    if (typeof radius === "number") {
        radius = { tl: radius, tr: radius, br: radius, bl: radius };
    }

    // restrict radius to a reasonable max
    radius = {
        tl: Math.max(0, Math.min(radius.tl, height / 2, width / 2)),
        tr: Math.max(0, Math.min(radius.tr, height / 2, width / 2)),
        bl: Math.max(0, Math.min(radius.bl, height / 2, width / 2)),
        br: Math.max(0, Math.min(radius.br, height / 2, width / 2)),
    };

    ctx.moveTo(x + radius.tl, y);
    ctx.arcTo(x + width, y, x + width, y + radius.tr, radius.tr);
    ctx.arcTo(x + width, y + height, x + width - radius.br, y + height, radius.br);
    ctx.arcTo(x, y + height, x, y + height - radius.bl, radius.bl);
    ctx.arcTo(x, y, x + radius.tl, y, radius.tl);
}

interface Point {
    x: number;
    y: number;
    radius?: number;
}

interface Vector {
    nx: number;
    ny: number;
    len: number;
    x: number;
    y: number;
    ang: number;
}

export function drawMenuDots(ctx: CanvasRenderingContext2D, dotsX: number, dotsY: number) {
    const radius = 1.25;
    ctx.arc(dotsX, dotsY - radius * 3.5, radius, 0, 2 * Math.PI, false);
    ctx.arc(dotsX, dotsY, radius, 0, 2 * Math.PI, false);
    ctx.arc(dotsX, dotsY + radius * 3.5, radius, 0, 2 * Math.PI, false);
}

export function roundedPoly(ctx: CanvasRenderingContext2D, points: Point[], radiusAll: number) {
    // convert 2 points into vector form, polar form, and normalised
    const asVec = function (p: Point, pp: Point): Vector {
        const vx = pp.x - p.x;
        const vy = pp.y - p.y;
        const vlen = Math.sqrt(vx * vx + vy * vy);
        const vnx = vx / vlen;
        const vny = vy / vlen;
        return {
            x: vx,
            y: pp.y - p.y,
            len: vlen,
            nx: vnx,
            ny: vny,
            ang: Math.atan2(vny, vnx),
        };
    };
    let radius: number;
    // const v1: Vector = {} as any;
    // const v2: Vector = {} as any;
    const len = points.length;
    let p1 = points[len - 1];
    // for each point
    for (let i = 0; i < len; i++) {
        let p2 = points[i % len];
        const p3 = points[(i + 1) % len];
        //-----------------------------------------
        // Part 1
        const v1 = asVec(p2, p1);
        const v2 = asVec(p2, p3);
        const sinA = v1.nx * v2.ny - v1.ny * v2.nx;
        const sinA90 = v1.nx * v2.nx - v1.ny * -v2.ny;
        let angle = Math.asin(sinA < -1 ? -1 : sinA > 1 ? 1 : sinA);
        //-----------------------------------------
        let radDirection = 1;
        let drawDirection = false;
        if (sinA90 < 0) {
            if (angle < 0) {
                angle = Math.PI + angle;
            } else {
                angle = Math.PI - angle;
                radDirection = -1;
                drawDirection = true;
            }
        } else {
            if (angle > 0) {
                radDirection = -1;
                drawDirection = true;
            }
        }
        radius = p2.radius !== undefined ? p2.radius : radiusAll;
        //-----------------------------------------
        // Part 2
        const halfAngle = angle / 2;
        //-----------------------------------------

        //-----------------------------------------
        // Part 3
        let lenOut = Math.abs((Math.cos(halfAngle) * radius) / Math.sin(halfAngle));
        //-----------------------------------------

        //-----------------------------------------
        // Special part A
        let cRadius: number;
        if (lenOut > Math.min(v1.len / 2, v2.len / 2)) {
            lenOut = Math.min(v1.len / 2, v2.len / 2);
            cRadius = Math.abs((lenOut * Math.sin(halfAngle)) / Math.cos(halfAngle));
        } else {
            cRadius = radius;
        }
        //-----------------------------------------
        // Part 4
        let x = p2.x + v2.nx * lenOut;
        let y = p2.y + v2.ny * lenOut;
        //-----------------------------------------
        // Part 5
        x += -v2.ny * cRadius * radDirection;
        y += v2.nx * cRadius * radDirection;
        //-----------------------------------------
        // Part 6
        ctx.arc(
            x,
            y,
            cRadius,
            v1.ang + (Math.PI / 2) * radDirection,
            v2.ang - (Math.PI / 2) * radDirection,
            drawDirection
        );
        //-----------------------------------------
        p1 = p2;
        p2 = p3;
    }
    ctx.closePath();
}

export function computeBounds(
    col: number,
    row: number,
    width: number,
    height: number,
    groupHeaderHeight: number,
    totalHeaderHeight: number,
    filterHeight: number,
    cellXOffset: number,
    cellYOffset: number,
    translateX: number,
    translateY: number,
    rows: number,
    freezeColumns: number,
    freezeTrailingRows: number,
    mappedColumns: readonly MappedGridColumn[],
    rowHeight: number | ((index: number) => number)
): Rectangle {
    const result: Rectangle = {
        x: 0,
        y: totalHeaderHeight + translateY,
        width: 0,
        height: 0,
    };

    if (col >= mappedColumns.length || row >= rows || row < -3 || col < 0) {
        return result;
    }

    const headerHeight = totalHeaderHeight - groupHeaderHeight - filterHeight;

    if (mappedColumns[col].stickyRight === true) {
        result.x = width;
        for (let i = col; i < mappedColumns.length; i++) result.x -= mappedColumns[i].width;
    } else if (col >= freezeColumns) {
        const dir = cellXOffset > col ? -1 : 1;
        const freezeWidth = getStickyWidth(mappedColumns);
        result.x += freezeWidth + translateX;
        for (let i = cellXOffset; i !== col; i += dir) {
            result.x += mappedColumns[dir === 1 ? i : i - 1].width * dir;
        }
    } else {
        for (let i = 0; i < col; i++) {
            result.x += mappedColumns[i].width;
        }
    }
    result.width = mappedColumns[col].width + 1;

    switch (row) {
        case -1: {
            result.y = mappedColumns[col]?.group !== undefined ? groupHeaderHeight : 0;
            // 无分组的列跨越所有表头层级，点击与悬浮边界必须和绘制高度一致
            result.height = mappedColumns[col]?.group !== undefined ? headerHeight : headerHeight + groupHeaderHeight;

            break;
        }
        case -3: {
            result.y = totalHeaderHeight - filterHeight;
            result.height = filterHeight;

            break;
        }
        case -2: {
            result.y = 0;
            result.height = groupHeaderHeight;

            let start = col;
            const group = mappedColumns[col].group;
            const sticky = mappedColumns[col].sticky;
            while (
                start > 0 &&
                isGroupEqual(mappedColumns[start - 1].group, group) &&
                sameColumnRegion(mappedColumns[start - 1], mappedColumns[col])
            ) {
                const c = mappedColumns[start - 1];
                result.x -= c.width;
                result.width += c.width;
                start--;
            }

            let end = col;
            while (
                end + 1 < mappedColumns.length &&
                isGroupEqual(mappedColumns[end + 1].group, group) &&
                sameColumnRegion(mappedColumns[end + 1], mappedColumns[col])
            ) {
                const c = mappedColumns[end + 1];
                result.width += c.width;
                end++;
            }

            // 修正宽度
            if (result.width + result.x >= width) {
                result.width = width - result.x;
            }

            if (!sticky && mappedColumns[col].stickyRight !== true) {
                const freezeWidth = getStickyWidth(mappedColumns);
                const clip = result.x - freezeWidth;
                if (clip < 0) {
                    result.x -= clip;
                    result.width += clip;
                }

                const rightEdge = width - getTrailingStickyWidth(mappedColumns);
                if (getTrailingStickyWidth(mappedColumns) > 0 && result.x + result.width > rightEdge) {
                    result.width = Math.max(0, rightEdge - result.x);
                }
            }

            break;
        }
        default:
            if (row >= rows - freezeTrailingRows) {
                let dy = rows - row;
                result.y = height;
                while (dy > 0) {
                    const r = row + dy - 1;
                    result.height = typeof rowHeight === "number" ? rowHeight : rowHeight(r);
                    result.y -= result.height;
                    dy--;
                }
                result.height += 1;
            } else {
                const dir = cellYOffset > row ? -1 : 1;
                if (typeof rowHeight === "number") {
                    const delta = row - cellYOffset;
                    result.y += delta * rowHeight;
                } else {
                    for (let r = cellYOffset; r !== row; r += dir) {
                        result.y += rowHeight(r) * dir;
                    }
                }
                result.height = (typeof rowHeight === "number" ? rowHeight : rowHeight(row)) + 1;
            }
    }

    return result;
}
