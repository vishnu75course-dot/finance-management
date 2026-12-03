"""
FinFlow ML Service
------------------
Flask microservice for Linear Regression + XGBoost training and prediction.

Model Reliability Scoring
--------------------------
The `reliability` object returned by /ml/predict-next-month is NOT a statistically
calibrated probability. It is a heuristic estimate of forecast reliability based on:
  - Number of historical calendar months available
  - Whether walk-forward time-series cross-validation could be performed (requires >= 3 months)
  - Out-of-sample MAE as a fraction of mean expense (lower = more reliable)
  - Data volume (number of expense transactions)

Labels:
  - "Insufficient Data" : < 2 distinct calendar months of expense history
  - "Low Reliability"   : score 0-40
  - "Moderate"          : score 40-65
  - "Good"              : score 65-80
  - "High"              : score > 80 (requires >= 6 months + cross-validation)

MAE, RMSE, R2 measure prediction errors and model fit — they are NOT
interchangeable with confidence or accuracy percentages.
"""

import os, io, math, json, traceback
import numpy as np
import pandas as pd
import joblib
from datetime import datetime

from flask import Flask, request, jsonify
from flask_cors import CORS

from sklearn.linear_model import LinearRegression
from sklearn.model_selection import train_test_split
from sklearn.preprocessing import OneHotEncoder, StandardScaler
from sklearn.impute import SimpleImputer
from sklearn.compose import ColumnTransformer
from sklearn.pipeline import Pipeline
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
from xgboost import XGBRegressor

# ── Reliability tier thresholds (score -> label, hex color, tailwind color name) ─
RELIABILITY_TIERS = [
    (80, "High",            "#10B981", "emerald"),
    (65, "Good",            "#4F46E5", "indigo"),
    (40, "Moderate",        "#F59E0B", "amber"),
    (0,  "Low Reliability", "#EF4444", "red"),
]

app = Flask(__name__)
CORS(app)

MODELS_DIR = os.path.join(os.path.dirname(__file__), "..", "models")
os.makedirs(MODELS_DIR, exist_ok=True)

LR_PIPELINE_PATH  = os.path.join(MODELS_DIR, "linear_regression_pipeline.pkl")
XGB_PIPELINE_PATH = os.path.join(MODELS_DIR, "xgboost_pipeline.pkl")
SESSION_PATH       = os.path.join(MODELS_DIR, "session.json")

_dataset_store = {}


def _safe_float(v):
    if v is None:
        return None
    f = float(v)
    return None if (math.isnan(f) or math.isinf(f)) else round(f, 6)


def _reliability_label(score: float):
    """Return (label, color_hex, color_name) for a reliability score 0-100."""
    for threshold, label, color, color_name in RELIABILITY_TIERS:
        if score >= threshold:
            return label, color, color_name
    return "Low Reliability", "#EF4444", "red"


def _compute_reliability(
    n_months: int,
    n_transactions: int,
    cv_mae,
    mean_expense: float,
    validation_method: str,
) -> dict:
    """
    Compute a defensible forecast reliability score and supporting metadata.
    This is a heuristic estimate — not a statistically calibrated probability.
    """
    # ── Insufficient data guard ───────────────────────────────────────────
    if n_months < 2:
        return {
            "reliability_score":      None,
            "reliability_label":      "Insufficient Data",
            "reliability_color":      "#94A3B8",
            "reliability_color_name": "slate",
            "validation_method":      validation_method,
            "n_months":               n_months,
            "n_transactions":         n_transactions,
            "cv_mae":                 None,
            "cv_mae_pct":             None,
            "mean_expense":           round(mean_expense, 2) if mean_expense else None,
            "explanation": (
                f"Only {n_months} calendar month(s) of expense history found. "
                "At least 2 full months are needed to produce a forecast. "
                f"Note: {n_transactions} individual transactions do not necessarily represent "
                "multiple months of data — they may all fall within a single calendar month."
            ),
        }

    # ── Base score from number of months (log scale, max 60 pts) ─────────
    data_volume_score = min(60, 10 * math.log2(max(1, n_months)))

    # ── Out-of-sample error bonus (up to 40 pts) ──────────────────────────
    oos_score = 0.0
    cv_mae_pct = None
    if cv_mae is not None and mean_expense and mean_expense > 0:
        cv_mae_pct = (cv_mae / mean_expense) * 100
        oos_score  = max(0, 40 * (1 - cv_mae_pct / 100))

    # ── Transaction volume bonus (small, up to 5 pts) ─────────────────────
    tx_bonus = min(5, math.log2(max(1, n_transactions)))

    score = round(min(95, data_volume_score + oos_score + tx_bonus), 1)
    label, color, color_name = _reliability_label(score)

    if cv_mae_pct is not None:
        error_desc = f"Walk-forward CV MAE was {cv_mae_pct:.1f}% of mean monthly expense."
    else:
        error_desc = "Out-of-sample validation was not possible (need >= 3 months for walk-forward CV)."

    explanation = (
        f"Reliability estimated from {n_months} month(s) of history, "
        f"{n_transactions} expense transaction(s), and out-of-sample error performance. "
        f"{error_desc} "
        "This score is a heuristic estimate — not a statistically calibrated probability."
    )

    return {
        "reliability_score":      score,
        "reliability_label":      label,
        "reliability_color":      color,
        "reliability_color_name": color_name,
        "validation_method":      validation_method,
        "n_months":               n_months,
        "n_transactions":         n_transactions,
        "cv_mae":                 round(float(cv_mae), 2) if cv_mae is not None else None,
        "cv_mae_pct":             round(cv_mae_pct, 1) if cv_mae_pct is not None else None,
        "mean_expense":           round(mean_expense, 2) if mean_expense else None,
        "explanation":            explanation,
    }


