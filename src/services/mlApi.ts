/**
 * src/services/mlApi.ts
 * API helpers for the FinFlow ML Analysis feature.
 * All calls go to /api/ml/* on the same Express server.
 */

const BASE = "/api/ml";

export interface DatasetInfo {
  rows: number;
  columns: number;
  column_names: string[];
  numerical_columns: string[];
  categorical_columns: string[];
  missing_values: Record<string, number>;
  duplicate_rows: number;
  preview: Record<string, unknown>[];
}

export interface Metrics {
  mae: number;
  mse: number;
  rmse: number;
  r2: number;
}

export interface TrainResult {
  target_column: string;
  feature_columns: string[];
  train_samples: number;
  test_samples: number;
  split: string;
  metrics: {
    linear_regression: Metrics;
    xgboost: Metrics;
  };
  best_model: string;
  charts: {
    actual_vs_predicted_lr: { actual: number; predicted: number }[];
    actual_vs_predicted_xgb: { actual: number; predicted: number }[];
    residuals_lr: { actual: number; residual: number }[];
    residuals_xgb: { actual: number; residual: number }[];
    feature_importance: { feature: string; importance: number }[];
  };
}

export interface PredictResult {
  linear_regression_prediction: number;
  xgboost_prediction: number;
  best_model: string;
  best_prediction: number;
}

export interface ReliabilityResult {
  reliability_score: number | null;
  reliability_label: string;  // "Insufficient Data" | "Low Reliability" | "Moderate" | "Good" | "High"
  reliability_color: string;  // hex color
  reliability_color_name: string;  // tailwind color name
  validation_method: string;
  n_months: number;
  n_transactions: number;
  cv_mae: number | null;
  cv_mae_pct: number | null;
  mean_expense: number | null;
  explanation: string;
}

export interface ModelEvalScores {
  val_mae: number | null;
  val_rmse: number | null;
  val_r2: number | null;
  insample_mae: number | null;
  insample_rmse: number | null;
  insample_r2: number | null;
}

export interface EvaluationMetrics {
  note: string;
  best_model: string | null;
  xgboost: ModelEvalScores;
  linear_regression: ModelEvalScores;
  cross_validation: { method: string; cv_mae: number | null; n_folds: number };
}

export interface MonthlyHistoryPoint {
  month: string;
  total_expense: number;
  total_income: number;
  savings: number;
  lr_predicted?: number | null;
  xgb_predicted?: number | null;
  lr_error?: number | null;
  xgb_error?: number | null;
  validation_type?: "out_of_sample" | "in_sample" | null;
}

export interface SeriesHistoryPoint {
  period: string;
  total_expense: number;
  lr_predicted?: number | null;
  xgb_predicted?: number | null;
  lr_error?: number | null;
  xgb_error?: number | null;
  validation_type?: "out_of_sample" | "in_sample" | null;
}

export interface SmartPredictResult {
  predicted_expense: number;
  current_month_expense: number;
  xgboost_prediction: number | null;
  lr_prediction: number | null;
  ensemble_prediction: number | null;
  baseline_prediction?: number | null;
  granularity?: "monthly" | "weekly" | "daily" | "transaction" | "insufficient";
  next_step_xgb?: number | null;
  next_step_lr?: number | null;
  /** @deprecated Use reliability.reliability_score instead */
  confidence_pct?: number;
  model_used: string;
  /** Number of distinct calendar months of expense history used */
  months_of_history: number;
  /** @deprecated Use months_of_history instead */
  months_trained?: number;
  monthly_history: MonthlyHistoryPoint[];
  series_history?: SeriesHistoryPoint[];
  category_predictions: Record<string, number>;
  savings_prediction: number;
  monthly_income: number;
  /** @deprecated Use reliability.explanation instead */
  accuracy_note?: string;
  reliability: ReliabilityResult | null;
  evaluation_metrics: EvaluationMetrics | null;
  evaluated_at: string;
}

async function handleResponse<T>(res: Response): Promise<T> {
  const text = await res.text();
  if (!text) {
    throw new Error(`ML server returned an empty response (HTTP ${res.status}).`);
  }
  let json: any;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error(
      res.ok
        ? "Invalid JSON response from ML server."
        : `ML service unavailable (HTTP ${res.status}).`
    );
  }
  if (!res.ok || json.status === "error") {
    throw new Error(json.message || "Request failed");
  }
  return json.data as T;
}

/** Upload a CSV dataset */
export async function uploadDataset(file: File): Promise<DatasetInfo> {
  const form = new FormData();
  form.append("file", file);
  const res = await fetch(`${BASE}/upload-dataset`, { method: "POST", body: form });
  return handleResponse<DatasetInfo>(res);
}

/** Load Kaggle Finance Dataset (test_dataset.csv) directly */
export async function loadKaggleSample(): Promise<DatasetInfo> {
  const res = await fetch(`${BASE}/load-kaggle-sample`, { method: "POST" });
  return handleResponse<DatasetInfo>(res);
}

/** Train Linear Regression + XGBoost */
export async function trainModels(targetColumn: string): Promise<TrainResult> {
  const res = await fetch(`${BASE}/train`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ target_column: targetColumn }),
  });
  return handleResponse<TrainResult>(res);
}

/** Check if ML service is alive */
export async function checkMLHealth(): Promise<boolean> {
  try {
    const res = await fetch(`${BASE}/health`);
    const json = await res.json();
    return json.status === "ok";
  } catch {
    return false;
  }
}

/** Make a prediction with saved models */
export async function predict(input: Record<string, string | number>): Promise<PredictResult> {
  const res = await fetch(`${BASE}/predict`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ input }),
  });
  return handleResponse<PredictResult>(res);
}

/**
 * Smart Prediction — auto-fetches the user's transactions from Supabase or client state,
 * engineers monthly features, and predicts next month's total expense using
 * an XGBoost + Linear Regression ensemble.
 */
export async function smartPredictExpenses(
  token?: string | null,
  transactions?: any[],
  monthlyIncome?: number
): Promise<SmartPredictResult> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }
  const res = await fetch(`${BASE}/smart-predict`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      transactions: transactions || [],
      monthly_income: monthlyIncome || 0,
    }),
  });
  return handleResponse<SmartPredictResult>(res);
}
