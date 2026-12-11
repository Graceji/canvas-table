import type { GetCellRendererCallback, PrepResult } from "../../../cells/cell-types.js";
import { intersectRect, pointInRect } from "../../../common/math.js";
import type { RenderStateProvider } from "../../../common/render-state-provider.js";
import { mergeAndRealizeTheme, type FullTheme } from "../../../common/styles.js";
import { direction } from "../../../common/utils.js";
import type { HoverValues } from "../animation-manager.js";
import type { CellSet } from "../cell-set.js";
import { withAlpha } from "../color-parser.js";
import type { SpriteManager, SpriteVariant } from "../data-grid-sprites.js";
import {
    type DrawHeaderCallback,
    type Rectangle,
    GridColumnMenuIcon,
    GridCellKind,
    type GridSelection,
    type DrawCellCallback,
    type InnerGridCell,
    type Item,
    type GridMouseCursor,
} from "../data-grid-types.js";
import type { ImageWindowLoader } from "../image-window-loader-interface.js";
import {
    drawMenuDots,
    getMeasuredTextCache,
    getMiddleCenterBias,
    measureTextCached,
    roundedPoly,
    type MappedGridColumn,
    truncateTextToFit,
} from "./data-grid-lib.js";
import { drawCell, loadingCell, type GroupDetails, type GroupDetailsCallback } from "./data-grid-render.cells.js";
import { walkColumns, walkGroups } from "./data-grid-render.walk.js";
import { drawCheckbox } from "./draw-checkbox.js";
import type { DragAndDropState, HoverInfo } from "./draw-grid-arg.js";