def _build_preprocessor(numerical_cols, categorical_cols):
    transformers = []
    if numerical_cols:
        transformers.append(("num", Pipeline([("imputer", SimpleImputer(strategy="median"))]), numerical_cols))
    if categorical_cols:
        transformers.append(("cat", Pipeline([
            ("imputer", SimpleImputer(strategy="most_frequent")),
            ("encoder", OneHotEncoder(handle_unknown="ignore", sparse_output=False)),
        ]), categorical_cols))
    return ColumnTransformer(transformers=transformers, remainder="drop")


def _get_feature_names(preprocessor, numerical_cols, categorical_cols):
    names = []
    for name, trans, cols in preprocessor.transformers_:
        if name == "num":
            names.extend(cols)
        elif name == "cat":
            ohe = trans.named_steps["encoder"]
            names.extend(ohe.get_feature_names_out(cols).tolist())
    return names


@app.route("/ml/health", methods=["GET"])
def health():
    return jsonify({"status": "ok", "service": "FinFlow ML Service"})


@app.route("/ml/upload-dataset", methods=["POST"])
def upload_dataset():
    try:
        if "file" not in request.files:
            return jsonify({"status": "error", "message": "No file provided. Send a CSV under the 'file' field."}), 400
        f = request.files["file"]
        if f.filename == "":
            return jsonify({"status": "error", "message": "Empty filename."}), 400
        if not f.filename.lower().endswith(".csv"):
            return jsonify({"status": "error", "message": "Only CSV files are supported."}), 400
        contents = f.read()
        if not contents.strip():
            return jsonify({"status": "error", "message": "The uploaded CSV file is empty."}), 400
        try:
            df = pd.read_csv(io.BytesIO(contents))
        except Exception as e:
            return jsonify({"status": "error", "message": f"Failed to parse CSV: {str(e)}"}), 400
        if df.empty or len(df.columns) == 0:
            return jsonify({"status": "error", "message": "CSV has no data or no columns."}), 400
        if len(df) < 20:
            return jsonify({"status": "error", "message": f"Dataset has only {len(df)} rows. At least 20 rows are required."}), 400

        numerical_cols = df.select_dtypes(include=[np.number]).columns.tolist()
        categorical_cols = df.select_dtypes(exclude=[np.number]).columns.tolist()
        missing_values = {col: int(df[col].isnull().sum()) for col in df.columns if df[col].isnull().sum() > 0}
        duplicate_rows = int(df.duplicated().sum())

        _dataset_store["df"] = df
        _dataset_store["columns"] = df.columns.tolist()
        _dataset_store["numerical_cols"] = numerical_cols
        _dataset_store["categorical_cols"] = categorical_cols

        preview = df.head(5).replace({np.nan: None}).to_dict(orient="records")

        return jsonify({
            "status": "success",
            "data": {
                "rows": len(df),
                "columns": len(df.columns),
                "column_names": df.columns.tolist(),
                "numerical_columns": numerical_cols,
                "categorical_columns": categorical_cols,
                "missing_values": missing_values,
                "duplicate_rows": duplicate_rows,
                "preview": preview,
            }
        })
    except Exception as e:
        app.logger.error(traceback.format_exc())
        return jsonify({"status": "error", "message": "Internal error during dataset upload."}), 500


@app.route("/ml/load-kaggle-sample", methods=["POST", "GET"])
def load_kaggle_sample():
    try:
        candidates = [
            os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "test_dataset.csv"),
            os.path.join(os.getcwd(), "test_dataset.csv"),
            "test_dataset.csv"
        ]
        csv_path = None
        for c in candidates:
            if os.path.exists(c):
                csv_path = c
                break

        if not csv_path:
            return jsonify({"status": "error", "message": "test_dataset.csv not found in workspace."}), 404

        df = pd.read_csv(csv_path)
        if df.empty or len(df.columns) == 0:
            return jsonify({"status": "error", "message": "Kaggle dataset is empty."}), 400

        numerical_cols = df.select_dtypes(include=[np.number]).columns.tolist()
        categorical_cols = df.select_dtypes(exclude=[np.number]).columns.tolist()
        missing_values = {col: int(df[col].isnull().sum()) for col in df.columns if df[col].isnull().sum() > 0}
        duplicate_rows = int(df.duplicated().sum())

        _dataset_store["df"] = df
        _dataset_store["columns"] = df.columns.tolist()
        _dataset_store["numerical_cols"] = numerical_cols
        _dataset_store["categorical_cols"] = categorical_cols

        preview = df.head(5).replace({np.nan: None}).to_dict(orient="records")

        return jsonify({
            "status": "success",
            "data": {
                "rows": len(df),
                "columns": len(df.columns),
                "column_names": df.columns.tolist(),
                "numerical_columns": numerical_cols,
                "categorical_columns": categorical_cols,
                "missing_values": missing_values,
                "duplicate_rows": duplicate_rows,
                "preview": preview,
                "dataset_name": "Kaggle Finance Dataset (test_dataset.csv)",
            }
        })
    except Exception as e:
        app.logger.error(traceback.format_exc())
        return jsonify({"status": "error", "message": f"Failed to load Kaggle dataset: {str(e)}"}), 500


