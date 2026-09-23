/** 计算互不重叠的左右固定区域，并为中间视口保留操作空间 */
export function resolveFrozenColumns(
    columns: readonly { readonly width: number }[],
    leading: number,
    trailing: number,
    availableWidth = Number.POSITIVE_INFINITY,
    minimumCenterWidth = 50
): { leading: number; trailing: number; leadingWidth: number; trailingWidth: number } {
    const count = (value: number) => (Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0);
    let left = Math.min(columns.length, count(leading));
    let right = Math.min(columns.length - left, count(trailing));
    let leadingWidth = 0;
    let trailingWidth = 0;
    for (let i = 0; i < left; i++) leadingWidth += columns[i].width;
    for (let i = columns.length - right; i < columns.length; i++) trailingWidth += columns[i].width;

    // 仅左固定时保留原有布局，启用右固定后优先释放右侧靠近中间区域的列
    // 再释放左侧靠近中间区域的列，确保两侧固定区域始终连续
    if (count(trailing) > 0) {
        const budget = Math.max(0, availableWidth - minimumCenterWidth);
        while (right > 0 && leadingWidth + trailingWidth > budget) {
            trailingWidth -= columns[columns.length - right].width;
            right--;
        }
        while (left > 0 && leadingWidth + trailingWidth > budget) {
            left--;
            leadingWidth -= columns[left].width;
        }
    }
    return { leading: left, trailing: right, leadingWidth, trailingWidth };
}

/** 确保绘制和批量选区在右固定边界处使用一致的合并单元格范围 */
export function clipColumnSpan<T extends { readonly span?: readonly [number, number] }>(
    cell: T,
    column: number,
    rightStart: number
): T {
    const span = cell.span;
    if (span === undefined || span[0] >= rightStart || span[1] < rightStart) return cell;
    return {
        ...cell,
        span: column >= rightStart ? [rightStart, span[1]] : [span[0], rightStart - 1],
    };
}