export function drawGridHeaders(
    ctx: CanvasRenderingContext2D,
    effectiveCols: readonly MappedGridColumn[],
    allColumns: readonly MappedGridColumn[],
    enableGroups: boolean,
    hovered: HoverInfo | undefined,
    width: number,
    translateX: number,
    headerHeight: number,
    groupHeaderHeight: number,
    filterHeight: number,
    dragAndDropState: DragAndDropState | undefined,
    isResizing: boolean,
    selection: GridSelection,
    outerTheme: FullTheme,
    spriteManager: SpriteManager,
    hoverValues: HoverValues,
    verticalBorder: (col: number) => boolean,
    getGroupDetails: GroupDetailsCallback,
    damage: CellSet | undefined,
    drawHeaderCallback: DrawHeaderCallback | undefined,
    touchMode: boolean,
    drawCellCallback: DrawCellCallback | undefined,
    imageLoader: ImageWindowLoader,
    hyperWrapping: boolean,
    enqueue: (item: Item) => void,
    renderStateProvider: RenderStateProvider,
    overrideCursor: (cursor: GridMouseCursor) => void,
    getFilterCellRenderer: GetCellRendererCallback,
    getFilterCellContent: ((cell: number) => InnerGridCell) | undefined,
    getRowMarkerFilterCellContent?: () => InnerGridCell,
    hasRowMarkers?: boolean
) {
    const totalHeaderHeight = headerHeight + groupHeaderHeight;
    if (totalHeaderHeight <= 0) return;

    ctx.fillStyle = outerTheme.bgHeader;
    ctx.fillRect(0, 0, width, totalHeaderHeight + filterHeight);

    const frameTime = performance.now();
    const hCol = hovered?.[0]?.[0];
    const hRow = hovered?.[0]?.[1];
    const hPosX = hovered?.[1]?.[0];
    const hPosY = hovered?.[1]?.[1];

    const font = outerTheme.headerFontFull;
    // Assinging the context font too much can be expensive, it can be worth it to minimze this
    ctx.font = font;

    walkColumns(effectiveCols, 0, translateX, 0, totalHeaderHeight, (c, x, _y, clipX) => {
        if (damage !== undefined && !(damage.has([c.sourceIndex, -1]) || damage.has([c.sourceIndex, -3]))) return;
        const diff = Math.max(0, clipX - x);
        const clippedWidth = Math.min(c.width - diff, (c.clipRight ?? Number.POSITIVE_INFINITY) - x - diff);
        if (c.clipRight !== undefined && clippedWidth <= 0) return;
        ctx.save();
        ctx.beginPath();

        if (c.group === undefined) {
            ctx.rect(x + diff, 0, clippedWidth, totalHeaderHeight + filterHeight);
        } else {
            ctx.rect(x + diff, groupHeaderHeight, clippedWidth, headerHeight + filterHeight);
        }
        ctx.clip();

        const groupTheme = getGroupDetails(c.group ?? "").overrideTheme;
        const theme =
            c.themeOverride === undefined && groupTheme === undefined
                ? outerTheme
                : mergeAndRealizeTheme(outerTheme, groupTheme, c.themeOverride);

        if (theme.bgHeader !== outerTheme.bgHeader) {
            ctx.fillStyle = theme.bgHeader;
            ctx.fill();
        }

        if (theme !== outerTheme) {
            ctx.font = theme.headerFontFull;
        }

        if (enableGroups && c.group !== undefined) {
            // 二级表头叠加线
            ctx.beginPath();
            ctx.moveTo(x, groupHeaderHeight + 0.5);
            ctx.lineTo(x + c.width, groupHeaderHeight + 0.5);
            ctx.strokeStyle = theme.headerHorizontalBorderColor;
            ctx.lineWidth = 1;
            ctx.stroke();
        }

        const selected = selection.columns.hasIndex(c.sourceIndex);
        const noHover = dragAndDropState !== undefined || isResizing || c.headerRowMarkerDisabled === true;
        const hoveredBoolean = !noHover && hRow === -1 && hCol === c.sourceIndex;
        const filterHoveredBoolean = !noHover && hRow === -3 && hCol === c.sourceIndex;
        const hover = noHover
            ? 0
            : (hoverValues.find(s => s.item[0] === c.sourceIndex && s.item[1] === -1)?.hoverAmount ?? 0);

        const hasSelectedCell = selection?.current !== undefined && selection.current.cell[0] === c.sourceIndex;

        const bgFillStyle = selected ? theme.bgHeaderAccent : hasSelectedCell ? theme.bgHeaderHasFocus : theme.bgHeader;

        const y = enableGroups && c.group !== undefined ? groupHeaderHeight : 0;
        const xOffset = c.sourceIndex === 0 ? 0 : 1;

        if (selected) {
            ctx.fillStyle = bgFillStyle;
            ctx.fillRect(
                x + xOffset,
                enableGroups && c.group !== undefined ? y + 1 : y,
                c.width - xOffset,
                enableGroups && c.group !== undefined ? headerHeight - 1 : totalHeaderHeight
            );
        } else if (hasSelectedCell || hover > 0) {
            ctx.beginPath();
            if (c.group === undefined) {
                ctx.rect(x + xOffset, 0, c.width - xOffset, totalHeaderHeight);
            } else {
                ctx.rect(x + xOffset, y + 1, c.width - xOffset, headerHeight - 1);
            }
            if (hasSelectedCell) {
                ctx.fillStyle = theme.bgHeaderHasFocus;
                ctx.fill();
            }
            if (hover > 0) {
                ctx.globalAlpha = hover;
                ctx.fillStyle = theme.bgHeaderHovered;
                ctx.fill();
                ctx.globalAlpha = 1;
            }
        }

        if (filterHeight > 0) {
            // 绘制filter cell
            // 先获取内容
            const f = `${theme.filterFontStyle} ${theme.fontFamily}`;
            if (font !== f) {
                ctx.font = f;
            }

            drawFilterCell(
                ctx,
                allColumns,
                x,
                _y,
                filterHeight,
                c,
                selected,
                theme,
                filterHoveredBoolean,
                filterHoveredBoolean ? hPosX : undefined,
                filterHoveredBoolean ? hPosY : undefined,
                drawCellCallback,
                spriteManager,
                imageLoader,
                hoverValues,
                hovered,
                hyperWrapping,
                enqueue,
                frameTime,
                renderStateProvider,
                overrideCursor,
                getFilterCellRenderer,
                getFilterCellContent,
                getRowMarkerFilterCellContent,
                hasRowMarkers
            );
        }

        const f = `${theme.headerFontStyle} ${theme.fontFamily}`;
        if (font !== f) {
            ctx.font = f;
        }

        drawHeader(
            ctx,
            x,
            y,
            c.width,
            enableGroups && c.group !== undefined ? headerHeight : totalHeaderHeight,
            c,
            selected,
            theme,
            hoveredBoolean,
            hoveredBoolean ? hPosX : undefined,
            hoveredBoolean ? hPosY : undefined,
            hasSelectedCell,
            // hovered,
            hover,
            spriteManager,
            drawHeaderCallback,
            touchMode,
            hoveredBoolean ? overrideCursor : undefined
        );

        ctx.restore();
    });

    if (enableGroups) {
        drawGroups(
            ctx,
            effectiveCols,
            width,
            translateX,
            groupHeaderHeight,
            hovered,
            outerTheme,
            spriteManager,
            hoverValues,
            verticalBorder,
            getGroupDetails,
            damage
        );
    }
}