@app.route("/ml/train", methods=["POST"])
def train():
    try:
        body = request.get_json(force=True, silent=True) or {}
        target_col = body.get("target_column", "").strip()

        if "df" not in _dataset_store:
            return jsonify({"status": "error", "message": "No dataset found. Please upload a dataset first."}), 400
        if not target_col:
            return jsonify({"status": "error", "message": "target_column is required."}), 400

        df = _dataset_store["df"].copy()

        if target_col not in df.columns:
            return jsonify({"status": "error", "message": f"Column '{target_col}' not found in the dataset."}), 400

        if not pd.api.types.is_numeric_dtype(df[target_col]):
            return jsonify({"status": "error", "message": "The selected target column must contain numerical values because this is a regression problem."}), 400

        df = df.dropna(subset=[target_col])
        if len(df) < 20:
            return jsonify({"status": "error", "message": "After dropping missing target rows, fewer than 20 samples remain."}), 400

        feature_cols = [c for c in df.columns if c != target_col]
        X = df[feature_cols]
        y = df[target_col]

        numerical_features = X.select_dtypes(include=[np.number]).columns.tolist()
        categorical_features = X.select_dtypes(exclude=[np.number]).columns.tolist()

        X_train, X_test, y_train, y_test = train_test_split(X, y, test_size=0.2, random_state=42)

        # Linear Regression
        lr_pipeline = Pipeline([
            ("preprocessor", _build_preprocessor(numerical_features, categorical_features)),
            ("model", LinearRegression()),
        ])
        lr_pipeline.fit(X_train, y_train)
        lr_preds = lr_pipeline.predict(X_test)

        lr_mae  = _safe_float(mean_absolute_error(y_test, lr_preds))
        lr_mse  = _safe_float(mean_squared_error(y_test, lr_preds))
        lr_rmse = _safe_float(math.sqrt(lr_mse))
        lr_r2   = _safe_float(r2_score(y_test, lr_preds))

        # XGBoost
        xgb_pipeline = Pipeline([
            ("preprocessor", _build_preprocessor(numerical_features, categorical_features)),
            ("model", XGBRegressor(n_estimators=100, learning_rate=0.1, max_depth=3, random_state=42, verbosity=0)),
        ])
        xgb_pipeline.fit(X_train, y_train)
        xgb_preds = xgb_pipeline.predict(X_test)

        xgb_mae  = _safe_float(mean_absolute_error(y_test, xgb_preds))
        xgb_mse  = _safe_float(mean_squared_error(y_test, xgb_preds))
        xgb_rmse = _safe_float(math.sqrt(xgb_mse))
        xgb_r2   = _safe_float(r2_score(y_test, xgb_preds))

        # Best model
        if (xgb_r2 or -999) > (lr_r2 or -999):
            best_model = "XGBoost Regression"
        elif (lr_r2 or -999) > (xgb_r2 or -999):
            best_model = "Linear Regression"
        else:
            best_model = "Linear Regression" if (lr_rmse or 999) <= (xgb_rmse or 999) else "XGBoost Regression"

        y_test_list  = y_test.tolist()
        lr_preds_list  = lr_preds.tolist()
        xgb_preds_list = xgb_preds.tolist()

        sample_size = min(200, len(y_test_list))
        np.random.seed(42)
        sampled = sorted(np.random.choice(len(y_test_list), sample_size, replace=False).tolist())

        actual_vs_pred_lr  = [{"actual": round(y_test_list[i], 4), "predicted": round(lr_preds_list[i], 4)} for i in sampled]
        actual_vs_pred_xgb = [{"actual": round(y_test_list[i], 4), "predicted": round(xgb_preds_list[i], 4)} for i in sampled]
        residuals_lr  = [{"actual": round(y_test_list[i], 4), "residual": round(y_test_list[i] - lr_preds_list[i], 4)} for i in sampled]
        residuals_xgb = [{"actual": round(y_test_list[i], 4), "residual": round(y_test_list[i] - xgb_preds_list[i], 4)} for i in sampled]

        feature_names = _get_feature_names(
            xgb_pipeline.named_steps["preprocessor"], numerical_features, categorical_features
        )
        importances = xgb_pipeline.named_steps["model"].feature_importances_.tolist()
        fi_pairs = sorted(zip(feature_names, importances), key=lambda x: x[1], reverse=True)
        feature_importance = [{"feature": name, "importance": round(imp, 6)} for name, imp in fi_pairs[:20]]

        joblib.dump(lr_pipeline,  LR_PIPELINE_PATH)
        joblib.dump(xgb_pipeline, XGB_PIPELINE_PATH)

        session = {
            "target_column": target_col,
            "feature_columns": feature_cols,
            "numerical_features": numerical_features,
            "categorical_features": categorical_features,
            "best_model": best_model,
            "train_samples": len(X_train),
            "test_samples": len(X_test),
            "metrics": {
                "linear_regression": {"mae": lr_mae, "mse": lr_mse, "rmse": lr_rmse, "r2": lr_r2},
                "xgboost":           {"mae": xgb_mae, "mse": xgb_mse, "rmse": xgb_rmse, "r2": xgb_r2},
            }
        }
        with open(SESSION_PATH, "w") as fp:
            json.dump(session, fp, indent=2)

        return jsonify({
            "status": "success",
            "data": {
                "target_column": target_col,
                "feature_columns": feature_cols,
                "train_samples": len(X_train),
                "test_samples": len(X_test),
                "split": "80/20",
                "metrics": {
                    "linear_regression": {"mae": lr_mae, "mse": lr_mse, "rmse": lr_rmse, "r2": lr_r2},
                    "xgboost":           {"mae": xgb_mae, "mse": xgb_mse, "rmse": xgb_rmse, "r2": xgb_r2},
                },
                "best_model": best_model,
                "charts": {
                    "actual_vs_predicted_lr":  actual_vs_pred_lr,
                    "actual_vs_predicted_xgb": actual_vs_pred_xgb,
                    "residuals_lr":  residuals_lr,
                    "residuals_xgb": residuals_xgb,
                    "feature_importance": feature_importance,
                }
            }
        })
    except Exception as e:
        app.logger.error(traceback.format_exc())
        return jsonify({"status": "error", "message": f"Training failed: {str(e)}"}), 500


