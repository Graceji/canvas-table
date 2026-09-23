import React from "react";
import { DataEditorAll as DataEditor } from "../../data-editor-all.js";
import { GridCellKind, type GridColumn, type GridSelection, type Item, type Rectangle } from "../../index.js";
import { SimpleThemeWrapper } from "../../stories/story-utils.js";

export default { title: "Glide-Data-Grid/Right Frozen Columns" };

const initialColumns: GridColumn[] = [
    "编号",
    "名称",
    "市场",
    "类型",
    "价格",
    "数量",
    "状态",
    "交易员",
    "日期",
    "备注",
    "金额",
    "操作",
].map((title, i) => ({
    id: `column-${i}`,
    title,
    width: i === 1 ? 180 : 125,
    resizable: true,
    hasMenu: i > 0,
    group: i === 0 ? undefined : i < 6 ? "基本信息" : "交易信息",
}));

export const RightFrozenColumns = () => {
    const [columns, setColumns] = React.useState(initialColumns);
    const [rightCount, setRightCount] = React.useState(2);
    const [bottom, setBottom] = React.useState(true);
    const [merged, setMerged] = React.useState(false);
    const [selection, setSelection] = React.useState<GridSelection>();
    const [values, setValues] = React.useState<Record<string, string>>({});
    const [menu, setMenu] = React.useState<{ col: number; bounds: Rectangle }>();
    const [lastAction, setLastAction] = React.useState("点击列菜单可将任意业务列固定到右侧");

    const getCellContent = React.useCallback(
        ([col, row]: Item) => {
            // 合并范围内返回相同的演示内容，避免显示内容随命中列或滚动位置变化
            if (merged && row === 2 && col >= columns.length - 3) {
                return {
                    kind: GridCellKind.Text as const,
                    data: "横向合并示例",
                    displayData: "横向合并示例",
                    allowOverlay: false,
                    readonly: true,
                    contentAlign: "center" as const,
                    span: [columns.length - 3, columns.length - 1] as const,
                    themeOverride: { bgCell: "#e8f2ff", textDark: "#215da8" },
                };
            }
            const column = columns[col];
            const key = `${column.id}:${row}`;
            const text = values[key] ?? (row === 99 ? `${column.title}合计` : `${column.title} ${row + 1}`);
            return {
                kind: GridCellKind.Text as const,
                data: text,
                displayData: text,
                allowOverlay: true,
            };
        },
        [columns, values, merged]
    );

    const pinColumn = (col: number) => {
        const alreadyPinned = col >= columns.length - rightCount;
        const updated = [...columns];
        const [column] = updated.splice(col, 1);
        if (alreadyPinned) updated.splice(columns.length - rightCount, 0, column);
        else updated.push(column);
        setColumns(updated);
        setRightCount(count => count + (alreadyPinned ? -1 : 1));
        setSelection(undefined);
        setMenu(undefined);
        setLastAction(`${column.title}：${alreadyPinned ? "取消右固定" : "固定到右侧"}`);
    };

    return (
        <SimpleThemeWrapper>
            <div style={{ padding: 24, fontFamily: "sans-serif", color: "#243047" }}>
                <h2>右固定列</h2>
                <p>左右同时固定、底部合计、跨区选择、编辑、列调宽与列拖动。横向滚动查看固定效果。</p>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 24, alignItems: "center", marginBottom: 16 }}>
                    <label>
                        右固定列数{" "}
                        <input
                            aria-label="右固定列数"
                            type="number"
                            min={0}
                            max={8}
                            value={rightCount}
                            onChange={e => setRightCount(Math.max(0, Math.min(8, Number(e.target.value))))}
                            style={{ width: 60 }}
                        />
                    </label>
                    <label>
                        <input type="checkbox" checked={bottom} onChange={e => setBottom(e.target.checked)} />
                        底部固定行
                    </label>
                    <label>
                        <input type="checkbox" checked={merged} onChange={e => setMerged(e.target.checked)} />
                        演示第 3 行横向合并
                    </label>
                </div>
                {merged && (
                    <p style={{ padding: 12, background: "#e8f2ff", color: "#215da8", lineHeight: 1.6 }}>
                        第 3 行的「
                        {columns
                            .slice(-3)
                            .map(column => column.title)
                            .join("、")}
                        」设置了横向合并
                        <br />
                        合并遇到固定边界会拆开，同一区域内只显示一份内容，蓝色背景标出了演示范围
                        <br />
                        演示块只读，取消勾选会恢复原始数据，不影响第 2 行和第 4 行
                    </p>
                )}
                <div
                    style={{
                        width: "100%",
                        height: 500,
                        border: "1px solid #d8dee8",
                        borderRadius: 6,
                        overflow: "hidden",
                    }}
                >
                    <DataEditor
                        width="100%"
                        height="100%"
                        columns={columns}
                        rows={100}
                        getCellContent={getCellContent}
                        freezeColumns={1}
                        freezeTrailingColumns={rightCount}
                        freezeTrailingRows={bottom ? 1 : 0}
                        rowMarkers="both"
                        smoothScrollX={true}
                        smoothScrollY={true}
                        fixedShadowX={true}
                        horizontalBorder={true}
                        getCellsForSelection={true}
                        fillHandle={true}
                        onPaste={true}
                        gridSelection={selection}
                        onGridSelectionChange={setSelection}
                        getRowThemeOverride={row => (row === 99 ? { bgCell: "#eaf0fa" } : undefined)}
                        onCellEdited={([col, row], value) => {
                            if (value.kind !== GridCellKind.Text) return;
                            setValues(old => ({ ...old, [`${columns[col].id}:${row}`]: value.data }));
                            setLastAction(`已编辑：${columns[col].title}，第 ${row + 1} 行`);
                        }}
                        onColumnResize={(column, width) =>
                            setColumns(old => old.map(c => (c.id === column.id ? { ...c, width } : c)))
                        }
                        onColumnProposeMove={(from, to) => from > 0 && to > 0}
                        onColumnMoved={(from, to) => {
                            const rightStart = columns.length - rightCount;
                            if (from < rightStart && to >= rightStart) setRightCount(count => count + 1);
                            else if (from >= rightStart && to < rightStart) setRightCount(count => count - 1);
                            setColumns(old => {
                                const next = [...old];
                                const [col] = next.splice(from, 1);
                                next.splice(to, 0, col);
                                return next;
                            });
                            setSelection(undefined);
                            setLastAction(`列移动：${from + 1} → ${to + 1}`);
                        }}
                        onHeaderMenuClick={(col, bounds) => setMenu({ col, bounds })}
                        onCellClicked={() => setMenu(undefined)}
                    />
                </div>
                <p role="status">{lastAction}</p>
                {menu !== undefined && (
                    <div
                        style={{
                            position: "fixed",
                            left: Math.min(menu.bounds.x, window.innerWidth - 170),
                            top: menu.bounds.y + menu.bounds.height,
                            zIndex: 20,
                            padding: 8,
                            background: "white",
                            border: "1px solid #d8dee8",
                            boxShadow: "0 4px 16px #0002",
                        }}
                    >
                        <button onClick={() => pinColumn(menu.col)}>
                            {menu.col >= columns.length - rightCount ? "取消右固定" : "固定到右侧"}
                        </button>
                        <button onClick={() => setMenu(undefined)} style={{ marginLeft: 8 }}>
                            关闭
                        </button>
                    </div>
                )}
            </div>
        </SimpleThemeWrapper>
    );
};
