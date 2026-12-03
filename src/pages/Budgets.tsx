
import React, { useState, useEffect } from 'react';
import { Wallet, Plus, AlertTriangle, CheckCircle2, ChevronRight, X, Edit2, Trash2, Sparkles, AlertCircle, HelpCircle, Info } from 'lucide-react';
import { useData } from '../DataContext';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { Category } from '../types';
import { SpeechToTextButton } from '../components/SpeechToTextButton';
import { parseWithNLP } from '../services/api';
import type { ParsedBudget } from '../utils/nlpParser';

function cn(...inputs: any[]) {
  return inputs.filter(Boolean).join(' ');
}

export default function Budgets() {
  const { budgets, updateBudget, deleteBudget, loading, user, token } = useData();
  const currency = user?.currency || '₹';
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [newBudget, setNewBudget] = useState<{ category: Category | string; limit: number }>({ category: 'Food', limit: 0 });

  // NLP & Speech-to-Text states
  const [nlpInput, setNlpInput] = useState('');
  const [isNlpLoading, setIsNlpLoading] = useState(false);
  const [nlpPreview, setNlpPreview] = useState<ParsedBudget | null>(null);
  const [isNlpSaving, setIsNlpSaving] = useState(false);
  const [nlpSuccessMsg, setNlpSuccessMsg] = useState<string | null>(null);
  const [nlpErrorMsg, setNlpErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (searchParams.get('action') === 'new') {
      setIsModalOpen(true);
      setIsEditing(false);
      setNewBudget({ category: 'Food', limit: 0 });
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
      const res = await parseWithNLP(text, 'budget', token);
      if (res.data) {
        setNlpPreview(res.data);
      } else {
        setNlpErrorMsg("Couldn't extract budget details. Please try rephrasing.");
      }
    } catch (err: any) {
      setNlpErrorMsg(err?.message || 'Failed to parse budget input.');
    } finally {
      setIsNlpLoading(false);
    }
  };

  const handleSaveNlpBudget = async () => {
    if (!nlpPreview || isNlpSaving) return;
    if (!nlpPreview.limit || nlpPreview.limit <= 0) {
      setNlpErrorMsg('Budget limit must be greater than 0.');
      return;
    }

    setIsNlpSaving(true);
    setNlpErrorMsg(null);
    try {
      await updateBudget({
        category: nlpPreview.category,
        limit: Number(nlpPreview.limit)
      });

      const existing = budgets.find(b => b.category.toLowerCase() === nlpPreview.category.toLowerCase());
      if (existing) {
        setNlpSuccessMsg(`Updated ${nlpPreview.category} budget limit to ${currency}${Number(nlpPreview.limit).toLocaleString()}`);
      } else {
        setNlpSuccessMsg(`Created ${nlpPreview.category} budget with limit ${currency}${Number(nlpPreview.limit).toLocaleString()}`);
      }

      setNlpPreview(null);
      setNlpInput('');
      setTimeout(() => setNlpSuccessMsg(null), 5000);
    } catch (err: any) {
      setNlpErrorMsg(err?.message || 'Failed to save budget');
    } finally {
      setIsNlpSaving(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newBudget.limit <= 0) return;
    await updateBudget(newBudget);
    setIsModalOpen(false);
    setIsEditing(false);
    setNewBudget({ category: 'Food', limit: 0 });
  };

  const handleEdit = (budget: any) => {
    setNewBudget({ category: budget.category, limit: budget.limit });
    setIsEditing(true);
    setIsModalOpen(true);
  };

  const handleDelete = async (category: string) => {
    await deleteBudget(category);
  };

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center">
        <div className="w-12 h-12 border-4 border-indigo-200 border-t-brand-accent rounded-full animate-spin" />
      </div>
    );
  }

  // Helper: check if nlpPreview category matches an existing budget
  const matchingExistingBudget = nlpPreview
    ? budgets.find(b => b.category.toLowerCase() === nlpPreview.category.toLowerCase())
    : null;

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">Manage Budgets</h2>
          <p className="text-xs sm:text-sm text-slate-500">Set and track category limits to prevent overspending.</p>
        </div>
        <button 
          onClick={() => setIsModalOpen(true)}
          className="flex items-center gap-2 bg-brand-accent text-white px-4 py-2.5 rounded-xl font-bold shadow-md hover:bg-brand-accent-hover transition-all active:scale-95"
        >
          <Plus size={18} />
          <span>New Budget</span>
        </button>
      </div>

      {/* NLP & Voice Quick Budget Entry Card */}
      <div className="glass-card p-5 border border-indigo-100 bg-gradient-to-br from-indigo-50/40 via-white to-slate-50/60 shadow-md">
        <div className="flex items-center gap-2.5 mb-3">
          <div className="w-8 h-8 rounded-xl bg-brand-accent/10 text-brand-accent flex items-center justify-center font-bold">
            <Sparkles size={18} />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900">NLP & Voice Budget Entry</h3>
            <p className="text-xs text-slate-500">Type or speak your budget allocation in natural English or Tamil</p>
          </div>
        </div>

        {/* Input Bar with Speech-to-Text Button */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
          <div className="relative flex-1">
            <input
              type="text"
              placeholder='e.g., "Set my food budget to 5000 rupees for this month" or "Increase my grocery budget to 4000"'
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
            'Set my food budget to 5000 rupees for this month.',
            'Create a monthly transport budget of 2000 rupees.',
            'Set my entertainment budget to 1500 rupees for November 2026.',
            'Set my total monthly budget to 15000 rupees.',
            'Increase my grocery budget to 4000 rupees for this month.'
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

        {/* Interactive Budget Preview Card */}
        {nlpPreview && (
          <div className="mt-4 p-4 bg-white rounded-2xl border-2 border-indigo-200 shadow-lg animate-fadeIn">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-3">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-brand-accent bg-indigo-50 px-2 py-0.5 rounded-md">
                  Extracted Budget Preview
                </span>
                <span className="text-xs text-slate-400">Review and confirm allocation</span>
              </div>
              <button
                type="button"
                onClick={() => setNlpPreview(null)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg"
              >
                <X size={16} />
              </button>
            </div>

            {/* Total Budget Notice or Existing Budget Alert */}
            {nlpPreview.isTotalBudget && (
              <div className="mb-3 p-3 bg-indigo-50 border border-indigo-200 rounded-xl text-xs text-brand-accent flex items-center gap-2">
                <Info size={16} className="shrink-0" />
                <span>Total monthly budget detected. You can apply it to a category below or manage it as an overall budget.</span>
              </div>
            )}
            {matchingExistingBudget && (
              <div className="mb-3 p-3 bg-blue-50 border border-blue-200 rounded-xl text-xs text-blue-900 flex items-center gap-2">
                <Info size={16} className="text-blue-600 shrink-0" />
                <span>
                  <strong>Update notice:</strong> A budget for <strong>{nlpPreview.category}</strong> already exists (Current Limit: {currency}{matchingExistingBudget.limit.toLocaleString()}). Saving will update it to {currency}{Number(nlpPreview.limit || 0).toLocaleString()}.
                </span>
              </div>
            )}
            {nlpPreview.isAmbiguous && (
              <div className="mb-3 p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900 flex items-center gap-2">
                <HelpCircle size={16} className="text-amber-600 shrink-0" />
                <span>{nlpPreview.ambiguityReason || 'Please enter the missing budget amount limit.'}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              {/* Category */}
              <div>
                <label className="block font-bold text-slate-700 mb-1">Category</label>
                <select
                  value={nlpPreview.category}
                  onChange={(e) => setNlpPreview({ ...nlpPreview, category: e.target.value as Category })}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2 text-xs font-semibold focus:ring-1 focus:ring-brand-accent outline-none cursor-pointer"
                >
                  <option value="Food">Food / Groceries</option>
                  <option value="Travel">Travel / Transport</option>
                  <option value="Shopping">Shopping</option>
                  <option value="Entertainment">Entertainment</option>
                  <option value="Utilities">Utilities</option>
                  <option value="Investment">Investment</option>
                  <option value="Salary">Salary</option>
                  <option value="Others">Others / Overall</option>
                </select>
              </div>

              {/* Limit Amount */}
              <div>
                <label className="block font-bold text-slate-700 mb-1">Budget Limit ({currency})</label>
                <input
                  type="number"
                  min="1"
                  step="any"
                  value={nlpPreview.limit ?? ''}
                  onChange={(e) => setNlpPreview({ ...nlpPreview, limit: e.target.value ? Number(e.target.value) : null, isAmbiguous: false })}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2 text-xs font-semibold focus:ring-1 focus:ring-brand-accent outline-none"
                  placeholder="5000"
                  required
                />
              </div>

              {/* Period */}
              <div>
                <label className="block font-bold text-slate-700 mb-1">Period</label>
                <input
                  type="text"
                  value={nlpPreview.period}
                  onChange={(e) => setNlpPreview({ ...nlpPreview, period: e.target.value })}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2 text-xs font-semibold focus:ring-1 focus:ring-brand-accent outline-none"
                  placeholder="This Month"
                />
              </div>

              {/* Action Buttons */}
              <div className="col-span-full flex items-center justify-between pt-2">
                <div className="text-[11px] text-slate-400">
                  <span>Action: <strong>{matchingExistingBudget ? 'Update existing budget' : 'Create new budget'}</strong></span>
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
                    onClick={handleSaveNlpBudget}
                    disabled={isNlpSaving}
                    className="px-4 py-2 bg-brand-accent hover:bg-brand-accent-hover disabled:bg-slate-400 text-white font-bold rounded-xl text-xs transition-all shadow-md active:scale-95 cursor-pointer"
                  >
                    {isNlpSaving ? 'Saving...' : matchingExistingBudget ? 'Confirm & Update Budget' : 'Confirm & Save Budget'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {budgets.map((budget) => {
          const spent = Number(budget.spent || 0);
          const limit = Number(budget.limit || 1);
          const percent = limit > 0 ? (spent / limit) * 100 : 0;
          let color = 'bg-brand-accent';
          if (percent > 100) color = 'bg-rose-500';
          else if (percent > 80) color = 'bg-amber-500';

          return (
            <div key={budget.category} className={cn(
              "glass-card p-6 border-t-4 transition-all duration-300",
              percent >= 100 ? "border-t-rose-500 shadow-lg shadow-rose-100" : 
              percent >= 85 ? "border-t-amber-500" : "border-t-transparent"
            )}>
              <div className="flex justify-between items-start mb-6">
                <div className="flex items-center gap-3">
                  <div className={cn(
                    "w-10 h-10 rounded-xl flex items-center justify-center transition-colors",
                    percent >= 100 ? "bg-rose-50 text-rose-600" : 
                    percent >= 85 ? "bg-amber-50 text-amber-600" : "bg-slate-100 text-slate-600"
                  )}>
                    <Wallet size={20} />
                  </div>
                  <div>
                    <h4 className="font-bold text-slate-900">{budget.category}</h4>
                    <p className="text-xs text-slate-500">Scheduled Monthly</p>
                  </div>
                </div>
                <div className={cn(
                  "px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-widest",
                  percent >= 100 ? "bg-rose-100 text-rose-600" : 
                  percent >= 85 ? "bg-amber-100 text-amber-600" : "bg-emerald-100 text-emerald-600"
                )}>
                  {Math.round(isNaN(percent) ? 0 : percent)}%
                </div>
              </div>

              <div className="space-y-4">
                <div className="flex justify-between text-sm mb-1">
                  <span className="text-slate-500 font-medium">Spent {currency}{spent.toLocaleString()}</span>
                  <span className="font-bold text-slate-900">{currency}{limit.toLocaleString()}</span>
                </div>
                <div className="h-2.5 bg-slate-100 rounded-full overflow-hidden">
                  <div 
                    className={cn(
                      "h-full rounded-full transition-all duration-1000",
                      percent >= 100 ? "bg-rose-500" : 
                      percent >= 85 ? "bg-amber-500" : "bg-indigo-600"
                    )} 
                    style={{ width: `${Math.min(isNaN(percent) ? 0 : percent, 100)}%` }} 
                  />
                </div>
                <div className="flex justify-between items-center mt-4 pt-4 border-t border-slate-50">
                  <div className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-widest">
                    {percent >= 100 ? (
                      <>
                        <AlertTriangle size={14} className="text-rose-500" />
                        <span className="text-rose-500">Critical Breach</span>
                      </>
                    ) : percent >= 85 ? (
                      <>
                        <AlertTriangle size={14} className="text-amber-500" />
                        <span className="text-amber-500">Warning Zone</span>
                      </>
                    ) : (
                      <>
                        <CheckCircle2 size={14} className="text-emerald-500" />
                        <span className="text-emerald-500">Safe Zone</span>
                      </>
                    )}
                  </div>
                  
                  <div className="flex items-center gap-2">
                    <button 
                      onClick={() => handleEdit(budget)}
                      className="text-slate-400 hover:text-indigo-600 transition-colors p-1 cursor-pointer" 
                      title="Edit Budget"
                    >
                      <Edit2 size={16} />
                    </button>
                    <button 
                      onClick={() => handleDelete(budget.category)}
                      className="text-slate-400 hover:text-rose-600 transition-colors p-1 cursor-pointer" 
                      title="Delete Budget"
                    >
                      <Trash2 size={16} />
                    </button>
                    <button 
                      onClick={() => navigate(`/transactions?category=${encodeURIComponent(budget.category)}`)}
                      className="text-slate-400 hover:text-indigo-600 transition-colors p-1 cursor-pointer"
                      title="View Transactions"
                    >
                      <ChevronRight size={18} />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Add Budget Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-md shadow-2xl overflow-hidden">
            <div className="p-6 border-b border-slate-100 flex justify-between items-center bg-slate-50/50">
               <h3 className="text-lg font-bold text-slate-900">{isEditing ? 'Edit Budget' : 'Set New Budget'}</h3>
               <button onClick={() => setIsModalOpen(false)} className="p-2 hover:bg-slate-100 rounded-lg transition-colors text-slate-500">
                 <X size={20} />
               </button>
            </div>
            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1">Category</label>
                <select 
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-sm focus:ring-2 focus:ring-brand-accent/20 outline-hidden disabled:opacity-50 disabled:cursor-not-allowed"
                  value={newBudget.category}
                  onChange={(e) => setNewBudget({ ...newBudget, category: e.target.value })}
                  disabled={isEditing}
                >
                  <option>Food</option>
                  <option>Travel</option>
                  <option>Shopping</option>
                  <option>Entertainment</option>
                  <option>Utilities</option>
                  <option>Others</option>
                </select>
              </div>
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1">Monthly Limit ({currency})</label>
                <input 
                  type="number" 
                  required
                  placeholder="e.g. 5000"
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-sm focus:ring-2 focus:ring-brand-accent/20 outline-hidden"
                  value={newBudget.limit || ''}
                  onChange={(e) => setNewBudget({ ...newBudget, limit: Number(e.target.value) })}
                />
              </div>
              <button 
                type="submit"
                className="w-full bg-brand-accent text-white py-3 rounded-xl font-bold shadow-lg shadow-indigo-100 hover:bg-brand-accent-hover transition-all active:scale-95"
              >
                {isEditing ? 'Update Budget' : 'Create Budget'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