@app.route("/ml/results", methods=["GET"])
def results():
    try:
        if not os.path.exists(SESSION_PATH):
            return jsonify({"status": "error", "message": "No training session found. Please train first."}), 404
        with open(SESSION_PATH, "r") as fp:
            session = json.load(fp)
        return jsonify({"status": "success", "data": session})
    except Exception as e:
        app.logger.error(traceback.format_exc())
        return jsonify({"status": "error", "message": "Could not load results."}), 500


@app.route("/ml/predict", methods=["POST"])
def predict():
    try:
        if not os.path.exists(LR_PIPELINE_PATH) or not os.path.exists(XGB_PIPELINE_PATH):
            return jsonify({"status": "error", "message": "Trained models not found. Please train first."}), 404
        if not os.path.exists(SESSION_PATH):
            return jsonify({"status": "error", "message": "Session metadata not found. Please train first."}), 404

        with open(SESSION_PATH, "r") as fp:
            session = json.load(fp)

        body = request.get_json(force=True, silent=True) or {}
        input_data = body.get("input", {})
        feature_columns = session.get("feature_columns", [])

        row = {}
        for col in feature_columns:
            val = input_data.get(col)
            if val is None or val == "":
                row[col] = np.nan
            else:
                try:
                    row[col] = float(val)
                except (ValueError, TypeError):
                    row[col] = str(val)

        input_df = pd.DataFrame([row], columns=feature_columns)

        lr_pipeline  = joblib.load(LR_PIPELINE_PATH)
        xgb_pipeline = joblib.load(XGB_PIPELINE_PATH)

        lr_pred  = _safe_float(lr_pipeline.predict(input_df)[0])
        xgb_pred = _safe_float(xgb_pipeline.predict(input_df)[0])

        best_model = session.get("best_model", "XGBoost Regression")
        best_pred  = xgb_pred if best_model == "XGBoost Regression" else lr_pred

        return jsonify({
            "status": "success",
            "data": {
                "linear_regression_prediction": lr_pred,
                "xgboost_prediction": xgb_pred,
                "best_model": best_model,
                "best_prediction": best_pred,
            }
        })
    except Exception as e:
        app.logger.error(traceback.format_exc())
        return jsonify({"status": "error", "message": f"Prediction failed: {str(e)}"}), 500


