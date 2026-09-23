# 右固定列

`DataEditor` 新增 `freezeTrailingColumns`，固定 `columns` 末尾的指定数量列，默认 `0`。

```tsx
<DataEditor
    columns={columns}
    rows={rows.length}
    getCellContent={getCellContent}
    freezeColumns={1}
    freezeTrailingColumns={2}
    freezeTrailingRows={1}
/>
```

行号列不计入两侧业务列数量。右固定列始终贴着 Canvas 右边缘；横向滚动仅移动中间列，纵向滚动时各区域共用同一行位置。回调、选区、剪贴板、`getBounds` 和 `scrollTo` 都继续使用原有逻辑列索引。

## 行为

- 支持左右同时固定、底部固定行及右下角交叉区域。
- 支持点击、右键、键盘导航、编辑器定位、选区、复制粘贴、填充柄、列移动、列调宽和局部刷新。
- 右固定列从左边缘调宽，向左拖动增宽；表头菜单继续使用 `onHeaderMenuClick`。
- 同名分组跨固定边界时拆成独立表头。跨右固定边界的 `span` 按区域裁剪，不能把中间区和右固定区合成一个视觉单元格；分片内容来自各自区域的单元格回调。
- 请求右固定时，两侧数量重叠会优先保留左侧，右侧只取剩余后缀。此时数量取非负整数，并限制在实际列数内；未请求右固定时保留旧 `freezeColumns` 的处理方式。
- 请求右固定时，两侧固定宽度合计不能挤掉最后 50px 中间视口。空间不足先释放右侧靠中间的列，再释放左侧靠中间的列。行号和粘性 `rightElement` 的宽度也计入可用空间。容器放大后按原配置恢复；此处是布局退让，不修改外部列状态。只设置旧 `freezeColumns` 时保持原布局规则。
- 同时使用 `rightElement` 时，应设置 `rightElementProps.sticky: true`，面板会放在右固定区外侧。非粘性面板保留原 DOM 覆盖行为，滚动进入视口时可能遮住右固定列。
- `onVisibleRegionChanged` 的主区域表示中间视口，`extras.freezeRegions` 包含左固定、右固定和底部交叉区域。只使用主区域做数据加载的业务代码需要同时处理这些区域。内置异步数据源已适配。
- 右固定生效时额外提供 `extras.freezeTrailingRegion`。内置异步数据源据此启用分区加载；未启用右固定时保留原来的数据预取、刷新范围和回调行为。
- `useCollapsingGroups` 可接收 `freezeTrailingColumns`，固定列与原左固定列一样保持展开。

## 固定任意业务列

核心接口沿用本库按列数量固定的方式，不引入 AG Grid 的 `colDef.pinned` 或内部列状态管理。业务层将目标列移到 `columns` 末尾，再增加 `freezeTrailingColumns`；取消时将它移回中间区，再减少数量。`getCellContent` 应按列的稳定 `id` 读取数据，避免移动列后读错字段。

列顺序与固定数量由调用方控制。单独使用 `onColumnMoved` 时，库不会自动改写固定数量。示例演示了菜单固定／取消固定，以及拖入已有右固定区时增加数量、拖回中间区时减少数量。尚未提供 AG Grid 那种在没有固定区时，通过边缘悬停自动创建固定区的交互。

示例：[Right Frozen Columns](http://localhost:9009/?path=/story/glide-data-grid-right-frozen-columns--right-frozen-columns)。

示例中的“演示第 3 行横向合并”只用于展示合并单元格遇到固定边界时的布局。开启后，第 3 行末尾三列显示蓝色的只读演示块，固定边界将它拆成各区域内独立的单元格。例如右固定两列时，“备注”独立，“金额、操作”在右侧合并，不影响相邻行。取消勾选恢复原始数据。合并范围内的单元格应返回一致的内容，避免点击或滚动时显示不同字段。

## 验证

- `packages/core/test/right-frozen-columns.test.tsx` 覆盖固定坐标、虚拟化、空白区域、分组、合并、底部交叉、缓存、滚动像素复用以及实际鼠标／键盘交互。
- `packages/source/test/use-async-data-source.test.tsx` 验证异步加载右侧与右下角单元格，并避免请求中间不可见数据页。
- 浏览器验证包含横向与纵向滚动、右列编辑提交、左边缘调宽、菜单取消固定、跨区列拖动、合并单元格，以及窄容器释放固定列。
- 新增 50 项右固定测试和 1 项异步数据源测试通过；另有 37 项核心兼容性测试和 3 项异步数据源兼容性测试在改动前后均通过。
- 核心包、数据源包、单元格包构建通过。检查修改源码未发现 ESLint 错误；保留 1 条原有 hook 依赖警告。全量核心 TypeScript 检查在纳入已有的分组示例改动后，前后均为 71 条诊断，没有新增诊断。
- 2026-09-23 全量对照：核心包 500 通过、54 失败，数据源包 11 通过，单元格包 64 通过。核心包 54 项失败的名称和错误信息与旧版逐项一致，没有跳过测试或修改原有断言。此前的 43 项记录不足以代表本轮全量结果，以本次完整对照为准。
- 运行 `node scripts/verify-right-frozen-compatibility.mjs` 可自动建立旧版环境并复跑对照，验收方法和范围见 [兼容性验证记录](./right-frozen-columns-regression.md)。

这次实现不包含独立的拖拽浮层功能。
