
import React, { useState, useEffect } from 'react';
import { Layout } from './components/Layout';
import { AppTab, MarketingAnalytics, MeetingDraft } from './types';
import { transcribeAudio, analyzeMeetingTranscript, METRICS_COLUMNS, COLUMN_NAMES_RU } from './geminiService';
import { GoogleGenAI } from "@google/genai";
import { supabase } from './supabaseClient';
import { 
  Upload as UploadIcon, 
  Loader2, 
  Sparkles, 
  Users, 
  TrendingUp, 
  Calculator, 
  Handshake, 
  Play, 
  Settings2, 
  Table2, 
  ChevronRight, 
  Search, 
  X,
  Lightbulb,
  MousePointer2,
  Eye,
  BrainCircuit,
  FileCheck,
  AlertCircle
} from 'lucide-react';

const DEFAULT_AGENT_PROMPTS = {
  marketer: "Вы — Креативный Директор и Маркетолог. Оцените гипотезу: насколько силен оффер, понятна ли ценность для клиента, и каковы шансы на виральность. Выделите 3 критические ошибки в воронке.",
  rom: "Вы — Руководитель отдела маркетинга. Оцените системную стройность: как эта гипотеза влияет на LTV, легко ли её масштабировать в 10 раз и не перегреет ли она текущие каналы.",
  accountant: "Вы — Финансовый контролер. Проверьте юнит-экономику. Найдите скрытые расходы (налоги, комиссии, возвраты). Оцените риск кассового разрыва при резком росте.",
  rop: "Вы — Руководитель отдела продаж. Оцените качество лидов: будут ли менеджеры 'сливать' эти заявки? Насколько сложно будет обучить скрипту под этот оффер?"
};

const DEFAULT_COLUMNS = ["title", "platform", "ctr", "cac", "romi", "roas", "aov"];

