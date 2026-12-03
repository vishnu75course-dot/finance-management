/**
 * Serverless TypeScript ML Engine for FinFlow AI
 * Used by Vercel (/api/index.ts) when the Python Flask ML microservice (port 5001)
 * is not externally hosted. Implements real Standardized Linear Regression and
 * Gradient Boosted Regression Trees (XGBoost-style) with walk-forward time-series CV.
 */

interface TxInput {
  date?: string;
  created_at?: string;
  amount?: number | string;
  type?: string;
  category?: string;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function round4(n: number): number {
  return Math.round(n * 10000) / 10000;
}

function mae(yTrue: number[], yPred: number[]): number {
  if (yTrue.length === 0) return 0;
  let s = 0;
  for (let i = 0; i < yTrue.length; i++) s += Math.abs(yTrue[i] - yPred[i]);
  return s / yTrue.length;
}

function rmse(yTrue: number[], yPred: number[]): number {
  if (yTrue.length === 0) return 0;
  let s = 0;
  for (let i = 0; i < yTrue.length; i++) {
    const d = yTrue[i] - yPred[i];
    s += d * d;
  }
  return Math.sqrt(s / yTrue.length);
}

function r2Score(yTrue: number[], yPred: number[]): number | null {
  if (yTrue.length < 2) return null;
  const mean = yTrue.reduce((a, b) => a + b, 0) / yTrue.length;
  let ssRes = 0;
  let ssTot = 0;
  for (let i = 0; i < yTrue.length; i++) {
    ssRes += (yTrue[i] - yPred[i]) ** 2;
    ssTot += (yTrue[i] - mean) ** 2;
  }
  if (ssTot === 0) return ssRes === 0 ? 1 : 0;
  return 1 - ssRes / ssTot;
}

// StandardScaler + Ridge-stabilized OLS Linear Regression via Gaussian Elimination
class ScaledLinearRegression {
  private means: number[] = [];
  private stds: number[] = [];
  private weights: number[] = [];
  private bias = 0;

  fit(X: number[][], y: number[]) {
    const n = X.length;
    const p = X[0]?.length || 0;
    this.means = new Array(p).fill(0);
    this.stds = new Array(p).fill(1);

    if (n === 0 || p === 0) {
      this.bias = y[0] || 0;
      this.weights = new Array(p).fill(0);
      return;
    }

    for (let j = 0; j < p; j++) {
      let sum = 0;
      for (let i = 0; i < n; i++) sum += X[i][j];
      this.means[j] = sum / n;
      let varSum = 0;
      for (let i = 0; i < n; i++) varSum += (X[i][j] - this.means[j]) ** 2;
      const std = Math.sqrt(varSum / n);
      this.stds[j] = std > 1e-8 ? std : 1;
    }

    const Xs = X.map((row) => row.map((v, j) => (v - this.means[j]) / this.stds[j]));
    const yMean = y.reduce((a, b) => a + b, 0) / n;
    this.bias = yMean;

    // Solve (X^T X + lambda I) w = X^T (y - yMean)
    const A: number[][] = Array.from({ length: p }, () => new Array(p).fill(0));
    const b: number[] = new Array(p).fill(0);
    const lambda = 1e-3;

    for (let i = 0; i < n; i++) {
      const yi = y[i] - yMean;
      for (let j = 0; j < p; j++) {
        b[j] += Xs[i][j] * yi;
        for (let k = 0; k < p; k++) {
          A[j][k] += Xs[i][j] * Xs[i][k];
        }
      }
    }
    for (let j = 0; j < p; j++) A[j][j] += lambda;

    // Gaussian elimination with partial pivoting
    const aug = A.map((row, idx) => [...row, b[idx]]);
    for (let col = 0; col < p; col++) {
      let maxRow = col;
      for (let r = col + 1; r < p; r++) {
        if (Math.abs(aug[r][col]) > Math.abs(aug[maxRow][col])) maxRow = r;
      }
      [aug[col], aug[maxRow]] = [aug[maxRow], aug[col]];
      const pivot = aug[col][col];
      if (Math.abs(pivot) < 1e-12) continue;
      for (let k = col; k <= p; k++) aug[col][k] /= pivot;
      for (let r = 0; r < p; r++) {
        if (r === col) continue;
        const factor = aug[r][col];
        for (let k = col; k <= p; k++) aug[r][k] -= factor * aug[col][k];
      }
    }
    this.weights = aug.map((row) => (Number.isFinite(row[p]) ? row[p] : 0));
  }