export function drawGroups(
    ctx: CanvasRenderingContext2D,
    effectiveCols: readonly MappedGridColumn[],
    width: number,
    translateX: number,
    groupHeaderHeight: number,
    hovered: HoverInfo | undefined,
    theme: FullTheme,
    spriteManager: SpriteManager,
    _hoverValues: HoverValues,
    verticalBorder: (col: number) => boolean,
    getGroupDetails: GroupDetailsCallback,
    damage: CellSet | undefined
) {
    const [hCol, hRow] = hovered?.[0] ?? [];

    let finalX = 0;
    walkGroups(effectiveCols, width, translateX, groupHeaderHeight, (span, groupName, x, y, w, h) => {
        if (
            damage !== undefined &&
            !damage.hasItemInRectangle({
                x: span[0],
                y: -2,
                width: span[1] - span[0] + 1,
                height: 1,
            })
        )
            return;

        ctx.save();
        ctx.beginPath();
        if (groupName !== "") {
            ctx.rect(x, y, w, h);
        }
        ctx.clip();
        const group = getGroupDetails(groupName);
        const groupTheme =
            group?.overrideTheme === undefined ? theme : mergeAndRealizeTheme(theme, group.overrideTheme);
        const groupIconSize = group?.iconSize ?? 16;
        const isHovered = hRow === -2 && hCol !== undefined && hCol >= span[0] && hCol <= span[1];
        const fillColor = isHovered
            ? (groupTheme.bgGroupHeaderHovered ?? groupTheme.bgHeaderHovered)
            : (groupTheme.bgGroupHeader ?? groupTheme.bgHeader);

        if (fillColor !== theme.bgHeader) {
            ctx.fillStyle = fillColor;
            ctx.fill();
        }

        if (group !== undefined) {
            let drawX = x;
            if (group.icon !== undefined) {
                let variant: SpriteVariant = "normal";
                const box = getMarkerActionBoundsForGroup(
                    { x, y, width: w, height: h },
                    groupHeaderHeight,
                    groupIconSize,
                    group.iconAlign
                );
                const [mouseX, mouseY] = hovered?.[1] ?? [-1, -1];
                const iconHovered = isHovered && pointInRect(box, mouseX + x, mouseY);

                if (iconHovered) {
                    variant = "hovered";
                }

                spriteManager.drawSprite(
                    group.icon,
                    variant,
                    ctx,
                    group.iconAlign === "center" ? drawX + (w - groupIconSize) / 2 : drawX,
                    (groupHeaderHeight - groupIconSize) / 2,
                    groupIconSize,
                    groupTheme,
                    1,
                    groupIconSize,
                    groupTheme.groupHeaderIconColor,
                    undefined,
                    groupTheme.groupIconHover
                );
                drawX += 26;
            }

            let displayName = groupName;
            const padding = theme.cellHorizontalPadding;
            const groupActionsWidth = getGroupActonsWidth(group.actions);
            const drawTextWidth =
                w -
                (padding * 2 + (group.icon !== undefined ? 26 : 0)) -
                (group?.actions !== undefined ? groupActionsWidth : 0);

            // 索引列有group时，默认为功能性显示，不绘制group name
            if (group.type !== "icon") {
                let start = x + padding;
                const textWidth = measureTextCached(displayName, ctx).width;
                if (textWidth > drawTextWidth) {
                    const ellipsisWidth = measureTextCached("...", ctx).width;
                    const truncatedText = truncateTextToFit(ctx, displayName, drawTextWidth - ellipsisWidth);
                    displayName = truncatedText + "...";
                }
                if (group.actions !== undefined) {
                    const actionBoxes = getActionBoundsForGroup({ x, y, width: w, height: h }, group.actions);

                    start =
                        group.actions?.[0]?.iconAlign === "left"
                            ? actionBoxes[actionBoxes.length - 1].x +
                              actionBoxes[actionBoxes.length - 1].width +
                              (drawTextWidth - measureTextCached(displayName, ctx).width) / 2
                            : x +
                              (padding + (group.icon !== undefined ? (groupIconSize ?? 16) : 0)) +
                              (drawTextWidth - measureTextCached(displayName, ctx).width) / 2;

                    // ctx.beginPath();
                    // const fadeStartX = actionBoxes[0].x - 10;
                    // const fadeWidth = x + w - fadeStartX;
                    // ctx.rect(fadeStartX, 0, fadeWidth, groupHeaderHeight);
                    // const grad = ctx.createLinearGradient(fadeStartX, 0, fadeStartX + fadeWidth, 0);
                    // const trans = withAlpha(fillColor, 0);
                    // grad.addColorStop(0, trans);
                    // grad.addColorStop(10 / fadeWidth, fillColor);
                    // grad.addColorStop(1, fillColor);
                    // ctx.fillStyle = grad;

                    // ctx.fill();

                    ctx.globalAlpha = 0.87;

                    // eslint-disable-next-line prefer-const
                    const [mouseX, mouseY] = hovered?.[1] ?? [-1, -1];
                    for (let i = 0; i < group.actions.length; i++) {
                        const action = group.actions[i];

                        if (action.needHover === true && !isHovered) {
                            break;
                        }

                        const box = actionBoxes[i];
                        const actionHovered = isHovered && pointInRect(box, mouseX + x, mouseY);
                        if (actionHovered) {
                            ctx.globalAlpha = 1;
                            ctx.fillStyle = groupTheme.groupIconHover ?? groupTheme.bgHeaderHovered;
                            ctx.fillRect(
                                x,
                                y,
                                (action.padding !== undefined ? action.padding * 2 : 0) + (action.iconSize ?? 16),
                                groupHeaderHeight
                            );
                        }
                        spriteManager.drawSprite(
                            action.icon,
                            "normal", // actionHovered ? "hovered" : "normal",
                            ctx,
                            box.x + (action.padding ?? 0),
                            box.y + (box.height - (action.iconSize ?? 16)) / 2,
                            action.iconSize ?? 16,
                            groupTheme,
                            1,
                            action.iconSize ?? 16,
                            groupTheme.groupIconColor,
                            undefined,
                            groupTheme.groupIconHover
                        );
                    }

                    ctx.globalAlpha = 1;
                } else {
                    start =
                        x +
                        (padding + (group.icon !== undefined ? (groupIconSize ?? 16) : 0)) +
                        (drawTextWidth - measureTextCached(displayName, ctx).width) / 2;
                }

                ctx.fillStyle = groupTheme.textGroupHeader ?? groupTheme.textHeader;

                ctx.fillText(
                    displayName,
                    start,
                    groupHeaderHeight / 2 + getMiddleCenterBias(ctx, theme.headerFontFull)
                );
            }
        }

        if (x !== 0 && verticalBorder(span[0])) {
            ctx.beginPath();
            ctx.moveTo(x + 0.5, 0);
            ctx.lineTo(x + 0.5, groupHeaderHeight);
            ctx.strokeStyle = theme.headerBorderColor;
            ctx.lineWidth = 1;
            ctx.stroke();
        }

        ctx.restore();

        finalX = x + w;

        if (group !== undefined && group.name !== "") {
            ctx.beginPath();
            ctx.moveTo(x, groupHeaderHeight - 0.5);
            ctx.lineTo(finalX, groupHeaderHeight - 0.5);
            ctx.strokeStyle = theme.groupHorizontalBorderColor;
            ctx.lineWidth = 1;
            ctx.stroke();
        }
    });

    // ctx.beginPath();
    // ctx.moveTo(finalX + 0.5, 0);
    // ctx.lineTo(finalX + 0.5, groupHeaderHeight);

    // ctx.moveTo(0, groupHeaderHeight + 0.5);
    // ctx.lineTo(width, groupHeaderHeight + 0.5);
    // ctx.strokeStyle = theme.borderColor;
    // ctx.lineWidth = 1;
    // ctx.stroke();
}

