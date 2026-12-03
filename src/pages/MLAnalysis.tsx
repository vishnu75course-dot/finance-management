import React, { useState, useEffect, useRef, useCallback, useMemo } from "react";
import {
  AreaChart, Area, BarChart, Bar, LineChart, Line, ScatterChart, Scatter,
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  ReferenceLine, Legend
} from "recharts";
import {
  Brain, Sparkles, TrendingUp, Target, Zap,
  ShieldCheck, RefreshCw, Upload, Play, CheckCircle2,
  AlertCircle, ChevronRight, BarChart2, Cpu, Award,
  ArrowUpRight, ArrowDownRight, Layers, DollarSign,
  FileSpreadsheet, Database, Info, Check, Filter,
  Activity, ArrowRight
} from "lucide-react";
import { useData } from "../DataContext";
import {
  uploadDataset, loadKaggleSample, trainModels, predict,
  smartPredictExpenses,
  type DatasetInfo, type TrainResult, type PredictResult,
  type SmartPredictResult, type ReliabilityResult, type EvaluationMetrics
} from "../services/mlApi";

function fmt(n: number | null | undefined, digits = 2) {
  if (n == null || isNaN(n)) return "—";
  return n.toLocaleString(undefined, {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

function fmtMetric(n: number | null | undefined, digits = 4) {
  if (n == null || isNaN(n)) return "—";
  return n.toFixed(digits);
}

const STEPS = [
  { id: "upload",  label: "1. Dataset" },
  { id: "config",  label: "2. Configure" },
  { id: "train",   label: "3. Train & Compare" },
  { id: "results", label: "4. Visual Analytics" },
  { id: "predict", label: "5. Real-Time Predict" },
];

export default function MLAnalysis() {
  const { transactions, user, token } = useData();
  const currency = user?.currency || "₹";

  // Mode: "smart" (Live user transaction predictions) or "custom" (Kaggle / CSV upload)
  const [activeTab, setActiveTab] = useState<"smart" | "custom">("smart");

  // ---------------------------------------------------------------------------
  // SMART NEXT-MONTH PREDICTION STATE
  // ---------------------------------------------------------------------------
  const [smartLoading, setSmartLoading] = useState(false);
  const [smartError, setSmartError] = useState<string | null>(null);
  const [smartResult, setSmartResult] = useState<SmartPredictResult | null>(null);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);

  // Fetch smart prediction
  const fetchSmartPrediction = useCallback(async () => {
    if (!transactions || transactions.length === 0) {
      setSmartResult(null);
      return;
    }
    setSmartLoading(true);
    setSmartError(null);
    try {
      const res = await smartPredictExpenses(token, transactions, user?.monthlyIncome || 0);
      setSmartResult(res);
      setLastUpdated(new Date());
    } catch (err: any) {
      setSmartError(err.message || "Failed to generate smart prediction.");
    } finally {
      setSmartLoading(false);
    }
  }, [token, transactions, user?.monthlyIncome]);

  // Auto-fetch on mount or whenever transactions change
  useEffect(() => {
    fetchSmartPrediction();
  }, [fetchSmartPrediction]);

  // ---------------------------------------------------------------------------
  // CUSTOM DATASET / KAGGLE STUDIO STATE
  // ---------------------------------------------------------------------------
  const [customStep, setCustomStep] = useState<string>("upload");
  const [customLoading, setCustomLoading] = useState(false);
  const [customError, setCustomError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [datasetInfo, setDatasetInfo] = useState<DatasetInfo | null>(null);
  const [datasetName, setDatasetName] = useState<string>("");
  const [targetCol, setTargetCol] = useState<string>("");
  const [trainResult, setTrainResult] = useState<TrainResult | null>(null);
  const [predInputs, setPredInputs] = useState<Record<string, string>>({});
  const [predResult, setPredResult] = useState<PredictResult | null>(null);
  const [predLoading, setPredLoading] = useState(false);
  const [chartTab, setChartTab] = useState<"avp" | "residuals" | "importance">("avp");
  const fileRef = useRef<HTMLInputElement>(null);

  // Handle Kaggle 1-Click Load
  const handleLoadKaggle = async () => {
    setCustomError(null);
    setCustomLoading(true);
    try {
      const info = await loadKaggleSample();
      setDatasetInfo(info);
      setDatasetName("Kaggle Finance Dataset (test_dataset.csv)");
      const defaultTarget = info.numerical_columns.find(c =>
        c.toLowerCase().includes("disposable") ||
        c.toLowerCase().includes("groceries") ||
        c.toLowerCase().includes("rent") ||
        c.toLowerCase().includes("savings")
      ) || info.numerical_columns[info.numerical_columns.length - 1] || "";
      setTargetCol(defaultTarget);
      setCustomStep("config");
    } catch (e: any) {
      setCustomError(e.message || "Failed to load Kaggle dataset.");
    } finally {
      setCustomLoading(false);
    }
  };

  // Handle CSV Upload
  const handleFileUpload = async (file: File) => {
    setCustomError(null);
    setCustomLoading(true);
    setDatasetName(file.name);
    try {
      const info = await uploadDataset(file);
      setDatasetInfo(info);
      const defaultTarget = info.numerical_columns[info.numerical_columns.length - 1] || "";
      setTargetCol(defaultTarget);
      setCustomStep("config");
    } catch (e: any) {
      setCustomError(e.message || "Failed to upload dataset.");
    } finally {
      setCustomLoading(false);
    }
  };

  const handleTrain = async () => {
    if (!targetCol) {
      setCustomError("Please select a target column to predict.");
      return;
    }
    setCustomError(null);
    setCustomLoading(true);
    try {
      const result = await trainModels(targetCol);
      setTrainResult(result);
      const initial: Record<string, string> = {};
      result.feature_columns.slice(0, 8).forEach(col => {
        initial[col] = "0";
      });
      setPredInputs(initial);
      setCustomStep("results");
    } catch (e: any) {
      setCustomError(e.message || "Training failed.");
    } finally {
      setCustomLoading(false);
    }
  };

  const handlePredict = async (e: React.FormEvent) => {
    e.preventDefault();
    setCustomError(null);
    setPredLoading(true);
    try {
      const parsedInputs: Record<string, string | number> = {};
      for (const [k, v] of Object.entries(predInputs)) {
        const strVal = String(v ?? "");
        const num = Number(strVal);
        parsedInputs[k] = isNaN(num) ? strVal : num;
      }
      const res = await predict(parsedInputs);
      setPredResult(res);
    } catch (e: any) {
      setCustomError(e.message || "Prediction failed.");
    } finally {
      setPredLoading(false);
    }
  };

  // ---------------------------------------------------------------------------
  // SMART CHARTS DATA
  // ---------------------------------------------------------------------------
  const monthlyTimelineData = useMemo(() => {
    if (!smartResult?.monthly_history) return [];
    const history = smartResult.monthly_history.map(h => ({
      name: h.month,
      expense: h.total_expense,
      income: h.total_income,
      lr_predicted: h.lr_predicted ?? null,
      xgb_predicted: h.xgb_predicted ?? null,
      lr_error: h.lr_error ?? null,
      xgb_error: h.xgb_error ?? null,
      validation_type: h.validation_type ?? null,
      isPredicted: false,
    }));

    if (smartResult.predicted_expense != null) {
      history.push({
        name: "Next Month (Pred)",
        expense: smartResult.predicted_expense,
        income: smartResult.monthly_income || (history[history.length - 1]?.income || 0),
        lr_predicted: smartResult.lr_prediction ?? null,
        xgb_predicted: smartResult.xgboost_prediction ?? null,
        lr_error: null,
        xgb_error: null,
        validation_type: null,
        isPredicted: true,
      });
    }
    return history;
  }, [smartResult]);

  // Dedicated comparison series (Actual Expense vs LR Predicted vs XGBoost Predicted)
  // Uses adaptive series_history (monthly, weekly, daily, or transaction) when available
  const modelComparisonChartData = useMemo(() => {
    if (!smartResult) return [];
    const src = (smartResult.series_history && smartResult.series_history.length > 0)
      ? smartResult.series_history.map(s => ({
          month: s.period,
          actual: s.total_expense,
          lr_predicted: s.lr_predicted ?? null,
          xgb_predicted: s.xgb_predicted ?? null,
          lr_error: s.lr_error ?? null,
          xgb_error: s.xgb_error ?? null,
          validation_type: s.validation_type ?? null,
        }))
      : (smartResult.monthly_history || []).map(h => ({
          month: h.month,
          actual: h.total_expense,
          lr_predicted: h.lr_predicted ?? null,
          xgb_predicted: h.xgb_predicted ?? null,
          lr_error: h.lr_error ?? null,
          xgb_error: h.xgb_error ?? null,
          validation_type: h.validation_type ?? null,
        }));

    const nextLr = smartResult.granularity && smartResult.granularity !== "monthly"
      ? (smartResult.next_step_lr ?? null)
      : (smartResult.lr_prediction ?? null);
    const nextXgb = smartResult.granularity && smartResult.granularity !== "monthly"
      ? (smartResult.next_step_xgb ?? null)
      : (smartResult.xgboost_prediction ?? null);

    if (nextLr != null || nextXgb != null) {
      src.push({
        month: smartResult.granularity === "monthly" || !smartResult.granularity ? "Next Month (Pred)" : "Next Step (Pred)",
        actual: null as any,
        lr_predicted: nextLr,
        xgb_predicted: nextXgb,
        lr_error: null,
        xgb_error: null,
        validation_type: null,
      });
    }
    return src;
  }, [smartResult]);

  const categoryBarData = useMemo(() => {
    if (!smartResult?.category_predictions) return [];
    return Object.entries(smartResult.category_predictions).map(([cat, amount]) => ({
      category: cat.charAt(0).toUpperCase() + cat.slice(1),
      amount: Number(amount) || 0,
    })).sort((a, b) => (Number(b.amount) || 0) - (Number(a.amount) || 0));
  }, [smartResult]);

  const expenseDiff = useMemo(() => {
    if (!smartResult?.current_month_expense || !smartResult?.predicted_expense) return 0;
    const diff = smartResult.predicted_expense - smartResult.current_month_expense;
    const pct = (diff / smartResult.current_month_expense) * 100;
    return Math.round(pct * 10) / 10;
  }, [smartResult]);

  return (
    <div className="max-w-7xl mx-auto px-4 space-y-6">

      {/* ─── Standard FinFlow Page Header ─── */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">Machine Learning Engine</h2>
          <p className="text-xs sm:text-sm text-slate-500">
            AI-driven next-month expense forecasting with XGBoost & Linear Regression ensemble.
          </p>
        </div>

        <div className="flex items-center gap-3 w-full sm:w-auto">
          {/* Live Sync Status Indicator */}
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-bold">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            <span>Live Forecast Active</span>
          </div>

          {/* Refresh Forecast Button */}
          <button
            onClick={fetchSmartPrediction}
            disabled={smartLoading}
            className="flex items-center gap-2 bg-brand-accent hover:bg-brand-accent-hover text-white px-4 py-2 rounded-xl text-xs sm:text-sm font-bold shadow-md transition-all active:scale-95 disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw size={14} className={smartLoading ? "animate-spin" : ""} />
            <span>{smartLoading ? "Analyzing..." : "Refresh Forecast"}</span>
          </button>
        </div>
      </div>

      {/* ─── Mode Switcher (Live Account vs Custom Kaggle Studio) ─── */}
      <div className="flex items-center gap-2 p-1 bg-slate-100 rounded-xl w-fit">
        <button
          onClick={() => setActiveTab("smart")}
          className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
            activeTab === "smart"
              ? "bg-white text-slate-900 shadow-xs"
              : "text-slate-500 hover:text-slate-900"
          }`}
        >
          <Sparkles size={14} className={activeTab === "smart" ? "text-brand-accent" : ""} />
          <span>Live Account Forecast</span>
        </button>
        <button
          onClick={() => setActiveTab("custom")}
          className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
            activeTab === "custom"
              ? "bg-white text-slate-900 shadow-xs"
              : "text-slate-500 hover:text-slate-900"
          }`}
        >
          <Database size={14} className={activeTab === "custom" ? "text-brand-accent" : ""} />
          <span>Custom Dataset Studio</span>
        </button>
      </div>

      {/* =================================================================== */}
      {/* TAB 1: SMART NEXT-MONTH EXPENSE PREDICTION                          */}
      {/* =================================================================== */}
      {activeTab === "smart" && (
        <div className="space-y-6">

          {/* Forecast Summary Card */}
          <div className="glass-card p-5 border border-indigo-100 bg-gradient-to-br from-indigo-50/40 via-white to-slate-50/60 shadow-md">
            <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-brand-accent/10 text-brand-accent flex items-center justify-center shrink-0 font-bold">
                  <Brain size={22} />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-bold text-slate-900">
                      Ensemble Forecasting Model Active
                    </h3>
                    <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800">
                      Synced
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Trained on your {transactions.length} transactions using XGBoost (65% weight) and Scaled Linear Regression (35% weight) with category trend momentum.
                  </p>
                </div>
              </div>

              {lastUpdated && (
                <div className="text-xs text-slate-400 font-medium whitespace-nowrap self-end md:self-center">
                  Updated: {lastUpdated.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                </div>
              )}
            </div>
          </div>

          {/* Error Message */}
          {smartError && (
            <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 flex items-center gap-3">
              <AlertCircle size={18} className="shrink-0 text-rose-600" />
              <p className="text-xs sm:text-sm font-semibold">{smartError}</p>
            </div>
          )}

          {/* Empty State when no transactions exist */}
          {(!transactions || transactions.length === 0) && (
            <div className="glass-card p-12 text-center space-y-3">
              <div className="w-16 h-16 rounded-2xl bg-indigo-50 text-brand-accent mx-auto flex items-center justify-center">
                <FileSpreadsheet size={32} />
              </div>
              <h3 className="text-lg font-bold text-slate-900">No Transactions Available for ML Forecasting</h3>
              <p className="text-xs sm:text-sm text-slate-500 max-w-md mx-auto">
                Add income and expense transactions in FinFlow, and the ML engine will automatically compute high-accuracy next month forecasts.
              </p>
            </div>
          )}

          {/* Loading State Skeleton */}
          {smartLoading && !smartResult && (
            <div className="flex h-64 items-center justify-center">
              <div className="w-12 h-12 border-4 border-slate-100 border-t-indigo-600 rounded-full animate-spin" />
            </div>
          )}

          {/* Forecast Results Cards */}
          {smartResult && (
            <>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">

                {/* Card 1: Primary Highlight Card (Next Month Forecast) */}
                <div className="p-6 bg-indigo-600 text-white rounded-2xl shadow-lg border-none relative overflow-hidden group">
                  <div className="absolute top-0 right-0 p-2 opacity-10 group-hover:opacity-20 transition-opacity">
                    <Target size={64} />
                  </div>
                  <div className="flex items-center justify-between mb-4">
                    <div className="w-10 h-10 bg-white/20 rounded-xl flex items-center justify-center">
                      <Target size={20} />
                    </div>
                    <span className="text-emerald-300 text-xs font-black bg-white/10 px-2 py-1 rounded-lg border border-white/10">
                      Next Month
                    </span>
                  </div>
                  <p className="text-indigo-100 text-xs font-black uppercase tracking-widest mb-1">
                    Predicted Expense
                  </p>
                  <h3 className="text-3xl font-black mt-1">
                    {currency}{fmt(smartResult.predicted_expense)}
                  </h3>
                  <div className="mt-3 flex items-center gap-2">
                    {expenseDiff > 0 ? (
                      <span className="text-[10px] font-black px-1.5 py-0.5 rounded-md bg-white/10 border border-white/10 text-amber-200 flex items-center gap-1">
                        <ArrowUpRight size={12} /> +{expenseDiff}% vs current
                      </span>
                    ) : expenseDiff < 0 ? (
                      <span className="text-[10px] font-black px-1.5 py-0.5 rounded-md bg-white/10 border border-white/10 text-emerald-200 flex items-center gap-1">
                        <ArrowDownRight size={12} /> {expenseDiff}% vs current
                      </span>
                    ) : (
                      <span className="text-indigo-200 text-xs font-medium">Equal to current month</span>
                    )}
                  </div>
                </div>

                {/* Card 2: Current Month Total */}
                <div className="glass-card p-6">
                  <div className="flex items-center justify-between mb-4">
                    <div className="w-10 h-10 bg-indigo-50 text-brand-accent rounded-xl flex items-center justify-center">
                      <TrendingUp size={20} />
                    </div>
                    <span className="text-slate-400 text-[10px] font-black uppercase tracking-widest">
                      Actual MTD
                    </span>
                  </div>
                  <p className="text-slate-500 text-xs font-black uppercase tracking-widest mb-1">
                    Current Month Spent
                  </p>
                  <h3 className="text-3xl font-black text-slate-900 mt-1">
                    {currency}{fmt(smartResult.current_month_expense)}
                  </h3>
                  <p className="text-xs text-slate-400 font-medium mt-2">
                    Tracked expenditure so far
                  </p>
                </div>

                {/* Card 3: Projected Savings */}
                <div className="glass-card p-6">
                  <div className="flex items-center justify-between mb-4">
                    <div className="w-10 h-10 bg-emerald-50 text-emerald-600 rounded-xl flex items-center justify-center">
                      <DollarSign size={20} />
                    </div>
                    <span className="text-slate-400 text-[10px] font-black uppercase tracking-widest">
                      Projected
                    </span>
                  </div>
                  <p className="text-slate-500 text-xs font-black uppercase tracking-widest mb-1">
                    Projected Net Savings
                  </p>
                  <h3 className="text-3xl font-black text-emerald-600 mt-1">
                    {currency}{fmt(smartResult.savings_prediction)}
                  </h3>
                  <p className="text-xs text-slate-400 font-medium mt-2">
                    Based on {currency}{fmt(smartResult.monthly_income)} baseline income
                  </p>
                </div>

                {/* Card 4: Model Reliability Score */}
                <div className="glass-card p-6">
                  <div className="flex items-center justify-between mb-4">
                    <div className="w-10 h-10 bg-indigo-50 text-brand-accent rounded-xl flex items-center justify-center">
                      <ShieldCheck size={20} />
                    </div>
                    {/* Dynamic badge — driven by API reliability_label, NOT hardcoded */}
                    {smartResult.reliability ? (
                      <span
                        className="text-[10px] font-black px-2 py-0.5 rounded-md border"
                        style={{
                          color: smartResult.reliability.reliability_label === "Insufficient Data" ? "#64748B" :
                                 smartResult.reliability.reliability_label === "Low Reliability"   ? "#991B1B" :
                                 smartResult.reliability.reliability_label === "Moderate"          ? "#92400E" :
                                 smartResult.reliability.reliability_label === "Good"              ? "#3730A3" : "#065F46",
                          backgroundColor: smartResult.reliability.reliability_label === "Insufficient Data" ? "#F1F5F9" :
                                           smartResult.reliability.reliability_label === "Low Reliability"   ? "#FEF2F2" :
                                           smartResult.reliability.reliability_label === "Moderate"          ? "#FFFBEB" :
                                           smartResult.reliability.reliability_label === "Good"              ? "#EEF2FF" : "#ECFDF5",
                          borderColor: smartResult.reliability.reliability_label === "Insufficient Data" ? "#CBD5E1" :
                                       smartResult.reliability.reliability_label === "Low Reliability"   ? "#FECACA" :
                                       smartResult.reliability.reliability_label === "Moderate"          ? "#FDE68A" :
                                       smartResult.reliability.reliability_label === "Good"              ? "#C7D2FE" : "#A7F3D0",
                        }}
                      >
                        {smartResult.reliability.reliability_label}
                      </span>
                    ) : null}
                  </div>
                  <p className="text-slate-500 text-xs font-black uppercase tracking-widest mb-1">
                    Forecast Reliability
                  </p>
                  {smartResult.reliability?.reliability_score != null ? (
                    <h3 className="text-3xl font-black text-brand-accent mt-1">
                      {smartResult.reliability.reliability_score}%
                    </h3>
                  ) : (
                    <h3 className="text-xl font-black text-slate-400 mt-1">
                      Insufficient Data
                    </h3>
                  )}
                  {/* Tooltip explaining what reliability means */}
                  <div className="mt-2 group relative">
                    <p className="text-xs text-slate-400 font-medium flex items-center gap-1 cursor-help">
                      <Info size={12} className="shrink-0" />
                      <span className="truncate">
                        {smartResult.reliability
                          ? `${smartResult.reliability.n_months} month(s) · ${smartResult.reliability.n_transactions} tx`
                          : smartResult.model_used}
                      </span>
                    </p>
                    {smartResult.reliability?.explanation && (
                      <div className="absolute bottom-full left-0 mb-2 w-64 bg-slate-900 text-white text-[10px] rounded-xl p-3 shadow-xl opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none z-50 leading-relaxed">
                        {smartResult.reliability.explanation}
                      </div>
                    )}
                  </div>
                </div>

              </div>

              {/* Separate Model Expense Forecasts (LR vs XGBoost vs Ensemble) */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="glass-card p-5 border-l-4 border-l-sky-600">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-[11px] font-black uppercase tracking-wider text-sky-700">
                      Linear Regression (Expense)
                    </span>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-sky-50 text-sky-700 border border-sky-200">
                      Scaled LR
                    </span>
                  </div>
                  <p className="text-2xl font-black text-slate-900">
                    {smartResult.lr_prediction != null ? `${currency}${fmt(smartResult.lr_prediction)}` : "N/A"}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-1">
                    {smartResult.lr_prediction != null
                      ? "Independent next-month expense prediction (not income)"
                      : "Need ≥ 3 calendar months to train Linear Regression"}
                  </p>
                </div>

                <div className="glass-card p-5 border-l-4 border-l-indigo-600">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-[11px] font-black uppercase tracking-wider text-indigo-700">
                      XGBoost Regression (Expense)
                    </span>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200">
                      Gradient Boost
                    </span>
                  </div>
                  <p className="text-2xl font-black text-slate-900">
                    {smartResult.xgboost_prediction != null ? `${currency}${fmt(smartResult.xgboost_prediction)}` : "N/A"}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-1">
                    {smartResult.xgboost_prediction != null
                      ? "Independent next-month expense prediction (not income)"
                      : "Need ≥ 3 calendar months to train XGBoost"}
                  </p>
                </div>

                <div className="glass-card p-5 border-l-4 border-l-emerald-600">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-[11px] font-black uppercase tracking-wider text-emerald-700">
                      Weighted Ensemble (Expense)
                    </span>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                      65% XGB + 35% LR
                    </span>
                  </div>
                  <p className="text-2xl font-black text-slate-900">
                    {smartResult.ensemble_prediction != null
                      ? `${currency}${fmt(smartResult.ensemble_prediction)}`
                      : `${currency}${fmt(smartResult.predicted_expense)}`}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-1">
                    {smartResult.ensemble_prediction != null
                      ? "Calculated as 0.65 × XGBoost + 0.35 × Linear Regression"
                      : `Baseline fallback: ${smartResult.model_used}`}
                  </p>
                </div>
              </div>

              {/* Main Visualizations Grid */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">

                {/* Left (2 cols): Historical Trend & Next-Month Point */}
                <div className="lg:col-span-2 glass-card p-6 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                        <TrendingUp size={18} className="text-brand-accent" />
                        Historical Cash Flow & Next-Month Forecast
                      </h3>
                      <p className="text-xs text-slate-500">
                        Tracks month-over-month expenses with the ML projected next-month benchmark
                      </p>
                    </div>
                    <div className="flex items-center gap-3 text-xs font-bold">
                      <span className="flex items-center gap-1.5 text-slate-600">
                        <span className="w-3 h-3 rounded bg-indigo-600 inline-block" /> Expense
                      </span>
                      <span className="flex items-center gap-1.5 text-slate-600">
                        <span className="w-3 h-3 rounded bg-emerald-500 inline-block" /> Income
                      </span>
                    </div>
                  </div>

                  <div className="h-[300px] w-full min-w-0 pt-2">
                    <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={0}>
                      <AreaChart data={monthlyTimelineData}>
                        <defs>
                          <linearGradient id="colorIncomeML" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#10B981" stopOpacity={0.15}/>
                            <stop offset="95%" stopColor="#10B981" stopOpacity={0}/>
                          </linearGradient>
                          <linearGradient id="colorExpenseML" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#4F46E5" stopOpacity={0.15}/>
                            <stop offset="95%" stopColor="#4F46E5" stopOpacity={0}/>
                          </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                        <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{fill: '#64748B', fontSize: 12}} dy={10} />
                        <YAxis axisLine={false} tickLine={false} tick={{fill: '#64748B', fontSize: 12}} />
                        <Tooltip
                          formatter={(value: any) => [`${currency}${fmt(value)}`, ""]}
                          contentStyle={{
                            borderRadius: '12px',
                            border: 'none',
                            boxShadow: '0 10px 15px -3px rgba(0, 0, 0, 0.1)',
                            fontSize: '12px'
                          }}
                        />
                        <Area
                          type="monotone"
                          dataKey="income"
                          name="Income"
                          stroke="#10B981"
                          strokeWidth={2}
                          fillOpacity={1}
                          fill="url(#colorIncomeML)"
                        />
                        <Area
                          type="monotone"
                          dataKey="expense"
                          name="Expense"
                          stroke="#4F46E5"
                          strokeWidth={3}
                          fillOpacity={1}
                          fill="url(#colorExpenseML)"
                          dot={{ r: 4, fill: "#4F46E5" }}
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                {/* Right (1 col): Category-wise Next Month Breakdown */}
                <div className="glass-card p-6 space-y-4">
                  <div>
                    <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                      <Layers size={18} className="text-brand-accent" />
                      Predicted Category Breakdown
                    </h3>
                    <p className="text-xs text-slate-500">
                      Category spending forecast for next month
                    </p>
                  </div>

                  {categoryBarData.length === 0 ? (
                    <div className="p-8 text-center text-xs text-slate-400">
                      No category data available yet.
                    </div>
                  ) : (
                    <div className="space-y-3 max-h-[300px] overflow-y-auto pr-1">
                      {categoryBarData.map((item) => {
                        const pct = smartResult.predicted_expense > 0
                          ? Math.round((item.amount / smartResult.predicted_expense) * 100)
                          : 0;
                        return (
                          <div key={item.category} className="space-y-1">
                            <div className="flex justify-between text-xs font-bold">
                              <span className="text-slate-700">{item.category}</span>
                              <span className="font-mono text-slate-900">
                                {currency}{fmt(item.amount)} <span className="text-slate-400 font-normal">({pct}%)</span>
                              </span>
                            </div>
                            <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
                              <div
                                className="h-full rounded-full bg-brand-accent transition-all duration-500"
                                style={{ width: `${Math.min(100, Math.max(5, pct))}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

              </div>

              {/* ─── Dedicated Linear Regression & XGBoost Visualizations ─── */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* 1. Linear Regression Visualization */}
                <div className="glass-card p-6 space-y-4 border-t-4 border-t-sky-600">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                        <TrendingUp size={18} className="text-sky-600" />
                        Linear Regression: Actual vs. Predicted Expenses
                      </h3>
                      <p className="text-xs text-slate-500">
                        Historical & next-month expense forecast using Scaled Linear Regression
                      </p>
                    </div>
                    <div className="flex items-center gap-2 text-[11px] font-bold">
                      <span className="px-2.5 py-1 rounded-lg bg-sky-50 text-sky-700 border border-sky-200">
                        Val MAE: {smartResult.evaluation_metrics?.linear_regression.val_mae != null
                          ? `${currency}${fmt(smartResult.evaluation_metrics.linear_regression.val_mae)}`
                          : "N/A"}
                      </span>
                    </div>
                  </div>

                  {smartResult.lr_prediction == null ? (
                    <div className="h-[260px] flex flex-col items-center justify-center text-center bg-slate-50 rounded-xl p-6 border border-slate-100">
                      <Info size={24} className="text-slate-400 mb-2" />
                      <p className="text-xs font-bold text-slate-700">Insufficient History for Linear Regression</p>
                      <p className="text-[11px] text-slate-500 mt-1 max-w-xs">
                        At least 3 calendar months of expense transactions are required to train Linear Regression with lagged time-series features.
                      </p>
                    </div>
                  ) : (
                    <div className="h-[260px] w-full min-w-0">
                      <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={0} debounce={50}>
                        <LineChart data={modelComparisonChartData} margin={{ top: 10, right: 16, left: 0, bottom: 5 }}>
                          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                          <XAxis dataKey="month" axisLine={false} tickLine={false} tick={{ fill: "#64748B", fontSize: 11 }} />
                          <YAxis axisLine={false} tickLine={false} tick={{ fill: "#64748B", fontSize: 11 }} tickFormatter={(v) => `${currency}${v}`} />
                          <Tooltip
                            formatter={(value: any, name: string) => [value != null ? `${currency}${fmt(Number(value))}` : "N/A", name]}
                            contentStyle={{ borderRadius: "12px", border: "none", boxShadow: "0 10px 15px -3px rgba(0,0,0,0.1)", fontSize: "12px" }}
                          />
                          <Legend wrapperStyle={{ fontSize: "11px" }} />
                          <Line type="monotone" dataKey="actual" name="Actual Expense" stroke="#334155" strokeWidth={2.5} dot={{ r: 4 }} connectNulls={false} />
                          <Line type="monotone" dataKey="lr_predicted" name="LR Predicted Expense" stroke="#0284C7" strokeWidth={2.5} strokeDasharray="5 4" dot={{ r: 4, fill: "#0284C7" }} connectNulls />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                  )}

                  {/* LR Prediction Error Summary */}
                  <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-100 text-xs">
                    <div className="p-2.5 rounded-lg bg-slate-50">
                      <span className="text-[10px] text-slate-500 font-bold uppercase block">Latest Step Error</span>
                      <span className="font-mono font-bold text-slate-900">
                        {(() => {
                          const src = (smartResult.series_history && smartResult.series_history.length > 0)
                            ? smartResult.series_history
                            : (smartResult.monthly_history || []);
                          const lastWithErr = [...src].reverse().find(h => h.lr_error != null);
                          return lastWithErr?.lr_error != null ? `${currency}${fmt(Math.abs(lastWithErr.lr_error))}` : "N/A";
                        })()}
                      </span>
                    </div>
                    <div className="p-2.5 rounded-lg bg-slate-50">
                      <span className="text-[10px] text-slate-500 font-bold uppercase block">Val RMSE</span>
                      <span className="font-mono font-bold text-slate-900">
                        {smartResult.evaluation_metrics?.linear_regression.val_rmse != null
                          ? `${currency}${fmt(smartResult.evaluation_metrics.linear_regression.val_rmse)}`
                          : "N/A"}
                      </span>
                    </div>
                    <div className="p-2.5 rounded-lg bg-slate-50">
                      <span className="text-[10px] text-slate-500 font-bold uppercase block">Next Month (LR)</span>
                      <span className="font-mono font-bold text-sky-700">
                        {smartResult.lr_prediction != null ? `${currency}${fmt(smartResult.lr_prediction)}` : "N/A"}
                      </span>
                    </div>
                  </div>
                </div>

                {/* 2. XGBoost Regression Visualization */}
                <div className="glass-card p-6 space-y-4 border-t-4 border-t-indigo-600">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                        <Cpu size={18} className="text-indigo-600" />
                        XGBoost Regression: Actual vs. Predicted Expenses
                      </h3>
                      <p className="text-xs text-slate-500">
                        Historical & next-month expense forecast using XGBoost Regressor
                      </p>
                    </div>
                    <div className="flex items-center gap-2 text-[11px] font-bold">
                      <span className="px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-200">
                        Val MAE: {smartResult.evaluation_metrics?.xgboost.val_mae != null
                          ? `${currency}${fmt(smartResult.evaluation_metrics.xgboost.val_mae)}`
                          : "N/A"}
                      </span>
                    </div>
                  </div>

                  {smartResult.xgboost_prediction == null ? (
                    <div className="h-[260px] flex flex-col items-center justify-center text-center bg-slate-50 rounded-xl p-6 border border-slate-100">
                      <Info size={24} className="text-slate-400 mb-2" />
                      <p className="text-xs font-bold text-slate-700">Insufficient History for XGBoost Regression</p>
                      <p className="text-[11px] text-slate-500 mt-1 max-w-xs">
                        At least 3 calendar months of expense transactions are required to train XGBoost with lagged time-series features.
                      </p>
                    </div>
                  ) : (
                    <div className="h-[260px] w-full min-w-0">
                      <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={0} debounce={50}>
                        <LineChart data={modelComparisonChartData} margin={{ top: 10, right: 16, left: 0, bottom: 5 }}>
                          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                          <XAxis dataKey="month" axisLine={false} tickLine={false} tick={{ fill: "#64748B", fontSize: 11 }} />
                          <YAxis axisLine={false} tickLine={false} tick={{ fill: "#64748B", fontSize: 11 }} tickFormatter={(v) => `${currency}${v}`} />
                          <Tooltip
                            formatter={(value: any, name: string) => [value != null ? `${currency}${fmt(Number(value))}` : "N/A", name]}
                            contentStyle={{ borderRadius: "12px", border: "none", boxShadow: "0 10px 15px -3px rgba(0,0,0,0.1)", fontSize: "12px" }}
                          />
                          <Legend wrapperStyle={{ fontSize: "11px" }} />
                          <Line type="monotone" dataKey="actual" name="Actual Expense" stroke="#334155" strokeWidth={2.5} dot={{ r: 4 }} connectNulls={false} />
                          <Line type="monotone" dataKey="xgb_predicted" name="XGBoost Predicted Expense" stroke="#4F46E5" strokeWidth={2.5} strokeDasharray="5 4" dot={{ r: 4, fill: "#4F46E5" }} connectNulls />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                  )}

                  {/* XGBoost Prediction Error Summary */}
                  <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-100 text-xs">
                    <div className="p-2.5 rounded-lg bg-slate-50">
                      <span className="text-[10px] text-slate-500 font-bold uppercase block">Latest Step Error</span>
                      <span className="font-mono font-bold text-slate-900">
                        {(() => {
                          const src = (smartResult.series_history && smartResult.series_history.length > 0)
                            ? smartResult.series_history
                            : (smartResult.monthly_history || []);
                          const lastWithErr = [...src].reverse().find(h => h.xgb_error != null);
                          return lastWithErr?.xgb_error != null ? `${currency}${fmt(Math.abs(lastWithErr.xgb_error))}` : "N/A";
                        })()}
                      </span>
                    </div>
                    <div className="p-2.5 rounded-lg bg-slate-50">
                      <span className="text-[10px] text-slate-500 font-bold uppercase block">Val RMSE</span>
                      <span className="font-mono font-bold text-slate-900">
                        {smartResult.evaluation_metrics?.xgboost.val_rmse != null
                          ? `${currency}${fmt(smartResult.evaluation_metrics.xgboost.val_rmse)}`
                          : "N/A"}
                      </span>
                    </div>
                    <div className="p-2.5 rounded-lg bg-slate-50">
                      <span className="text-[10px] text-slate-500 font-bold uppercase block">Next Month (XGB)</span>
                      <span className="font-mono font-bold text-indigo-700">
                        {smartResult.xgboost_prediction != null ? `${currency}${fmt(smartResult.xgboost_prediction)}` : "N/A"}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* ─── 3. Algorithm Comparison Section (XGBoost vs Linear Regression) ─── */}
              <div className="glass-card p-6 space-y-5 border border-slate-200">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                      <Award size={18} className="text-amber-500" />
                      Algorithm Comparison: XGBoost Regression vs. Linear Regression
                    </h3>
                    <p className="text-xs text-slate-500">
                      Walk-forward chronological validation on unseen future months (strictly lagged features, zero target leakage)
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-slate-500 font-medium">Best Model (Validation):</span>
                    {smartResult.evaluation_metrics?.best_model ? (
                      <span className="px-3 py-1 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                        {smartResult.evaluation_metrics.best_model}
                      </span>
                    ) : (
                      <span className="px-3 py-1 rounded-full text-xs font-bold bg-amber-50 text-amber-700 border border-amber-200">
                        N/A (Insufficient Validation Data)
                      </span>
                    )}
                  </div>
                </div>

                {!smartResult.evaluation_metrics?.best_model && (
                  <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-start gap-2.5">
                    <AlertCircle size={16} className="shrink-0 text-amber-600 mt-0.5" />
                    <div>
                      <span className="font-bold">Dataset too small for out-of-sample model comparison: </span>
                      Walk-forward time-series validation requires at least <strong>4 calendar months</strong> of expense history (2+ lagged training months and 1+ unseen validation month). Metrics below show <strong>N/A</strong> wherever validation data is unavailable.
                    </div>
                  </div>
                )}

                {/* Comparison Table: MAE, RMSE, R² */}
                <div className="overflow-x-auto border border-slate-200 rounded-xl">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 font-bold border-b border-slate-200 text-slate-700">
                      <tr>
                        <th className="py-3 px-4 text-left">Algorithm</th>
                        <th className="py-3 px-4 text-right">Val MAE ({currency})</th>
                        <th className="py-3 px-4 text-right">Val RMSE ({currency})</th>
                        <th className="py-3 px-4 text-right">Val R² Score</th>
                        <th className="py-3 px-4 text-right">In-Sample MAE</th>
                        <th className="py-3 px-4 text-right">In-Sample R²</th>
                        <th className="py-3 px-4 text-right">Next-Month Expense</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-mono">
                      <tr className={smartResult.evaluation_metrics?.best_model === "XGBoost Regression" ? "bg-indigo-50/40" : ""}>
                        <td className="py-3 px-4 font-sans font-semibold text-slate-900 flex items-center gap-2">
                          <span className="w-2.5 h-2.5 rounded-full bg-indigo-600 inline-block" />
                          XGBoost Regression
                          {smartResult.evaluation_metrics?.best_model === "XGBoost Regression" && (
                            <span className="text-[10px] font-black bg-emerald-500 text-white px-1.5 py-0.5 rounded">BEST</span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right">
                          {smartResult.evaluation_metrics?.xgboost.val_mae != null ? `${currency}${fmt(smartResult.evaluation_metrics.xgboost.val_mae)}` : "N/A"}
                        </td>
                        <td className="py-3 px-4 text-right">
                          {smartResult.evaluation_metrics?.xgboost.val_rmse != null ? `${currency}${fmt(smartResult.evaluation_metrics.xgboost.val_rmse)}` : "N/A"}
                        </td>
                        <td className="py-3 px-4 text-right font-bold text-indigo-700">
                          {smartResult.evaluation_metrics?.xgboost.val_r2 != null ? fmtMetric(smartResult.evaluation_metrics.xgboost.val_r2) : "N/A"}
                        </td>
                        <td className="py-3 px-4 text-right text-slate-500">
                          {smartResult.evaluation_metrics?.xgboost.insample_mae != null ? `${currency}${fmt(smartResult.evaluation_metrics.xgboost.insample_mae)}` : "N/A"}
                        </td>
                        <td className="py-3 px-4 text-right text-slate-500">
                          {smartResult.evaluation_metrics?.xgboost.insample_r2 != null ? fmtMetric(smartResult.evaluation_metrics.xgboost.insample_r2) : "N/A"}
                        </td>
                        <td className="py-3 px-4 text-right font-bold text-slate-900">
                          {smartResult.xgboost_prediction != null ? `${currency}${fmt(smartResult.xgboost_prediction)}` : "N/A"}
                        </td>
                      </tr>
                      <tr className={smartResult.evaluation_metrics?.best_model === "Linear Regression" ? "bg-sky-50/40" : ""}>
                        <td className="py-3 px-4 font-sans font-semibold text-slate-900 flex items-center gap-2">
                          <span className="w-2.5 h-2.5 rounded-full bg-sky-600 inline-block" />
                          Linear Regression
                          {smartResult.evaluation_metrics?.best_model === "Linear Regression" && (
                            <span className="text-[10px] font-black bg-emerald-500 text-white px-1.5 py-0.5 rounded">BEST</span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right">
                          {smartResult.evaluation_metrics?.linear_regression.val_mae != null ? `${currency}${fmt(smartResult.evaluation_metrics.linear_regression.val_mae)}` : "N/A"}
                        </td>
                        <td className="py-3 px-4 text-right">
                          {smartResult.evaluation_metrics?.linear_regression.val_rmse != null ? `${currency}${fmt(smartResult.evaluation_metrics.linear_regression.val_rmse)}` : "N/A"}
                        </td>
                        <td className="py-3 px-4 text-right font-bold text-sky-700">
                          {smartResult.evaluation_metrics?.linear_regression.val_r2 != null ? fmtMetric(smartResult.evaluation_metrics.linear_regression.val_r2) : "N/A"}
                        </td>
                        <td className="py-3 px-4 text-right text-slate-500">
                          {smartResult.evaluation_metrics?.linear_regression.insample_mae != null ? `${currency}${fmt(smartResult.evaluation_metrics.linear_regression.insample_mae)}` : "N/A"}
                        </td>
                        <td className="py-3 px-4 text-right text-slate-500">
                          {smartResult.evaluation_metrics?.linear_regression.insample_r2 != null ? fmtMetric(smartResult.evaluation_metrics.linear_regression.insample_r2) : "N/A"}
                        </td>
                        <td className="py-3 px-4 text-right font-bold text-slate-900">
                          {smartResult.lr_prediction != null ? `${currency}${fmt(smartResult.lr_prediction)}` : "N/A"}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                {/* Combined Actual vs Predicted Expense Comparison Chart */}
                {modelComparisonChartData.length > 0 && (
                  <div className="space-y-2 pt-2">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                      Actual vs. Predicted Expense Comparison (Linear Regression vs. XGBoost)
                    </h4>
                    <div className="h-[280px] w-full min-w-0">
                      <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={0} debounce={50}>
                        <LineChart data={modelComparisonChartData} margin={{ top: 10, right: 20, left: 0, bottom: 5 }}>
                          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                          <XAxis dataKey="month" axisLine={false} tickLine={false} tick={{ fill: "#64748B", fontSize: 11 }} />
                          <YAxis axisLine={false} tickLine={false} tick={{ fill: "#64748B", fontSize: 11 }} tickFormatter={(v) => `${currency}${v}`} />
                          <Tooltip
                            formatter={(value: any, name: string) => [value != null ? `${currency}${fmt(Number(value))}` : "N/A", name]}
                            contentStyle={{ borderRadius: "12px", border: "none", boxShadow: "0 10px 15px -3px rgba(0,0,0,0.1)", fontSize: "12px" }}
                          />
                          <Legend wrapperStyle={{ fontSize: "12px" }} />
                          <Line type="monotone" dataKey="actual" name="Actual Expense" stroke="#0F172A" strokeWidth={3} dot={{ r: 4, fill: "#0F172A" }} connectNulls={false} />
                          <Line type="monotone" dataKey="lr_predicted" name="Linear Regression" stroke="#0284C7" strokeWidth={2.5} strokeDasharray="5 4" dot={{ r: 4, fill: "#0284C7" }} connectNulls />
                          <Line type="monotone" dataKey="xgb_predicted" name="XGBoost Regression" stroke="#4F46E5" strokeWidth={2.5} strokeDasharray="2 2" dot={{ r: 4, fill: "#4F46E5" }} connectNulls />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                )}
              </div>

              {/* Evaluation Metrics & Reliability Detail Panel */}
              {(smartResult.evaluation_metrics || smartResult.reliability) && (
                <div className="glass-card p-6 border border-slate-200 space-y-4">
                  <div className="flex items-center gap-2 text-slate-700 font-bold text-sm">
                    <Activity size={16} className="text-brand-accent" />
                    <span>Model Evaluation Details</span>
                    {smartResult.evaluated_at && (
                      <span className="ml-auto text-[10px] font-medium text-slate-400">
                        Evaluated: {new Date(smartResult.evaluated_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </span>
                    )}
                  </div>

                  {/* Reliability metadata row */}
                  {smartResult.reliability && (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                        <span className="text-[10px] text-slate-500 font-bold uppercase tracking-wider block mb-1">History Months</span>
                        <span className="text-base font-black text-slate-900">{smartResult.reliability.n_months}</span>
                      </div>
                      <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                        <span className="text-[10px] text-slate-500 font-bold uppercase tracking-wider block mb-1">Expense Transactions</span>
                        <span className="text-base font-black text-slate-900">{smartResult.reliability.n_transactions}</span>
                      </div>
                      <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                        <span className="text-[10px] text-slate-500 font-bold uppercase tracking-wider block mb-1">Validation Method</span>
                        <span className="text-xs font-semibold text-slate-700 leading-tight">
                          {smartResult.reliability.validation_method === "None" ||
                           smartResult.reliability.validation_method?.startsWith("None")
                            ? <span className="text-amber-600">None (data too sparse)</span>
                            : smartResult.reliability.validation_method}
                        </span>
                      </div>
                      <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                        <span className="text-[10px] text-slate-500 font-bold uppercase tracking-wider block mb-1">CV MAE</span>
                        <span className="text-base font-black text-slate-900">
                          {smartResult.reliability.cv_mae != null
                            ? `${currency}${fmt(smartResult.reliability.cv_mae)}`
                            : <span className="text-slate-400 text-xs font-semibold">N/A</span>}
                        </span>
                        {smartResult.reliability.cv_mae_pct != null && (
                          <span className="text-[10px] text-slate-400"> ({smartResult.reliability.cv_mae_pct}% of avg)</span>
                        )}
                      </div>
                    </div>
                  )}

                </div>
              )}

            </>
          )}

        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 2: KAGGLE & CUSTOM DATASET ML STUDIO                            */}
      {/* =================================================================== */}
      {activeTab === "custom" && (
        <div className="space-y-6">


          {/* Step Indicator */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            {STEPS.map((s, i) => {
              const stepIdx = STEPS.findIndex(st => st.id === customStep);
              const isCurrent = s.id === customStep;
              const isDone = i < stepIdx;
              return (
                <React.Fragment key={s.id}>
                  <button
                    onClick={() => {
                      if (datasetInfo && i <= stepIdx) setCustomStep(s.id);
                    }}
                    disabled={!datasetInfo && i > 0}
                    className={`flex items-center gap-2 px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                      isCurrent
                        ? "bg-brand-accent text-white shadow-sm"
                        : isDone
                        ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                        : "bg-slate-100 text-slate-400"
                    }`}
                  >
                    {isDone && <Check size={12} />}
                    {s.label}
                  </button>
                  {i < STEPS.length - 1 && (
                    <ChevronRight size={14} className="text-slate-300 shrink-0" />
                  )}
                </React.Fragment>
              );
            })}
          </div>

          {/* Error Message */}
          {customError && (
            <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 flex items-center gap-3">
              <AlertCircle size={18} className="shrink-0 text-rose-600" />
              <p className="text-xs sm:text-sm font-semibold">{customError}</p>
            </div>
          )}

          {/* STEP 1: Upload / Load Dataset */}
          {customStep === "upload" && (
            <div className="glass-card p-10 sm:p-14 border-2 border-dashed border-slate-200 text-center cursor-pointer hover:border-brand-accent transition-all"
              onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => {
                e.preventDefault(); setDragOver(false);
                const file = e.dataTransfer.files[0];
                if (file) handleFileUpload(file);
              }}
              onClick={() => fileRef.current?.click()}
            >
              <input
                ref={fileRef}
                type="file"
                accept=".csv"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleFileUpload(file);
                }}
              />
              <div className="w-16 h-16 rounded-2xl bg-indigo-50 text-brand-accent mx-auto flex items-center justify-center mb-4">
                <Upload size={28} />
              </div>
              <h3 className="text-lg font-bold text-slate-900 mb-1">Upload Any Custom Financial CSV</h3>
              <p className="text-xs sm:text-sm text-slate-500 max-w-sm mx-auto mb-4">
                Drag and drop your CSV dataset here, or browse files on your computer.
              </p>
              <span className="inline-block px-3 py-1.5 rounded-lg bg-slate-100 text-xs font-semibold text-slate-700">
                Supports .CSV • Automatic Feature Detection
              </span>
              <div className="mt-4">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleLoadKaggle();
                  }}
                  disabled={customLoading}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-brand-accent text-xs font-bold border border-indigo-200 transition-all cursor-pointer"
                >
                  <Database size={14} />
                  <span>{customLoading ? "Loading Sample..." : "Load Sample Dataset (test_dataset.csv)"}</span>
                </button>
              </div>
            </div>
          )}

          {/* STEP 2: Configure Target Column */}
          {customStep === "config" && datasetInfo && (
            <div className="space-y-6">
              {/* Dataset Overview Summary */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                <div className="glass-card p-4">
                  <span className="text-xs text-slate-500 block mb-1 font-bold uppercase tracking-wider">Total Rows</span>
                  <span className="text-xl font-bold font-mono text-slate-900">{datasetInfo.rows.toLocaleString()}</span>
                </div>
                <div className="glass-card p-4">
                  <span className="text-xs text-slate-500 block mb-1 font-bold uppercase tracking-wider">Total Features</span>
                  <span className="text-xl font-bold font-mono text-slate-900">{datasetInfo.columns}</span>
                </div>
                <div className="glass-card p-4">
                  <span className="text-xs text-slate-500 block mb-1 font-bold uppercase tracking-wider">Numerical Columns</span>
                  <span className="text-xl font-bold font-mono text-emerald-600">
                    {datasetInfo.numerical_columns.length}
                  </span>
                </div>
                <div className="glass-card p-4">
                  <span className="text-xs text-slate-500 block mb-1 font-bold uppercase tracking-wider">Categorical Columns</span>
                  <span className="text-xl font-bold font-mono text-brand-accent">
                    {datasetInfo.categorical_columns.length}
                  </span>
                </div>
              </div>

              {/* Target Column Selection Card */}
              <div className="glass-card p-6 space-y-4">
                <div>
                  <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                    <Target size={18} className="text-brand-accent" />
                    Select Target Column to Predict (Regression)
                  </h3>
                  <p className="text-xs text-slate-500">
                    The ML models (Linear Regression & XGBoost) will learn to predict this target variable using all other features.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5 max-h-60 overflow-y-auto p-1">
                  {datasetInfo.numerical_columns.map(col => (
                    <button
                      key={col}
                      onClick={() => setTargetCol(col)}
                      className={`p-3 rounded-xl text-left text-xs font-semibold border transition-all flex items-center justify-between cursor-pointer ${
                        targetCol === col
                          ? "bg-indigo-50 border-brand-accent text-brand-accent shadow-xs"
                          : "border-slate-200 hover:border-slate-300 text-slate-700 bg-white"
                      }`}
                    >
                      <span className="truncate">{col}</span>
                      {targetCol === col && <CheckCircle2 size={14} className="shrink-0 text-brand-accent" />}
                    </button>
                  ))}
                </div>

                <div className="flex justify-end pt-2">
                  <button
                    onClick={handleTrain}
                    disabled={customLoading || !targetCol}
                    className="flex items-center gap-2 px-6 py-2.5 rounded-xl bg-brand-accent hover:bg-brand-accent-hover text-white text-xs sm:text-sm font-bold shadow-md transition-all active:scale-95 disabled:opacity-50 cursor-pointer"
                  >
                    <Play size={16} />
                    <span>{customLoading ? "Training Models..." : `Train Models on '${targetCol}'`}</span>
                  </button>
                </div>
              </div>

              {/* Preview Table */}
              {datasetInfo.preview && datasetInfo.preview.length > 0 && (
                <div className="glass-card p-5 space-y-3">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    Dataset Preview (First 5 Rows)
                  </h4>
                  <div className="overflow-x-auto border border-slate-100 rounded-xl">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-slate-50 text-slate-600 font-bold border-b border-slate-200">
                        <tr>
                          {datasetInfo.column_names.slice(0, 10).map(c => (
                            <th key={c} className="py-2.5 px-3 whitespace-nowrap">{c}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 font-mono">
                        {datasetInfo.preview.map((row, idx) => (
                          <tr key={idx} className="hover:bg-slate-50">
                            {datasetInfo.column_names.slice(0, 10).map(c => (
                              <td key={c} className="py-2 px-3 whitespace-nowrap text-slate-600">
                                {String(row[c] ?? "—")}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* STEP 3 & 4: Model Comparison & Charts */}
          {(customStep === "train" || customStep === "results" || customStep === "predict") && trainResult && (
            <div className="space-y-6">

              {/* Model Performance Comparison Card */}
              <div className="glass-card p-6 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                      <Award size={18} className="text-amber-500" />
                      Model Accuracy Comparison (Target: {trainResult.target_column})
                    </h3>
                    <p className="text-xs text-slate-500">
                      Evaluated on 20% hold-out test set ({trainResult.test_samples.toLocaleString()} samples)
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-slate-500 font-medium">Best Performer:</span>
                    <span className="px-3 py-1 rounded-full text-xs font-bold bg-indigo-50 text-brand-accent">
                      {trainResult.best_model}
                    </span>
                  </div>
                </div>

                <div className="overflow-x-auto border border-slate-200 rounded-xl">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 font-bold border-b border-slate-200 text-slate-700">
                      <tr>
                        <th className="py-3 px-4 text-left">Model Algorithm</th>
                        <th className="py-3 px-4 text-right">MAE</th>
                        <th className="py-3 px-4 text-right">MSE</th>
                        <th className="py-3 px-4 text-right">RMSE</th>
                        <th className="py-3 px-4 text-right">R² Score (Accuracy)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-mono">
                      <tr className={trainResult.best_model === "XGBoost Regression" ? "bg-indigo-50/40" : ""}>
                        <td className="py-3 px-4 font-semibold text-slate-900 flex items-center gap-2">
                          {trainResult.best_model === "XGBoost Regression" && (
                            <span className="text-[10px] font-black bg-emerald-500 text-white px-1.5 py-0.5 rounded">WINNER</span>
                          )}
                          XGBoost Regressor
                        </td>
                        <td className="py-3 px-4 text-right">{fmtMetric(trainResult.metrics.xgboost.mae)}</td>
                        <td className="py-3 px-4 text-right">{fmtMetric(trainResult.metrics.xgboost.mse)}</td>
                        <td className="py-3 px-4 text-right">{fmtMetric(trainResult.metrics.xgboost.rmse)}</td>
                        <td className="py-3 px-4 text-right font-bold text-emerald-600">
                          {fmtMetric(trainResult.metrics.xgboost.r2)}
                        </td>
                      </tr>
                      <tr className={trainResult.best_model === "Linear Regression" ? "bg-indigo-50/40" : ""}>
                        <td className="py-3 px-4 font-semibold text-slate-900 flex items-center gap-2">
                          {trainResult.best_model === "Linear Regression" && (
                            <span className="text-[10px] font-black bg-emerald-500 text-white px-1.5 py-0.5 rounded">WINNER</span>
                          )}
                          Linear Regression
                        </td>
                        <td className="py-3 px-4 text-right">{fmtMetric(trainResult.metrics.linear_regression.mae)}</td>
                        <td className="py-3 px-4 text-right">{fmtMetric(trainResult.metrics.linear_regression.mse)}</td>
                        <td className="py-3 px-4 text-right">{fmtMetric(trainResult.metrics.linear_regression.rmse)}</td>
                        <td className="py-3 px-4 text-right font-bold text-brand-accent">
                          {fmtMetric(trainResult.metrics.linear_regression.r2)}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Chart Tabs (Actual vs Predicted / Residuals / Feature Importance) */}
              <div className="glass-card p-6 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => setChartTab("avp")}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                        chartTab === "avp"
                          ? "bg-brand-accent text-white"
                          : "bg-slate-100 text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      Actual vs. Predicted
                    </button>
                    <button
                      onClick={() => setChartTab("residuals")}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                        chartTab === "residuals"
                          ? "bg-brand-accent text-white"
                          : "bg-slate-100 text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      Residual Distribution
                    </button>
                    <button
                      onClick={() => setChartTab("importance")}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                        chartTab === "importance"
                          ? "bg-brand-accent text-white"
                          : "bg-slate-100 text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      Top Feature Importance
                    </button>
                  </div>
                </div>

                <div className="h-80 w-full min-w-0">
                  <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={0} debounce={50}>
                    {chartTab === "avp" ? (
                      <ScatterChart margin={{ top: 20, right: 20, bottom: 20, left: 10 }}>
                        <CartesianGrid strokeDasharray="3 3" opacity={0.5} />
                        <XAxis dataKey="actual" name="Actual" type="number" tick={{ fontSize: 11 }} />
                        <YAxis dataKey="predicted" name="Predicted" type="number" tick={{ fontSize: 11 }} />
                        <Tooltip cursor={{ strokeDasharray: "3 3" }} />
                        <Legend wrapperStyle={{ fontSize: "12px" }} />
                        <Scatter
                          name="XGBoost Predictions"
                          data={trainResult.charts.actual_vs_predicted_xgb}
                          fill="#4F46E5"
                          opacity={0.75}
                        />
                        <Scatter
                          name="Linear Regression Predictions"
                          data={trainResult.charts.actual_vs_predicted_lr}
                          fill="#0284C7"
                          opacity={0.65}
                        />
                      </ScatterChart>
                    ) : chartTab === "residuals" ? (
                      <ScatterChart margin={{ top: 20, right: 20, bottom: 20, left: 10 }}>
                        <CartesianGrid strokeDasharray="3 3" opacity={0.5} />
                        <XAxis dataKey="actual" name="Actual" type="number" tick={{ fontSize: 11 }} />
                        <YAxis dataKey="residual" name="Residual" type="number" tick={{ fontSize: 11 }} />
                        <ReferenceLine y={0} stroke="#EF4444" strokeDasharray="3 3" />
                        <Tooltip cursor={{ strokeDasharray: "3 3" }} />
                        <Legend wrapperStyle={{ fontSize: "12px" }} />
                        <Scatter
                          name="XGBoost Residuals"
                          data={trainResult.charts.residuals_xgb}
                          fill="#4F46E5"
                          opacity={0.75}
                        />
                        <Scatter
                          name="Linear Regression Residuals"
                          data={trainResult.charts.residuals_lr}
                          fill="#0284C7"
                          opacity={0.65}
                        />
                      </ScatterChart>
                    ) : (
                      <BarChart
                        data={trainResult.charts.feature_importance.slice(0, 10)}
                        layout="vertical"
                        margin={{ top: 10, right: 20, left: 60, bottom: 10 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" opacity={0.5} />
                        <XAxis type="number" tick={{ fontSize: 11 }} />
                        <YAxis dataKey="feature" type="category" tick={{ fontSize: 11 }} />
                        <Tooltip />
                        <Bar dataKey="importance" fill="#4F46E5" radius={[0, 4, 4, 0]} />
                      </BarChart>
                    )}
                  </ResponsiveContainer>
                </div>
              </div>

              {/* STEP 5: Real-Time Interactive Prediction Calculator */}
              <div className="glass-card p-6 space-y-4">
                <div>
                  <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                    <Zap size={18} className="text-brand-accent" />
                    Live Prediction Calculator (Target: {trainResult.target_column})
                  </h3>
                  <p className="text-xs text-slate-500">
                    Enter feature values below to get real-time predictions from both trained models.
                  </p>
                </div>

                <form onSubmit={handlePredict} className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
                    {trainResult.feature_columns.slice(0, 8).map(col => (
                      <div key={col} className="space-y-1">
                        <label className="text-xs font-semibold text-slate-700 block truncate" title={col}>
                          {col}
                        </label>
                        <input
                          type="text"
                          value={predInputs[col] ?? ""}
                          onChange={(e) => setPredInputs(prev => ({ ...prev, [col]: e.target.value }))}
                          placeholder="Enter value..."
                          className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-xs font-semibold focus:ring-2 focus:ring-brand-accent/20 outline-hidden"
                        />
                      </div>
                    ))}
                  </div>

                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2">
                    <button
                      type="submit"
                      disabled={predLoading}
                      className="flex items-center gap-2 px-6 py-2.5 rounded-xl bg-brand-accent hover:bg-brand-accent-hover text-white text-xs sm:text-sm font-bold shadow-md transition-all active:scale-95 disabled:opacity-50 cursor-pointer"
                    >
                      <Play size={14} />
                      <span>{predLoading ? "Predicting..." : "Run ML Prediction"}</span>
                    </button>

                    {predResult && (
                      <div className="flex items-center gap-4 bg-indigo-50 border border-indigo-100 px-4 py-2 rounded-xl">
                        <div>
                          <span className="text-[10px] text-slate-500 block uppercase font-bold">XGBoost</span>
                          <span className="text-sm font-bold font-mono text-brand-accent">
                            {fmt(predResult.xgboost_prediction)}
                          </span>
                        </div>
                        <div className="h-6 w-px bg-slate-300" />
                        <div>
                          <span className="text-[10px] text-slate-500 block uppercase font-bold">Linear Reg</span>
                          <span className="text-sm font-bold font-mono text-slate-700">
                            {fmt(predResult.linear_regression_prediction)}
                          </span>
                        </div>
                      </div>
                    )}
                  </div>
                </form>
              </div>

            </div>
          )}

        </div>
      )}

    </div>
  );
}