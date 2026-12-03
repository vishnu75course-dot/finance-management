import React, { useState } from 'react';
import { motion } from 'motion/react';
import { useData } from '../DataContext';
import { Plus, Check, Clock, Trash2, IndianRupee, Bell, Sparkles, AlertCircle, CheckCircle2, HelpCircle, Info, X, Calendar, Repeat } from 'lucide-react';
import { Reminder } from '../types';
import { SpeechToTextButton } from '../components/SpeechToTextButton';
import { parseWithNLP } from '../services/api';
import type { ParsedReminder } from '../utils/nlpParser';

export default function Reminders() {
  const { reminders, addReminder, updateReminder, deleteReminder, addTransaction, darkMode, token } = useData();
  const [showForm, setShowForm] = useState(false);
  
  // NLP & Speech-to-Text states
  const [nlpInput, setNlpInput] = useState('');
  const [isNlpLoading, setIsNlpLoading] = useState(false);
  const [nlpPreview, setNlpPreview] = useState<ParsedReminder | null>(null);
  const [isNlpSaving, setIsNlpSaving] = useState(false);
  const [nlpSuccessMsg, setNlpSuccessMsg] = useState<string | null>(null);
  const [nlpErrorMsg, setNlpErrorMsg] = useState<string | null>(null);

  const [newReminder, setNewReminder] = useState({
    title: '',
    amount: '',
    category: 'Utilities',
    dueDate: ''
  });

  const handleNlpParse = async (overrideText?: string) => {
    const text = (overrideText !== undefined ? overrideText : nlpInput).trim();
    if (!text) return;
    setIsNlpLoading(true);
    setNlpErrorMsg(null);
    setNlpSuccessMsg(null);
    try {
      const res = await parseWithNLP(text, 'reminder', token);
      if (res.data) {
        setNlpPreview(res.data);
      } else {
        setNlpErrorMsg("Couldn't extract reminder details. Please try rephrasing.");
      }
    } catch (err: any) {
      setNlpErrorMsg(err?.message || 'Failed to parse reminder input.');
    } finally {
      setIsNlpLoading(false);
    }
  };

  const handleSaveNlpReminder = async () => {
    if (!nlpPreview || isNlpSaving) return;
    if (!nlpPreview.title.trim()) {
      setNlpErrorMsg('Please provide a title for the reminder.');
      return;
    }
    if (!nlpPreview.dueDate) {
      setNlpErrorMsg('Please set a valid due date.');
      return;
    }

    setIsNlpSaving(true);
    setNlpErrorMsg(null);
    try {
      // Build title with recurrence/time details if applicable
      let formattedTitle = nlpPreview.title;
      if (nlpPreview.time && !formattedTitle.includes(nlpPreview.time)) {
        formattedTitle = `${formattedTitle} at ${nlpPreview.time}`;
      }

      await addReminder({
        title: formattedTitle,
        amount: Number(nlpPreview.amount || 0),
        category: nlpPreview.category,
        dueDate: nlpPreview.dueDate,
        status: 'pending'
      });

      setNlpSuccessMsg(`Reminder scheduled: "${formattedTitle}" on ${new Date(nlpPreview.dueDate).toLocaleDateString()}`);
      setNlpPreview(null);
      setNlpInput('');
      setTimeout(() => setNlpSuccessMsg(null), 5000);
    } catch (err: any) {
      setNlpErrorMsg(err?.message || 'Failed to save reminder');
    } finally {
      setIsNlpSaving(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newReminder.title || !newReminder.amount || !newReminder.dueDate) return;

    await addReminder({
      title: newReminder.title,
      amount: Number(newReminder.amount),
      category: newReminder.category,
      dueDate: newReminder.dueDate,
      status: 'pending'
    });

    setNewReminder({ title: '', amount: '', category: 'Utilities', dueDate: '' });
    setShowForm(false);
  };

  const handleMarkPaid = async (reminder: Reminder) => {
    await updateReminder(reminder.id, { status: 'paid' });
    
    // Auto-create a transaction
    await addTransaction({
      title: reminder.title,
      amount: reminder.amount,
      category: reminder.category as any, // assuming valid category
      date: new Date().toISOString().split('T')[0],
      type: 'expense'
    });
  };

  const handleDelete = async (id: string) => {
    await deleteReminder(id);
  };

  // Sort: pending first, then by date. Paid ones at the bottom.
  const sortedReminders = [...(reminders || [])].sort((a, b) => {
    if (a.status !== b.status) return a.status === 'pending' ? -1 : 1;
    return new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime();
  });

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-3xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-teal-400 to-emerald-600 dark:from-teal-300 dark:to-emerald-500">
            Bill Reminders
          </h1>
          <p className="text-gray-500 dark:text-gray-400 mt-1">Never miss a payment again.</p>
        </div>
        <button
          onClick={() => setShowForm(!showForm)}
          className="flex items-center gap-2 bg-gradient-to-r from-teal-500 to-emerald-600 hover:from-teal-600 hover:to-emerald-700 text-white px-5 py-2.5 rounded-xl font-medium transition-all shadow-lg shadow-teal-500/25"
        >
          {showForm ? 'Cancel' : <><Plus size={20} /> Add Bill</>}
        </button>
      </div>

      {/* NLP & Voice Quick Reminder Card */}
      <div className="bg-white/80 dark:bg-slate-800/80 backdrop-blur-xl border border-teal-200/50 dark:border-teal-700/30 rounded-2xl p-5 shadow-xl">
        <div className="flex items-center gap-2.5 mb-3">
          <div className="w-8 h-8 rounded-xl bg-teal-500/10 text-teal-600 dark:text-teal-400 flex items-center justify-center font-bold">
            <Sparkles size={18} />
          </div>
          <div>
            <h3 className="text-sm font-bold text-gray-800 dark:text-white">NLP & Voice Reminder Entry</h3>
            <p className="text-xs text-gray-500 dark:text-gray-400">Type or speak your bill reminder in natural English or Tamil</p>
          </div>
        </div>

        {/* Input Bar with Speech-to-Text Button */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
          <div className="relative flex-1">
            <input
              type="text"
              placeholder='e.g., "Remind me to pay the electricity bill tomorrow at 9 AM" or "Pay rent on the first day of every month"'
              value={nlpInput}
              onChange={(e) => setNlpInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleNlpParse();
                }
              }}
              className="w-full bg-gray-50/50 dark:bg-slate-900/50 border border-gray-200 dark:border-slate-700 rounded-xl py-2.5 pl-4 pr-12 text-sm focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500 outline-none transition-all dark:text-white dark:[color-scheme:dark]"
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
              className="flex items-center gap-2 bg-gradient-to-r from-teal-500 to-emerald-600 hover:from-teal-600 hover:to-emerald-700 disabled:opacity-50 text-white px-4 py-2.5 rounded-xl text-xs font-bold transition-all shadow-md active:scale-95 whitespace-nowrap cursor-pointer"
            >
              <Sparkles size={14} className={isNlpLoading ? 'animate-spin' : ''} />
              <span>{isNlpLoading ? 'Extracting...' : 'Extract & Preview'}</span>
            </button>
          </div>
        </div>

        {/* Example Quick Chips */}
        <div className="mt-3 flex flex-wrap items-center gap-1.5 text-xs">
          <span className="text-[11px] font-bold text-gray-400 uppercase tracking-wider">Try:</span>
          {[
            'Remind me to pay the electricity bill tomorrow at 9 AM.',
            'Remind me to pay rent on the first day of every month.',
            'Remind me about my loan payment on November 5 at 6 PM.'
          ].map((sample) => (
            <button
              key={sample}
              type="button"
              onClick={() => {
                setNlpInput(sample);
                handleNlpParse(sample);
              }}
              className="px-2.5 py-1 bg-gray-50 hover:bg-teal-50/60 dark:bg-slate-700/60 dark:hover:bg-slate-700 border border-gray-200 dark:border-slate-600 rounded-lg text-[11px] text-gray-700 dark:text-gray-300 hover:text-teal-600 dark:hover:text-teal-400 transition-all cursor-pointer font-medium"
            >
              "{sample}"
            </button>
          ))}
        </div>

        {/* Feedback Toasts */}
        {nlpSuccessMsg && (
          <div className="mt-3 p-3 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-xl text-xs text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
            <CheckCircle2 size={16} className="text-emerald-600 shrink-0" />
            <span className="font-semibold">{nlpSuccessMsg}</span>
          </div>
        )}
        {nlpErrorMsg && (
          <div className="mt-3 p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-xl text-xs text-rose-800 dark:text-rose-300 flex items-center gap-2">
            <AlertCircle size={16} className="text-rose-600 shrink-0" />
            <span className="font-semibold">{nlpErrorMsg}</span>
          </div>
        )}

        {/* Interactive Reminder Preview Card */}
        {nlpPreview && (
          <div className="mt-4 p-4 bg-white dark:bg-slate-900/90 rounded-2xl border-2 border-teal-300 dark:border-teal-600/50 shadow-xl">
            <div className="flex items-center justify-between pb-3 border-b border-gray-100 dark:border-slate-800 mb-3">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-teal-600 dark:text-teal-400 bg-teal-50 dark:bg-teal-950/60 px-2.5 py-0.5 rounded-md border border-teal-200/50 dark:border-teal-800">
                  Extracted Reminder Preview
                </span>
                <span className="text-xs text-gray-400">Review, adjust dates, and confirm</span>
              </div>
              <button
                type="button"
                onClick={() => setNlpPreview(null)}
                className="text-gray-400 hover:text-gray-600 dark:hover:text-white p-1 rounded-lg"
              >
                <X size={16} />
              </button>
            </div>

            {/* Ambiguity notice if any */}
            {nlpPreview.isAmbiguous && (
              <div className="mb-3 p-3 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-xl text-xs text-amber-800 dark:text-amber-300 flex items-center gap-2">
                <HelpCircle size={16} className="text-amber-600 shrink-0" />
                <span>{nlpPreview.ambiguityReason || 'Some details were unclear. Please verify the due date and recurrence below.'}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
              {/* Title */}
              <div>
                <label className="block font-bold text-gray-700 dark:text-gray-300 mb-1">Title</label>
                <input
                  type="text"
                  value={nlpPreview.title}
                  onChange={(e) => setNlpPreview({ ...nlpPreview, title: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-gray-50/50 dark:bg-slate-800/80 border border-gray-200 dark:border-slate-700 text-xs font-semibold focus:ring-1 focus:ring-teal-500 outline-none dark:text-white"
                  placeholder="e.g., Electricity Bill"
                  required
                />
              </div>

              {/* Amount (Optional) */}
              <div>
                <label className="block font-bold text-gray-700 dark:text-gray-300 mb-1">Amount (₹)</label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={nlpPreview.amount ?? ''}
                  onChange={(e) => setNlpPreview({ ...nlpPreview, amount: e.target.value ? Number(e.target.value) : null })}
                  className="w-full px-3 py-2 rounded-xl bg-gray-50/50 dark:bg-slate-800/80 border border-gray-200 dark:border-slate-700 text-xs font-semibold focus:ring-1 focus:ring-teal-500 outline-none dark:text-white"
                  placeholder="0.00"
                />
              </div>

              {/* Category */}
              <div>
                <label className="block font-bold text-gray-700 dark:text-gray-300 mb-1">Category</label>
                <select
                  value={nlpPreview.category}
                  onChange={(e) => setNlpPreview({ ...nlpPreview, category: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-gray-50/50 dark:bg-slate-800/80 border border-gray-200 dark:border-slate-700 text-xs font-semibold focus:ring-1 focus:ring-teal-500 outline-none dark:text-white cursor-pointer"
                >
                  <option value="Utilities">Utilities</option>
                  <option value="Housing">Housing</option>
                  <option value="Internet">Internet/Telecom</option>
                  <option value="Subscriptions">Subscriptions</option>
                  <option value="Credit Card">Credit Card</option>
                  <option value="Others">Others</option>
                </select>
              </div>

              {/* Due Date (local timezone) */}
              <div>
                <label className="block font-bold text-gray-700 dark:text-gray-300 mb-1">Due Date</label>
                <input
                  type="date"
                  value={nlpPreview.dueDate}
                  onChange={(e) => setNlpPreview({ ...nlpPreview, dueDate: e.target.value, isAmbiguous: false })}
                  className="w-full px-3 py-2 rounded-xl bg-gray-50/50 dark:bg-slate-800/80 border border-gray-200 dark:border-slate-700 text-xs font-semibold focus:ring-1 focus:ring-teal-500 outline-none dark:text-white"
                  required
                />
              </div>

              {/* Time */}
              <div>
                <label className="block font-bold text-gray-700 dark:text-gray-300 mb-1">Time (Optional)</label>
                <input
                  type="time"
                  value={nlpPreview.time || ''}
                  onChange={(e) => setNlpPreview({ ...nlpPreview, time: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-gray-50/50 dark:bg-slate-800/80 border border-gray-200 dark:border-slate-700 text-xs font-semibold focus:ring-1 focus:ring-teal-500 outline-none dark:text-white"
                />
              </div>

              {/* Recurrence */}
              <div>
                <label className="block font-bold text-gray-700 dark:text-gray-300 mb-1">Recurrence</label>
                <select
                  value={nlpPreview.recurrence}
                  onChange={(e) => setNlpPreview({ ...nlpPreview, recurrence: e.target.value as any })}
                  className="w-full px-3 py-2 rounded-xl bg-gray-50/50 dark:bg-slate-800/80 border border-gray-200 dark:border-slate-700 text-xs font-semibold focus:ring-1 focus:ring-teal-500 outline-none dark:text-white cursor-pointer"
                >
                  <option value="none">One-time (No Recurrence)</option>
                  <option value="monthly">Monthly</option>
                  <option value="weekly">Weekly</option>
                  <option value="daily">Daily</option>
                  <option value="yearly">Yearly</option>
                </select>
              </div>

              {/* Clarification on Notification Delivery */}
              <div className="col-span-full bg-slate-50 dark:bg-slate-800/50 p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 flex items-start gap-2 mt-1">
                <Info size={14} className="text-teal-600 shrink-0 mt-0.5" />
                <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-tight">
                  <strong className="text-slate-700 dark:text-slate-300">Notification Delivery:</strong> Reminders are tracked in your FinFlow schedule. Scheduled push/email notification delivery requires an active web-push service worker or external notification cron service.
                </p>
              </div>

              {/* Action buttons */}
              <div className="col-span-full flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setNlpPreview(null)}
                  disabled={isNlpSaving}
                  className="px-4 py-2 bg-gray-100 hover:bg-gray-200 dark:bg-slate-700 dark:hover:bg-slate-600 text-gray-700 dark:text-gray-300 font-bold rounded-xl text-xs transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSaveNlpReminder}
                  disabled={isNlpSaving}
                  className="px-5 py-2 bg-gradient-to-r from-teal-500 to-emerald-600 hover:from-teal-600 hover:to-emerald-700 disabled:opacity-50 text-white font-bold rounded-xl text-xs transition-all shadow-md active:scale-95 cursor-pointer"
                >
                  {isNlpSaving ? 'Saving...' : 'Confirm & Save Reminder'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {showForm && (
        <motion.div
          initial={{ opacity: 0, y: -20 }}
          animate={{ opacity: 1, y: 0 }}
          className="bg-white/80 dark:bg-slate-800/80 backdrop-blur-xl border border-white/20 dark:border-slate-700/50 rounded-2xl p-6 shadow-xl"
        >
          <h2 className="text-xl font-semibold text-gray-800 dark:text-white mb-4">Add New Reminder</h2>
          <form onSubmit={handleSubmit} className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Bill Title</label>
              <input
                type="text"
                placeholder="e.g., Electricity, Rent, Internet"
                value={newReminder.title}
                onChange={e => setNewReminder({ ...newReminder, title: e.target.value })}
                className="w-full px-4 py-2 rounded-xl bg-gray-50/50 dark:bg-slate-900/50 border border-gray-200 dark:border-slate-700 focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500 outline-none transition-all dark:text-white dark:[color-scheme:dark]"
                required
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Amount</label>
              <div className="relative">
                <IndianRupee className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
                <input
                  type="number"
                  placeholder="0.00"
                  value={newReminder.amount}
                  onChange={e => setNewReminder({ ...newReminder, amount: e.target.value })}
                  className="w-full pl-10 pr-4 py-2 rounded-xl bg-gray-50/50 dark:bg-slate-900/50 border border-gray-200 dark:border-slate-700 focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500 outline-none transition-all dark:text-white dark:[color-scheme:dark]"
                  required
                />
              </div>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Due Date</label>
              <input
                type="date"
                value={newReminder.dueDate}
                onChange={e => setNewReminder({ ...newReminder, dueDate: e.target.value })}
                className="w-full px-4 py-2 rounded-xl bg-gray-50/50 dark:bg-slate-900/50 border border-gray-200 dark:border-slate-700 focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500 outline-none transition-all dark:text-white dark:[color-scheme:dark]"
                required
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Category</label>
              <select
                value={newReminder.category}
                onChange={e => setNewReminder({ ...newReminder, category: e.target.value })}
                className="w-full px-4 py-2 rounded-xl bg-gray-50/50 dark:bg-slate-900/50 border border-gray-200 dark:border-slate-700 focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500 outline-none transition-all dark:text-white dark:[color-scheme:dark]"
              >
                <option value="Utilities">Utilities</option>
                <option value="Housing">Housing</option>
                <option value="Internet">Internet/Telecom</option>
                <option value="Subscriptions">Subscriptions</option>
                <option value="Credit Card">Credit Card</option>
                <option value="Others">Others</option>
              </select>
            </div>
            <div className="md:col-span-2 flex justify-end mt-2">
              <button
                type="submit"
                className="bg-teal-500 hover:bg-teal-600 text-white px-6 py-2 rounded-xl font-medium transition-colors"
              >
                Save Reminder
              </button>
            </div>
          </form>
        </motion.div>
      )}

      <div className="bg-white/80 dark:bg-slate-800/80 backdrop-blur-xl border border-white/20 dark:border-slate-700/50 rounded-2xl shadow-xl overflow-hidden">
        <div className="p-6 border-b border-gray-100 dark:border-slate-700/50">
          <h2 className="text-xl font-semibold text-gray-800 dark:text-white flex items-center gap-2">
            <Bell size={20} className="text-teal-500" /> All Reminders
          </h2>
        </div>
        <div className="divide-y divide-gray-100 dark:divide-slate-700/50">
          {sortedReminders.length === 0 ? (
            <div className="p-8 text-center text-gray-500 dark:text-gray-400">
              No bills or reminders added yet.
            </div>
          ) : (
            sortedReminders.map(reminder => {
              const isPaid = reminder.status === 'paid';
              const isOverdue = !isPaid && new Date(reminder.dueDate) < new Date(new Date().setHours(0,0,0,0));
              
              return (
                <div key={reminder.id} className={`p-4 sm:p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 transition-colors ${isPaid ? 'opacity-60 bg-gray-50/50 dark:bg-slate-900/20' : 'hover:bg-gray-50/80 dark:hover:bg-slate-700/30'}`}>
                  <div className="flex items-center gap-4">
                    <div className={`p-3 rounded-xl flex-shrink-0 ${isPaid ? 'bg-green-100 text-green-600 dark:bg-green-500/20 dark:text-green-400' : isOverdue ? 'bg-red-100 text-red-600 dark:bg-red-500/20 dark:text-red-400' : 'bg-teal-100 text-teal-600 dark:bg-teal-500/20 dark:text-teal-400'}`}>
                      {isPaid ? <Check size={24} /> : isOverdue ? <Bell size={24} /> : <Clock size={24} />}
                    </div>
                    <div>
                      <h3 className={`font-medium ${isPaid ? 'line-through text-gray-500 dark:text-gray-400' : 'text-gray-900 dark:text-white'}`}>
                        {reminder.title}
                      </h3>
                      <div className="text-sm text-gray-500 dark:text-gray-400 flex items-center gap-2 mt-1">
                        <span className="px-2 py-0.5 rounded-full bg-gray-100 dark:bg-slate-700 text-xs">
                          {reminder.category}
                        </span>
                        <span>Due: {new Date(reminder.dueDate).toLocaleDateString()}</span>
                        {isOverdue && <span className="text-red-500 font-medium text-xs">Overdue!</span>}
                      </div>
                    </div>
                  </div>
                  
                  <div className="flex items-center gap-4 w-full sm:w-auto justify-between sm:justify-end">
                    <div className="text-lg font-bold text-gray-900 dark:text-white flex items-center">
                      ₹{reminder.amount.toLocaleString()}
                    </div>
                    <div className="flex gap-2">
                      {!isPaid && (
                        <button
                          onClick={() => handleMarkPaid(reminder)}
                          title="Mark as Paid"
                          className="p-2 text-green-600 hover:bg-green-50 dark:text-green-400 dark:hover:bg-green-500/20 rounded-lg transition-colors"
                        >
                          <Check size={20} />
                        </button>
                      )}
                      <button
                        onClick={() => handleDelete(reminder.id)}
                        title="Delete"
                        className="p-2 text-red-500 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-500/20 rounded-lg transition-colors"
                      >
                        <Trash2 size={20} />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
