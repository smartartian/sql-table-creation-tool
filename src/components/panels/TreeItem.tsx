import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  Table2,
  Folder,
  FolderOpen,
  ChevronRight,
  ChevronDown,
  MoreHorizontal,
} from 'lucide-react';
import { Table, FolderNode } from '@/types';

export interface TreeNode {
  id: string;
  type: 'table' | 'folder';
  name: string;
  depth: number;
  table?: Table;
  folder?: FolderNode;
  hasChildren: boolean;
}

interface TreeItemProps {
  node: TreeNode;
  isSelected: boolean;
  isFiltering: boolean;
  isExpanded: boolean;
  isOver: boolean; // 是否有拖拽项悬停在此节点上
  editingFolderId: string | null;
  editingName: string;
  onSelect: () => void;
  onToggleExpand: (e: React.MouseEvent) => void;
  onContextMenu: (e: React.MouseEvent) => void;
  onMoreClick: (e: React.MouseEvent) => void;
  onEditingNameChange: (value: string) => void;
  onEditingNameSubmit: () => void;
  onEditingNameCancel: () => void;
}

export default function TreeItem({
  node,
  isSelected,
  isFiltering,
  isExpanded,
  isOver,
  editingFolderId,
  editingName,
  onSelect,
  onToggleExpand,
  onContextMenu,
  onMoreClick,
  onEditingNameChange,
  onEditingNameSubmit,
  onEditingNameCancel,
}: TreeItemProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: node.id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    paddingLeft: `${node.depth * 16}px`,
    opacity: isDragging ? 0.4 : 1,
    zIndex: isDragging ? 50 : undefined,
  };

  const isEditing = editingFolderId === node.id;

  return (
    <div ref={setNodeRef} style={style} {...attributes} {...listeners}>
      <div
        className={`flex items-center gap-1 px-2 py-1.5 rounded cursor-pointer transition-colors group border ${
          isSelected || isFiltering
            ? 'bg-gov-blueLight border-gov-blue/40'
            : isOver
            ? 'bg-amber-50 border-amber-300'
            : 'border-transparent hover:bg-gov-bg'
        }`}
        onClick={onSelect}
        onContextMenu={onContextMenu}
      >
        {node.type === 'folder' && (
          <button
            onClick={onToggleExpand}
            className="p-0.5 text-gov-textMuted hover:text-gov-text"
          >
            {isExpanded ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
          </button>
        )}

        {node.type === 'folder' ? (
          isExpanded ? (
            <FolderOpen size={14} className="text-amber-500 shrink-0" />
          ) : (
            <Folder size={14} className="text-amber-500 shrink-0" />
          )
        ) : (
          <Table2 size={14} className="text-gov-blue shrink-0" />
        )}

        {isEditing ? (
          <input
            autoFocus
            value={editingName}
            onChange={(e) => onEditingNameChange(e.target.value)}
            onBlur={onEditingNameSubmit}
            onKeyDown={(e) => {
              if (e.key === 'Enter') onEditingNameSubmit();
              if (e.key === 'Escape') onEditingNameCancel();
            }}
            onClick={(e) => e.stopPropagation()}
            className="flex-1 bg-white border border-gov-blue rounded px-1 py-0.5 text-sm text-gov-text focus:outline-none"
          />
        ) : (
          <span className="text-sm text-gov-text truncate flex-1">
            {node.name}
          </span>
        )}

        {node.type === 'table' && (
          <span className="text-xs text-gov-textMuted">
            {node.table?.columns.length || 0}
          </span>
        )}
        {node.type === 'folder' && (
          <span className="text-xs text-gov-textMuted">
            {node.folder?.children.length || 0}
          </span>
        )}

        <button
          onClick={onMoreClick}
          className="p-0.5 text-gov-textMuted hover:text-gov-text opacity-0 group-hover:opacity-100 transition-opacity"
        >
          <MoreHorizontal size={12} />
        </button>
      </div>
    </div>
  );
}