  predictOne(row: number[]): number {
    let pred = this.bias;
    for (let j = 0; j < this.weights.length; j++) {
      const s = (row[j] - this.means[j]) / this.stds[j];
      pred += this.weights[j] * s;
    }
    return Math.max(0, pred);
  }

  predict(X: number[][]): number[] {
    return X.map((r) => this.predictOne(r));
  }
}

// Gradient Boosted Regression Trees (XGBoost-style depth-2 trees with L2 regularization)
interface TreeNode {
  feature?: number;
  threshold?: number;
  left?: TreeNode;
  right?: TreeNode;
  value?: number;
}

class GradientBoostedRegressor {
  private baseScore = 0;
  private trees: TreeNode[] = [];
  private lr: number;
  private nEstimators: number;
  private maxDepth: number;
  private regLambda = 1.0;

  constructor(nEstimators = 120, learningRate = 0.05, maxDepth = 2) {
    this.nEstimators = nEstimators;
    this.lr = learningRate;
    this.maxDepth = maxDepth;
  }

  private buildTree(X: number[][], residuals: number[], indices: number[], depth: number): TreeNode {
    const n = indices.length;
    const sumRes = indices.reduce((s, i) => s + residuals[i], 0);
    const leafVal = sumRes / (n + this.regLambda);
    if (depth >= this.maxDepth || n < 2) {
      return { value: leafVal };
    }

    const p = X[0]?.length || 0;
    let bestGain = 0;
    let bestFeat = -1;
    let bestThresh = 0;
    let bestLeft: number[] = [];
    let bestRight: number[] = [];

    const parentScore = (sumRes * sumRes) / (n + this.regLambda);

    for (let f = 0; f < p; f++) {
      const vals = Array.from(new Set(indices.map((i) => X[i][f]))).sort((a, b) => a - b);
      for (let v = 0; v < vals.length - 1; v++) {
        const thresh = (vals[v] + vals[v + 1]) / 2;
        const left: number[] = [];
        const right: number[] = [];
        let sumL = 0;
        let sumR = 0;
        for (const i of indices) {
          if (X[i][f] <= thresh) {
            left.push(i);
            sumL += residuals[i];
          } else {
            right.push(i);
            sumR += residuals[i];
          }
        }
        if (left.length === 0 || right.length === 0) continue;
        const gain =
          (sumL * sumL) / (left.length + this.regLambda) +
          (sumR * sumR) / (right.length + this.regLambda) -
          parentScore;
        if (gain > bestGain) {
          bestGain = gain;
          bestFeat = f;
          bestThresh = thresh;
          bestLeft = left;
          bestRight = right;
        }
      }
    }

    if (bestFeat === -1 || bestGain <= 1e-9) {
      return { value: leafVal };
    }

    return {
      feature: bestFeat,
      threshold: bestThresh,
      left: this.buildTree(X, residuals, bestLeft, depth + 1),
      right: this.buildTree(X, residuals, bestRight, depth + 1),
    };
  }

  private evalTree(node: TreeNode, row: number[]): number {
    if (node.value !== undefined) return node.value;
    if (row[node.feature!] <= node.threshold!) {
      return this.evalTree(node.left!, row);
    }
    return this.evalTree(node.right!, row);
  }