const menuButtonSize = 30;
function getHeaderMenuBounds(x: number, y: number, width: number, height: number, isRtl: boolean): Rectangle {
    if (isRtl) return { x, y, width: menuButtonSize, height: Math.min(menuButtonSize, height) };
    return {
        x: x + width - menuButtonSize, // right align
        y: Math.max(y, y + height / 2 - menuButtonSize / 2), // center vertically
        width: menuButtonSize,
        height: Math.min(menuButtonSize, height),
    };
}

export function getFilterActionBounds(
    x: number,
    y: number,
    width: number,
    height: number,
    iconSize: number,
    padding: number,
    isRtl: boolean
): Rectangle {
    const buttonWidth = iconSize + padding * 2;
    if (isRtl) return { x, y, width: buttonWidth, height: Math.min(buttonWidth, height) };
    return {
        x: x + width - buttonWidth, // right align
        y: Math.max(y, y + height / 2 - buttonWidth / 2), // center vertically
        width: buttonWidth,
        height: Math.min(buttonWidth, height),
    };
}

function pointInFilterActionBounds(
    actionBounds: Rectangle,
    cellX: number,
    cellY: number,
    localX: number | undefined,
    localY: number | undefined
): boolean {
    if (localX === undefined || localY === undefined) return false;
    return pointInRect(actionBounds, cellX + localX, cellY + localY);
}

