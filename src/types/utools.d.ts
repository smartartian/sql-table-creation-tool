declare global {
  interface Window {
    utools?: {
      // 基础 API
      fetchMessage: (callback: (message: any) => void) => void;
      redirect: (feature: string, data?: any) => void;
      setExpendHeight: (height: number) => void;
      setPluginBadge: (count: number) => void;
      removePluginBadge: () => void;

      // 数据存储 API
      db: {
        put: (doc: any) => Promise<any>;
        get: (id: string) => Promise<any>;
        remove: (id: string) => Promise<any>;
        allDocs: (options?: any) => Promise<any>;
        find: (selector: any) => Promise<any>;
        createIndex: (indexDef: any) => Promise<any>;
      };

      // 系统 API
      getNativeId: () => string;
      getAppVersion: () => string;
      getSystemInfo: () => {
        platform: string;
        version: string;
        memory: number;
      };

      // 用户信息
      getUser: () => {
        avatar: string;
        nickname: string;
        type: string;
      } | null;

      // 通知
      showNotification: (title: string, body?: string) => void;

      // 剪贴板
      copyText: (text: string) => void;
      readText: () => string;

      // 文件操作
      readFile: (filePath: string) => Promise<ArrayBuffer>;
      readCSV: (filePath: string) => Promise<string>;

      // 主题
      onThemeChange: (callback: (theme: string) => void) => void;

      // 插件生命周期
      onPluginEnter: (callback: (action: any) => void) => void;
      onPluginOut: (callback: () => void) => void;
      onPluginUnload: (callback: () => void) => void;
    };
  }
}

export {};
