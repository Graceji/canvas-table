# Checkbox 样式配置

内置 BooleanCell、marker-cell、索引列表头和外部调用的 `drawCheckbox` 共用同一个 Canvas 绘制函数，样式通过 `theme` 配置，不通过 CSS 修改。

默认外框尺寸为 14px，外框圆角为 1px，半选内方块尺寸为 8.75px、圆角为 1px，与外部 `CanvasTable/cells/checkbox-cell.ts` 的默认规格一致。原有 `roundingRadius` 仍可控制外框圆角；新增的 `checkboxBorderRadius` 优先级更高，仅影响 checkbox。`checkboxStyle: "circle"` 仍绘制圆形外框。

## 全局配置

在外部将业务颜色 token 映射到 grid 的主题字段，内部无需依赖业务 token 名称：

```tsx
import type { Theme } from "aim-data-grid";

const checkboxTheme: Partial<Theme> = {
    checkboxMaxSize: 14,
    checkboxBorderRadius: 1,
    checkboxIndeterminateInnerSize: 8.75,
    checkboxIndeterminateInnerBorderRadius: 1,
    checkboxBg: token.colorFillBtnRegular,
    checkboxActiveBg: token.colorPromptNormal,
    checkboxInnerColor: "#fff",
};

<DataEditor
    {...props}
    theme={{ ...theme, ...checkboxTheme }}
/>
```

`checkboxBg` 控制未选中及半选时的底色；`checkboxActiveBg` 控制选中底色、未选中 hover 底色和半选内方块颜色；`checkboxInnerColor` 控制勾选符号颜色。BooleanCell 的选中高亮仍使用原有 `accentColor` 逻辑。

## 只配置索引列

```tsx
<DataEditor
    {...props}
    rowMarkers={{
        kind: "both",
        fns: [{ type: "checkbox" }, { type: "number" }],
        theme: checkboxTheme,
        headerTheme: checkboxTheme,
        headerAlwaysVisible: true,
    }}
/>
```

`rowMarkers.theme` 覆盖索引列主题，`rowMarkers.headerTheme` 可进一步覆盖索引列表头。表头绘制尺寸也会采用覆盖后的 `checkboxMaxSize`。单个 marker 功能的 `size`、BooleanCell 的 `maxSize` 和 `drawCheckbox` 的显式 `maxSize` 参数，优先于主题尺寸。

## 与外部自定义 checkbox 共用配置

外部 `checkbox-cell.ts` 的 `data.borderRadius`、`data.maxSize` 等仍由该 renderer 自己解析，内部主题不会自动读取这些业务字段。需要动态同步时，从同一份配置生成 `checkboxTheme` 和外部 cell 的 `data`：

| 外部 cell.data | 内部 theme |
| --- | --- |
| `maxSize` | `checkboxMaxSize` |
| `borderRadius` | `checkboxBorderRadius` |
| `indeterminateInnerSize` | `checkboxIndeterminateInnerSize` |
| `indeterminateInnerBorderRadius` | `checkboxIndeterminateInnerBorderRadius` |

外部 renderer 现在可以直接用 `drawCheckbox` 绘制 `BooleanIndeterminate`，通过主题传入半选内方块尺寸和圆角，不再需要单独实现半选绘制。若保留外部现有实现，注意其 `data.borderRadius` 会被映射为 `roundingRadius`；当两者都存在时，`checkboxBorderRadius` 优先。

本次未修改外部仓库。外部 `rowMarkerCol-cell.ts` 的筛选行 checkbox 还显式传入了 `maxSize = 18`；如需同步该处，应改为 `theme.checkboxMaxSize`，并同步其布局尺寸。

需要保留旧版默认外观时，可设置 `checkboxMaxSize: 18`、`checkboxBorderRadius: 2`、`checkboxIndeterminateInnerSize: 7`、`checkboxIndeterminateInnerBorderRadius: 0`。