function getGroupActonsWidth(actions: GroupDetails["actions"]) {
    if (Array.isArray(actions)) {
        return actions.reduce((prev, next) => {
            prev += (next.iconSize ?? 16) + (next.padding ?? 0) * 2;
            return prev;
        }, 0);
    }

    return 0;
}

export function hasFilterDisplayData(cell: InnerGridCell | undefined): boolean {
    if (cell === undefined) return false;
    const filterCell = cell as InnerGridCell & {
        readonly displayData?: unknown;
        readonly data?: {
            readonly displayData?: unknown;
        };
    };
    const displayData = filterCell.displayData ?? filterCell.data?.displayData;
    if (Array.isArray(displayData)) return displayData.length > 0;
    if (typeof displayData === "string") return displayData.length > 0;
    return displayData !== undefined && displayData !== null;
}

function shouldReserveFilterClearSpace(cell: InnerGridCell): boolean {
    return cell.kind === GridCellKind.Text || cell.kind === GridCellKind.Number;
}

export function getActionBoundsForGroup(
    box: Rectangle,
    actions: NonNullable<GroupDetails["actions"]>
): readonly Rectangle[] {
    const result: Rectangle[] = [];
    let x = actions[0].iconAlign === "left" ? box.x : box.x + box.width - 26 * actions.length;
    const y = box.y + box.height / 2 - 13;
    const height = 26;
    const stepWidth = getGroupActonsWidth(actions);
    const width = stepWidth;
    for (let i = 0; i < actions.length; i++) {
        result.push({
            x,
            y,
            width,
            height,
        });
        x += stepWidth;
    }
    return result;
}

export function getMarkerActionBoundsForGroup(
    box: Rectangle,
    totalHeight: number,
    size: number = 20,
    align: "left" | "center" = "center"
) {
    return {
        x: align === "left" ? box.x : box.x + (box.width - size) / 2,
        y: (totalHeight - size) / 2,
        width: size,
        height: size,
    };
}

type Mutable<T> = {
    -readonly [P in keyof T]: T[P];
};

interface HeaderLayout {
    readonly textBounds: Rectangle | undefined;
    readonly iconBounds: Rectangle | undefined;
    readonly iconOverlayBounds: Rectangle | undefined;
    readonly indicatorIconBounds: Rectangle | undefined;
    readonly menuBounds: Rectangle | undefined;
}

export function flipHorizontal(
    toFlip: Mutable<Rectangle> | undefined,
    mirrorX: number,
    isRTL: boolean
): Mutable<Rectangle> | undefined {
    if (!isRTL || toFlip === undefined) return toFlip;
    toFlip.x = mirrorX - (toFlip.x - mirrorX) - toFlip.width;
    return toFlip;
}

export function computeHeaderLayout(
    ctx: CanvasRenderingContext2D | undefined,
    c: MappedGridColumn,
    x: number,
    y: number,
    width: number,
    height: number,
    theme: FullTheme,
    isRTL: boolean
): HeaderLayout {
    const xPad = theme.cellHorizontalPadding;
    const headerIconSize = theme.headerIconSize;
    const menuBounds = getHeaderMenuBounds(x, y, width, height, false);

    let drawX = x + xPad;
    const iconBounds =
        c.icon === undefined
            ? undefined
            : {
                  x: drawX,
                  y: y + (height - headerIconSize) / 2,
                  width: headerIconSize,
                  height: headerIconSize,
              };

    const iconOverlayBounds =
        iconBounds === undefined || c.overlayIcon === undefined
            ? undefined
            : {
                  x: iconBounds.x + 9,
                  y: iconBounds.y + 6,
                  width: 18,
                  height: 18,
              };

    if (iconBounds !== undefined) {
        drawX += Math.ceil(headerIconSize * 1.3);
    }

    const textBounds = {
        x: drawX,
        y: y,
        width: width - drawX,
        height: height,
    };

    let indicatorIconBounds: Rectangle | undefined = undefined;
    if (c.indicatorIcon !== undefined) {
        const textWidth =
            ctx === undefined
                ? (getMeasuredTextCache(c.title, theme.headerFontFull)?.width ?? 0)
                : measureTextCached(c.title, ctx, theme.headerFontFull).width;
        textBounds.width = textWidth;
        drawX += textWidth + xPad;
        indicatorIconBounds = {
            x: drawX,
            y: y + (height - headerIconSize) / 2,
            width: headerIconSize,
            height: headerIconSize,
        };
    }

    const mirrorPoint = x + width / 2;

    return {
        menuBounds: flipHorizontal(menuBounds, mirrorPoint, isRTL),
        iconBounds: flipHorizontal(iconBounds, mirrorPoint, isRTL),
        iconOverlayBounds: flipHorizontal(iconOverlayBounds, mirrorPoint, isRTL),
        textBounds: flipHorizontal(textBounds, mirrorPoint, isRTL),
        indicatorIconBounds: flipHorizontal(indicatorIconBounds, mirrorPoint, isRTL),
    };
}