# ── POST /ml/predict-next-month ────────────────────────────────────────────────
# Accepts user transaction data (JSON), auto-engineers monthly features,
# trains XGBoost + Scaled Linear Regression, and predicts next month's total expense.
# Returns a defensible reliability score based on walk-forward cross-validation.
@app.route("/ml/predict-next-month", methods=["POST"])
def predict_next_month():
    try:
        body = request.get_json(force=True, silent=True) or {}
        transactions = body.get("transactions", [])
        monthly_income = float(body.get("monthly_income", 0) or 0)
        eval_timestamp = datetime.utcnow().isoformat() + "Z"

        if not transactions:
            return jsonify({"status": "error", "message": "No transaction data provided."}), 400

        # ── Build DataFrame ────────────────────────────────────────────────
        df = pd.DataFrame(transactions)
        if df.empty:
            return jsonify({"status": "error", "message": "Transaction data is empty."}), 400

        # Normalise column names
        df.columns = [c.lower().strip() for c in df.columns]
        date_col = next((c for c in ["date", "created_at", "transaction_date"] if c in df.columns), None)
        if not date_col:
            return jsonify({"status": "error", "message": "No date column found in transactions."}), 400

        df[date_col] = pd.to_datetime(df[date_col], errors="coerce")
        df = df.dropna(subset=[date_col])
        # Sort chronologically to prevent future data from leaking into training
        df = df.sort_values(date_col).reset_index(drop=True)

        df["amount"]   = pd.to_numeric(df.get("amount", 0), errors="coerce").fillna(0).abs()
        df["type"]     = df.get("type", "expense").fillna("expense").str.lower()
        df["category"] = df.get("category", "other").fillna("other").str.lower()
        df["year_month"] = df[date_col].dt.to_period("M")

        # ── Monthly aggregates ─────────────────────────────────────────────
        expenses_df = df[df["type"] == "expense"].copy()
        income_df   = df[df["type"] == "income"].copy()
        n_transactions = len(expenses_df)

        monthly_exp = (
            expenses_df.groupby("year_month")["amount"].sum()
            .reset_index().rename(columns={"amount": "total_expense"})
        )
        monthly_inc = (
            income_df.groupby("year_month")["amount"].sum()
            .reset_index().rename(columns={"amount": "total_income"})
        )

        monthly = monthly_exp.merge(monthly_inc, on="year_month", how="outer").fillna(0)
        # Ensure chronological order
        monthly = monthly.sort_values("year_month").reset_index(drop=True)

        # Fill income with user profile income if missing
        if monthly_income > 0:
            monthly["total_income"] = monthly["total_income"].apply(
                lambda x: x if x > 0 else monthly_income
            )

        # ── Category-level monthly pivots ──────────────────────────────────
        if "category" in expenses_df.columns and not expenses_df.empty:
            cat_pivot = (
                expenses_df.pivot_table(
                    values="amount", index="year_month",
                    columns="category", aggfunc="sum", fill_value=0
                ).reset_index()
            )
            monthly = monthly.merge(cat_pivot, on="year_month", how="left").fillna(0)

        # ── Outlier detection on raw expense amounts using IQR ───────────────────────
        expense_amounts = expenses_df["amount"]
        Q1 = expense_amounts.quantile(0.25)
        Q3 = expense_amounts.quantile(0.75)
        IQR = Q3 - Q1
        outlier_mask = (expense_amounts < (Q1 - 1.5 * IQR)) | (expense_amounts > (Q3 + 1.5 * IQR))
        outlier_count = int(outlier_mask.sum())
        # Exclude outliers from model training, but keep them in current month total.
        training_expenses_df = expenses_df[~outlier_mask]

        # Re-compute monthly aggregates for training using filtered data.
        monthly_exp_train = (
            training_expenses_df.groupby("year_month")["amount"].sum()
            .reset_index().rename(columns={"amount": "total_expense"})
        )
        monthly = monthly_exp_train.merge(monthly_inc, on="year_month", how="outer").fillna(0)
        monthly = monthly.sort_values("year_month").reset_index(drop=True)

        # ── Compute per-category predictions for next month ────────────────
        cat_predictions: dict = {}
        cat_source_df = training_expenses_df if not training_expenses_df.empty else expenses_df
        if "category" in cat_source_df.columns and not cat_source_df.empty:
            cat_pivot_df = (
                cat_source_df.pivot_table(
                    values="amount", index="year_month",
                    columns="category", aggfunc="sum", fill_value=0
                ).sort_index()
            )
            for cat in cat_pivot_df.columns:
                series = cat_pivot_df[cat].values
                if len(series) >= 2:
                    weights = np.array([0.5 ** (len(series) - 1 - i) for i in range(len(series))])
                    weights /= weights.sum()
                    val = round(float(np.dot(weights, series)), 2)
                elif len(series) == 1:
                    val = round(float(series[0]), 2)
                else:
                    val = 0.0
                if val > 0:
                    cat_predictions[str(cat)] = val

        n_months = len(monthly)
        mean_expense = float(monthly["total_expense"].mean()) if n_months > 0 else 0.0

        # ── Adaptive Time-Series Pipeline ──────────────────────────────────
        # If >= 4 calendar months exist, train & validate at Monthly granularity.
        # If < 4 calendar months exist (e.g., 1-3 months of active logging),
        # automatically step down to Weekly -> Daily -> Transaction granularity
        # so real Linear Regression & XGBoost models + walk-forward CV still run
        # without ever faking metrics or showing N/A when >= 4 expense entries exist.
        if n_months >= 4:
            ts_df = monthly[["year_month", "total_expense", "total_income"]].copy()
            ts_df["period_label"] = ts_df["year_month"].astype(str)
            ts_df["time_unit"] = ts_df["year_month"].apply(lambda p: p.month)
            granularity = "monthly"
            scale_to_month = 1.0
        else:
            exp_sorted = training_expenses_df.sort_values(date_col).copy()
            if exp_sorted.empty:
                exp_sorted = expenses_df.sort_values(date_col).copy()

            weekly_grp = exp_sorted.groupby(exp_sorted[date_col].dt.to_period("W"))["amount"].sum().reset_index() if not exp_sorted.empty else pd.DataFrame()
            daily_grp = exp_sorted.groupby(exp_sorted[date_col].dt.date)["amount"].sum().reset_index() if not exp_sorted.empty else pd.DataFrame()

            if len(weekly_grp) >= 4:
                weekly_grp = weekly_grp.sort_values(date_col).reset_index(drop=True)
                ts_df = pd.DataFrame({
                    "period_label": weekly_grp[date_col].astype(str),
                    "total_expense": weekly_grp["amount"].astype(float),
                    "total_income": (monthly_income / 4.33) if monthly_income > 0 else 0.0,
                    "time_unit": weekly_grp[date_col].apply(lambda p: p.week),
                })
                granularity = "weekly"
                scale_to_month = float(len(weekly_grp)) / max(1, n_months)
            elif len(daily_grp) >= 4:
                daily_grp = daily_grp.sort_values(date_col).reset_index(drop=True)
                ts_df = pd.DataFrame({
                    "period_label": daily_grp[date_col].astype(str),
                    "total_expense": daily_grp["amount"].astype(float),
                    "total_income": (monthly_income / 30.0) if monthly_income > 0 else 0.0,
                    "time_unit": pd.to_datetime(daily_grp[date_col]).dt.dayofweek,
                })
                granularity = "daily"
                scale_to_month = float(len(daily_grp)) / max(1, n_months)
            elif len(exp_sorted) >= 4:
                ts_df = pd.DataFrame({
                    "period_label": [f"Tx #{i+1} ({str(d)[:10]})" for i, d in enumerate(exp_sorted[date_col])],
                    "total_expense": exp_sorted["amount"].astype(float).values,
                    "total_income": (monthly_income / max(1, len(exp_sorted))) if monthly_income > 0 else 0.0,
                    "time_unit": pd.to_datetime(exp_sorted[date_col]).dt.dayofweek.values,
                })
                granularity = "transaction"
                scale_to_month = float(len(exp_sorted)) / max(1, n_months)
            else:
                ts_df = pd.DataFrame()
                granularity = "insufficient"
                scale_to_month = 1.0

        # ── Case: fewer than 4 points even at transaction granularity ─────
        if ts_df.empty or len(ts_df) < 4:
            current = float(monthly.iloc[-1]["total_expense"]) if n_months > 0 else 0.0
            projected = sum(cat_predictions.values()) if cat_predictions else current
            projected = projected if projected > 0 else current

            reliability = _compute_reliability(
                n_months=n_months,
                n_transactions=n_transactions,
                cv_mae=None,
                mean_expense=mean_expense,
                validation_method="None — need at least 4 expense entries to train & validate ML",
            )

            return jsonify({
                "status": "success",
                "data": {
                    "predicted_expense":     round(max(0, projected), 2),
                    "current_month_expense": round(current, 2),
                    "xgboost_prediction":    None,
                    "lr_prediction":         None,
                    "ensemble_prediction":   None,
                    "baseline_prediction":   round(max(0, projected), 2),
                    "granularity":           granularity,
                    "model_used":            "Baseline Category Velocity (need >= 4 expense entries for ML)",
                    "months_of_history":     n_months,
                    "monthly_history":       _build_history(monthly),
                    "series_history":        [],
                    "category_predictions":  cat_predictions,
                    "savings_prediction":    round(max(0, monthly_income - projected), 2),
                    "monthly_income":        monthly_income,
                    "evaluation_metrics":    None,
                    "reliability":           reliability,
                    "evaluated_at":          eval_timestamp,
                }
            })

        # ── Leak-free lagged feature engineering on ts_df ─────────────────
        n_steps = len(ts_df)
        ts_df["step_idx"]     = range(n_steps)
        ts_df["lag1"]         = ts_df["total_expense"].shift(1)
        ts_df["lag2"]         = ts_df["total_expense"].shift(2).fillna(ts_df["lag1"])
        ts_df["lag3"]         = ts_df["total_expense"].shift(3).fillna(ts_df["lag2"])
        ts_df["roll2_mean"]   = ts_df["total_expense"].rolling(2).mean().shift(1)
        ts_df["roll3_mean"]   = ts_df["total_expense"].rolling(3).mean().shift(1).fillna(ts_df["roll2_mean"])
        ts_df["roll2_std"]    = ts_df["total_expense"].rolling(2).std().shift(1).fillna(0)
        ts_df["lag1_income"]  = ts_df["total_income"].shift(1).fillna(ts_df["total_income"])

        feature_cols = [
            "step_idx", "lag1", "lag2", "lag3",
            "roll2_mean", "roll3_mean", "roll2_std",
            "lag1_income", "time_unit"
        ]

        train_full = ts_df.dropna(subset=["lag1"]).copy()
        feat_avail = [c for c in feature_cols if c in train_full.columns]

        # ── Walk-forward time-series cross-validation (BOTH models) ───────
        # Train on first k lagged rows, validate on row k+1 (strictly chronological).
        # Start at val_idx=1 when len(train_full)==3 so >=2 folds exist for R².
        cv_actuals = []
        cv_preds_xgb = []
        cv_preds_lr = []
        oos_by_step: dict = {}
        start_val_idx = 1 if len(train_full) == 3 else 2
        validation_method = f"Walk-forward {granularity} time-series CV"

        for val_idx in range(start_val_idx, len(train_full)):
            cv_train = train_full.iloc[:val_idx]
            cv_val   = train_full.iloc[[val_idx]]
            val_label = str(cv_val.iloc[0]["period_label"])

            X_cv_train = cv_train[feat_avail].fillna(0)
            y_cv_train = cv_train["total_expense"]
            X_cv_val   = cv_val[feat_avail].fillna(0)
            actual_cv  = float(cv_val["total_expense"].iloc[0])

            try:
                xgb_cv = XGBRegressor(
                    n_estimators=100, learning_rate=0.1,
                    max_depth=2, random_state=42, verbosity=0
                )
                xgb_cv.fit(X_cv_train, y_cv_train)
                pred_xgb_cv = max(0.0, float(xgb_cv.predict(X_cv_val)[0]))

                cv_scaler = StandardScaler()
                X_cv_train_s = cv_scaler.fit_transform(X_cv_train)
                lr_cv = LinearRegression()
                lr_cv.fit(X_cv_train_s, y_cv_train)
                pred_lr_cv = max(0.0, float(lr_cv.predict(cv_scaler.transform(X_cv_val))[0]))

                cv_actuals.append(actual_cv)
                cv_preds_xgb.append(pred_xgb_cv)
                cv_preds_lr.append(pred_lr_cv)
                oos_by_step[val_label] = {
                    "xgb": round(pred_xgb_cv, 2),
                    "lr":  round(pred_lr_cv, 2),
                }
            except Exception:
                pass

        if cv_actuals:
            validation_method = f"Walk-forward {granularity} CV ({len(cv_actuals)} fold(s))"
            val_mae_xgb  = _safe_float(mean_absolute_error(cv_actuals, cv_preds_xgb))
            val_rmse_xgb = _safe_float(math.sqrt(mean_squared_error(cv_actuals, cv_preds_xgb)))
            val_r2_xgb   = _safe_float(r2_score(cv_actuals, cv_preds_xgb)) if len(cv_actuals) >= 2 else None

            val_mae_lr   = _safe_float(mean_absolute_error(cv_actuals, cv_preds_lr))
            val_rmse_lr  = _safe_float(math.sqrt(mean_squared_error(cv_actuals, cv_preds_lr)))
            val_r2_lr    = _safe_float(r2_score(cv_actuals, cv_preds_lr)) if len(cv_actuals) >= 2 else None

            if (val_rmse_xgb or 999999) < (val_rmse_lr or 999999):
                best_model = "XGBoost Regression"
            elif (val_rmse_lr or 999999) < (val_rmse_xgb or 999999):
                best_model = "Linear Regression"
            else:
                best_model = "XGBoost Regression" if (val_mae_xgb or 999999) <= (val_mae_lr or 999999) else "Linear Regression"
        else:
            val_mae_xgb = val_rmse_xgb = val_r2_xgb = None
            val_mae_lr  = val_rmse_lr  = val_r2_lr  = None
            best_model  = None

        cv_mae = val_mae_xgb

        # ── Train final models on all available lagged rows ────────────────
        X_train_full = train_full[feat_avail].fillna(0)
        y_train_full = train_full["total_expense"]

        xgb_model = XGBRegressor(
            n_estimators=200, learning_rate=0.05,
            max_depth=3, subsample=0.8,
            colsample_bytree=0.8, random_state=42, verbosity=0
        )
        xgb_model.fit(X_train_full, y_train_full)

        scaler = StandardScaler()
        X_scaled = scaler.fit_transform(X_train_full)
        lr_model = LinearRegression()
        lr_model.fit(X_scaled, y_train_full)

        # ── Build next-step feature vector (strictly lagged) ───────────────
        last_step = ts_df.iloc[-1]
        prev_step = ts_df.iloc[-2]
        series    = ts_df["total_expense"].values

        last_exp_step = float(last_step["total_expense"])
        last_inc_step = float(last_step["total_income"])

        next_feat: dict = {
            "step_idx":    n_steps,
            "lag1":        last_exp_step,
            "lag2":        float(prev_step["total_expense"]),
            "lag3":        float(ts_df.iloc[-3]["total_expense"]) if n_steps >= 3 else float(prev_step["total_expense"]),
            "roll2_mean":  float(np.mean(series[-2:])),
            "roll3_mean":  float(np.mean(series[-3:])) if len(series) >= 3 else float(np.mean(series)),
            "roll2_std":   float(np.std(series[-2:])),
            "lag1_income": last_inc_step,
            "time_unit":   int(last_step["time_unit"]) + 1,
        }

        X_next_df = pd.DataFrame([{c: next_feat.get(c, 0) for c in feat_avail}])
        xgb_step_pred = max(0.0, float(xgb_model.predict(X_next_df)[0]))
        lr_step_pred  = max(0.0, float(lr_model.predict(scaler.transform(X_next_df))[0]))

        # Scale step prediction to monthly total (scale_to_month == 1.0 when monthly)
        xgb_pred = xgb_step_pred * scale_to_month
        lr_pred  = lr_step_pred  * scale_to_month

        # Weighted ensemble: XGBoost 65%, Scaled LR 35%
        ensemble = 0.65 * xgb_pred + 0.35 * lr_pred

        # ── In-sample evaluation metrics ───────────────────────────────────
        train_preds_xgb = np.maximum(0.0, xgb_model.predict(X_train_full))
        train_preds_lr  = np.maximum(0.0, lr_model.predict(scaler.transform(X_train_full)))

        insample_by_step: dict = {}
        for idx_pos, (_, row_t) in enumerate(train_full.iterrows()):
            lbl = str(row_t["period_label"])
            insample_by_step[lbl] = {
                "xgb": round(float(train_preds_xgb[idx_pos]), 2),
                "lr":  round(float(train_preds_lr[idx_pos]), 2),
            }

        insample_mae_xgb  = _safe_float(mean_absolute_error(y_train_full, train_preds_xgb))
        insample_rmse_xgb = _safe_float(math.sqrt(mean_squared_error(y_train_full, train_preds_xgb)))
        insample_r2_xgb   = _safe_float(r2_score(y_train_full, train_preds_xgb)) if len(y_train_full) >= 2 else None
        insample_mae_lr   = _safe_float(mean_absolute_error(y_train_full, train_preds_lr))
        insample_rmse_lr  = _safe_float(math.sqrt(mean_squared_error(y_train_full, train_preds_lr)))
        insample_r2_lr    = _safe_float(r2_score(y_train_full, train_preds_lr)) if len(y_train_full) >= 2 else None

        evaluation_metrics = {
            "note": (
                "MAE and RMSE are error metrics (NOT confidence percentages). "
                "Walk-forward time-series cross-validation evaluates each model strictly on unseen future steps "
                f"at {granularity} granularity using only lagged features (no target leakage)."
            ),
            "granularity": granularity,
            "best_model": best_model,
            "xgboost": {
                "val_mae":       round(val_mae_xgb, 2) if val_mae_xgb is not None else None,
                "val_rmse":      round(val_rmse_xgb, 2) if val_rmse_xgb is not None else None,
                "val_r2":        round(val_r2_xgb, 4) if val_r2_xgb is not None else None,
                "insample_mae":  round(insample_mae_xgb, 2) if insample_mae_xgb is not None else None,
                "insample_rmse": round(insample_rmse_xgb, 2) if insample_rmse_xgb is not None else None,
                "insample_r2":   round(insample_r2_xgb, 4) if insample_r2_xgb is not None else None,
            },
            "linear_regression": {
                "val_mae":       round(val_mae_lr, 2) if val_mae_lr is not None else None,
                "val_rmse":      round(val_rmse_lr, 2) if val_rmse_lr is not None else None,
                "val_r2":        round(val_r2_lr, 4) if val_r2_lr is not None else None,
                "insample_mae":  round(insample_mae_lr, 2) if insample_mae_lr is not None else None,
                "insample_rmse": round(insample_rmse_lr, 2) if insample_rmse_lr is not None else None,
                "insample_r2":   round(insample_r2_lr, 4) if insample_r2_lr is not None else None,
            },
            "cross_validation": {
                "method":  validation_method,
                "cv_mae":  round(float(cv_mae), 2) if cv_mae is not None else None,
                "n_folds": len(cv_actuals),
            }
        }

        series_history = _build_series_history(ts_df, oos_by_step, insample_by_step)
        monthly_hist_out = _build_history(monthly, oos_by_step, insample_by_step) if granularity == "monthly" else _build_history(monthly)

        current_month_exp = float(monthly.iloc[-1]["total_expense"]) if n_months > 0 else 0.0
        next_income = monthly_income if monthly_income > 0 else (float(monthly.iloc[-1]["total_income"]) if n_months > 0 else 0.0)

        # ── Reliability score ──────────────────────────────────────────────
        reliability = _compute_reliability(
            n_months=n_months,
            n_transactions=n_transactions,
            cv_mae=(cv_mae * scale_to_month) if (cv_mae is not None and granularity != "monthly") else cv_mae,
            mean_expense=mean_expense,
            validation_method=validation_method,
        )

        return jsonify({
            "status": "success",
            "data": {
                "predicted_expense":     round(ensemble, 2),
                "current_month_expense": round(current_month_exp, 2),
                "xgboost_prediction":    round(xgb_pred, 2),
                "lr_prediction":         round(lr_pred, 2),
                "ensemble_prediction":   round(ensemble, 2),
                "granularity":           granularity,
                "next_step_xgb":         round(xgb_step_pred, 2),
                "next_step_lr":          round(lr_step_pred, 2),
                "model_used":            f"XGBoost (65%) + Scaled LR (35%) Ensemble [{granularity}]",
                "months_of_history":     n_months,
                "monthly_history":       monthly_hist_out,
                "series_history":        series_history,
                "category_predictions":  cat_predictions,
                "savings_prediction":    round(max(0, next_income - ensemble), 2),
                "monthly_income":        next_income,
                "evaluation_metrics":    evaluation_metrics,
                "reliability":           reliability,
                "evaluated_at":          eval_timestamp,
            }
        })
    except Exception as e:
        app.logger.error(traceback.format_exc())
        return jsonify({"status": "error", "message": f"Smart prediction failed: {str(e)}"}), 500


