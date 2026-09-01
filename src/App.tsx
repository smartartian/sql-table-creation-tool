import { useEffect } from 'react';
import { HashRouter as Router, Routes, Route } from "react-router-dom";
import Home from "@/pages/Home";
import { ToastProvider } from "@/components/ui/toast";
import { useDesignerStore } from "@/store";

export default function App() {
  const loadFromUTools = useDesignerStore((s) => s.loadFromUTools);

  // 应用启动时从 uTools 数据库加载数据
  useEffect(() => {
    loadFromUTools();
  }, [loadFromUTools]);

  return (
    <ToastProvider>
      <Router>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/other" element={<div className="text-center text-xl">Other Page - Coming Soon</div>} />
        </Routes>
      </Router>
    </ToastProvider>
  );
}