function drawHeaderInner(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    width: number,
    height: number,
    c: MappedGridColumn,
    selected: boolean,
    theme: FullTheme,
    isHovered: boolean,
    posX: number | undefined,
    posY: number | undefined,
    hoverAmount: number,
    spriteManager: SpriteManager,
    touchMode: boolean,
    isRtl: boolean,
    headerLayout: HeaderLayout
) {
    if (c.rowMarker !== undefined && c.headerRowMarkerDisabled !== true) {
        const checked = c.rowMarkerChecked;
        if (checked !== true && c.headerRowMarkerAlwaysVisible !== true) {
            ctx.globalAlpha = hoverAmount;
        }
        const markerTheme =
            c.headerRowMarkerTheme !== undefined ? mergeAndRealizeTheme(theme, c.headerRowMarkerTheme) : theme;
        drawCheckbox(
            ctx,
            markerTheme,
            checked,
            x,
            y,
            width,
            height,
            false,
            isHovered ? posX : undefined,
            isHovered ? posY : undefined,
            markerTheme.checkboxMaxSize,
            "center",
            c.rowMarker
        );
        if (checked !== true && c.headerRowMarkerAlwaysVisible !== true) {
            ctx.globalAlpha = 1;
        }
        return;
    }

    const fillStyle = selected ? theme.textHeaderSelected : theme.textHeader;

    const shouldDrawMenu =
        c.hasMenu === true && (isHovered || (touchMode && selected)) && headerLayout.menuBounds !== undefined;

    if (c.icon !== undefined && headerLayout.iconBounds !== undefined) {
        let variant: SpriteVariant = selected ? "selected" : "normal";
        if (c.style === "highlight") {
            variant = selected ? "selected" : "special";
        }
        spriteManager.drawSprite(
            c.icon,
            variant,
            ctx,
            headerLayout.iconBounds.x,
            headerLayout.iconBounds.y,
            headerLayout.iconBounds.width,
            theme
        );

        if (c.overlayIcon !== undefined && headerLayout.iconOverlayBounds !== undefined) {
            spriteManager.drawSprite(
                c.overlayIcon,
                selected ? "selected" : "special",
                ctx,
                headerLayout.iconOverlayBounds.x,
                headerLayout.iconOverlayBounds.y,
                headerLayout.iconOverlayBounds.width,
                theme
            );
        }
    }

    if (shouldDrawMenu && width > 35) {
        const fadeWidth = 35;
        const fadeStart = isRtl ? fadeWidth : width - fadeWidth;
        const fadeEnd = isRtl ? fadeWidth * 0.7 : width - fadeWidth * 0.7;

        const fadeStartPercent = fadeStart / width;
        const fadeEndPercent = fadeEnd / width;

        const grad = ctx.createLinearGradient(x, 0, x + width, 0);
        const trans = withAlpha(fillStyle, 0);

        grad.addColorStop(isRtl ? 1 : 0, fillStyle);
        grad.addColorStop(fadeStartPercent, fillStyle);
        grad.addColorStop(fadeEndPercent, trans);
        grad.addColorStop(isRtl ? 0 : 1, trans);
        ctx.fillStyle = grad;
    } else {
        ctx.fillStyle = fillStyle;
    }

    if (isRtl) {
        ctx.textAlign = "right";
    }
    if (headerLayout.textBounds !== undefined) {
        ctx.fillText(
            c.title,
            isRtl ? headerLayout.textBounds.x + headerLayout.textBounds.width : headerLayout.textBounds.x,
            y + height / 2 + getMiddleCenterBias(ctx, theme.headerFontFull)
        );
    }
    if (isRtl) {
        ctx.textAlign = "left";
    }

    if (
        c.indicatorIcon !== undefined &&
        headerLayout.indicatorIconBounds !== undefined &&
        (!shouldDrawMenu ||
            !intersectRect(
                headerLayout.menuBounds.x,
                headerLayout.menuBounds.y,
                headerLayout.menuBounds.width,
                headerLayout.menuBounds.height,
                headerLayout.indicatorIconBounds.x,
                headerLayout.indicatorIconBounds.y,
                headerLayout.indicatorIconBounds.width,
                headerLayout.indicatorIconBounds.height
            ))
    ) {
        let variant: SpriteVariant = selected ? "selected" : "normal";
        if (c.style === "highlight") {
            variant = selected ? "selected" : "special";
        }
        spriteManager.drawSprite(
            c.indicatorIcon,
            variant,
            ctx,
            headerLayout.indicatorIconBounds.x,
            headerLayout.indicatorIconBounds.y,
            headerLayout.indicatorIconBounds.width,
            theme
        );
    }

    if (shouldDrawMenu && headerLayout.menuBounds !== undefined) {
        const menuBounds = headerLayout.menuBounds;

        const hovered = posX !== undefined && posY !== undefined && pointInRect(menuBounds, posX + x, posY + y);

        if (!hovered) {
            ctx.globalAlpha = 0.7;
        }

        if (c.menuIcon === undefined || c.menuIcon === GridColumnMenuIcon.Triangle) {
            // Draw the default triangle menu icon:
            ctx.beginPath();
            const triangleX = menuBounds.x + menuBounds.width / 2 - 5.5;
            const triangleY = menuBounds.y + menuBounds.height / 2 - 3;
            roundedPoly(
                ctx,
                [
                    {
                        x: triangleX,
                        y: triangleY,
                    },
                    {
                        x: triangleX + 11,
                        y: triangleY,
                    },
                    {
                        x: triangleX + 5.5,
                        y: triangleY + 6,
                    },
                ],
                1
            );
            ctx.fillStyle = fillStyle;
            ctx.fill();
        } else if (c.menuIcon === GridColumnMenuIcon.Dots) {
            // Draw the three dots menu icon:
            ctx.beginPath();
            const dotsX = menuBounds.x + menuBounds.width / 2;
            const dotsY = menuBounds.y + menuBounds.height / 2;
            drawMenuDots(ctx, dotsX, dotsY);
            ctx.fillStyle = fillStyle;
            ctx.fill();
        } else {
            // Assume that the user has specified a valid sprite image as header icon:
            const iconX = menuBounds.x + (menuBounds.width - theme.headerIconSize) / 2;
            const iconY = menuBounds.y + (menuBounds.height - theme.headerIconSize) / 2;
            spriteManager.drawSprite(c.menuIcon, "normal", ctx, iconX, iconY, theme.headerIconSize, theme);
        }

        if (!hovered) {
            ctx.globalAlpha = 1;
        }
    }
}