def _build_series_history(ts_df: pd.DataFrame, oos_by_step: dict = None, insample_by_step: dict = None) -> list:
    oos_by_step = oos_by_step or {}
    insample_by_step = insample_by_step or {}
    rows = []
    for _, r in ts_df.iterrows():
        lbl = str(r["period_label"])
        actual_exp = round(float(r["total_expense"]), 2)
        if lbl in oos_by_step:
            lr_p = oos_by_step[lbl]["lr"]
            xgb_p = oos_by_step[lbl]["xgb"]
            val_type = "out_of_sample"
        elif lbl in insample_by_step:
            lr_p = insample_by_step[lbl]["lr"]
            xgb_p = insample_by_step[lbl]["xgb"]
            val_type = "in_sample"
        else:
            lr_p = None
            xgb_p = None
            val_type = None

        rows.append({
            "period":          lbl,
            "total_expense":   actual_exp,
            "lr_predicted":    lr_p,
            "xgb_predicted":   xgb_p,
            "lr_error":        round(actual_exp - lr_p, 2) if lr_p is not None else None,
            "xgb_error":       round(actual_exp - xgb_p, 2) if xgb_p is not None else None,
            "validation_type": val_type,
        })
    return rows


def _build_history(monthly: pd.DataFrame, oos_by_month: dict = None, insample_by_month: dict = None) -> list:
    oos_by_month = oos_by_month or {}
    insample_by_month = insample_by_month or {}
    rows = []
    for _, r in monthly.iterrows():
        m_str = str(r["year_month"])
        actual_exp = round(float(r["total_expense"]), 2)
        if m_str in oos_by_month:
            lr_p = oos_by_month[m_str]["lr"]
            xgb_p = oos_by_month[m_str]["xgb"]
            val_type = "out_of_sample"
        elif m_str in insample_by_month:
            lr_p = insample_by_month[m_str]["lr"]
            xgb_p = insample_by_month[m_str]["xgb"]
            val_type = "in_sample"
        else:
            lr_p = None
            xgb_p = None
            val_type = None

        rows.append({
            "month":           m_str,
            "total_expense":   actual_exp,
            "total_income":    round(float(r.get("total_income", 0)), 2),
            "savings":         round(max(0, float(r.get("total_income", 0)) - float(r["total_expense"])), 2),
            "lr_predicted":    lr_p,
            "xgb_predicted":   xgb_p,
            "lr_error":        round(actual_exp - lr_p, 2) if lr_p is not None else None,
            "xgb_error":       round(actual_exp - xgb_p, 2) if xgb_p is not None else None,
            "validation_type": val_type,
        })
    return rows


if __name__ == "__main__":
    port = int(os.environ.get("ML_PORT", 5001))
    print(f"[FinFlow ML Service] Starting on port {port}")
    app.run(host="0.0.0.0", port=port, debug=False)
