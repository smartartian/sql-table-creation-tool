import { useMemo, useState } from 'react';
import { useDesignerStore, collectTableIdsForFolder } from '@/store';
import { generateDDL } from '@/sql-generator';
import { Copy, Check } from 'lucide-react';

// SQL 编辑器：只显示SQL内容（工具栏已移到Home.tsx的CenterToolbar）
export default function SqlEditor() {
  const model = useDesignerStore((s) => s.model);
  const ui = useDesignerStore((s) => s.ui);
  const [copied, setCopied] = useState(false);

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

  const handleCopy = () => {
    navigator.clipboard.writeText(sql);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="flex-1 relative group">
      <div className="flex-1 overflow-auto bg-gov-bg h-full">
        <pre className="p-4 text-sm font-mono text-gov-text whitespace-pre-wrap min-h-full">
          {sql}
        </pre>
      </div>
      {/* 复制按钮 - hover时显示 */}
      <button
        onClick={handleCopy}
        className="absolute top-2 right-2 p-2 rounded bg-white border border-gov-border shadow-sm opacity-0 group-hover:opacity-100 transition-opacity hover:bg-gov-bg"
        title="复制 SQL"
      >
        {copied ? (
          <Check size={14} className="text-emerald-600" />
        ) : (
          <Copy size={14} className="text-gov-textSecondary" />
        )}
      </button>
    </div>
  );
}