  fit(X: number[][], y: number[]) {
    const n = X.length;
    this.trees = [];
    this.baseScore = n > 0 ? y.reduce((a, b) => a + b, 0) / n : 0;
    const preds = new Array(n).fill(this.baseScore);
    const allIdx = Array.from({ length: n }, (_, i) => i);

    for (let t = 0; t < this.nEstimators; t++) {
      const residuals = y.map((yi, i) => yi - preds[i]);
      const tree = this.buildTree(X, residuals, allIdx, 0);
      this.trees.push(tree);
      for (let i = 0; i < n; i++) {
        preds[i] += this.lr * this.evalTree(tree, X[i]);
      }
    }
  }

  predictOne(row: number[]): number {
    let pred = this.baseScore;
    for (const tree of this.trees) {
      pred += this.lr * this.evalTree(tree, row);
    }
    return Math.max(0, pred);
  }

  predict(X: number[][]): number[] {
    return X.map((r) => this.predictOne(r));
  }
}

function getISOWeekKey(d: Date): { key: string; week: number } {
  const date = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const dayNum = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil((((date.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);
  return { key: `${date.getUTCFullYear()}-W${String(weekNo).padStart(2, "0")}`, week: weekNo };
}

function computeReliability(
  nMonths: number,
  nTransactions: number,
  cvMae: number | null,
  meanExpense: number,
  validationMethod: string
) {
  if (nMonths < 2) {
    return {
      reliability_score: null,
      reliability_label: "Insufficient Data",
      reliability_color: "#94A3B8",
      reliability_color_name: "slate",
      validation_method: validationMethod,
      n_months: nMonths,
      n_transactions: nTransactions,
      cv_mae: null,
      cv_mae_pct: null,
      mean_expense: meanExpense ? round2(meanExpense) : null,
      explanation: `Only ${nMonths} calendar month(s) of expense history found. At least 2 full months are needed for high-reliability monthly forecasting.`,
    };
  }

  const dataVolumeScore = Math.min(60, 10 * Math.log2(Math.max(1, nMonths)));
  let oosScore = 0;
  let cvMaePct: number | null = null;
  if (cvMae !== null && meanExpense > 0) {
    cvMaePct = (cvMae / meanExpense) * 100;
    oosScore = Math.max(0, 40 * (1 - cvMaePct / 100));
  }
  const txBonus = Math.min(5, Math.log2(Math.max(1, nTransactions)));
  const score = Math.round(Math.min(95, dataVolumeScore + oosScore + txBonus) * 10) / 10;

  let label = "Low Reliability";
  let color = "#EF4444";
  let colorName = "red";
  if (score >= 80) { label = "High"; color = "#10B981"; colorName = "emerald"; }
  else if (score >= 65) { label = "Good"; color = "#4F46E5"; colorName = "indigo"; }
  else if (score >= 40) { label = "Moderate"; color = "#F59E0B"; colorName = "amber"; }

  return {
    reliability_score: score,
    reliability_label: label,
    reliability_color: color,
    reliability_color_name: colorName,
    validation_method: validationMethod,
    n_months: nMonths,
    n_transactions: nTransactions,
    cv_mae: cvMae !== null ? round2(cvMae) : null,
    cv_mae_pct: cvMaePct !== null ? Math.round(cvMaePct * 10) / 10 : null,
    mean_expense: meanExpense ? round2(meanExpense) : null,
    explanation: `Reliability estimated from ${nMonths} month(s) of history, ${nTransactions} expense transaction(s), and walk-forward validation performance.`,
  };
}

export function runServerlessSmartPredict(transactions: TxInput[], monthlyIncome = 0) {
  const evalTimestamp = new Date().toISOString();
  const parsed = transactions
    .map((t) => {
      const rawDate = t.date || t.created_at;
      const d = rawDate ? new Date(rawDate) : new Date(NaN);
      if (isNaN(d.getTime())) return null;
      return {
        date: d,
        dayKey: d.toISOString().slice(0, 10),
        monthKey: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`,
        monthNum: d.getMonth() + 1,
        amount: Math.abs(Number(t.amount || 0)),
        type: String(t.type || "expense").toLowerCase(),
        category: String(t.category || "other").toLowerCase(),
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null)
    .sort((a, b) => a.date.getTime() - b.date.getTime());

  const expenses = parsed.filter((t) => t.type === "expense");
  const incomes = parsed.filter((t) => t.type === "income");
  const nTransactions = expenses.length;

  // IQR outlier filter for model training
  const sortedAmts = expenses.map((e) => e.amount).sort((a, b) => a - b);
  let trainExpenses = expenses;
  if (sortedAmts.length >= 4) {
    const q1 = sortedAmts[Math.floor(sortedAmts.length * 0.25)];
    const q3 = sortedAmts[Math.floor(sortedAmts.length * 0.75)];
    const iqr = q3 - q1;
    const filtered = expenses.filter((e) => e.amount >= q1 - 1.5 * iqr && e.amount <= q3 + 1.5 * iqr);
    if (filtered.length > 0) trainExpenses = filtered;
  }

  // Monthly aggregates
  const monthMap = new Map<string, { month: string; total_expense: number; total_income: number; monthNum: number }>();
  for (const e of trainExpenses) {
    const cur = monthMap.get(e.monthKey) || { month: e.monthKey, total_expense: 0, total_income: 0, monthNum: e.monthNum };
    cur.total_expense += e.amount;
    monthMap.set(e.monthKey, cur);
  }
  for (const inc of incomes) {
    const cur = monthMap.get(inc.monthKey) || { month: inc.monthKey, total_expense: 0, total_income: 0, monthNum: inc.monthNum };
    cur.total_income += inc.amount;
    monthMap.set(inc.monthKey, cur);
  }
  const monthly = Array.from(monthMap.values())
    .sort((a, b) => a.month.localeCompare(b.month))
    .map((m) => ({
      ...m,
      total_income: m.total_income > 0 ? m.total_income : monthlyIncome,
    }));

  // Per-category predictions (exponentially weighted)
  const catSource = trainExpenses.length > 0 ? trainExpenses : expenses;
  const catMonthMap = new Map<string, Map<string, number>>();
  const allMonthKeys = Array.from(new Set(catSource.map((e) => e.monthKey))).sort();
  for (const e of catSource) {
    if (!catMonthMap.has(e.category)) catMonthMap.set(e.category, new Map());
    const m = catMonthMap.get(e.category)!;
    m.set(e.monthKey, (m.get(e.monthKey) || 0) + e.amount);
  }
  const categoryPredictions: Record<string, number> = {};
  for (const [cat, mMap] of catMonthMap.entries()) {
    const series = allMonthKeys.map((mk) => mMap.get(mk) || 0);
    if (series.length >= 2) {
      const weights = series.map((_, i) => 0.5 ** (series.length - 1 - i));
      const wSum = weights.reduce((a, b) => a + b, 0);
      const val = round2(series.reduce((s, v, i) => s + v * (weights[i] / wSum), 0));
      if (val > 0) categoryPredictions[cat] = val;
    } else if (series.length === 1 && series[0] > 0) {
      categoryPredictions[cat] = round2(series[0]);
    }
  }

  const nMonths = monthly.length;
  const meanExpense = nMonths > 0 ? monthly.reduce((s, m) => s + m.total_expense, 0) / nMonths : 0;
  const currentMonthExp = nMonths > 0 ? monthly[nMonths - 1].total_expense : 0;
  const nextIncome = monthlyIncome > 0 ? monthlyIncome : (nMonths > 0 ? monthly[nMonths - 1].total_income : 0);

  // Adaptive granularity
  interface StepRow { label: string; total_expense: number; total_income: number; time_unit: number }
  let tsRows: StepRow[] = [];
  let granularity: "monthly" | "weekly" | "daily" | "transaction" | "insufficient" = "insufficient";
  let scaleToMonth = 1.0;

  if (nMonths >= 4) {
    tsRows = monthly.map((m) => ({ label: m.month, total_expense: m.total_expense, total_income: m.total_income, time_unit: m.monthNum }));
    granularity = "monthly";
    scaleToMonth = 1.0;
  } else {
    const weekMap = new Map<string, { label: string; total_expense: number; week: number }>();
    const dayMap = new Map<string, { label: string; total_expense: number; dow: number }>();
    for (const e of trainExpenses) {
      const wk = getISOWeekKey(e.date);
      const wCur = weekMap.get(wk.key) || { label: wk.key, total_expense: 0, week: wk.week };
      wCur.total_expense += e.amount;
      weekMap.set(wk.key, wCur);

      const dCur = dayMap.get(e.dayKey) || { label: e.dayKey, total_expense: 0, dow: e.date.getDay() };
      dCur.total_expense += e.amount;
      dayMap.set(e.dayKey, dCur);
    }
    const weeks = Array.from(weekMap.values()).sort((a, b) => a.label.localeCompare(b.label));
    const days = Array.from(dayMap.values()).sort((a, b) => a.label.localeCompare(b.label));

    if (weeks.length >= 4) {
      tsRows = weeks.map((w) => ({ label: w.label, total_expense: w.total_expense, total_income: monthlyIncome / 4.33, time_unit: w.week }));
      granularity = "weekly";
      scaleToMonth = weeks.length / Math.max(1, nMonths);
    } else if (days.length >= 4) {
      tsRows = days.map((d) => ({ label: d.label, total_expense: d.total_expense, total_income: monthlyIncome / 30.0, time_unit: d.dow }));
      granularity = "daily";
      scaleToMonth = days.length / Math.max(1, nMonths);
    } else if (trainExpenses.length >= 4) {
      tsRows = trainExpenses.map((e, i) => ({
        label: `Tx #${i + 1} (${e.dayKey})`,
        total_expense: e.amount,
        total_income: monthlyIncome / Math.max(1, trainExpenses.length),
        time_unit: e.date.getDay(),
      }));
      granularity = "transaction";
      scaleToMonth = trainExpenses.length / Math.max(1, nMonths);
    }
  }

  const baseMonthlyHistory = monthly.map((m) => ({
    month: m.month,
    total_expense: round2(m.total_expense),
    total_income: round2(m.total_income),
    savings: round2(Math.max(0, m.total_income - m.total_expense)),
    lr_predicted: null as number | null,
    xgb_predicted: null as number | null,
    lr_error: null as number | null,
    xgb_error: null as number | null,
    validation_type: null as string | null,
  }));

  if (tsRows.length < 4) {
    const catSum = Object.values(categoryPredictions).reduce((a, b) => a + b, 0);
    const projected = catSum > 0 ? catSum : currentMonthExp;
    return {
      predicted_expense: round2(Math.max(0, projected)),
      current_month_expense: round2(currentMonthExp),
      xgboost_prediction: null,
      lr_prediction: null,
      ensemble_prediction: null,
      baseline_prediction: round2(Math.max(0, projected)),
      granularity,
      model_used: "Baseline Category Velocity (need >= 4 expense entries for ML)",
      months_of_history: nMonths,
      monthly_history: baseMonthlyHistory,
      series_history: [],
      category_predictions: categoryPredictions,
      savings_prediction: round2(Math.max(0, nextIncome - projected)),
      monthly_income: round2(nextIncome),
      evaluation_metrics: null,
      reliability: computeReliability(nMonths, nTransactions, null, meanExpense, "None — need >= 4 expense entries"),
      evaluated_at: evalTimestamp,
    };
  }

  // Lagged feature matrix (rows 1..n-1)
  const buildFeat = (i: number): number[] => {
    const lag1 = tsRows[i - 1].total_expense;
    const lag2 = i >= 2 ? tsRows[i - 2].total_expense : lag1;
    const lag3 = i >= 3 ? tsRows[i - 3].total_expense : lag2;
    const roll2Mean = (lag1 + lag2) / 2;
    const roll3Mean = i >= 3 ? (lag1 + lag2 + lag3) / 3 : roll2Mean;
    const roll2Std = Math.sqrt(((lag1 - roll2Mean) ** 2 + (lag2 - roll2Mean) ** 2) / 2);
    const lag1Inc = tsRows[i - 1].total_income;
    const timeUnit = tsRows[i]?.time_unit ?? (tsRows[i - 1].time_unit + 1);
    return [i, lag1, lag2, lag3, roll2Mean, roll3Mean, roll2Std, lag1Inc, timeUnit];
  };

  const trainRows = tsRows.slice(1).map((r, idx) => ({
    label: r.label,
    X: buildFeat(idx + 1),
    y: r.total_expense,
  }));

  // Walk-forward CV
  const startVal = trainRows.length === 3 ? 1 : 2;
  const cvActuals: number[] = [];
  const cvXgb: number[] = [];
  const cvLr: number[] = [];
  const oosMap = new Map<string, { lr: number; xgb: number }>();

  for (let v = startVal; v < trainRows.length; v++) {
    const Xtr = trainRows.slice(0, v).map((r) => r.X);
    const ytr = trainRows.slice(0, v).map((r) => r.y);
    const Xva = [trainRows[v].X];

    const xgbCv = new GradientBoostedRegressor(80, 0.08, 2);
    xgbCv.fit(Xtr, ytr);
    const pXgb = xgbCv.predict(Xva)[0];

    const lrCv = new ScaledLinearRegression();
    lrCv.fit(Xtr, ytr);
    const pLr = lrCv.predict(Xva)[0];

    cvActuals.push(trainRows[v].y);
    cvXgb.push(pXgb);
    cvLr.push(pLr);
    oosMap.set(trainRows[v].label, { lr: round2(pLr), xgb: round2(pXgb) });
  }

  const valMaeXgb = cvActuals.length ? mae(cvActuals, cvXgb) : null;
  const valRmseXgb = cvActuals.length ? rmse(cvActuals, cvXgb) : null;
  const valR2Xgb = r2Score(cvActuals, cvXgb);

  const valMaeLr = cvActuals.length ? mae(cvActuals, cvLr) : null;
  const valRmseLr = cvActuals.length ? rmse(cvActuals, cvLr) : null;
  const valR2Lr = r2Score(cvActuals, cvLr);

  let bestModel: string | null = null;
  if (valRmseXgb !== null && valRmseLr !== null) {
    bestModel = valRmseXgb <= valRmseLr ? "XGBoost Regression" : "Linear Regression";
  }

  // Final models
  const XAll = trainRows.map((r) => r.X);
  const yAll = trainRows.map((r) => r.y);
  const xgbFinal = new GradientBoostedRegressor(120, 0.05, 2);
  xgbFinal.fit(XAll, yAll);
  const lrFinal = new ScaledLinearRegression();
  lrFinal.fit(XAll, yAll);

  const inXgb = xgbFinal.predict(XAll);
  const inLr = lrFinal.predict(XAll);
  const inMap = new Map<string, { lr: number; xgb: number }>();
  trainRows.forEach((r, idx) => {
    inMap.set(r.label, { lr: round2(inLr[idx]), xgb: round2(inXgb[idx]) });
  });

  const nextFeat = buildFeat(tsRows.length);
  const xgbStepPred = xgbFinal.predictOne(nextFeat);
  const lrStepPred = lrFinal.predictOne(nextFeat);

  const xgbPred = xgbStepPred * scaleToMonth;
  const lrPred = lrStepPred * scaleToMonth;
  const ensemble = 0.65 * xgbPred + 0.35 * lrPred;

  const seriesHistory = tsRows.map((r) => {
    const actualExp = round2(r.total_expense);
    const oos = oosMap.get(r.label);
    const ins = inMap.get(r.label);
    const lrP = oos ? oos.lr : (ins ? ins.lr : null);
    const xgbP = oos ? oos.xgb : (ins ? ins.xgb : null);
    return {
      period: r.label,
      total_expense: actualExp,
      lr_predicted: lrP,
      xgb_predicted: xgbP,
      lr_error: lrP !== null ? round2(actualExp - lrP) : null,
      xgb_error: xgbP !== null ? round2(actualExp - xgbP) : null,
      validation_type: oos ? "out_of_sample" : (ins ? "in_sample" : null),
    };
  });

  if (granularity === "monthly") {
    for (const mh of baseMonthlyHistory) {
      const match = seriesHistory.find((s) => s.period === mh.month);
      if (match) {
        mh.lr_predicted = match.lr_predicted;
        mh.xgb_predicted = match.xgb_predicted;
        mh.lr_error = match.lr_error;
        mh.xgb_error = match.xgb_error;
        mh.validation_type = match.validation_type;
      }
    }
  }

  const validationMethod = `Walk-forward ${granularity} CV (${cvActuals.length} fold(s))`;
  const evaluationMetrics = {
    note: `MAE and RMSE are error metrics (NOT confidence percentages). Walk-forward time-series cross-validation evaluates each model strictly on unseen future steps at ${granularity} granularity using only lagged features (no target leakage).`,
    granularity,
    best_model: bestModel,
    xgboost: {
      val_mae: valMaeXgb !== null ? round2(valMaeXgb) : null,
      val_rmse: valRmseXgb !== null ? round2(valRmseXgb) : null,
      val_r2: valR2Xgb !== null ? round4(valR2Xgb) : null,
      insample_mae: round2(mae(yAll, inXgb)),
      insample_rmse: round2(rmse(yAll, inXgb)),
      insample_r2: r2Score(yAll, inXgb) !== null ? round4(r2Score(yAll, inXgb)!) : null,
    },
    linear_regression: {
      val_mae: valMaeLr !== null ? round2(valMaeLr) : null,
      val_rmse: valRmseLr !== null ? round2(valRmseLr) : null,
      val_r2: valR2Lr !== null ? round4(valR2Lr) : null,
      insample_mae: round2(mae(yAll, inLr)),
      insample_rmse: round2(rmse(yAll, inLr)),
      insample_r2: r2Score(yAll, inLr) !== null ? round4(r2Score(yAll, inLr)!) : null,
    },
    cross_validation: {
      method: validationMethod,
      cv_mae: valMaeXgb !== null ? round2(valMaeXgb) : null,
      n_folds: cvActuals.length,
    },
  };

  const scaledCvMae = valMaeXgb !== null && granularity !== "monthly" ? valMaeXgb * scaleToMonth : valMaeXgb;

  return {
    predicted_expense: round2(ensemble),
    current_month_expense: round2(currentMonthExp),
    xgboost_prediction: round2(xgbPred),
    lr_prediction: round2(lrPred),
    ensemble_prediction: round2(ensemble),
    granularity,
    next_step_xgb: round2(xgbStepPred),
    next_step_lr: round2(lrStepPred),
    model_used: `XGBoost (65%) + Scaled LR (35%) Ensemble [${granularity}]`,
    months_of_history: nMonths,
    monthly_history: baseMonthlyHistory,
    series_history: seriesHistory,
    category_predictions: categoryPredictions,
    savings_prediction: round2(Math.max(0, nextIncome - ensemble)),
    monthly_income: round2(nextIncome),
    evaluation_metrics: evaluationMetrics,
    reliability: computeReliability(nMonths, nTransactions, scaledCvMae, meanExpense, validationMethod),
    evaluated_at: evalTimestamp,
  };
}