export function drawFilterCell(
    ctx: CanvasRenderingContext2D,
    allColumns: readonly MappedGridColumn[],
    x: number,
    y: number,
    filterHeight: number,
    c: MappedGridColumn,
    selected: boolean,
    theme: FullTheme,
    isHovered: boolean,
    posX: number | undefined,
    posY: number | undefined,
    drawCellCallback: DrawCellCallback | undefined,
    spriteManager: SpriteManager,
    imageLoader: ImageWindowLoader,
    hoverValues: HoverValues,
    hoverInfo: HoverInfo | undefined,
    hyperWrapping: boolean,
    enqueue: (item: Item) => void,
    frameTime: number,
    renderStateProvider: RenderStateProvider,
    overrideCursor: (cursor: GridMouseCursor) => void,
    getFilterCellRenderer: GetCellRendererCallback,
    getFilterCellContent?: (cell: number) => InnerGridCell,
    getRowMarkerFilterCellContent?: () => InnerGridCell,
    hasRowMarkers?: boolean
) {
    let prepResult: PrepResult | undefined = undefined;
    const filterCell =
        c.sourceIndex === 0 && hasRowMarkers === true
            ? (getRowMarkerFilterCellContent?.() ?? loadingCell)
            : (getFilterCellContent?.(c.sourceIndex) ?? loadingCell);

    ctx.fillStyle = filterCell.themeOverride?.filterHeaderBg ?? theme.filterHeaderBg ?? theme.bgHeader;
    ctx.fillRect(x, y, c.width, filterHeight);

    const fillStyle = selected ? theme.textHeaderSelected : theme.textHeader;
    ctx.fillStyle = fillStyle;
    const isLastColumn = c.sourceIndex === allColumns.length - 1;

    let hoverValue: HoverValues[number] | undefined;
    for (const hv of hoverValues) {
        if (hv.item[0] === c.sourceIndex && hv.item[1] === -3) {
            hoverValue = hv;
            break;
        }
    }

    const clearIconSize = theme.clearIconSize ?? 12;
    const filterBounds = getFilterActionBounds(
        x,
        y,
        c.width,
        filterHeight,
        clearIconSize,
        theme.cellHorizontalPadding,
        false
    );
    const shouldDrawMenu = isHovered && filterBounds !== undefined && hasFilterDisplayData(filterCell);

    if (shouldDrawMenu) {
        const isClearHovered = pointInFilterActionBounds(filterBounds, x, y, posX, posY);

        if (isClearHovered) {
            overrideCursor("pointer");
        }
    }

    const clearIconContentReserve = clearIconSize + theme.cellHorizontalPadding;
    const drawCellWidth =
        shouldDrawMenu && shouldReserveFilterClearSpace(filterCell)
            ? Math.max(0, c.width - clearIconContentReserve)
            : c.width;

    prepResult = drawCell(
        ctx,
        filterCell,
        c.sourceIndex,
        -3,
        isLastColumn,
        false,
        x,
        y,
        drawCellWidth,
        filterHeight,
        false, // accentCount > 0,
        theme,
        "", // fill ?? theme.bgCell,
        imageLoader,
        spriteManager,
        hoverValue?.hoverAmount ?? 0,
        hoverInfo,
        hyperWrapping,
        frameTime,
        drawCellCallback,
        prepResult,
        enqueue,
        renderStateProvider,
        getFilterCellRenderer,
        overrideCursor
    );

    if (shouldDrawMenu) {
        const isClearHovered = pointInFilterActionBounds(filterBounds, x, y, posX, posY);

        const startX = filterBounds.x + (filterBounds.width - clearIconSize) / 2;
        const startY = y + (filterHeight - clearIconSize) / 2;
        const clearIconColor = isClearHovered
            ? (theme.clearIconHoverColor ?? "rgba(0, 0, 0, 0.65)")
            : (theme.clearIconColor ?? "rgba(0, 0, 0, 0.65)");
        spriteManager.drawSprite(
            "clearIcon",
            "normal",
            ctx,
            startX,
            startY,
            clearIconSize,
            theme,
            1,
            undefined,
            undefined,
            clearIconColor
        );
    }
}

