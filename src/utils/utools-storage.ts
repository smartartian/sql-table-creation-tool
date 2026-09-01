import { DBModel } from '@/types';

// 数据库文档前缀
const DOC_PREFIX = 'dbmodel_';
const CURRENT_DOC_ID = `${DOC_PREFIX}current`;

// 检查是否在 uTools 环境中
export function isUToolsEnvironment(): boolean {
  return typeof window !== 'undefined' && !!window.utools;
}

// 保存模型到 uTools 数据库
export async function saveModelToUTools(model: DBModel): Promise<boolean> {
  if (!isUToolsEnvironment()) return false;

  try {
    const doc: { _id: string; _rev?: string; data: DBModel; updatedAt: number } = {
      _id: CURRENT_DOC_ID,
      data: model,
      updatedAt: Date.now(),
    };

    // 先尝试获取现有文档
    const existing = await window.utools!.db.get(CURRENT_DOC_ID);

    if (existing) {
      // 更新现有文档
      doc._rev = existing._rev;
      await window.utools!.db.put(doc);
    } else {
      // 创建新文档
      await window.utools!.db.put(doc);
    }

    return true;
  } catch (error) {
    console.error('Failed to save to uTools database:', error);
    return false;
  }
}

// 从 uTools 数据库加载模型
export async function loadModelFromUTools(): Promise<DBModel | null> {
  if (!isUToolsEnvironment()) return null;

  try {
    const doc = await window.utools!.db.get(CURRENT_DOC_ID);
    if (doc && doc.data) {
      return doc.data as DBModel;
    }
    return null;
  } catch (error) {
    console.error('Failed to load from uTools database:', error);
    return null;
  }
}

// 保存模型历史记录
export async function saveHistoryToUTools(history: DBModel[]): Promise<boolean> {
  if (!isUToolsEnvironment()) return false;

  try {
    const doc: { _id: string; _rev?: string; data: DBModel[]; updatedAt: number } = {
      _id: `${DOC_PREFIX}history`,
      data: history.slice(-50), // 只保留最近50条
      updatedAt: Date.now(),
    };

    const existing = await window.utools!.db.get(`${DOC_PREFIX}history`);
    if (existing) {
      doc._rev = existing._rev;
    }

    await window.utools!.db.put(doc);
    return true;
  } catch (error) {
    console.error('Failed to save history to uTools database:', error);
    return false;
  }
}

// 从 uTools 数据库加载历史记录
export async function loadHistoryFromUTools(): Promise<DBModel[] | null> {
  if (!isUToolsEnvironment()) return null;

  try {
    const doc = await window.utools!.db.get(`${DOC_PREFIX}history`);
    if (doc && doc.data) {
      return doc.data as DBModel[];
    }
    return null;
  } catch (error) {
    console.error('Failed to load history from uTools database:', error);
    return null;
  }
}
