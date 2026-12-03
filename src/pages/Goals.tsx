
import React, { useState, useEffect } from 'react';
import { Target, Plus, Trophy, ChevronRight, X, Sparkles, CheckCircle2, AlertCircle, HelpCircle, Calendar } from 'lucide-react';
import { useData } from '../DataContext';
import { useSearchParams } from 'react-router-dom';
import { SpeechToTextButton } from '../components/SpeechToTextButton';
import { parseWithNLP } from '../services/api';
import type { ParsedGoal } from '../utils/nlpParser';

export default function Goals() {
  const { goals, addGoal, updateGoal, loading, user, token } = useData();
  const currency = user?.currency || '₹';
  const [searchParams, setSearchParams] = useSearchParams();
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isAddMoneyModalOpen, setIsAddMoneyModalOpen] = useState(false);
  const [selectedGoalId, setSelectedGoalId] = useState<string | null>(null);
  const [addAmount, setAddAmount] = useState(0);
  const [newGoal, setNewGoal] = useState({ title: '', target: 0, current: 0 });

  // NLP & Speech-to-Text states
  const [nlpInput, setNlpInput] = useState('');
  const [isNlpLoading, setIsNlpLoading] = useState(false);
  const [nlpPreview, setNlpPreview] = useState<ParsedGoal | null>(null);
  const [isNlpSaving, setIsNlpSaving] = useState(false);
  const [nlpSuccessMsg, setNlpSuccessMsg] = useState<string | null>(null);
  const [nlpErrorMsg, setNlpErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (searchParams.get('action') === 'new') {
      setIsModalOpen(true);
      const newParams = new URLSearchParams(searchParams);
      newParams.delete('action');
      setSearchParams(newParams);
    }
  }, [searchParams, setSearchParams]);

  const handleNlpParse = async (overrideText?: string) => {
    const text = (overrideText !== undefined ? overrideText : nlpInput).trim();
    if (!text) return;
    setIsNlpLoading(true);
    setNlpErrorMsg(null);
    setNlpSuccessMsg(null);
    try {
      const res = await parseWithNLP(text, 'goal', token);
      if (res.data) {
        setNlpPreview(res.data);
      } else {
        setNlpErrorMsg("Couldn't extract goal details. Please try rephrasing.");
      }
    } catch (err: any) {
      setNlpErrorMsg(err?.message || 'Failed to parse goal input.');
    } finally {
      setIsNlpLoading(false);
    }
  };

  const handleSaveNlpGoal = async () => {
    if (!nlpPreview || isNlpSaving) return;
    if (!nlpPreview.title.trim()) {
      setNlpErrorMsg('Please enter a goal name.');
      return;
    }
    if (!nlpPreview.target || nlpPreview.target <= 0) {
      setNlpErrorMsg('Target savings amount must be greater than 0.');
      return;
    }
    if (nlpPreview.current < 0) {
      setNlpErrorMsg('Initial saved amount cannot be negative.');
      return;
    }
    if (nlpPreview.current > nlpPreview.target) {
      setNlpErrorMsg('Initial saved amount cannot exceed the target amount.');
      return;
    }

    setIsNlpSaving(true);
    setNlpErrorMsg(null);
    try {
      let finalTitle = nlpPreview.title;
      if (nlpPreview.deadline && !finalTitle.includes(nlpPreview.deadline)) {
        finalTitle = `${finalTitle} (${nlpPreview.deadline})`;
      }

      await addGoal({
        title: finalTitle,
        target: Number(nlpPreview.target),
        current: Number(nlpPreview.current || 0)
      });

      setNlpSuccessMsg(`Goal created: "${finalTitle}" with target ${currency}${Number(nlpPreview.target).toLocaleString()}`);
      setNlpPreview(null);
      setNlpInput('');
      setTimeout(() => setNlpSuccessMsg(null), 5000);
    } catch (err: any) {
      setNlpErrorMsg(err?.message || 'Failed to save goal');
    } finally {
      setIsNlpSaving(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newGoal.title || newGoal.target <= 0) return;
    await addGoal(newGoal);
    setIsModalOpen(false);
    setNewGoal({ title: '', target: 0, current: 0 });
  };

  const handleAddMoneySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedGoalId || addAmount <= 0) return;
    const goal = goals.find(g => g.id === selectedGoalId);
    if (goal) {
      await updateGoal(selectedGoalId, { current: goal.current + addAmount });
      setIsAddMoneyModalOpen(false);
      setAddAmount(0);
      setSelectedGoalId(null);
    }
  };

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center">
        <div className="w-12 h-12 border-4 border-indigo-200 border-t-brand-accent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">Financial Goals</h2>
          <p className="text-xs sm:text-sm text-slate-500">Track and fund your dreams with automated savings milestones.</p>
        </div>
        <button 
          onClick={() => setIsModalOpen(true)}
          className="flex items-center gap-2 bg-brand-accent text-white px-4 py-2.5 rounded-xl font-bold shadow-md hover:bg-brand-accent-hover transition-all active:scale-95"
        >
          <Plus size={18} />
          <span>New Goal</span>
        </button>
      </div>

      {/* NLP & Voice Quick Goal Entry Card */}
      <div className="glass-card p-5 border border-indigo-100 bg-gradient-to-br from-indigo-50/40 via-white to-slate-50/60 shadow-md">
        <div className="flex items-center gap-2.5 mb-3">
          <div className="w-8 h-8 rounded-xl bg-brand-accent/10 text-brand-accent flex items-center justify-center font-bold">
            <Sparkles size={18} />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900">NLP & Voice Goal Entry</h3>
            <p className="text-xs text-slate-500">Type or speak your savings goal in natural English or Tamil</p>
          </div>
        </div>

        {/* Input Bar with Speech-to-Text Button */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
          <div className="relative flex-1">
            <input
              type="text"
              placeholder='e.g., "Create a goal to save 50000 rupees for a laptop by March 2027"'
              value={nlpInput}
              onChange={(e) => setNlpInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleNlpParse();
                }
              }}
              className="w-full bg-white border border-slate-200 rounded-xl py-2.5 pl-4 pr-12 text-sm focus:ring-2 focus:ring-brand-accent/20 outline-hidden transition-all shadow-xs"
            />
          </div>

          <div className="flex items-center gap-2 justify-end">
            <SpeechToTextButton
              onTranscript={(transcript) => {
                setNlpInput(transcript);
              }}
            />
            <button
              type="button"
              onClick={() => handleNlpParse()}
              disabled={isNlpLoading || !nlpInput.trim()}
              className="flex items-center gap-2 bg-brand-accent hover:bg-brand-accent-hover disabled:bg-slate-300 text-white px-4 py-2.5 rounded-xl text-xs font-bold transition-all shadow-sm active:scale-95 whitespace-nowrap cursor-pointer"
            >
              <Sparkles size={14} className={isNlpLoading ? 'animate-spin' : ''} />
              <span>{isNlpLoading ? 'Extracting...' : 'Extract & Preview'}</span>
            </button>
          </div>
        </div>

        {/* Example Quick Chips */}
        <div className="mt-3 flex flex-wrap items-center gap-1.5 text-xs">
          <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Try:</span>
          {[
            'Create a goal to save 50000 rupees for a laptop by March 2027.',
            'I want to save 20000 rupees for a vacation by December 2026.',
            'Create an emergency fund goal of 100000 rupees.',
            'Create a goal to save 30000 rupees for a new phone, and I have already saved 5000.'
          ].map((sample) => (
            <button
              key={sample}
              type="button"
              onClick={() => {
                setNlpInput(sample);
                handleNlpParse(sample);
              }}
              className="px-2.5 py-1 bg-white hover:bg-indigo-50 border border-slate-200 hover:border-indigo-300 rounded-lg text-[11px] text-slate-600 hover:text-brand-accent transition-all cursor-pointer font-medium shadow-2xs"
            >
              "{sample}"
            </button>
          ))}
        </div>

        {/* Feedback Toasts */}
        {nlpSuccessMsg && (
          <div className="mt-3 p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-800 flex items-center gap-2 animate-fadeIn">
            <CheckCircle2 size={16} className="text-emerald-600 shrink-0" />
            <span className="font-semibold">{nlpSuccessMsg}</span>
          </div>
        )}
        {nlpErrorMsg && (
          <div className="mt-3 p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-800 flex items-center gap-2 animate-fadeIn">
            <AlertCircle size={16} className="text-rose-600 shrink-0" />
            <span className="font-semibold">{nlpErrorMsg}</span>
          </div>
        )}

        {/* Interactive Goal Preview Card */}
        {nlpPreview && (
          <div className="mt-4 p-4 bg-white rounded-2xl border-2 border-indigo-200 shadow-lg animate-fadeIn">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-3">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-brand-accent bg-indigo-50 px-2 py-0.5 rounded-md">
                  Extracted Goal Preview
                </span>
                <span className="text-xs text-slate-400">Review amounts and deadline before saving</span>
              </div>
              <button
                type="button"
                onClick={() => setNlpPreview(null)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg"
              >
                <X size={16} />
              </button>
            </div>

            {/* Ambiguity notice */}
            {nlpPreview.isAmbiguous && (
              <div className="mb-3 p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900 flex items-center gap-2">
                <HelpCircle size={16} className="text-amber-600 shrink-0" />
                <span>{nlpPreview.ambiguityReason || 'Please enter the missing target savings amount.'}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              {/* Goal Title */}
              <div>
                <label className="block font-bold text-slate-700 mb-1">Goal Name</label>
                <input
                  type="text"
                  value={nlpPreview.title}
                  onChange={(e) => setNlpPreview({ ...nlpPreview, title: e.target.value })}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2 text-xs font-semibold focus:ring-1 focus:ring-brand-accent outline-none"
                  placeholder="e.g., Laptop, Vacation, Emergency Fund"
                  required
                />
              </div>

              {/* Target Amount */}
              <div>
                <label className="block font-bold text-slate-700 mb-1">Target Amount ({currency})</label>
                <input
                  type="number"
                  min="1"
                  step="any"
                  value={nlpPreview.target ?? ''}
                  onChange={(e) => setNlpPreview({ ...nlpPreview, target: e.target.value ? Number(e.target.value) : null, isAmbiguous: false })}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2 text-xs font-semibold focus:ring-1 focus:ring-brand-accent outline-none"
                  placeholder="50000"
                  required
                />
              </div>

              {/* Initial Saved */}
              <div>
                <label className="block font-bold text-slate-700 mb-1">Initial Saved ({currency})</label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={nlpPreview.current}
                  onChange={(e) => setNlpPreview({ ...nlpPreview, current: Number(e.target.value || 0) })}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2 text-xs font-semibold focus:ring-1 focus:ring-brand-accent outline-none"
                  placeholder="0"
                />
              </div>

              {/* Deadline */}
              <div>
                <label className="block font-bold text-slate-700 mb-1">Target Date / Deadline</label>
                <input
                  type="text"
                  value={nlpPreview.deadline || ''}
                  onChange={(e) => setNlpPreview({ ...nlpPreview, deadline: e.target.value })}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2 text-xs font-semibold focus:ring-1 focus:ring-brand-accent outline-none"
                  placeholder="e.g. March 2027 (Optional)"
                />
              </div>

              {/* Action Buttons */}
              <div className="col-span-full flex items-center justify-between pt-2">
                <div className="text-[11px] text-slate-400">
                  {nlpPreview.target && nlpPreview.current > 0 ? (
                    <span>Progress starting at <strong>{Math.round((nlpPreview.current / nlpPreview.target) * 100)}%</strong></span>
                  ) : (
                    <span>Ready to track</span>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setNlpPreview(null)}
                    disabled={isNlpSaving}
                    className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl text-xs transition-colors cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveNlpGoal}
                    disabled={isNlpSaving}
                    className="px-4 py-2 bg-brand-accent hover:bg-brand-accent-hover disabled:bg-slate-400 text-white font-bold rounded-xl text-xs transition-all shadow-md active:scale-95 cursor-pointer"
                  >
                    {isNlpSaving ? 'Saving...' : 'Confirm & Save Goal'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="space-y-6">
          {goals.map((goal) => {
            const current = Number(goal.current || 0);
            const target = Number(goal.target || 1);
            const percent = Math.min(100, (current / target) * 100);
            return (
              <div key={goal.id} className="glass-card p-6 flex flex-col sm:flex-row gap-6">
                <div className="w-20 h-20 bg-indigo-50 rounded-2xl flex items-center justify-center flex-shrink-0">
                  <div className="text-3xl">
                    {goal.title.toLowerCase().includes('laptop') ? '💻' : goal.title.toLowerCase().includes('trip') ? '✈️' : '🎯'}
                  </div>
                </div>
                <div className="flex-1 space-y-4">
                  <div className="flex justify-between items-start">
                    <div>
                      <h3 className="text-lg font-bold text-slate-900">{goal.title}</h3>
                      <p className="text-sm text-slate-500 font-medium">Target: {currency}{target.toLocaleString()}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-xl font-bold text-brand-accent">{Math.round(percent)}%</p>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                      <div 
                        className="h-full bg-brand-accent rounded-full transition-all duration-1000" 
                        style={{ width: `${Math.min(percent, 100)}%` }} 
                      />
                    </div>
                    <div className="flex justify-between items-center">
                      <p className="text-xs font-bold text-slate-600">{currency}{current.toLocaleString()} saved</p>
                      <button 
                        onClick={() => {
                          setSelectedGoalId(goal.id);
                          setIsAddMoneyModalOpen(true);
                        }}
                        className="text-brand-accent font-bold text-xs hover:underline cursor-pointer"
                      >
                        Add Money
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <div className="space-y-6">
          <div className="glass-card p-8 bg-slate-900 text-white border-none shadow-xl relative overflow-hidden">
             <div className="absolute top-0 right-0 w-32 h-32 bg-brand-accent/20 rounded-full blur-3xl" />
             <div className="relative z-10 flex flex-col h-full">
               <div className="flex items-center gap-3 mb-6">
                  <div className="w-12 h-12 bg-white/10 rounded-xl flex items-center justify-center text-white">
                     <Trophy size={24} />
                  </div>
                  <h4 className="text-lg font-bold">Goal Analysis</h4>
               </div>
               <p className="text-slate-300 text-sm font-medium leading-relaxed mb-8">
                 You're on track! Based on your current monthly savings, you will reach your "Laptop Purchase" goal in 3 months.
               </p>
               <div className="mt-auto flex justify-between items-end">
                  <div>
                    <p className="text-xs text-slate-400 font-bold uppercase tracking-wider mb-1">Savings Velocity</p>
                    <p className="text-2xl font-bold text-emerald-400">+12.5%</p>
                  </div>
                  <button className="bg-white/10 hover:bg-white/20 text-white px-4 py-2 rounded-lg font-bold text-xs transition-colors">
                    View Details
                  </button>
               </div>
             </div>
          </div>

          <div 
            onClick={() => setIsModalOpen(true)}
            className="glass-card p-8 border-2 border-dashed border-slate-200 bg-transparent flex flex-col items-center justify-center py-12 gap-4 group cursor-pointer hover:border-brand-accent hover:bg-indigo-50/20 transition-all"
          >
            <div className="w-12 h-12 rounded-full bg-slate-100 flex items-center justify-center text-slate-400 group-hover:bg-brand-accent group-hover:text-white transition-all">
               <Plus size={24} />
            </div>
            <div className="text-center">
              <h5 className="font-bold text-slate-900">Add New Goal</h5>
              <p className="text-xs text-slate-500 font-medium">Small steps lead to big milestones.</p>
            </div>
          </div>
        </div>
      </div>

      {/* Add Money Modal */}
      {isAddMoneyModalOpen && (
        <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-sm shadow-2xl overflow-hidden">
            <div className="p-6 border-b border-slate-100 flex justify-between items-center bg-slate-50/50">
               <h3 className="text-lg font-bold text-slate-900">Add Savings</h3>
               <button onClick={() => setIsAddMoneyModalOpen(false)} className="p-2 hover:bg-slate-100 rounded-lg transition-colors text-slate-500">
                 <X size={20} />
               </button>
            </div>
            <form onSubmit={handleAddMoneySubmit} className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1">Amount ({currency})</label>
                <input 
                  type="number" 
                  required
                  autoFocus
                  placeholder="0"
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-sm focus:ring-2 focus:ring-brand-accent/20 outline-hidden"
                  value={addAmount || ''}
                  onChange={(e) => setAddAmount(Number(e.target.value))}
                />
              </div>
              <button 
                type="submit"
                className="w-full bg-brand-accent text-white py-3 rounded-xl font-bold shadow-lg hover:bg-brand-accent-hover transition-all active:scale-95"
              >
                Add Savings
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Add Goal Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-md shadow-2xl overflow-hidden">
            <div className="p-6 border-b border-slate-100 flex justify-between items-center bg-slate-50/50">
               <h3 className="text-lg font-bold text-slate-900">Set Financial Goal</h3>
               <button onClick={() => setIsModalOpen(false)} className="p-2 hover:bg-slate-100 rounded-lg transition-colors text-slate-500">
                 <X size={20} />
               </button>
            </div>
            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1">Goal Name</label>
                <input 
                  type="text" 
                  required
                  placeholder="e.g. New Laptop, Trip to Goa"
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-sm focus:ring-2 focus:ring-brand-accent/20 outline-hidden"
                  value={newGoal.title}
                  onChange={(e) => setNewGoal({ ...newGoal, title: e.target.value })}
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-semibold text-slate-700 mb-1">Target Amount ({currency})</label>
                  <input 
                    type="number" 
                    required
                    placeholder="0"
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-sm focus:ring-2 focus:ring-brand-accent/20 outline-hidden"
                    value={newGoal.target || ''}
                    onChange={(e) => setNewGoal({ ...newGoal, target: Number(e.target.value) })}
                  />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-slate-700 mb-1">Initial Savings ({currency})</label>
                  <input 
                    type="number" 
                    required
                    placeholder="0"
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-sm focus:ring-2 focus:ring-brand-accent/20 outline-hidden"
                    value={newGoal.current || ''}
                    onChange={(e) => setNewGoal({ ...newGoal, current: Number(e.target.value) })}
                  />
                </div>
              </div>
              <button 
                type="submit"
                className="w-full bg-brand-accent text-white py-3 rounded-xl font-bold shadow-lg hover:bg-brand-accent-hover transition-all active:scale-95"
              >
                Create Goal
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