export default function App() {
  const [activeTab, setActiveTab] = useState<AppTab>(AppTab.UPLOAD);
  const [loading, setLoading] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  
  const [agentPrompts, setAgentPrompts] = useState(DEFAULT_AGENT_PROMPTS);
  const [runningAgents, setRunningAgents] = useState<Record<string, boolean>>({});
  const [editingAgent, setEditingAgent] = useState<string | null>(null);
  const [showColumnSelector, setShowColumnSelector] = useState(false);
  const [selectedColumns, setSelectedColumns] = useState<string[]>(DEFAULT_COLUMNS);

  const [currentDraft, setCurrentDraft] = useState<MeetingDraft | null>(null);
  const [analyticsHistory, setAnalyticsHistory] = useState<MarketingAnalytics[]>([]);
  const [selectedHypo, setSelectedHypo] = useState<MarketingAnalytics | null>(null);

  // Синхронизация при загрузке
  useEffect(() => {
    fetchHistory();
    const savedPrompts = localStorage.getItem('hypogen_agent_v4');
    if (savedPrompts) setAgentPrompts(JSON.parse(savedPrompts));
  }, []);

  // Авто-выбор гипотезы при переходе во вкладки анализа
  useEffect(() => {
    if ((activeTab === AppTab.HADI || activeTab === AppTab.AGENTS) && !selectedHypo && analyticsHistory.length > 0) {
      setSelectedHypo(analyticsHistory[0]);
    }
  }, [activeTab, analyticsHistory, selectedHypo]);

  const fetchHistory = async () => {
    const { data, error } = await supabase
      .from('marketing_analytics')
      .select('*')
      .order('created_at', { ascending: false });
    
    if (error) {
      console.error("Supabase Connection Error:", error);
      setError("Ошибка подключения к базе данных");
      return;
    }

    if (data) {
      const mapped: MarketingAnalytics[] = data.map(d => ({
        id: d.id,
        meeting_title: d.meeting_title,
        raw_transcript: d.raw_transcript,
        title: d.title,
        hypothesis_statement: d.hypothesis_statement,
        platform: d.platform,
        hadi: { h: d.hadi_h, a: d.hadi_a, d: d.hadi_d, i: d.hadi_i },
        metrics: d,
        agent_results: d.agent_results || {},
        created_at: d.created_at
      }));
      setAnalyticsHistory(mapped);
    }
  };

  const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setLoading(true);
    setError(null);
    try {
      const transcript = await transcribeAudio(file);
      setCurrentDraft({ title: file.name, raw_transcript: transcript });
    } catch (err) {
      setError("Ошибка обработки аудио. Проверьте API ключ Gemini.");
    } finally {
      setLoading(false);
    }
  };

  const handleAnalyze = async () => {
    if (!currentDraft) return;
    setAnalyzing(true);
    setError(null);
    try {
      const result = await analyzeMeetingTranscript(currentDraft.raw_transcript);
      if (!result?.hypotheses) throw new Error("Invalid AI response");

      for (const h of result.hypotheses) {
        await supabase.from('marketing_analytics').insert([{
          meeting_title: currentDraft.title,
          raw_transcript: currentDraft.raw_transcript,
          title: h.title,
          hypothesis_statement: h.hypothesis_statement,
          platform: h.platform,
          hadi_h: h.hadi.h,
          hadi_a: h.hadi.a,
          hadi_d: h.hadi.d,
          hadi_i: h.hadi.i,
          ...h.metrics,
          agent_results: {} // Изначально пусто
        }]);
      }
      await fetchHistory();
      setActiveTab(AppTab.HISTORY);
    } catch (err) {
      setError("Ошибка структурирования данных. Попробуйте другой файл.");
    } finally {
      setAnalyzing(false);
    }
  };

  const runAgent = async (key: string) => {
    if (!selectedHypo) return;
    setRunningAgents(prev => ({ ...prev, [key]: true }));
    try {
      const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
      const prompt = `КОНТЕКСТ ГИПОТЕЗЫ:\nНазвание: ${selectedHypo.title}\nСуть: ${selectedHypo.hypothesis_statement}\nКанал: ${selectedHypo.platform}\n\nВАША РОЛЬ: ${agentPrompts[key as keyof typeof agentPrompts]}\n\nДайте краткий, но жесткий профессиональный разбор.`;
      
      const res = await ai.models.generateContent({ 
        model: 'gemini-3-flash-preview', 
        contents: [{ text: prompt }] 
      });
      
      const verdict = res.text || "Не удалось получить ответ эксперта.";
      const updatedResults = { ...selectedHypo.agent_results, [key]: verdict };
      
      // Сохраняем в Supabase в ту же строку
      const { error: upError } = await supabase
        .from('marketing_analytics')
        .update({ agent_results: updatedResults })
        .eq('id', selectedHypo.id);

      if (!upError) {
        setSelectedHypo({ ...selectedHypo, agent_results: updatedResults });
        setAnalyticsHistory(prev => prev.map(item => item.id === selectedHypo.id ? { ...item, agent_results: updatedResults } : item));
      }
    } catch (e) {
      console.error(e);
    } finally {
      setRunningAgents(prev => ({ ...prev, [key]: false }));
    }
  };

  const filteredHistory = analyticsHistory.filter(h => 
    h.title.toLowerCase().includes(searchTerm.toLowerCase()) ||
    h.meeting_title?.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const formatValue = (key: string, val: any) => {
    if (val === undefined || val === null || val === 0) return '—';
    if (typeof val !== 'number') return val;
    const num = Number.isInteger(val) ? val : val.toFixed(1);
    if (key.includes('ctr') || key === 'romi') return `${num}%`;
    if (['cac', 'cpc', 'aov', 'cpo', 'ltv', 'mrr'].includes(key)) return `${Math.round(val).toLocaleString()}р`;
    if (key === 'roas') return `${num}x`;
    return val.toLocaleString();
  };

  return (
    <Layout activeTab={activeTab} setActiveTab={setActiveTab}>
      {/* Tab: Upload */}
      {activeTab === AppTab.UPLOAD && (
        <div className="max-w-4xl mx-auto space-y-8 animate-in fade-in slide-in-from-top-4 duration-700">
          <div className="bg-white p-16 rounded-[4rem] border-4 border-slate-100 text-center space-y-10 shadow-sm relative overflow-hidden">
            <div className="absolute top-0 right-0 p-8 opacity-5"><BrainCircuit size={200}/></div>
            <div className="bg-slate-900 w-28 h-28 rounded-[2.5rem] flex items-center justify-center text-white mx-auto shadow-2xl transition-transform hover:scale-110 active:scale-95 duration-500 cursor-pointer">
              <UploadIcon size={48}/>
            </div>
            <div className="space-y-3">
              <h2 className="text-5xl font-black italic uppercase tracking-tighter text-slate-900">Студия Загрузки</h2>
              <p className="text-slate-400 font-bold uppercase tracking-[0.2em] text-xs">AI-Двигатель Маркетинговых Гипотез</p>
            </div>
            <input type="file" className="hidden" id="file-upload" onChange={handleFileUpload} accept="audio/*,video/*" />
            <label htmlFor="file-upload" className="inline-block bg-blue-600 text-white px-16 py-6 rounded-3xl font-black text-xl cursor-pointer hover:bg-blue-700 transition-all shadow-2xl shadow-blue-200 active:translate-y-1">
              ВЫБРАТЬ ФАЙЛ
            </label>
            {loading && <div className="flex items-center justify-center gap-4 text-blue-600 font-black animate-pulse uppercase tracking-widest text-sm"><Loader2 className="animate-spin"/> Извлекаю смыслы из звука...</div>}
            {error && <div className="bg-red-50 text-red-600 p-6 rounded-3xl font-bold border-2 border-red-100 animate-in shake duration-300">{error}</div>}
          </div>
          
          {currentDraft && (
            <div className="bg-white p-12 rounded-[3.5rem] border-4 border-slate-100 space-y-8 animate-in slide-in-from-bottom-6 duration-700 shadow-sm">
              <div className="flex justify-between items-center border-b-2 border-slate-50 pb-8">
                 <div className="space-y-1">
                    <h3 className="font-black text-3xl italic uppercase tracking-tight">{currentDraft.title}</h3>
                    <p className="text-xs font-black text-blue-500 uppercase tracking-widest">Текст готов к аналитике</p>
                 </div>
                 <button 
                  onClick={handleAnalyze} 
                  disabled={analyzing}
                  className="bg-slate-900 text-white px-10 py-5 rounded-2xl font-black flex items-center gap-4 hover:bg-slate-800 transition-all shadow-2xl disabled:opacity-50 active:scale-95"
                 >
                  {analyzing ? <Loader2 className="animate-spin" size={24}/> : <Sparkles size={24}/>}
                  ГЕНЕРИРОВАТЬ ГИПОТЕЗЫ
                 </button>
              </div>
              <div className="bg-slate-50 p-10 rounded-[2.5rem] text-slate-600 font-semibold leading-relaxed max-h-96 overflow-y-auto whitespace-pre-wrap border-2 border-slate-100 custom-scrollbar text-lg">
                {currentDraft.raw_transcript}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Tab: HADI */}
      {activeTab === AppTab.HADI && (
        <div className="space-y-8 animate-in fade-in duration-500">
          {analyticsHistory.length > 0 ? (
            <>
              <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-sm flex items-center gap-4 overflow-x-auto no-scrollbar scroll-smooth">
                {analyticsHistory.map(h => (
                  <button 
                    key={h.id} 
                    onClick={() => setSelectedHypo(h)}
                    className={`flex-shrink-0 px-8 py-4 rounded-2xl border-2 transition-all text-[11px] font-black uppercase tracking-wider ${selectedHypo?.id === h.id ? 'bg-blue-600 border-blue-600 text-white shadow-xl scale-105' : 'bg-slate-50 border-slate-100 text-slate-400 hover:border-slate-300'}`}
                  >
                    {h.title}
                  </button>
                ))}
              </div>
              {selectedHypo && (
                <div className="space-y-8 animate-in zoom-in-95 duration-500">
                  <div className="bg-white p-12 rounded-[4rem] border-4 border-slate-100 shadow-sm space-y-6">
                    <div className="flex justify-between items-start">
                       <h2 className="text-5xl font-black text-slate-900 uppercase italic tracking-tighter leading-tight max-w-4xl">{selectedHypo.title}</h2>
                       <div className="bg-slate-900 text-blue-400 px-6 py-2 rounded-full text-[10px] font-black uppercase tracking-widest">{selectedHypo.platform || 'General'}</div>
                    </div>
                    <p className="text-2xl text-slate-500 font-bold border-l-[12px] border-blue-600 pl-10 py-2 leading-relaxed italic">{selectedHypo.hypothesis_statement}</p>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                    <HadiCard letter="H" title="Hypothesis" content={selectedHypo.hadi.h} color="blue" icon={<Lightbulb size={32}/>}/>
                    <HadiCard letter="A" title="Action" content={selectedHypo.hadi.a} color="orange" icon={<MousePointer2 size={32}/>}/>
                    <HadiCard letter="D" title="Data" content={selectedHypo.hadi.d} color="green" icon={<Table2 size={32}/>}/>
                    <HadiCard letter="I" title="Insight" content={selectedHypo.hadi.i} color="purple" icon={<Eye size={32}/>}/>
                  </div>
                </div>
              )}
            </>
          ) : (
            <div className="h-[60vh] bg-white rounded-[4rem] border-4 border-dashed border-slate-100 flex flex-col items-center justify-center text-slate-300 gap-6">
               <AlertCircle size={80} className="opacity-20"/>
               <p className="font-black uppercase tracking-[0.3em] text-2xl">Нет данных. Загрузите встречу в Студии.</p>
            </div>
          )}
        </div>
      )}

      {/* Tab: Agents */}
      {activeTab === AppTab.AGENTS && (
        <div className="space-y-8 animate-in fade-in duration-500">
           <div className="flex flex-col md:flex-row justify-between items-center bg-white p-8 rounded-[3rem] border border-slate-200 shadow-sm gap-6">
              <div className="flex items-center gap-5">
                 <div className="bg-slate-900 p-4 rounded-3xl text-blue-400 shadow-xl"><BrainCircuit size={36}/></div>
                 <div className="space-y-1">
                    <h3 className="font-black text-2xl italic uppercase tracking-tighter">Совет Экспертов</h3>
                    <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Аналитика по выбранной гипотезе</p>
                 </div>
              </div>
              <div className="flex gap-4 flex-1 max-w-2xl w-full">
                 <select 
                  className="flex-1 bg-slate-50 border-4 border-slate-50 p-5 rounded-[1.5rem] font-black text-sm outline-none focus:border-blue-500 transition-all" 
                  value={selectedHypo?.id || ''} 
                  onChange={e => setSelectedHypo(analyticsHistory.find(h => h.id === e.target.value) || null)}
                 >
                    {analyticsHistory.map(h => <option key={h.id} value={h.id}>{h.title} ({h.meeting_title})</option>)}
                 </select>
                 <button 
                  onClick={() => Object.keys(DEFAULT_AGENT_PROMPTS).forEach(runAgent)} 
                  className="bg-blue-600 text-white px-10 py-5 rounded-2xl font-black shadow-2xl hover:bg-blue-700 transition-all active:scale-95"
                 >
                  ЗАПУСТИТЬ ВСЕХ
                 </button>
              </div>
           </div>
           
           {selectedHypo ? (
             <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                {[
                  {k: 'marketer', n: 'Маркетолог', i: <Users/>, c: 'blue'},
                  {k: 'rom', n: 'РОМ (Стратег)', i: <TrendingUp/>, c: 'indigo'},
                  {k: 'accountant', n: 'Бухгалтер', i: <Calculator/>, c: 'emerald'},
                  {k: 'rop', n: 'РОП (Продажи)', i: <Handshake/>, c: 'orange'}
                ].map(a => (
                  <div key={a.k} className="bg-white p-10 rounded-[3.5rem] border-2 border-slate-100 flex flex-col h-[480px] shadow-sm hover:shadow-2xl transition-all group">
                     <div className="flex justify-between items-center mb-8">
                        <div className="flex items-center gap-5">
                           <div className="p-5 rounded-[1.5rem] bg-slate-900 text-white shadow-xl transition-transform group-hover:rotate-12">{a.i}</div>
                           <h4 className="font-black text-2xl uppercase italic tracking-tighter">{a.n}</h4>
                        </div>
                        <button onClick={() => setEditingAgent(a.k)} className="p-2 text-slate-200 hover:text-slate-900 transition-colors"><Settings2 size={24}/></button>
                     </div>
                     <div className="flex-1 bg-slate-50/50 rounded-[2.5rem] p-8 overflow-y-auto text-base font-bold text-slate-700 whitespace-pre-wrap leading-relaxed custom-scrollbar border-2 border-slate-50 shadow-inner">
                        {runningAgents[a.k] ? (
                          <div className="h-full flex flex-col items-center justify-center animate-pulse gap-4 opacity-50">
                            <Loader2 className="animate-spin" size={40}/>
                            <span className="font-black uppercase text-xs tracking-widest">Эксперт изучает данные...</span>
                          </div>
                        ) : selectedHypo.agent_results[a.k] || (
                          <div className="h-full flex items-center justify-center text-slate-300 italic">Нажмите "Запуск" для получения вердикта</div>
                        )}
                     </div>
                  </div>
                ))}
             </div>
           ) : <div className="text-center p-32 text-slate-200 font-black uppercase text-3xl tracking-widest">Нет активной гипотезы</div>}
        </div>
      )}

      {/* Tab: History (Table) */}
      {activeTab === AppTab.HISTORY && (
        <div className="space-y-6 animate-in fade-in duration-500">
           <div className="flex flex-col lg:flex-row justify-between items-center bg-white p-6 rounded-[2.5rem] border border-slate-200 gap-6 shadow-sm">
              <div className="flex items-center gap-4">
                 <div className="bg-slate-900 p-3 rounded-2xl text-blue-400 shadow-lg"><Table2 size={24}/></div>
                 <div className="space-y-0.5">
                    <h3 className="font-black text-xl uppercase italic tracking-tighter leading-none">Репозиторий</h3>
                    <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">База знаний проекта</p>
                 </div>
              </div>
              <div className="flex flex-col sm:flex-row gap-4 w-full lg:w-auto">
                 <div className="relative flex-1 sm:w-96">
                    <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-300" size={18}/>
                    <input 
                      type="text" 
                      placeholder="Поиск по смыслу..." 
                      className="w-full bg-slate-50 border-4 border-slate-50 pl-12 pr-6 py-4 rounded-2xl text-sm font-black outline-none focus:border-blue-500 transition-all" 
                      value={searchTerm} 
                      onChange={e => setSearchTerm(e.target.value)}
                    />
                 </div>
                 <button 
                  onClick={() => setShowColumnSelector(true)} 
                  className="px-10 py-4 bg-slate-900 text-white rounded-2xl text-[11px] font-black uppercase tracking-widest hover:bg-slate-800 transition-all shadow-xl active:scale-95"
                 >
                    Колонки
                 </button>
              </div>
           </div>
           <div className="bg-white rounded-[3rem] border-4 border-slate-50 overflow-hidden shadow-sm">
              <div className="overflow-x-auto custom-scrollbar">
                 <table className="w-full text-left border-collapse table-auto">
                    <thead>
                       <tr className="bg-slate-50/80 border-b-4 border-slate-100">
                          {selectedColumns.map(c => (
                            <th key={c} className={`p-6 text-[10px] font-black text-slate-400 uppercase tracking-widest ${c === 'title' ? 'min-w-[320px]' : 'text-center'}`}>
                              {COLUMN_NAMES_RU[c] || c}
                            </th>
                          ))}
                          <th className="w-16"></th>
                       </tr>
                    </thead>
                    <tbody className="divide-y-2 divide-slate-50">
                       {filteredHistory.map((h) => (
                          <tr key={h.id} className="hover:bg-blue-50/30 transition-colors group cursor-pointer" onClick={() => { setSelectedHypo(h); setActiveTab(AppTab.HADI); }}>
                             {selectedColumns.map(c => (
                               <td key={c} className={`p-6 text-[12px] font-bold ${c === 'title' ? 'text-slate-900' : 'text-slate-500 text-center font-mono'}`}>
                                 {c === 'title' ? (
                                   <div className="space-y-1">
                                      <div className="font-black text-sm leading-tight text-slate-800 group-hover:text-blue-600 transition-colors">{h.title}</div>
                                      <div className="text-[9px] text-slate-300 uppercase truncate max-w-[280px]">{h.meeting_title}</div>
                                   </div>
                                 ) : formatValue(c, c === 'platform' ? h.platform : h.metrics[c])}
                               </td>
                             ))}
                             <td className="p-6 text-right">
                                <ChevronRight className="text-slate-200 group-hover:text-blue-500 transition-all transform group-hover:translate-x-1" size={24}/>
                             </td>
                          </tr>
                       ))}
                    </tbody>
                 </table>
                 {filteredHistory.length === 0 && (
                   <div className="p-20 text-center text-slate-300 font-black uppercase tracking-widest">Ничего не найдено</div>
                 )}
              </div>
           </div>
        </div>
      )}

      {/* Tab: Protocol */}
      {activeTab === AppTab.PROTOCOL && (
        <div className="max-w-4xl mx-auto space-y-12 animate-in fade-in duration-500">
           <div className="bg-white p-16 rounded-[4rem] border-4 border-slate-100 shadow-sm space-y-12 relative overflow-hidden">
              <div className="absolute top-0 right-0 p-12 opacity-5 rotate-12"><FileCheck size={250}/></div>
              <div className="flex items-center gap-8 relative z-10">
                 <div className="bg-slate-900 p-6 rounded-[2rem] text-blue-400 shadow-2xl"><FileCheck size={48}/></div>
                 <h2 className="text-6xl font-black uppercase italic tracking-tighter">Регламент</h2>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-12 relative z-10">
                 {[
                   { t: "1. Подготовка", d: "Используйте качественные микрофоны. В обсуждении должны звучать конкретные цифры (CTR, CAC, бюджет), иначе ИИ будет вынужден галлюцинировать или ставить нули." },
                   { t: "2. Цикл HADI", d: "Каждая гипотеза автоматически разбивается на 4 блока. Если Insight пуст — значит гипотеза еще не была проверена в реальности." },
                   { t: "3. Агенты", d: "Никогда не доверяйте одному мнению. Агенты запрограммированы на конфликт интересов, чтобы вы увидели гипотезу со всех сторон риска." },
                   { t: "4. База", d: "Все изменения в вердиктах агентов сохраняются мгновенно. История правок не ведется — записывайте финальные решения в поле 'Insight'." }
                 ].map((step, idx) => (
                   <div key={idx} className="space-y-4">
                      <h3 className="text-2xl font-black text-blue-600 uppercase italic tracking-tight">{step.t}</h3>
                      <p className="text-slate-500 font-bold text-lg leading-relaxed">{step.d}</p>
                   </div>
                 ))}
              </div>
           </div>
        </div>
      )}

      {/* Modal: Agent Prompt Editor */}
      {editingAgent && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center bg-slate-900/70 backdrop-blur-md p-6 animate-in fade-in duration-300">
           <div className="bg-white w-full max-w-xl rounded-[3.5rem] p-12 space-y-8 shadow-2xl animate-in zoom-in-95 duration-500">
              <div className="flex justify-between items-center">
                 <h3 className="font-black text-3xl uppercase italic tracking-tighter">Промт: {editingAgent}</h3>
                 <button onClick={() => setEditingAgent(null)} className="text-slate-300 hover:text-slate-900 transition-colors"><X size={36}/></button>
              </div>
              <textarea 
                className="w-full h-64 bg-slate-50 border-4 border-slate-50 p-8 rounded-[2.5rem] font-bold text-slate-700 outline-none focus:border-blue-500 text-lg leading-relaxed shadow-inner" 
                value={agentPrompts[editingAgent as keyof typeof agentPrompts]} 
                onChange={e => {
                  const p = {...agentPrompts, [editingAgent]: e.target.value};
                  setAgentPrompts(p);
                  localStorage.setItem('hypogen_agent_v4', JSON.stringify(p));
                }}
              />
              <button onClick={() => setEditingAgent(null)} className="w-full bg-slate-900 text-white py-6 rounded-3xl font-black uppercase text-xl shadow-2xl hover:bg-slate-800 transition-all active:scale-95">Сохранить</button>
           </div>
        </div>
      )}

      {/* Modal: Column Selector */}
      {showColumnSelector && (
         <div className="fixed inset-0 z-[200] flex items-center justify-center bg-slate-900/70 backdrop-blur-md p-6 animate-in fade-in duration-300">
            <div className="bg-white w-full max-w-5xl rounded-[4rem] p-12 space-y-10 max-h-[90vh] overflow-y-auto shadow-2xl custom-scrollbar">
               <div className="flex justify-between items-center">
                  <h3 className="font-black text-3xl uppercase italic text-center w-full">Конфигурация Таблицы</h3>
                  <button onClick={() => setShowColumnSelector(false)} className="text-slate-300 hover:text-slate-900"><X size={36}/></button>
               </div>
               <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
                  {["title", "platform", ...METRICS_COLUMNS].map(c => (
                    <button 
                      key={c} 
                      onClick={() => setSelectedColumns(prev => prev.includes(c) ? prev.filter(x => x !== c) : [...prev, c])} 
                      className={`p-5 rounded-2xl border-4 text-[10px] font-black uppercase tracking-tight transition-all text-left ${selectedColumns.includes(c) ? 'bg-blue-600 border-blue-600 text-white shadow-xl' : 'bg-white border-slate-50 text-slate-400 hover:border-slate-200'}`}
                    >
                      {COLUMN_NAMES_RU[c] || c}
                    </button>
                  ))}
               </div>
               <button onClick={() => setShowColumnSelector(false)} className="w-full bg-slate-900 text-white py-6 rounded-3xl font-black uppercase text-xl shadow-2xl hover:bg-slate-800 transition-all">Применить</button>
            </div>
         </div>
      )}
    </Layout>
  );
}

function HadiCard({ letter, title, content, color, icon }: any) {
  const styles = { 
    blue: "bg-blue-50/50 border-blue-100 text-blue-900", 
    orange: "bg-orange-50/50 border-orange-100 text-orange-900", 
    green: "bg-green-50/50 border-green-100 text-green-900", 
    purple: "bg-purple-50/50 border-purple-100 text-purple-900" 
  };
  const iconColors = { 
    blue: "bg-blue-600 shadow-blue-100", 
    orange: "bg-orange-600 shadow-orange-100", 
    green: "bg-green-600 shadow-green-100", 
    purple: "bg-purple-600 shadow-purple-100" 
  };
  return (
    <div className={`p-10 rounded-[3.5rem] border-4 ${styles[color as keyof typeof styles]} shadow-sm space-y-8 relative overflow-hidden group hover:scale-[1.03] transition-all duration-500`}>
      <div className="absolute top-0 right-0 -mr-12 -mt-12 text-[12rem] font-black italic opacity-5 group-hover:opacity-10 transition-opacity select-none">{letter}</div>
      <div className="flex items-center gap-6 relative z-10">
        <div className={`p-5 rounded-[1.8rem] text-white shadow-2xl ${iconColors[color as keyof typeof iconColors]} transition-transform group-hover:rotate-12`}>{icon}</div>
        <h4 className="font-black uppercase italic tracking-widest text-2xl">{title}</h4>
      </div>
      <div className="bg-white/80 backdrop-blur-md p-8 rounded-[2rem] min-h-[160px] text-slate-800 font-bold text-xl leading-relaxed relative z-10 shadow-inner border border-white/50">{content || "—"}</div>
    </div>
  );
}
