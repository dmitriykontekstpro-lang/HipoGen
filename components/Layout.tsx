
import React from 'react';
import { Activity, Upload, Table, Users, BrainCircuit, BarChart3, FileCheck } from 'lucide-react';
import { AppTab } from '../types';

interface LayoutProps {
  activeTab: AppTab;
  setActiveTab: (tab: AppTab) => void;
  children: React.ReactNode;
}

export const Layout: React.FC<LayoutProps> = ({ activeTab, setActiveTab, children }) => {
  const navItems = [
    { id: AppTab.UPLOAD, icon: <Upload size={18}/>, label: "Студия" },
    { id: AppTab.HADI, icon: <Activity size={18}/>, label: "HADI" },
    { id: AppTab.HISTORY, icon: <Table size={18}/>, label: "Таблица" },
    { id: AppTab.AGENTS, icon: <BrainCircuit size={18}/>, label: "Агенты" },
    { id: AppTab.PROTOCOL, icon: <FileCheck size={18}/>, label: "Регламент" },
  ];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 font-sans selection:bg-blue-100 selection:text-blue-900">
      <nav className="bg-white/80 backdrop-blur-xl border-b sticky top-0 z-50">
        <div className="max-w-7xl mx-auto flex justify-between items-center px-6 py-5">
          <div className="flex items-center gap-3 cursor-pointer group" onClick={() => setActiveTab(AppTab.UPLOAD)}>
            <div className="bg-slate-900 p-2 rounded-2xl shadow-xl transition-transform group-hover:rotate-12">
                <BrainCircuit className="text-white" size={22} />
            </div>
            <h1 className="font-black text-2xl tracking-tighter text-slate-900">
              HypoGen<span className="text-blue-600">&</span>FitBase
            </h1>
          </div>
          <div className="flex gap-1 sm:gap-4">
            {navItems.map((item) => (
              <button
                key={item.id}
                onClick={() => setActiveTab(item.id)}
                className={`flex items-center gap-2 px-5 py-2.5 rounded-2xl transition-all duration-300 ${
                  activeTab === item.id 
                    ? 'bg-slate-900 text-white shadow-2xl shadow-slate-200 font-bold scale-105' 
                    : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
                }`}
              >
                <span>{item.icon}</span>
                <span className="hidden md:inline text-sm">{item.label}</span>
              </button>
            ))}
          </div>
        </div>
      </nav>
      <main className="max-w-7xl mx-auto p-6 sm:p-10">
        {children}
      </main>
    </div>
  );
};
