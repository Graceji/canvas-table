import React from "react";
import { DataEditorAll as DataEditor } from "../../data-editor-all.js";
import { drawCheckbox, getMiddleCenterBias } from "../../index.js";
import {
    BeautifulWrapper,
    Description,
    MoreInfo,
    PropName,
    useMockDataGenerator,
    defaultProps,
} from "../../data-editor/stories/utils.js";
import type {
    DrawHeaderCallback,
    GridColumn,
    GridSelection,
    InnerGridColumn,
    MarkerFn,
} from "../../internal/data-grid/data-grid-types.js";
import { CompactSelection } from "../../internal/data-grid/data-grid-types.js";
import { SimpleThemeWrapper } from "../../stories/story-utils.js";
import type { GroupHeaderClickedEventArgs } from "../../internal/data-grid/event-args.js";

const rowCount = 1000;
const rowMarkerWidth = 64;
const rowMarkerSectionWidth = rowMarkerWidth / 2;
const rowMarkerFunctions: MarkerFn[] = [
    { type: "number", order: 1 },
    { type: "checkbox", order: 2 },
];

export default {
    title: "Glide-Data-Grid/DataEditor Demos",

    decorators: [
        (Story: React.ComponentType) => (
            <SimpleThemeWrapper>
                <BeautifulWrapper
                    title="Group collapse"
                    description={
                        <>
                            <Description>
                                Through clever usage of <PropName>onGroupHeaderClicked</PropName> you can implement
                                group collapsing. This is a very basic version however it is possible to go much
                                further.
                            </Description>
                            <MoreInfo>
                                Cells under a certain size will not attempt to render to save some frames.
                            </MoreInfo>
                        </>
                    }
                >
                    <Story />
                </BeautifulWrapper>
            </SimpleThemeWrapper>
        ),
    ],
};

function useCollapsableColumnGroups(cols: readonly GridColumn[]) {
    const [collapsed, setCollapsed] = React.useState<readonly string[]>([]);

    const onGroupHeaderClicked = React.useCallback(
        (colIndex: number, args: GroupHeaderClickedEventArgs) => {
            const group = cols[colIndex].group ?? "";
            setCollapsed(cv => (cv.includes(group) ? cv.filter(g => g !== group) : [...cv, group]));
            args.preventDefault();
        },
        [cols]
    );

    const [selectedColumns, setSelectedColumns] = React.useState<CompactSelection>(CompactSelection.empty());

    const setCols = React.useCallback((newVal: CompactSelection, trigger: string) => {
        if (trigger === "group") return;

        setSelectedColumns(newVal);
    }, []);

    const columns = React.useMemo(() => {
        return cols.map(c => {
            if (!collapsed.includes(c.group ?? ""))
                return {
                    ...c,
                    hasMenu: true,
                };
            return {
                ...c,
                width: 8,
                hasMenu: true,
            };
        });
    }, [collapsed, cols]);

    return {
        columns,
        onGroupHeaderClicked,
        selectedColumns,
        onSelectedColumnsChange: setCols,
    };
}

export const ColumnGroupCollapse: React.VFC = () => {
    const { cols, getCellContent } = useMockDataGenerator(100, true, true);

    const groupHeaderArgs = useCollapsableColumnGroups(cols);
    const [gridSelection, setGridSelection] = React.useState<GridSelection>({
        columns: CompactSelection.empty(),
        rows: CompactSelection.empty(),
    });

    const drawHeader = React.useCallback<DrawHeaderCallback>((args, drawContent) => {
        if (args.columnIndex !== -1) {
            drawContent();
            return;
        }

        const { column, ctx, hoverX, hoverY, rect, theme } = args;
        const markerColumn = column as InnerGridColumn;
        const checkboxX = rect.x + rowMarkerSectionWidth;
        const checkboxHoverX = hoverX === undefined ? undefined : hoverX - rowMarkerSectionWidth;

        ctx.save();
        ctx.fillStyle = theme.textHeader;
        ctx.font = theme.headerFontFull;
        ctx.textAlign = "center";
        ctx.fillText(
            "#",
            rect.x + rowMarkerSectionWidth / 2,
            rect.y + rect.height / 2 + getMiddleCenterBias(ctx, theme.headerFontFull)
        );

        drawCheckbox(
            ctx,
            theme,
            markerColumn.rowMarkerChecked,
            checkboxX,
            rect.y,
            rowMarkerSectionWidth,
            rect.height,
            false,
            checkboxHoverX,
            hoverY,
            theme.checkboxMaxSize,
            "center",
            markerColumn.rowMarker
        );
        ctx.restore();
    }, []);

    const onRowMarkerHeaderClicked = React.useCallback((event: { localEventX: number }) => {
        if (event.localEventX < rowMarkerSectionWidth) return;

        setGridSelection(current => ({
            ...current,
            rows:
                current.rows.length === rowCount
                    ? CompactSelection.empty()
                    : CompactSelection.fromSingleSelection([0, rowCount]),
        }));
    }, []);

    return (
        <DataEditor
            {...defaultProps}
            {...groupHeaderArgs}
            getCellContent={getCellContent}
            drawHeader={drawHeader}
            gridSelection={gridSelection}
            groupHeaderHeight={24}
            onGridSelectionChange={setGridSelection}
            onRowMarkerHeaderClicked={onRowMarkerHeaderClicked}
            rows={rowCount}
            rowMarkers={{
                kind: "both",
                width: rowMarkerWidth,
                headerAlwaysVisible: true,
                fns: rowMarkerFunctions,
            }}
            showFilter
            theme={{
                clearIconColor: "rgba(0, 0, 0, 0.65)",
                clearIconHoverColor: "rgba(0, 0, 0, 0.65)",
                clearIconSize: 14,
                filterHeaderBg: "orange",
            }}
        />
    );
};
