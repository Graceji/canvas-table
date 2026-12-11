import { assertNever } from "../../../common/support.js";
import { getSquareBB, getSquareWidth, getSquareXPosFromAlign, pointIsWithinBB } from "../../../common/utils.js";
import type { Theme } from "../../../index.js";
import { BooleanEmpty, BooleanIndeterminate, type BaseGridCell } from "../data-grid-types.js";
import { roundedRect } from "./data-grid-lib.js";

export function drawCheckbox(
    ctx: CanvasRenderingContext2D,
    theme: Theme,
    checked: boolean | BooleanEmpty | BooleanIndeterminate,
    x: number,
    y: number,
    width: number,
    height: number,
    highlighted: boolean,
    hoverX: number = -20,
    hoverY: number = -20,
    maxSize: number | undefined = undefined,
    alignment: BaseGridCell["contentAlign"] = "center",
    style: "circle" | "square" = "square",
    border: boolean = false,
    disabled: boolean = false
) {
    const centerY = Math.floor(y + height / 2);
    const rectBordRadius = style === "circle" ? 10_000 : (theme.checkboxBorderRadius ?? theme.roundingRadius ?? 1);
    let checkBoxWidth = getSquareWidth(maxSize ?? theme.checkboxMaxSize, height, theme.cellVerticalPadding);
    let checkBoxHalfWidth = checkBoxWidth / 2;
    const posX = getSquareXPosFromAlign(alignment, x, width, theme.cellHorizontalPadding, checkBoxWidth);
    const bb = getSquareBB(posX, centerY, checkBoxWidth);
    const hovered = pointIsWithinBB(x + hoverX, y + hoverY, bb);

    switch (checked) {
        case true: {
            ctx.beginPath();
            roundedRect(
                ctx,
                posX - checkBoxWidth / 2,
                centerY - checkBoxWidth / 2,
                checkBoxWidth,
                checkBoxWidth,
                rectBordRadius
            );

            if (style === "circle") {
                checkBoxHalfWidth *= 0.8;
                checkBoxWidth *= 0.8;
            }

            const activeBg = highlighted ? theme.accentColor : theme.checkboxActiveBg;
            const stateBg = disabled ? theme.colorPromptDisabled : hovered ? theme.colorPromptHover : undefined;
            ctx.fillStyle = stateBg ?? activeBg;
            ctx.fill();

            ctx.beginPath();
            ctx.moveTo(
                posX - checkBoxHalfWidth + checkBoxWidth / 4.23,
                centerY - checkBoxHalfWidth + checkBoxWidth / 1.97
            );
            ctx.lineTo(
                posX - checkBoxHalfWidth + checkBoxWidth / 2.42,
                centerY - checkBoxHalfWidth + checkBoxWidth / 1.44
            );
            ctx.lineTo(
                posX - checkBoxHalfWidth + checkBoxWidth / 1.29,
                centerY - checkBoxHalfWidth + checkBoxWidth / 3.25
            );

            const markColor = disabled || hovered ? theme.colorTextWhite : undefined;
            ctx.strokeStyle = markColor ?? theme.checkboxInnerColor;
            ctx.lineJoin = "miter";
            ctx.lineCap = "butt";
            ctx.lineWidth = 2;
            const previousAlpha = ctx.globalAlpha;
            if (disabled && theme.colorPromptDisabled !== undefined) {
                ctx.globalAlpha *= 0.75;
            }
            ctx.stroke();
            ctx.globalAlpha = previousAlpha;
            break;
        }

        case BooleanEmpty:
        case false: {
            ctx.beginPath();
            roundedRect(
                ctx,
                posX - checkBoxWidth / 2 + 0.5,
                centerY - checkBoxWidth / 2 + 0.5,
                checkBoxWidth - 1,
                checkBoxWidth - 1,
                rectBordRadius
            );

            const legacyBg = hovered ? theme.checkboxActiveBg : theme.checkboxBg;
            const background = disabled ? theme.colorFillStrongDisabled : theme.colorBgGray;
            ctx.fillStyle = background ?? legacyBg;
            ctx.fill();

            let borderColor = theme.colorBorderRegular;
            if (disabled) {
                borderColor = theme.colorBorderDividerWeak ?? borderColor;
            } else if (hovered) {
                borderColor = theme.colorPromptHover ?? borderColor;
            }
            if (border || borderColor !== undefined) {
                ctx.lineWidth = 1;
                ctx.strokeStyle = borderColor ?? (hovered ? theme.textDark : theme.textMedium);
                ctx.stroke();
            }
            break;
        }

        case BooleanIndeterminate: {
            const borderColor = disabled ? undefined : theme.colorBorderDividerWeak;
            const inset = borderColor === undefined ? 0 : 0.5;
            ctx.beginPath();
            roundedRect(
                ctx,
                posX - checkBoxWidth / 2 + inset,
                centerY - checkBoxWidth / 2 + inset,
                checkBoxWidth - 2 * inset,
                checkBoxWidth - 2 * inset,
                rectBordRadius
            );

            ctx.fillStyle = disabled ? theme.checkboxBg : theme.colorBgGray ?? theme.checkboxBg;
            ctx.fill();
            if (borderColor !== undefined) {
                ctx.lineWidth = 1;
                ctx.strokeStyle = borderColor;
                ctx.stroke();
            }

            const innerSize = theme.checkboxIndeterminateInnerSize;
            const innerSizeHalf = innerSize / 2;

            ctx.beginPath();
            roundedRect(
                ctx,
                posX - innerSizeHalf,
                centerY - innerSizeHalf,
                innerSize,
                innerSize,
                theme.checkboxIndeterminateInnerBorderRadius ?? 1
            );
            ctx.fillStyle = disabled ? theme.checkboxActiveBg : theme.colorPromptNormal ?? theme.checkboxActiveBg;
            ctx.fill();

            break;
        }

        default:
            assertNever(checked);
    }

    // 返回实际内容边界，供功能项统一定位提示框等附加内容
    return { x: bb.x1, y: bb.y1, width: bb.x2 - bb.x1, height: bb.y2 - bb.y1 };
}
