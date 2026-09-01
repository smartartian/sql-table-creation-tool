import { useDesignerStore } from '@/store';
import {
  FileCode,
  LayoutGrid,
  Download,
  Upload,
} from 'lucide-react';
import { useRef } from 'react';
import { isUToolsEnvironment, loadModelFromUTools, saveModelToUTools } from '@/utils/utools-storage';
import { useToast } from '@/components/ui/toast';
import { DBModel } from '@/types';

export default function Toolbar() {
  const model = useDesignerStore((s) => s.model);
  const setModel = useDesignerStore((s) => s.setModel);
  const setMainView = useDesignerStore((s) => s.setMainView);
  const mainView = useDesignerStore((s) => s.ui.mainView);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { toast } = useToast();

  // 导出数据为 JSON 文件
  const handleExport = async () => {
    if (!isUToolsEnvironment()) {
      // 本地开发环境：直接使用当前 model
      downloadJSON(model);
      return;
    }

    // uTools 环境：从数据库加载最新数据
    const data = await loadModelFromUTools();
    if (data) {
      downloadJSON(data);
      toast('数据已导出', 'success');
    } else {
      toast('暂无数据可导出', 'warning');
    }
  };

  // 下载 JSON 文件
  const downloadJSON = (data: DBModel) => {
    const json = JSON.stringify(data, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `dbmodel_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // 导入 JSON 文件
  const handleImport = () => {
    fileInputRef.current?.click();
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const text = await file.text();
      const data = JSON.parse(text);

      // 验证数据格式
      if (!data.version || !Array.isArray(data.tables)) {
        toast('文件格式不正确', 'error');
        return;
      }

      // 设置到 store
      setModel(data);

      // 保存到 uTools 数据库（如果在 uTools 环境中）
      if (isUToolsEnvironment()) {
        await saveModelToUTools(data);
      }

      toast('数据已导入', 'success');
    } catch {
      toast('导入失败：文件格式错误', 'error');
    }

    // 清空 input 以便再次选择同一文件
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  return (
    <div className="flex items-center gap-1 px-3 py-2 bg-white border-b border-gov-border">
      {/* 视图切换：画布 / SQL 编辑器 */}
      <div className="flex items-center gap-0.5">
        <button
          onClick={() => setMainView('canvas')}
          className={`flex items-center gap-1.5 px-3 py-1.5 text-xs transition-colors rounded ${
            mainView === 'canvas'
              ? 'bg-gov-bg text-gov-text font-medium'
              : 'text-gov-textMuted hover:text-gov-text hover:bg-gov-bg/50'
          }`}
        >
          <LayoutGrid size={13} />
          ER图
        </button>
        <button
          onClick={() => setMainView('sql')}
          className={`flex items-center gap-1.5 px-3 py-1.5 text-xs transition-colors rounded ${
            mainView === 'sql'
              ? 'bg-gov-bg text-gov-text font-medium'
              : 'text-gov-textMuted hover:text-gov-text hover:bg-gov-bg/50'
          }`}
        >
          <FileCode size={13} />
          SQL
        </button>
      </div>

      <div className="flex-1" />

      {/* 导入导出按钮 */}
      <div className="flex items-center gap-1">
        <button
          onClick={handleExport}
          className="flex items-center gap-1 px-2 py-1 text-xs text-gov-textMuted hover:text-gov-text hover:bg-gov-bg rounded transition-colors"
          title="导出数据"
        >
          <Download size={13} />
          导出
        </button>
        <button
          onClick={handleImport}
          className="flex items-center gap-1 px-2 py-1 text-xs text-gov-textMuted hover:text-gov-text hover:bg-gov-bg rounded transition-colors"
          title="导入数据"
        >
          <Upload size={13} />
          导入
        </button>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept=".json"
        onChange={handleFileChange}
        className="hidden"
      />
    </div>
  );
}