export function drawHeader(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    width: number,
    height: number,
    c: MappedGridColumn,
    selected: boolean,
    theme: FullTheme,
    isHovered: boolean,
    posX: number | undefined,
    posY: number | undefined,
    hasSelectedCell: boolean,
    // hoverInfo: HoverInfo | undefined,
    hoverAmount: number,
    spriteManager: SpriteManager,
    drawHeaderCallback: DrawHeaderCallback | undefined,
    touchMode: boolean,
    overrideCursor?: (cursor: GridMouseCursor) => void
) {
    const isRtl = direction(c.title) === "rtl";
    const headerLayout = computeHeaderLayout(ctx, c, x, y, width, height, theme, isRtl);

    // let hoverX: number | undefined;
    // let hoverY: number | undefined;
    // if (hoverInfo !== undefined && hoverInfo[0][0] === c.sourceIndex && hoverInfo[0][1] === -1) {
    //     hoverX = hoverInfo[1][0];
    //     hoverY = hoverInfo[1][1];
    // }

    if (drawHeaderCallback !== undefined) {
        drawHeaderCallback(
            {
                ctx,
                theme,
                rect: { x, y, width, height },
                column: c,
                columnIndex: c.sourceIndex,
                isSelected: selected,
                hoverAmount,
                isHovered,
                hasSelectedCell,
                spriteManager,
                menuBounds: headerLayout?.menuBounds ?? { x: 0, y: 0, height: 0, width: 0 },
                hoverX: posX,
                hoverY: posY,
                overrideCursor: overrideCursor ?? (() => undefined),
            },
            () =>
                drawHeaderInner(
                    ctx,
                    x,
                    y,
                    width,
                    height,
                    c,
                    selected,
                    theme,
                    isHovered,
                    posX,
                    posY,
                    hoverAmount,
                    spriteManager,
                    touchMode,
                    isRtl,
                    headerLayout
                )
        );
    } else {
        drawHeaderInner(
            ctx,
            x,
            y,
            width,
            height,
            c,
            selected,
            theme,
            isHovered,
            posX,
            posY,
            hoverAmount,
            spriteManager,
            touchMode,
            isRtl,
            headerLayout
        );
    }
}
