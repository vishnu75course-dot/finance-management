
import React, { useState, useEffect, useMemo } from 'react';
import { Search, Filter, Plus, Trash2, ArrowUpRight, ArrowDownRight, X, Edit2, Sparkles, CheckCircle2, HelpCircle, AlertCircle } from 'lucide-react';
import Tesseract from 'tesseract.js';
import { useData } from '../DataContext';
import { Transaction, Category } from '../types';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { SpeechToTextButton } from '../components/SpeechToTextButton';
import { parseWithNLP } from '../services/api';
import type { ParsedTransaction, ParsedReceipt } from '../utils/nlpParser';
import { parseReceiptOCR } from '../utils/nlpParser';

export default function Transactions() {
  const { transactions, addTransaction, updateTransaction, deleteTransaction, loading, user, token } = useData();
  const currency = user?.currency || '₹';
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [searchTerm, setSearchTerm] = useState('');
  const [filterType, setFilterType] = useState<'all' | 'income' | 'expense'>('all');
  const [filterCategory, setFilterCategory] = useState<string>('all');
  const [filterMonth, setFilterMonth] = useState<string>('all');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [filterTab, setFilterTab] = useState<'month' | 'category'>('month');
  const [editingTxId, setEditingTxId] = useState<string | null>(null);

  // NLP & Speech-to-Text states
  const [nlpInput, setNlpInput] = useState('');
  const [isNlpLoading, setIsNlpLoading] = useState(false);
  const [nlpPreview, setNlpPreview] = useState<ParsedTransaction | null>(null);
  const [isNlpSaving, setIsNlpSaving] = useState(false);
  const [nlpSuccessMsg, setNlpSuccessMsg] = useState<string | null>(null);
  const [nlpErrorMsg, setNlpErrorMsg] = useState<string | null>(null);
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [receiptPreviewUrl, setReceiptPreviewUrl] = useState<string | null>(null);
  const [lastSavedMonthKey, setLastSavedMonthKey] = useState<string | null>(null); // tracks if last OCR save was historical
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  // Standardized month key helper
  const getMonthKey = React.useCallback((dateStr: string) => {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return 'Current';
    const month = d.toLocaleString('en-US', { month: 'short' });
    const year = d.getFullYear().toString().slice(-2);
    return `${month} ${year}`;
  }, []);

  const [newTx, setNewTx] = useState<Omit<Transaction, 'id'>>({
    title: '',
    amount: 0,
    type: 'expense',
    category: 'Food',
    date: new Date().toISOString().split('T')[0]
  });

  // Get unique categories for filtering
  const categories = useMemo(() => {
    const cats = new Set(transactions.map(t => t.category).filter(Boolean));
    return Array.from(cats).sort();
  }, [transactions]);

  // Get unique months for filtering
  const monthOptions = useMemo(() => {
    const list = transactions.map(t => {
      const d = new Date(t.date || Date.now());
      const validDate = isNaN(d.getTime()) ? new Date() : d;
      return {
        label: getMonthKey(t.date || validDate.toISOString()),
        timestamp: new Date(validDate.getFullYear(), validDate.getMonth(), 1).getTime()
      };
    });
    
    const unique = Array.from(new Map<string, number>(list.map(item => [item.label, item.timestamp])).entries())
      .sort((a, b) => b[1] - a[1]);
      
    return unique.map(([label]) => label);
  }, [transactions, getMonthKey]);

  useEffect(() => {
    if (searchParams.get('action') === 'new') {
      setIsModalOpen(true);
      const newParams = new URLSearchParams(searchParams);
      newParams.delete('action');
      setSearchParams(newParams);
    }
    
    const typeParam = searchParams.get('type');
    if (typeParam === 'income' || typeParam === 'expense') {
      setFilterType(typeParam);
    }

    const catParam = searchParams.get('category');
    if (catParam) {
      setFilterCategory(catParam);
    }
  }, [searchParams, setSearchParams]);

  const filtered = transactions.filter(t => {
    const title = t.title || (t as any).description || '';
    const matchesSearch = title.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesType = filterType === 'all' || t.type === filterType;
    const matchesCategory = filterCategory === 'all' || t.category === filterCategory;
    
    const txMonth = getMonthKey(t.date || '');
    const matchesMonth = filterMonth === 'all' || txMonth === filterMonth;
    
    return matchesSearch && matchesType && matchesCategory && matchesMonth;
  }).sort((a, b) => new Date(b.date || 0).getTime() - new Date(a.date || 0).getTime());

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTx.title || newTx.amount <= 0) return;
    
    if (editingTxId) {
      await updateTransaction(editingTxId, newTx);
    } else {
      await addTransaction(newTx);
    }
    
    setIsModalOpen(false);
    setEditingTxId(null);
    setNewTx({
      title: '',
      amount: 0,
      type: 'expense',
      category: 'Food',
      date: new Date().toISOString().split('T')[0]
    });
  };

  const handleEdit = (tx: Transaction) => {
    setNewTx({
      title: tx.title,
      amount: tx.amount,
      type: tx.type,
      category: tx.category,
      date: tx.date
    });
    setEditingTxId(tx.id);
    setIsModalOpen(true);
  };

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center">
        <div className="w-12 h-12 border-4 border-indigo-200 border-t-brand-accent rounded-full animate-spin" />
      </div>
    );
  }

  const handleNlpParse = async (overrideText?: string) => {
    const text = (overrideText !== undefined ? overrideText : nlpInput).trim();
    if (!text) return;
    setIsNlpLoading(true);
    setNlpErrorMsg(null);
    setNlpSuccessMsg(null);
    try {
      const res = await parseWithNLP(text, 'transaction', token);
      if (res.data) {
        setNlpPreview(res.data);
      } else {
        setNlpErrorMsg("Couldn't extract transaction details. Please try rephrasing.");
      }
    } catch (err: any) {
      setNlpErrorMsg(err?.message || 'Failed to parse input.');
    } finally {
      setIsNlpLoading(false);
    }
  };

  const handleReceiptFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setReceiptFile(file);
    setReceiptPreviewUrl(URL.createObjectURL(file));
    setIsNlpLoading(true);
    setNlpErrorMsg(null);
    try {
      const result = await Tesseract.recognize(file, 'eng+hin', { logger: m => console.log(m) });
      const ocrText = result?.data?.text ?? '';
      if (!ocrText.trim()) {
        setNlpErrorMsg('No text could be read from this image. Please try a clearer photo.');
        return;
      }
      // Use dedicated receipt parser (not the generic NLP path)
      const parsed: ParsedReceipt = parseReceiptOCR(ocrText);
      console.debug('[Receipt OCR]', { ocrText, parsed });
      // Surface warnings for unclear fields so the user knows to review them
      const warnings: string[] = [];
      if (parsed.amountUnclear || parsed.amount === null) {
        warnings.push('Amount could not be confidently identified — please verify.');
      }
      if (parsed.dateUnclear) {
        warnings.push('Date could not be reliably read — please verify.');
      }
      setNlpPreview(parsed);
      if (warnings.length > 0) setNlpErrorMsg(warnings.join(' '));
    } catch (err: any) {
      setNlpErrorMsg(err?.message || 'Failed to process receipt.');
    } finally {
      setIsNlpLoading(false);
    }
  };

  const handleSaveNlpTransaction = async () => {
    if (!nlpPreview || isNlpSaving) return;
    if (!nlpPreview.type) {
      setNlpErrorMsg('Please select whether this is an Income or Expense.');
      return;
    }
    if (!nlpPreview.amount || nlpPreview.amount <= 0) {
      setNlpErrorMsg('Please enter a valid amount greater than 0.');
      return;
    }

    setIsNlpSaving(true);
    setNlpErrorMsg(null);
    try {
      const savedDate = nlpPreview.date; // e.g. "2024-04-24"
      await addTransaction({
        title: nlpPreview.title || (nlpPreview.type === 'income' ? 'Income' : 'Expense'),
        amount: Number(nlpPreview.amount),
        type: nlpPreview.type,
        category: nlpPreview.category,
        date: savedDate
      });

      // Signal Dashboard to auto-select the saved transaction's reporting month
      const now = new Date();
      const txDate = new Date(savedDate);
      const txMonthKey = `${txDate.getFullYear()}-${String(txDate.getMonth() + 1).padStart(2, '0')}`;
      const currentMonthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
      const isHistorical = txMonthKey !== currentMonthKey;
      // Store month key so Dashboard auto-switches to the right period
      localStorage.setItem('ff_dashboard_month', isHistorical ? txMonthKey : 'current');
      setLastSavedMonthKey(isHistorical ? txMonthKey : null);

      const monthLabel = txDate.toLocaleString('en-US', { month: 'long', year: 'numeric' });
      const hint = isHistorical
        ? ` — Switch to "${monthLabel}" on the Dashboard to see it.`
        : '';
      setNlpSuccessMsg(`✓ Saved: ${nlpPreview.title} (${currency}${Number(nlpPreview.amount).toLocaleString()})${hint}`);
      setNlpPreview(null);
      setNlpInput('');
      setReceiptFile(null);
      setReceiptPreviewUrl(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      setTimeout(() => { setNlpSuccessMsg(null); setLastSavedMonthKey(null); }, 8000);
    } catch (err: any) {
      setNlpErrorMsg(err?.message || 'Failed to save transaction');
    } finally {
      setIsNlpSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">Transactions</h2>
          <p className="text-xs sm:text-sm text-slate-500">Manage your income, expenses, and automated entries.</p>
        </div>
        <button 
          onClick={() => setIsModalOpen(true)}
          className="flex items-center gap-2 bg-brand-accent text-white px-4 py-2.5 rounded-xl font-bold shadow-md hover:bg-brand-accent-hover transition-all active:scale-95"
        >
          <Plus size={18} />
          <span>Add Transaction</span>
        </button>
      </div>

      {/* NLP & Voice Quick Entry Card */}
      <div className="glass-card p-5 border border-indigo-100 bg-gradient-to-br from-indigo-50/40 via-white to-slate-50/60 shadow-md">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-brand-accent/10 text-brand-accent flex items-center justify-center font-bold">
              <Sparkles size={18} />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">NLP & Voice Quick Entry</h3>
              <p className="text-xs text-slate-500">Type or speak naturally in English or Tamil to record any transaction</p>
            </div>
          </div>
        </div>

        {/* Input Bar with Voice Button */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
          <div className="relative flex-1">
            <input
              type="text"
              placeholder='e.g., "I spent 500 rupees on petrol yesterday" or "Salary 15000"'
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
                // Pre-fills editable text without auto-saving immediately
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
              {/* Scan Receipt Button */}
              <button
                type="button"
                onClick={() => {
                  if (fileInputRef.current) fileInputRef.current.value = '';
                  fileInputRef.current?.click();
                }}
                className="flex items-center gap-2 bg-brand-accent hover:bg-brand-accent-hover disabled:bg-slate-300 text-white px-4 py-2.5 rounded-xl text-xs font-bold transition-all shadow-sm active:scale-95 whitespace-nowrap cursor-pointer"
                disabled={isNlpLoading}
              >
                <Sparkles size={14} className={isNlpLoading ? 'animate-spin' : ''} />
                <span>{isNlpLoading ? 'Processing...' : 'Scan Receipt'}</span>
              </button>
              <input
                type="file"
                accept="image/*"
                ref={fileInputRef}
                style={{ display: 'none' }}
                onChange={handleReceiptFileChange}
              />
          </div>
        </div>

        {/* Example Quick Chips */}
        <div className="mt-3 flex flex-wrap items-center gap-1.5 text-xs">
          <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Try:</span>
          {[
            'I received 15000 rupees as salary.',
            'I spent 500 rupees on petrol yesterday.',
            'Add an income of 2000 from freelancing.',
            'I spent 120 rupees on groceries using UPI.'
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
            <span className="font-semibold flex-1">{nlpSuccessMsg}</span>
            {lastSavedMonthKey && (
              <button
                onClick={() => navigate('/dashboard')}
                className="ml-auto px-3 py-1.5 bg-emerald-600 text-white text-[10px] font-black uppercase tracking-wider rounded-lg hover:bg-emerald-700 transition-colors shrink-0 whitespace-nowrap"
              >
                View on Dashboard →
              </button>
            )}
          </div>
        )}
        {nlpErrorMsg && (
          <div className="mt-3 p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-800 flex items-center gap-2 animate-fadeIn">
            <AlertCircle size={16} className="text-rose-600 shrink-0" />
            <span className="font-semibold">{nlpErrorMsg}</span>
          </div>
        )}

        {/* Interactive NLP Preview Card */}
        {nlpPreview && (
          <div className="mt-4 p-4 bg-white rounded-2xl border-2 border-indigo-200 shadow-lg animate-fadeIn">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-3">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-brand-accent bg-indigo-50 px-2 py-0.5 rounded-md">
                  Extracted Preview
                </span>
                <span className="text-xs text-slate-400">Review and edit before saving</span>
              </div>
              <button
                type="button"
                onClick={() => setNlpPreview(null)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg"
              >
                <X size={16} />
              </button>
            </div>

            {/* Ambiguous Intent Clarification Alert */}
            {nlpPreview.typeUnclear && (
              <div className="mb-3 p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <HelpCircle size={16} className="text-amber-600 shrink-0" />
                  <span className="font-semibold">Intent unclear: Is this an Income or Expense?</span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setNlpPreview({ ...nlpPreview, type: 'income', typeUnclear: false })}
                    className="px-3 py-1 bg-emerald-600 text-white rounded-lg font-bold text-xs hover:bg-emerald-700 transition-colors"
                  >
                    Set as Income
                  </button>
                  <button
                    type="button"
                    onClick={() => setNlpPreview({ ...nlpPreview, type: 'expense', typeUnclear: false })}
                    className="px-3 py-1 bg-rose-600 text-white rounded-lg font-bold text-xs hover:bg-rose-700 transition-colors"
                  >
                    Set as Expense
                  </button>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              {/* Type Switcher */}
              <div>
                <label className="block font-bold text-slate-700 mb-1">Type</label>
                <div className="flex bg-slate-100 p-1 rounded-xl">
                  <button
                    type="button"
                    onClick={() => setNlpPreview({ ...nlpPreview, type: 'income', typeUnclear: false })}
                    className={`flex-1 py-1.5 rounded-lg font-bold transition-all ${
                      nlpPreview.type === 'income' ? 'bg-white text-emerald-600 shadow-xs' : 'text-slate-500'
                    }`}
                  >
                    Income
                  </button>
                  <button
                    type="button"
                    onClick={() => setNlpPreview({ ...nlpPreview, type: 'expense', typeUnclear: false })}
                    className={`flex-1 py-1.5 rounded-lg font-bold transition-all ${
                      nlpPreview.type === 'expense' ? 'bg-white text-rose-600 shadow-xs' : 'text-slate-500'
                    }`}
                  >
                    Expense
                  </button>
                </div>
              </div>

              {/* Amount Input */}
              <div>
                <label className="block font-bold text-slate-700 mb-1">Amount ({currency})</label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={nlpPreview.amount ?? ''}
                  onChange={(e) => setNlpPreview({ ...nlpPreview, amount: e.target.value ? Number(e.target.value) : null })}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2 text-xs font-semibold focus:ring-1 focus:ring-brand-accent outline-none"
                  placeholder="0.00"
                  required
                />
              </div>

              {/* Category */}
              <div>
                <label className="block font-bold text-slate-700 mb-1">Category</label>
                <select
                  value={nlpPreview.category}
                  onChange={(e) => setNlpPreview({ ...nlpPreview, category: e.target.value as Category })}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2 text-xs font-semibold focus:ring-1 focus:ring-brand-accent outline-none cursor-pointer"
                >
                  <option value="Food">Food</option>
                  <option value="Travel">Travel</option>
                  <option value="Shopping">Shopping</option>
                  <option value="Salary">Salary</option>
                  <option value="Entertainment">Entertainment</option>
                  <option value="Utilities">Utilities</option>
                  <option value="Investment">Investment</option>
                  <option value="Others">Others</option>
                </select>
              </div>

              {/* Date */}
              <div>
                <label className="block font-bold text-slate-700 mb-1">Date</label>
                <input
                  type="date"
                  value={nlpPreview.date}
                  onChange={(e) => setNlpPreview({ ...nlpPreview, date: e.target.value })}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2 text-xs font-semibold focus:ring-1 focus:ring-brand-accent outline-none"
                  required
                />
              </div>

              {/* Description / Title */}
              <div className="sm:col-span-2">
                <label className="block font-bold text-slate-700 mb-1">Title / Description</label>
                <input
                  type="text"
                  value={nlpPreview.title}
                  onChange={(e) => setNlpPreview({ ...nlpPreview, title: e.target.value })}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2 text-xs font-semibold focus:ring-1 focus:ring-brand-accent outline-none"
                  placeholder="e.g., Petrol, Salary, Groceries"
                  required
                />
              </div>

              {/* Payment Method Badge & Preview */}
              <div className="sm:col-span-2 flex items-center justify-between pt-4">
                <div className="flex items-center gap-2">
                  {nlpPreview.paymentMethod && (
                    <span className="px-2.5 py-1 bg-indigo-50 border border-indigo-200 text-brand-accent rounded-lg font-bold text-[11px]">
                      Method: {nlpPreview.paymentMethod}
                    </span>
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
                    onClick={handleSaveNlpTransaction}
                    disabled={isNlpSaving}
                    className="px-4 py-2 bg-brand-accent hover:bg-brand-accent-hover disabled:bg-slate-400 text-white font-bold rounded-xl text-xs transition-all shadow-md shadow-indigo-100 active:scale-95 cursor-pointer"
                  >
                    {isNlpSaving ? 'Saving...' : 'Confirm & Save Transaction'}
                  </button>
                </div>
              </div>

              {nlpPreview && transactions.some(t => t.title === nlpPreview.title && t.amount === nlpPreview.amount && Math.abs(new Date(t.date).getTime() - new Date(nlpPreview.date).getTime()) <= 86400000) && (
                <div className="mt-3 p-2 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900 flex items-center">
                  <AlertCircle size={16} className="text-amber-600 shrink-0" />
                  <span className="ml-2 font-semibold">Potential duplicate transaction detected.</span>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      <div className="glass-card p-4 flex flex-col md:flex-row gap-4 items-center">
        <div className="relative flex-1 w-full">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
          <input 
            type="text" 
            placeholder="Search transactions..."
            className="w-full bg-slate-50 border border-slate-200 rounded-xl py-2 pl-10 pr-4 text-sm focus:ring-2 focus:ring-brand-accent/20 outline-hidden transition-all"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
        </div>
        
        <div className="flex items-center gap-2 w-full md:w-auto">
          <div className="flex bg-slate-100 p-1 rounded-xl w-full md:w-auto">
            <button 
              onClick={() => setFilterType('all')}
              className={`flex-1 md:flex-none px-4 py-1.5 rounded-lg text-xs font-bold transition-all ${filterType === 'all' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
            >
              All
            </button>
            <button 
              onClick={() => setFilterType('income')}
              className={`flex-1 md:flex-none px-4 py-1.5 rounded-lg text-xs font-bold transition-all ${filterType === 'income' ? 'bg-white text-emerald-600 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
            >
              Income
            </button>
            <button 
              onClick={() => setFilterType('expense')}
              className={`flex-1 md:flex-none px-4 py-1.5 rounded-lg text-xs font-bold transition-all ${filterType === 'expense' ? 'bg-white text-rose-600 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
            >
              Expenses
            </button>
          </div>
          
          <div className="relative">
            <button 
              onClick={() => setShowFilters(!showFilters)}
              className={`p-2 rounded-xl transition-all cursor-pointer ${showFilters || filterCategory !== 'all' || filterMonth !== 'all' ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-500 hover:bg-slate-200'}`}
            >
              <Filter size={20} />
            </button>

            {showFilters && (
              <div className="absolute right-0 mt-3 w-56 bg-white rounded-xl shadow-xl border border-slate-100 p-2 z-10 transition-all">
                <div className="flex items-center justify-between p-2 border-b border-slate-50 mb-2">
                  <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Transaction Filters</p>
                  {(filterCategory !== 'all' || filterMonth !== 'all') && (
                    <button 
                      onClick={() => { setFilterCategory('all'); setFilterMonth('all'); setShowFilters(false); }}
                      className="text-[10px] font-bold text-rose-500 hover:underline px-1 cursor-pointer"
                    >
                      Reset
                    </button>
                  )}
                </div>

                <div className="flex border-b border-slate-100 mb-3">
                  <button 
                    onClick={(e) => { e.stopPropagation(); setFilterTab('month'); }}
                    className={`flex-1 py-2 text-[10px] font-black uppercase tracking-widest transition-all cursor-pointer ${filterTab === 'month' ? 'text-indigo-600 border-b-2 border-indigo-600' : 'text-slate-400 hover:text-slate-600'}`}
                  >
                    Timeline
                  </button>
                  <button 
                    onClick={(e) => { e.stopPropagation(); setFilterTab('category'); }}
                    className={`flex-1 py-2 text-[10px] font-black uppercase tracking-widest transition-all cursor-pointer ${filterTab === 'category' ? 'text-indigo-600 border-b-2 border-indigo-600' : 'text-slate-400 hover:text-slate-600'}`}
                  >
                    Categories
                  </button>
                </div>

                <div className="max-h-60 overflow-y-auto p-1">
                  {filterTab === 'month' ? (
                    <section className="space-y-1">
                      <button
                        onClick={() => { setFilterMonth('all'); setShowFilters(false); }}
                        className={`w-full text-left px-3 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${filterMonth === 'all' ? 'bg-indigo-50 text-indigo-600' : 'hover:bg-slate-50 text-slate-600'}`}
                      >
                        All History
                      </button>
                      {monthOptions.map(m => (
                        <button
                          key={m}
                          onClick={() => { setFilterMonth(m); setShowFilters(false); }}
                          className={`w-full text-left px-3 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${filterMonth === m ? 'bg-indigo-50 text-indigo-600' : 'hover:bg-slate-50 text-slate-600'}`}
                        >
                          {m}
                        </button>
                      ))}
                    </section>
                  ) : (
                    <section className="space-y-1">
                      <button
                        onClick={() => { setFilterCategory('all'); setShowFilters(false); }}
                        className={`w-full text-left px-3 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${filterCategory === 'all' ? 'bg-indigo-50 text-indigo-600' : 'hover:bg-slate-50 text-slate-600'}`}
                      >
                        All Categories
                      </button>
                      {categories.map(cat => (
                        <button
                          key={cat}
                          onClick={() => { setFilterCategory(cat); setShowFilters(false); }}
                          className={`w-full text-left px-3 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${filterCategory === cat ? 'bg-indigo-50 text-indigo-600' : 'hover:bg-slate-50 text-slate-600'}`}
                        >
                          {cat}
                        </button>
                      ))}
                    </section>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="glass-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-100">
                <th className="px-6 py-4 text-xs font-bold text-slate-500 uppercase tracking-wider">Transaction</th>
                <th className="px-6 py-4 text-xs font-bold text-slate-500 uppercase tracking-wider">Category</th>
                <th className="px-6 py-4 text-xs font-bold text-slate-500 uppercase tracking-wider text-right">Amount</th>
                <th className="px-6 py-4 text-xs font-bold text-slate-500 uppercase tracking-wider text-center">Status</th>
                <th className="px-6 py-4 text-xs font-bold text-slate-500 uppercase tracking-wider">Date</th>
                <th className="px-6 py-4 text-xs font-bold text-slate-500 uppercase tracking-wider text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((tx) => (
                <tr key={tx.id} className="hover:bg-slate-50/50 transition-colors group">
                  <td className="px-6 py-4">
                    <p className="font-bold text-slate-900">{tx.title || 'Untitled'}</p>
                  </td>
                  <td className="px-6 py-4">
                    <span className="text-xs font-semibold bg-slate-100 text-slate-600 px-2.5 py-1 rounded-lg">
                      {tx.category || 'Others'}
                    </span>
                  </td>
                  <td className="px-6 py-4 text-right">
                    <p className={`font-bold ${tx.type === 'income' ? 'text-emerald-600' : 'text-slate-900'}`}>
                      {tx.type === 'income' ? '+' : '-'}{currency}{Number(tx.amount || 0).toLocaleString()}
                    </p>
                  </td>
                  <td className="px-6 py-4 text-center">
                    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold ${
                      tx.type === 'income' ? 'bg-emerald-50 text-emerald-600' : 'bg-slate-100 text-slate-600'
                    }`}>
                      <span className={`w-1.5 h-1.5 rounded-full ${tx.type === 'income' ? 'bg-emerald-500' : 'bg-slate-500'}`} />
                      Completed
                    </span>
                  </td>
                  <td className="px-6 py-4 text-xs text-slate-500 font-medium">
                    {tx.date ? new Date(tx.date).toLocaleDateString() : '—'}
                  </td>
                  <td className="px-6 py-4 text-right">
                    <div className="flex justify-end items-center gap-1.5">
                      <button 
                        type="button"
                        onClick={() => handleEdit(tx)}
                        className="px-2.5 py-1.5 text-slate-700 hover:text-brand-accent hover:bg-indigo-50 border border-slate-200 hover:border-indigo-300 rounded-lg transition-all text-xs font-bold inline-flex items-center gap-1 shadow-2xs cursor-pointer"
                        title="Edit Transaction"
                        aria-label={`Edit ${tx.title}`}
                      >
                        <Edit2 size={13} className="text-brand-accent" />
                        <span>Edit</span>
                      </button>
                      <button 
                        type="button"
                        onClick={() => deleteTransaction(tx.id)}
                        className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 border border-transparent hover:border-rose-200 rounded-lg transition-all cursor-pointer"
                        title="Delete Transaction"
                        aria-label={`Delete ${tx.title}`}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {filtered.length === 0 && (
          <div className="p-12 text-center">
            <p className="text-slate-500 font-medium">No transactions found matching your criteria.</p>
          </div>
        )}
      </div>

      {/* Add Transaction Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-md shadow-2xl overflow-hidden">
            <div className="p-6 border-b border-slate-100 flex justify-between items-center bg-slate-50/50">
               <h3 className="text-lg font-bold text-slate-900">{editingTxId ? 'Edit Transaction' : 'Add Transaction'}</h3>
               <button onClick={() => { setIsModalOpen(false); setEditingTxId(null); }} className="p-2 hover:bg-slate-100 rounded-lg transition-colors text-slate-500">
                 <X size={20} />
               </button>
            </div>
            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              <div className="flex bg-slate-100 p-1 rounded-xl">
                <button
                  type="button"
                  onClick={() => setNewTx({ ...newTx, type: 'income' })}
                  className={`flex-1 py-2 rounded-lg text-xs font-bold transition-all ${newTx.type === 'income' ? 'bg-white text-emerald-600 shadow-sm' : 'text-slate-500'}`}
                >
                  Income
                </button>
                <button
                  type="button"
                  onClick={() => setNewTx({ ...newTx, type: 'expense' })}
                  className={`flex-1 py-2 rounded-lg text-xs font-bold transition-all ${newTx.type === 'expense' ? 'bg-white text-rose-600 shadow-sm' : 'text-slate-500'}`}
                >
                  Expense
                </button>
              </div>
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1">Title</label>
                <input 
                  type="text" 
                  required
                  placeholder="e.g. Swiggy Lunch"
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-sm focus:ring-2 focus:ring-brand-accent/20 outline-hidden"
                  value={newTx.title}
                  onChange={(e) => setNewTx({ ...newTx, title: e.target.value })}
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-semibold text-slate-700 mb-1">Amount ({currency})</label>
                  <input 
                    type="number" 
                    required
                    placeholder="0.00"
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-sm focus:ring-2 focus:ring-brand-accent/20 outline-hidden"
                    value={newTx.amount || ''}
                    onChange={(e) => setNewTx({ ...newTx, amount: Number(e.target.value) })}
                  />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-slate-700 mb-1">Category</label>
                  <select 
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-sm focus:ring-2 focus:ring-brand-accent/20 outline-hidden"
                    value={newTx.category}
                    onChange={(e) => setNewTx({ ...newTx, category: e.target.value })}
                  >
                    <option>Food</option>
                    <option>Travel</option>
                    <option>Shopping</option>
                    <option>Salary</option>
                    <option>Entertainment</option>
                    <option>Utilities</option>
                    <option>Others</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1">Date</label>
                <input 
                  type="date" 
                  required
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-sm focus:ring-2 focus:ring-brand-accent/20 outline-hidden"
                  value={newTx.date}
                  onChange={(e) => setNewTx({ ...newTx, date: e.target.value })}
                />
              </div>
              <button 
                type="submit"
                className="w-full bg-brand-accent text-white py-3 rounded-xl font-bold shadow-lg shadow-indigo-100 hover:bg-brand-accent-hover transition-all active:scale-95"
              >
                {editingTxId ? 'Update Transaction' : 'Add Transaction'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
