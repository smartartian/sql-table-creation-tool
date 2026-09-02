import { useCallback, useEffect, useRef, useState, useMemo } from 'react';
import { useDesignerStore, collectTableIdsForFolder } from '@/store';
import Toolbar from '@/components/panels/Toolbar';
import LeftPanel from '@/components/panels/LeftPanel';
import RightPanel from '@/components/panels/RightPanel';
import SqlEditor from '@/components/panels/SqlEditor';
import ERCanvas from '@/components/canvas/ERCanvas';
import { generateDDL } from '@/sql-generator';
import { downloadTextFile } from '@/file-manager';
import { Download } from 'lucide-react';
import { useToast } from '@/components/ui/toast';

// 中间工具栏：数据库类型切换 + 导出SQL（画布和SQL编辑器都显示）
function CenterToolbar() {
  const model = useDesignerStore((s) => s.model);
  const ui = useDesignerStore((s) => s.ui);
  const setDatabaseType = useDesignerStore((s) => s.setDatabaseType);
  const { toast } = useToast();

  // 按左侧筛选范围过滤表和关系
  const filteredModel = useMemo(() => {
    if (!ui.filterFolderId) return model;
    const ids = collectTableIdsForFolder(model, ui.filterFolderId);
    const tables = model.tables.filter((t) => ids.has(t.id));
    const tableIds = new Set(tables.map((t) => t.id));
    const relations = model.relations.filter(
      (r) => tableIds.has(r.fromTableId) && tableIds.has(r.toTableId)
    );
    return { ...model, tables, relations };
  }, [model, ui.filterFolderId]);

  const sql = useMemo(() => generateDDL(filteredModel), [filteredModel]);

  const handleDownload = () => {
    if (filteredModel.tables.length === 0) {
      toast('暂无表数据，请先创建表', 'warning');
      return;
    }
    downloadTextFile(sql, `${model.databaseType}_schema.sql`, 'text/plain');
    toast('SQL 文件已导出', 'success');
  };

  return (
    <div className="flex items-center gap-1 px-3 py-2 bg-white border-b border-gov-border shrink-0">
      <button
        onClick={handleDownload}
        className="flex items-center gap-1 px-2 py-1 text-xs text-gov-textSecondary hover:bg-gov-bg rounded transition-colors"
      >
        <Download size={12} />
        导出 SQL
      </button>

      <div className="flex-1" />

      {/* 数据库类型选择 */}
      <select
        value={model.databaseType}
        onChange={(e) => setDatabaseType(e.target.value as 'mysql' | 'dm')}
        className="px-2 py-1 text-xs border border-gov-border rounded bg-white text-gov-text focus:outline-none focus:border-gov-blue cursor-pointer"
      >
        <option value="mysql">MySQL</option>
        <option value="dm">达梦 (DM)</option>
      </select>

      <span className="text-xs text-gov-textMuted">
        {filteredModel.tables.length} 张表
      </span>
    </div>
  );
}

export default function Home() {
  const ui = useDesignerStore((s) => s.ui);
  const leftRef = useRef<HTMLDivElement>(null);
  const rightRef = useRef<HTMLDivElement>(null);
  const [leftWidth, setLeftWidth] = useState(ui.leftPanelWidth);
  const [rightWidth, setRightWidth] = useState(ui.rightPanelWidth);
  const [isResizing, setIsResizing] = useState<'left' | 'right' | null>(null);

  const handleMouseMove = useCallback(
    (e: MouseEvent) => {
      if (!isResizing) return;
      if (isResizing === 'left') {
        setLeftWidth(Math.max(180, Math.min(400, e.clientX)));
      } else if (isResizing === 'right') {
        const w = window.innerWidth - e.clientX;
        setRightWidth(Math.max(260, Math.min(500, w)));
      }
    },
    [isResizing]
  );

  const handleMouseUp = useCallback(() => {
    setIsResizing(null);
  }, []);

  useEffect(() => {
    if (isResizing) {
      document.addEventListener('mousemove', handleMouseMove);
      document.addEventListener('mouseup', handleMouseUp);
      document.body.style.cursor = 'ew-resize';
      document.body.style.userSelect = 'none';
    } else {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    }
    return () => {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };
  }, [isResizing, handleMouseMove, handleMouseUp]);

  return (
    <div className="flex flex-col h-screen w-screen bg-gov-bg overflow-hidden">
      {/* 顶部工具栏 */}
      <Toolbar />

      {/* 主内容区域 */}
      <div className="flex-1 flex min-h-0 bg-white" style={{ padding: '4px', gap: '2px' }}>
        {/* 左侧面板 */}
        <div
          ref={leftRef}
          style={{ width: leftWidth }}
          className="shrink-0 h-full bg-white rounded-lg overflow-hidden border border-gov-border"
        >
          <LeftPanel />
        </div>

        {/* 左侧拖拽条 */}
        <div
          className="w-1 shrink-0 bg-gov-border hover:bg-gov-blue cursor-ew-resize transition-colors"
          onMouseDown={() => setIsResizing('left')}
        />

        {/* 中央区域 */}
        <div className="flex-1 flex flex-col min-w-0 bg-white rounded-lg overflow-hidden border border-gov-border">
          {/* 中间工具栏（画布和SQL编辑器都显示） */}
          <CenterToolbar />
          {/* 画布 / SQL 编辑器 */}
          <div className="flex-1 relative min-w-0">
            {ui.mainView === 'canvas' ? <ERCanvas /> : <SqlEditor />}
          </div>
        </div>

        {/* 右侧拖拽条 + 属性面板 */}
        {ui.showRightPanel && (
          <>
            <div
              className="w-1 shrink-0 bg-gov-border hover:bg-gov-blue cursor-ew-resize transition-colors"
              onMouseDown={() => setIsResizing('right')}
            />
            <div
              ref={rightRef}
              style={{ width: rightWidth }}
              className="shrink-0 h-full bg-white rounded-lg overflow-hidden border border-gov-border"
            >
              <RightPanel />
            </div>
          </>
        )}
      </div>
    </div>
  );
}
