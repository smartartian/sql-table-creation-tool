import { useState, useMemo, useEffect, useCallback } from 'react';
import {
  DndContext,
  PointerSensor,
  useSensor,
  useSensors,
  useDroppable,
  DragStartEvent,
  DragEndEvent,
  DragOverEvent,
  CollisionDetection,
  closestCenter,
} from '@dnd-kit/core';
import {
  SortableContext,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { useDesignerStore } from '@/store';
import { FolderNode } from '@/types';
import {
  Plus,
  Search,
  FolderPlus,
} from 'lucide-react';
import TreeItem, { TreeNode } from './TreeItem';

// 根级放置区标识
const ROOT_DROP_ID = '__root__';

// 根级放置区（拖到此处 = 移出文件夹）
function RootDropZone({ isOver }: { isOver: boolean }) {
  const { setNodeRef } = useDroppable({ id: ROOT_DROP_ID });
  return (
    <div
      ref={setNodeRef}
      className={`mt-1 flex items-center justify-center rounded border border-dashed px-2 py-2 text-xs transition-colors ${
        isOver
          ? 'border-amber-400 bg-amber-50 text-amber-600'
          : 'border-transparent text-gov-textMuted'
      }`}
    >
      拖到这里 = 移到根目录
    </div>
  );
}

// 自定义碰撞检测：基于拖拽项的当前位置（collisionRect）匹配最近的可放置容器
const customCollisionDetection: CollisionDetection = (args) => {
  const { collisionRect, droppableRects, droppableContainers } = args;
  if (!collisionRect) return closestCenter(args);

  const collisions: { id: string; weight: number }[] = [];

  for (const container of droppableContainers) {
    const rect = droppableRects.get(container.id);
    if (!rect) continue;

    const activeCenter = {
      x: collisionRect.left + collisionRect.width / 2,
      y: collisionRect.top + collisionRect.height / 2,
    };
    const rectCenter = {
      x: rect.left + rect.width / 2,
      y: rect.top + rect.height / 2,
    };

    const dx = activeCenter.x - rectCenter.x;
    const dy = activeCenter.y - rectCenter.y;
    const distance = Math.sqrt(dx * dx + dy * dy);

    const isInside =
      activeCenter.x >= rect.left &&
      activeCenter.x <= rect.right &&
      activeCenter.y >= rect.top &&
      activeCenter.y <= rect.bottom;

    const id = String(container.id);
    if (isInside) {
      collisions.push({ id, weight: 1000 - distance });
    } else {
      collisions.push({ id, weight: 1 / (distance + 1) });
    }
  }

  return collisions
    .sort((a, b) => b.weight - a.weight)
    .slice(0, 3)
    .map((c) => ({ id: c.id }));
};

export default function LeftPanel() {
  const model = useDesignerStore((s) => s.model);
  const ui = useDesignerStore((s) => s.ui);
  const addTable = useDesignerStore((s) => s.addTable);
  const selectTable = useDesignerStore((s) => s.selectTable);
  const deleteTable = useDesignerStore((s) => s.deleteTable);
  const addFolder = useDesignerStore((s) => s.addFolder);
  const deleteFolder = useDesignerStore((s) => s.deleteFolder);
  const updateFolder = useDesignerStore((s) => s.updateFolder);
  const moveNodeToFolder = useDesignerStore((s) => s.moveNodeToFolder);

  const [search, setSearch] = useState('');
  const [expandedNodes, setExpandedNodes] = useState<Set<string>>(new Set());
  const filterFolderId = useDesignerStore((s) => s.ui.filterFolderId);
  const setFilterFolderId = useDesignerStore((s) => s.setFilterFolderId);
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    nodeId: string;
    nodeType: 'table' | 'folder';
  } | null>(null);
  const [editingFolderId, setEditingFolderId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');
  const [creatingFolder, setCreatingFolder] = useState<{ parentId?: string } | null>(null);
  const [newFolderName, setNewFolderName] = useState('');

  // dnd-kit 状态
  const [activeNodeId, setActiveNodeId] = useState<string | null>(null);
  const [overNodeId, setOverNodeId] = useState<string | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 5, // 移动 5px 后才开始拖拽，避免误触
      },
    })
  );

  // 当前筛选文件夹的祖先链（含自身），用于路径导航
  const folderPath = useMemo(() => {
    const path: FolderNode[] = [];
    let cur = model.folders.find((f) => f.id === filterFolderId);
    while (cur) {
      path.unshift(cur);
      cur = model.folders.find((f) => f.id === cur.parentId);
    }
    return path;
  }, [model.folders, filterFolderId]);

  // 筛选的文件夹被删除时回到根目录
  useEffect(() => {
    if (filterFolderId && !model.folders.some((f) => f.id === filterFolderId)) {
      setFilterFolderId(null);
    }
  }, [model.folders, filterFolderId]);

  // Build flat tree list
  const treeNodes = useMemo(() => {
    const nodes: TreeNode[] = [];
    const visited = new Set<string>();

    const addNode = (id: string, depth: number) => {
      if (visited.has(id)) return;
      visited.add(id);

      const folder = model.folders.find((f) => f.id === id);
      if (folder) {
        const isExpanded = expandedNodes.has(id);
        nodes.push({
          id: folder.id,
          type: 'folder',
          name: folder.name,
          depth,
          folder,
          hasChildren: folder.children.length > 0,
        });
        if (isExpanded) {
          for (const childId of folder.children) {
            addNode(childId, depth + 1);
          }
        }
        return;
      }

      const table = model.tables.find((t) => t.id === id);
      if (table) {
        nodes.push({
          id: table.id,
          type: 'table',
          name: table.name,
          depth,
          table,
          hasChildren: false,
        });
      }
    };

    const tableIdsInFolders = new Set(model.folders.flatMap((f) => f.children));
    const rootFolderIds = model.folders
      .filter((f) => f.parentId === null)
      .map((f) => f.id);
    const rootTableIds = model.tables
      .filter((t) => !tableIdsInFolders.has(t.id))
      .map((t) => t.id);

    for (const fid of rootFolderIds) addNode(fid, 0);
    for (const tid of rootTableIds) addNode(tid, 0);

    if (search.trim()) {
      const term = search.toLowerCase();
      return nodes.filter(
        (n) =>
          n.name.toLowerCase().includes(term) ||
          (n.type === 'table' && n.table?.comment.toLowerCase().includes(term))
      );
    }

    return nodes;
  }, [model.folders, model.tables, expandedNodes, search]);

  // 构建 parentId 映射：nodeId -> 所属文件夹 id（null = 根级）
  const parentMap = useMemo(() => {
    const map = new Map<string, string | null>();
    for (const f of model.folders) {
      for (const childId of f.children) {
        map.set(childId, f.id);
      }
    }
    // 根级节点
    const inFolder = new Set(model.folders.flatMap((f) => f.children));
    for (const t of model.tables) {
      if (!inFolder.has(t.id)) map.set(t.id, null);
    }
    for (const f of model.folders) {
      if (f.parentId === null) map.set(f.id, null);
    }
    return map;
  }, [model.folders, model.tables]);

  const toggleExpand = (nodeId: string) => {
    const next = new Set(expandedNodes);
    if (next.has(nodeId)) {
      next.delete(nodeId);
    } else {
      next.add(nodeId);
    }
    setExpandedNodes(next);
  };

  const handleContextMenu = (
    e: React.MouseEvent,
    nodeId: string,
    nodeType: 'table' | 'folder'
  ) => {
    e.preventDefault();
    setContextMenu({ x: e.clientX, y: e.clientY, nodeId, nodeType });
  };

  const handleAddFolder = (parentId?: string) => {
    setCreatingFolder({ parentId });
    setNewFolderName('');
  };

  const handleCreateFolderSubmit = () => {
    if (newFolderName.trim()) {
      addFolder(newFolderName.trim(), creatingFolder?.parentId || null);
      if (creatingFolder?.parentId) {
        setExpandedNodes((prev) => new Set(prev).add(creatingFolder.parentId!));
      }
    }
    setCreatingFolder(null);
    setNewFolderName('');
  };

  const handleRenameFolder = (folderId: string) => {
    const folder = model.folders.find((f) => f.id === folderId);
    if (folder) {
      setEditingFolderId(folderId);
      setEditingName(folder.name);
    }
    setContextMenu(null);
  };

  const handleRenameSubmit = () => {
    if (editingFolderId && editingName.trim()) {
      updateFolder(editingFolderId, { name: editingName.trim() });
    }
    setEditingFolderId(null);
    setEditingName('');
  };

  // dnd-kit: 拖拽开始
  const handleDragStart = useCallback((event: DragStartEvent) => {
    setActiveNodeId(String(event.active.id));
  }, []);

  // dnd-kit: 拖拽悬停
  const handleDragOver = useCallback((event: DragOverEvent) => {
    setOverNodeId(event.over ? String(event.over.id) : null);
  }, []);

  // dnd-kit: 拖拽结束
  const handleDragEnd = useCallback(
    (event: DragEndEvent) => {
      const { active, over } = event;
      setActiveNodeId(null);
      setOverNodeId(null);

      if (!over) return;

      const activeId = String(active.id);
      const overId = String(over.id);

      if (activeId === overId) return;

      const activeNode = treeNodes.find((n) => n.id === activeId);
      if (!activeNode) return;

      const activeNodeType = activeNode.type;

      // 防止文件夹拖入自身或子文件夹
      if (activeNodeType === 'folder') {
        const isDescendant = (parentId: string, childId: string): boolean => {
          const parent = model.folders.find((f) => f.id === parentId);
          if (!parent) return false;
          if (parent.children.includes(childId)) return true;
          return parent.children.some((cid) => isDescendant(cid, childId));
        };
        if (isDescendant(activeId, overId)) return;
      }

      // 拖到根级放置区 → 移到根目录
      if (overId === ROOT_DROP_ID) {
        moveNodeToFolder(activeId, activeNodeType, null);
        return;
      }

      const overNode = treeNodes.find((n) => n.id === overId);
      if (!overNode) return;

      // 拖到文件夹 → 移入该文件夹
      if (overNode.type === 'folder') {
        moveNodeToFolder(activeId, activeNodeType, overId);
        setExpandedNodes((prev) => new Set(prev).add(overId));
        return;
      }

      // 拖到表 → 移到该表所在的层级（同一文件夹下）
      const overParentId = parentMap.get(overId) ?? null;
      moveNodeToFolder(activeId, activeNodeType, overParentId);
    },
    [treeNodes, parentMap, model.folders, moveNodeToFolder]
  );

  // 判断节点是否被拖拽悬停
  const isNodeOver = useCallback(
    (nodeId: string) => {
      if (!overNodeId || !activeNodeId) return false;
      return overNodeId === nodeId && activeNodeId !== nodeId;
    },
    [overNodeId, activeNodeId]
  );

  const isRootOver = activeNodeId !== null && overNodeId === ROOT_DROP_ID;

  return (
    <div className="flex flex-col h-full bg-white border-r border-gov-border">
      <div className="flex items-center justify-between px-3 py-2 border-b border-gov-border bg-gov-bg">
        <span className="text-sm font-semibold text-gov-text flex items-center gap-1.5">
          <span className="w-[3px] h-3.5 bg-gov-red rounded-sm" />
          表列表
        </span>
        <div className="flex items-center gap-1">
          <button
            onClick={() => handleAddFolder(filterFolderId)}
            className="p-1 rounded hover:bg-gov-blueLight text-gov-blue transition-colors"
            title="新建文件夹"
          >
            <FolderPlus size={16} />
          </button>
          <button
            onClick={() => addTable(`table_${model.tables.length + 1}`, 100 + model.tables.length * 20, 100 + model.tables.length * 20, filterFolderId)}
            className="p-1 rounded hover:bg-gov-blueLight text-gov-red transition-colors"
            title="添加表"
          >
            <Plus size={16} />
          </button>
        </div>
      </div>

      {/* 路径导航：根目录 → 当前文件夹 */}
      <div className="flex items-center gap-1 px-3 py-1.5 border-b border-gov-border text-xs bg-white overflow-x-auto whitespace-nowrap">
        <button
          onClick={() => setFilterFolderId(null)}
          className={`px-1.5 py-0.5 rounded transition-colors ${
            filterFolderId === null
              ? 'bg-gov-blueLight text-gov-blue font-medium'
              : 'text-gov-textSecondary hover:bg-gov-bg hover:text-gov-text'
          }`}
        >
          根目录
        </button>
        {folderPath.map((f) => (
          <span key={f.id} className="flex items-center gap-1">
            <span className="text-gov-textMuted">/</span>
            <button
              onClick={() => setFilterFolderId(f.id)}
              className={`px-1.5 py-0.5 rounded transition-colors ${
                filterFolderId === f.id
                  ? 'bg-gov-blueLight text-gov-blue font-medium'
                  : 'text-gov-textSecondary hover:bg-gov-bg hover:text-gov-text'
              }`}
            >
              {f.name}
            </button>
          </span>
        ))}
      </div>

      <div className="px-3 py-2">
        <div className="relative">
          <Search size={14} className="absolute left-2 top-1/2 -translate-y-1/2 text-gov-textMuted" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="搜索表或文件夹..."
            className="w-full bg-white border border-gov-border rounded px-7 py-1.5 text-sm text-gov-text placeholder-gov-textMuted focus:outline-none focus:border-gov-blue"
          />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-2 pb-2">
        {/* 创建文件夹输入框 */}
        {creatingFolder && (
          <div className="flex items-center gap-1 px-2 py-1 mb-1 bg-gov-blueLight rounded">
            <FolderPlus size={14} className="text-gov-blue shrink-0" />
            <input
              autoFocus
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleCreateFolderSubmit();
                if (e.key === 'Escape') setCreatingFolder(null);
              }}
              onBlur={handleCreateFolderSubmit}
              placeholder="输入文件夹名称..."
              className="flex-1 min-w-0 bg-white border border-gov-blue rounded px-2 py-0.5 text-sm text-gov-text focus:outline-none"
            />
          </div>
        )}

        {treeNodes.length === 0 ? (
          <div className="text-center py-8 text-gov-textMuted text-sm">暂无表</div>
        ) : (
          <DndContext
            sensors={sensors}
            collisionDetection={customCollisionDetection}
            onDragStart={handleDragStart}
            onDragOver={handleDragOver}
            onDragEnd={handleDragEnd}
          >
            <SortableContext
              items={treeNodes.map((n) => n.id)}
              strategy={verticalListSortingStrategy}
            >
              <div className="space-y-0.5">
                {treeNodes.map((node) => (
                  <TreeItem
                    key={node.id}
                    node={node}
                    isSelected={ui.selectedTableId === node.id}
                    isFiltering={filterFolderId === node.id && node.type === 'folder'}
                    isExpanded={expandedNodes.has(node.id)}
                    isOver={isNodeOver(node.id)}
                    editingFolderId={editingFolderId}
                    editingName={editingName}
                    onSelect={() => {
                      if (node.type === 'table') {
                        selectTable(node.id);
                        const parentFolder = model.folders.find((f) => f.children.includes(node.id));
                        const parentId = parentFolder ? parentFolder.id : null;
                        if (parentId !== filterFolderId) {
                          setFilterFolderId(parentId);
                        }
                      } else {
                        setFilterFolderId(node.id);
                        setExpandedNodes((prev) => new Set(prev).add(node.id));
                      }
                    }}
                    onToggleExpand={(e) => {
                      e.stopPropagation();
                      toggleExpand(node.id);
                    }}
                    onContextMenu={(e) => handleContextMenu(e, node.id, node.type)}
                    onMoreClick={(e) => {
                      e.stopPropagation();
                      handleContextMenu(e, node.id, node.type);
                    }}
                    onEditingNameChange={setEditingName}
                    onEditingNameSubmit={handleRenameSubmit}
                    onEditingNameCancel={() => {
                      setEditingFolderId(null);
                      setEditingName('');
                    }}
                  />
                ))}
              </div>
            </SortableContext>
            {activeNodeId && <RootDropZone isOver={isRootOver} />}
          </DndContext>
        )}
      </div>

      {/* Context Menu */}
      {contextMenu && (
        <>
          <div
            className="fixed inset-0 z-40"
            onClick={() => setContextMenu(null)}
          />
          <div
            className="fixed z-50 bg-white border border-gov-border rounded shadow-lg py-1 min-w-[140px]"
            style={{ left: contextMenu.x, top: contextMenu.y }}
          >
            {contextMenu.nodeType === 'folder' && (
              <>
                <button
                  onClick={() => {
                    handleAddFolder(contextMenu.nodeId);
                    setContextMenu(null);
                  }}
                  className="w-full text-left px-3 py-1.5 text-sm text-gov-text hover:bg-gov-bg transition-colors"
                >
                  新建子文件夹
                </button>
                <button
                  onClick={() => handleRenameFolder(contextMenu.nodeId)}
                  className="w-full text-left px-3 py-1.5 text-sm text-gov-text hover:bg-gov-bg transition-colors"
                >
                  重命名
                </button>
                <div className="border-t border-gov-border my-1" />
              </>
            )}
            <button
              onClick={() => {
                const isFolder = contextMenu.nodeType === 'folder';
                const message = isFolder ? '确定要删除这个文件夹及其所有内容吗？' : '确定要删除这张表吗？';
                if (confirm(message)) {
                  if (isFolder) {
                    deleteFolder(contextMenu.nodeId);
                  } else {
                    deleteTable(contextMenu.nodeId);
                  }
                }
                setContextMenu(null);
              }}
              className="w-full text-left px-3 py-1.5 text-sm text-gov-red hover:bg-gov-bg transition-colors"
            >
              删除
            </button>
          </div>
        </>
      )}
    </div>
  );
}
