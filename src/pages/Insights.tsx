import React, { useState, useRef, useEffect } from 'react';
import { motion } from 'motion/react';
import { Send, Bot, User, Sparkles, Lightbulb, TrendingUp, AlertCircle, RotateCcw, Trash2 } from 'lucide-react';
import { useData } from '../DataContext';
import { sendChatMessage } from '../services/api';

interface Message {
  role: 'user' | 'ai';
  text: string;
  isError?: boolean;
}

const SUGGESTED_QUESTIONS = [
  'Analyze my expenses.',
  'Check my budget.',
  'How can I save money?',
  'Compare my monthly expenses.',
  'Show my pending reminders.',
  'Predict my next-month expenses.',
];

function renderInlineMarkdown(text: string): React.ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return <strong key={idx} className="font-bold text-slate-900">{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return <code key={idx} className="px-1.5 py-0.5 rounded bg-slate-200/70 text-slate-800 text-xs font-mono">{part.slice(1, -1)}</code>;
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function MarkdownMessage({ text }: { text: string }) {
  const lines = text.split('\n');
  return (
    <div className="space-y-1.5 text-sm leading-relaxed">
      {lines.map((line, idx) => {
        const trimmed = line.trim();
        if (!trimmed) return <div key={idx} className="h-1" />;
        if (trimmed.startsWith('### ')) {
          return <h4 key={idx} className="font-bold text-slate-900 text-sm pt-1">{renderInlineMarkdown(trimmed.slice(4))}</h4>;
        }
        if (trimmed.startsWith('## ')) {
          return <h3 key={idx} className="font-bold text-slate-900 text-base pt-1">{renderInlineMarkdown(trimmed.slice(3))}</h3>;
        }
        if (/^[-*•]\s+/.test(trimmed)) {
          return (
            <div key={idx} className="flex items-start gap-2 pl-1">
              <span className="text-brand-accent font-bold mt-0.5">•</span>
              <span className="flex-1">{renderInlineMarkdown(trimmed.replace(/^[-*•]\s+/, ''))}</span>
            </div>
          );
        }
        if (/^\d+\.\s+/.test(trimmed)) {
          const match = trimmed.match(/^(\d+\.)\s+(.*)$/);
          return (
            <div key={idx} className="flex items-start gap-2 pl-1">
              <span className="text-brand-accent font-bold">{match?.[1]}</span>
              <span className="flex-1">{renderInlineMarkdown(match?.[2] || trimmed)}</span>
            </div>
          );
        }
        return <p key={idx}>{renderInlineMarkdown(trimmed)}</p>;
      })}
    </div>
  );
}

export default function Insights() {
  const { insights, user, loading, token, logout, chatMessages, setChatMessages, transactions, budgets, goals } = useData();
  const currency = user?.currency || '₹';
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [lastFailedQuestion, setLastFailedQuestion] = useState<string | null>(null);
  const [sessionExpired, setSessionExpired] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  const welcomeMessage = `Hello ${user?.name || 'there'}! I'm **FinFlow AI** (powered by Gemini). I can analyze your recorded transactions, budgets, savings goals, reminders, and ML expense forecasts in English, Tamil, or Tanglish. What would you like to check?`;

  useEffect(() => {
    if (chatMessages.length === 1 && chatMessages[0].role === 'ai' && chatMessages[0].text.includes("FinFlow AI assistant")) {
      setChatMessages([{ role: 'ai', text: welcomeMessage }]);
    }
  }, [welcomeMessage]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [chatMessages, isLoading]);

  const sendQuestion = async (questionText: string) => {
    const userMsg = questionText.trim();
    if (!userMsg || isLoading || !token) return;

    setLastFailedQuestion(null);
    const currentMessages = [...chatMessages, { role: 'user', text: userMsg } as Message];
    setChatMessages(currentMessages);
    setInput('');
    setIsLoading(true);

    try {
      const response = await sendChatMessage(
        userMsg,
        currentMessages.map(m => ({
          role: m.role === 'user' ? 'user' : 'ai',
          text: m.text
        })),
        token,
        { transactions, budgets, goals, user }
      );
      if (response.error) {
        setLastFailedQuestion(userMsg);
        setSessionExpired(Boolean(response.sessionExpired));
        setChatMessages(prev => [...prev, { role: 'ai', text: response.reply, isError: true }]);
      } else {
        setSessionExpired(false);
        setChatMessages(prev => [...prev, { role: 'ai', text: response.reply }]);
      }
    } catch {
      setLastFailedQuestion(userMsg);
      setChatMessages(prev => [
        ...prev,
        { role: 'ai', text: "Sorry, I'm having trouble connecting right now. Please try again.", isError: true }
      ]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSend = () => sendQuestion(input);

  const handleClearChat = () => {
    setLastFailedQuestion(null);
    setChatMessages([{ role: 'ai', text: welcomeMessage }]);
  };

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center">
        <div className="w-12 h-12 border-4 border-indigo-200 border-t-brand-accent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 lg:h-[calc(100vh-160px)]">
      <div className="lg:col-span-1 space-y-6 lg:overflow-y-auto pr-1">
        <div>
          <h2 className="text-xl font-bold text-slate-900 mb-1">Financial Insights</h2>
          <p className="text-sm text-slate-500 font-medium">Personalized recommendations based on your data.</p>
        </div>

        <div className="space-y-4">
          <div className="glass-card p-4 border-l-4 border-brand-accent bg-indigo-50/30">
            <div className="flex items-center gap-2 mb-2">
              <TrendingUp size={16} className="text-brand-accent" />
              <span className="text-xs font-bold text-brand-accent uppercase tracking-wider">FinFlow AI Ready</span>
            </div>
            <p className="text-sm font-medium text-slate-700">
              Tracking <span className="text-slate-900 font-bold">{transactions.length}</span> transactions,{' '}
              <span className="text-slate-900 font-bold">{budgets.length}</span> budgets, and{' '}
              <span className="text-slate-900 font-bold">{goals.length}</span> goals ({currency}).
            </p>
          </div>

          {insights.map((insight) => (
            <div key={insight.id} className="glass-card p-4 hover:shadow-md transition-all">
              <div className="flex items-center gap-2 mb-2">
                {insight.type === 'warning' ? (
                  <AlertCircle size={16} className="text-rose-500" />
                ) : (
                  <Lightbulb size={16} className="text-amber-500" />
                )}
                <span className={`text-[10px] font-black uppercase tracking-widest ${insight.type === 'warning' ? 'text-rose-500' : 'text-amber-500'}`}>
                  {insight.type === 'warning' ? 'Spending Alert' : 'Smart Tip'}
                </span>
              </div>
              <p className="text-sm font-medium text-slate-700">{insight.message}</p>
            </div>
          ))}
        </div>
      </div>

      <div className="lg:col-span-2 flex flex-col glass-card overflow-hidden min-h-[540px] lg:h-full">
        <div className="p-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/30">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-brand-accent flex items-center justify-center text-white shadow-md shadow-indigo-100">
              <Bot size={20} />
            </div>
            <div>
              <h3 className="font-bold text-slate-900 text-sm flex items-center gap-1.5">
                <span>FinFlow AI</span>
                <Sparkles size={13} className="text-brand-accent" />
              </h3>
              <p className="text-[10px] text-emerald-600 font-bold uppercase tracking-wider flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                Gemini Connected & Analyzing
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleClearChat}
            disabled={isLoading}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition-colors cursor-pointer disabled:opacity-50"
            title="Clear chat history"
          >
            <Trash2 size={14} />
            <span>Clear Chat</span>
          </button>
        </div>

        <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
          {chatMessages.map((msg, i) => (
            <motion.div
              key={i}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              <div className={`flex gap-3 max-w-[88%] sm:max-w-[82%] ${msg.role === 'user' ? 'flex-row-reverse' : ''}`}>
                <div className={`w-8 h-8 rounded-lg shrink-0 flex items-center justify-center text-xs font-bold ${msg.role === 'user' ? 'bg-indigo-100 text-brand-accent' : 'bg-slate-100 text-slate-600'}`}>
                  {msg.role === 'user' ? <User size={16} /> : <Bot size={16} />}
                </div>
                <div
                  className={`p-3.5 sm:p-4 rounded-2xl text-sm leading-relaxed ${
                    msg.role === 'user'
                      ? 'bg-brand-accent text-white font-medium'
                      : (msg as Message).isError
                      ? 'bg-rose-50 border border-rose-200 text-rose-800 font-medium'
                      : 'bg-slate-100 text-slate-700 font-medium'
                  }`}
                >
                  {msg.role === 'user' ? msg.text : <MarkdownMessage text={msg.text} />}
                </div>
              </div>
            </motion.div>
          ))}

          {isLoading && (
            <div className="flex justify-start">
              <div className="flex gap-3 items-center bg-slate-50 border border-slate-100 px-4 py-3 rounded-2xl">
                <span className="text-xs font-semibold text-slate-500">FinFlow AI is thinking</span>
                <div className="flex gap-1">
                  <div className="w-1.5 h-1.5 bg-brand-accent rounded-full animate-bounce [animation-duration:0.6s]" />
                  <div className="w-1.5 h-1.5 bg-brand-accent rounded-full animate-bounce [animation-duration:0.6s] [animation-delay:-0.2s]" />
                  <div className="w-1.5 h-1.5 bg-brand-accent rounded-full animate-bounce [animation-duration:0.6s] [animation-delay:-0.4s]" />
                </div>
              </div>
            </div>
          )}

          {lastFailedQuestion && !isLoading && (
            <div className="flex flex-wrap gap-2 justify-start pl-11">
              {sessionExpired ? (
                <button
                  type="button"
                  onClick={() => logout()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-brand-accent hover:bg-brand-accent-hover text-white text-xs font-bold transition-colors cursor-pointer"
                >
                  <span>Sign In Again</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => sendQuestion(lastFailedQuestion)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold transition-colors cursor-pointer"
                >
                  <RotateCcw size={13} />
                  <span>Retry last question</span>
                </button>
              )}
            </div>
          )}
        </div>

        {/* Suggested Questions */}
        <div className="px-4 pt-2.5 pb-1 border-t border-slate-100 bg-slate-50/40 flex flex-wrap gap-1.5">
          {SUGGESTED_QUESTIONS.map((q) => (
            <button
              key={q}
              type="button"
              disabled={isLoading}
              onClick={() => sendQuestion(q)}
              className="px-2.5 py-1 rounded-lg bg-white hover:bg-indigo-50 border border-slate-200 hover:border-indigo-300 text-[11px] font-semibold text-slate-600 hover:text-brand-accent transition-all cursor-pointer disabled:opacity-50"
            >
              {q}
            </button>
          ))}
        </div>

        <div className="p-4 border-t border-slate-100">
          <div className="relative">
            <input
              type="text"
              placeholder="Ask in English, Tamil, or Tanglish about your finances..."
              className="w-full bg-slate-50 border border-slate-200 rounded-xl py-3 pl-4 pr-12 text-sm focus:ring-2 focus:ring-brand-accent/20 outline-hidden transition-all"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleSend()}
            />
            <button
              type="button"
              onClick={handleSend}
              disabled={isLoading || !input.trim()}
              className="absolute right-2 top-1.5 p-1.5 bg-brand-accent text-white rounded-lg hover:bg-brand-accent-hover transition-colors disabled:opacity-50 cursor-pointer"
            >
              <Send size={18} />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
