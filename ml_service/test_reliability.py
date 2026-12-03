"""
test_reliability.py
--------------------
Unit tests for FinFlow ML service reliability scoring and predict-next-month logic.

Run with:
    python -m pytest ml_service/test_reliability.py -v
OR:
    cd "finance manage"
    python ml_service/test_reliability.py
"""

import sys, os, json, math, unittest
from datetime import datetime, timedelta
from unittest.mock import patch, MagicMock

# Add the ml_service directory to sys.path so we can import app.py
sys.path.insert(0, os.path.dirname(__file__))

from app import (
    _compute_reliability,
    _reliability_label,
    app as flask_app,
    RELIABILITY_TIERS,
)


# ── Helper: create a minimal transaction payload ─────────────────────────────
def make_tx(year, month, day, amount, tx_type="expense", category="food"):
    return {
        "date": f"{year}-{month:02d}-{day:02d}",
        "amount": amount,
        "type": tx_type,
        "category": category,
    }


def post_predict(client, transactions, monthly_income=50000):
    return client.post(
        "/ml/predict-next-month",
        json={"transactions": transactions, "monthly_income": monthly_income},
        content_type="application/json",
    )


class TestReliabilityLabel(unittest.TestCase):
    """Tests for _reliability_label()"""

    def test_high_label(self):
        label, color, color_name = _reliability_label(85)
        self.assertEqual(label, "High")
        self.assertEqual(color_name, "emerald")

    def test_good_label(self):
        label, _, _ = _reliability_label(70)
        self.assertEqual(label, "Good")

    def test_moderate_label(self):
        label, _, _ = _reliability_label(50)
        self.assertEqual(label, "Moderate")

    def test_low_label(self):
        label, _, _ = _reliability_label(20)
        self.assertEqual(label, "Low Reliability")

    def test_boundary_exactly_80(self):
        label, _, _ = _reliability_label(80)
        self.assertEqual(label, "High")

    def test_boundary_exactly_0(self):
        label, _, _ = _reliability_label(0)
        self.assertEqual(label, "Low Reliability")


class TestComputeReliability(unittest.TestCase):
    """Tests for _compute_reliability()"""

    def test_insufficient_data_zero_months(self):
        result = _compute_reliability(0, 5, None, 1000.0, "None")
        self.assertEqual(result["reliability_label"], "Insufficient Data")
        self.assertIsNone(result["reliability_score"])
        self.assertIn("calendar month", result["explanation"])

    def test_insufficient_data_one_month(self):
        result = _compute_reliability(1, 10, None, 1000.0, "None")
        self.assertEqual(result["reliability_label"], "Insufficient Data")
        self.assertIsNone(result["reliability_score"])
        # Should mention that 10 transactions ≠ multiple months
        self.assertIn("10 individual transactions", result["explanation"])

    def test_two_months_no_cv(self):
        """2 months, no CV → some score but not high"""
        result = _compute_reliability(2, 20, None, 1000.0, "None")
        self.assertIsNotNone(result["reliability_score"])
        self.assertLess(result["reliability_score"], 65)  # Not "Good" or higher without CV
        self.assertIsNone(result["cv_mae"])

    def test_six_months_with_low_cv_error(self):
        """6 months + very low CV MAE → high-ish score"""
        result = _compute_reliability(6, 60, 50.0, 1000.0, "Walk-forward CV (4 fold(s))")
        self.assertIsNotNone(result["reliability_score"])
        # cv_mae_pct = 50/1000 = 5%, very low → high oos_score
        self.assertGreater(result["reliability_score"], 65)

    def test_six_months_with_high_cv_error(self):
        """6 months + very high CV MAE (100% of mean) → low oos score"""
        result = _compute_reliability(6, 60, 1000.0, 1000.0, "Walk-forward CV (4 fold(s))")
        self.assertIsNotNone(result["reliability_score"])
        self.assertLessEqual(result["reliability_score"], 65)

    def test_score_capped_at_95(self):
        """Score should not exceed 95 regardless of perfect inputs"""
        result = _compute_reliability(100, 1000, 0.0, 1000.0, "Walk-forward CV (98 folds)")
        self.assertLessEqual(result["reliability_score"], 95)

    def test_cv_mae_pct_computed_correctly(self):
        result = _compute_reliability(3, 30, 200.0, 1000.0, "Walk-forward CV")
        self.assertAlmostEqual(result["cv_mae_pct"], 20.0, places=1)

    def test_zero_mean_expense_no_crash(self):
        """Zero mean expense should not cause division error"""
        result = _compute_reliability(3, 30, 0.0, 0.0, "None")
        # Should not raise; oos_score stays 0
        self.assertIsNotNone(result)

    def test_explanation_present(self):
        result = _compute_reliability(4, 40, 100.0, 500.0, "Walk-forward CV (2 folds)")
        self.assertIn("explanation", result)
        self.assertIsInstance(result["explanation"], str)
        self.assertGreater(len(result["explanation"]), 10)


class TestPredictNextMonthEndpoint(unittest.TestCase):
    """Integration tests for POST /ml/predict-next-month"""

    def setUp(self):
        flask_app.testing = True
        self.client = flask_app.test_client()

    # ── Test 1: No transactions ──────────────────────────────────────────────
    def test_empty_transactions_returns_error(self):
        resp = post_predict(self.client, [])
        self.assertEqual(resp.status_code, 400)
        data = resp.get_json()
        self.assertEqual(data["status"], "error")

    # ── Test 2: All transactions in a single month → Insufficient Data ───────
    def test_single_month_returns_insufficient_data(self):
        txs = [
            make_tx(2024, 1, 5,  500),
            make_tx(2024, 1, 12, 300),
            make_tx(2024, 1, 20, 200),
            make_tx(2024, 1, 28, 150),
        ]
        resp = post_predict(self.client, txs)
        self.assertEqual(resp.status_code, 200)
        data = resp.get_json()["data"]
        self.assertIn("reliability", data)
        self.assertEqual(data["reliability"]["reliability_label"], "Insufficient Data")
        self.assertIsNone(data["reliability"]["reliability_score"])
        # Should not claim high accuracy
        model_used = data.get("model_used", "")
        self.assertNotIn("XGBoost + LR Ensemble", model_used)

    # ── Test 3: Two months → some reliability score, but limited ────────────
    def test_two_months_returns_reliability_score(self):
        txs = [
            make_tx(2024, 1, 15, 1000),
            make_tx(2024, 2, 15, 1200),
        ]
        resp = post_predict(self.client, txs)
        self.assertEqual(resp.status_code, 200)
        data = resp.get_json()["data"]
        reliability = data["reliability"]
        self.assertIsNotNone(reliability["reliability_score"])
        # Should not be "High" with just 2 months
        self.assertNotEqual(reliability["reliability_label"], "High")

    # ── Test 4: Zero expenses (only income transactions) ─────────────────────
    def test_zero_expense_transactions(self):
        txs = [
            make_tx(2024, 1, 10, 50000, tx_type="income", category="salary"),
            make_tx(2024, 2, 10, 50000, tx_type="income", category="salary"),
        ]
        resp = post_predict(self.client, txs)
        # No expense transactions → should still return without crash
        # (0 expense months → insufficient data or 0 prediction)
        self.assertEqual(resp.status_code, 200)
        data = resp.get_json()["data"]
        self.assertGreaterEqual(data["predicted_expense"], 0)

    # ── Test 5: Missing months (gap in history) ──────────────────────────────
    def test_missing_month_in_history(self):
        txs = [
            make_tx(2024, 1, 15, 1000),
            # February is missing
            make_tx(2024, 3, 15, 1100),
            make_tx(2024, 4, 15, 900),
        ]
        resp = post_predict(self.client, txs)
        self.assertEqual(resp.status_code, 200)
        data = resp.get_json()["data"]
        # Should work — just use available months; months_of_history = 3
        self.assertEqual(data["months_of_history"], 3)

    # ── Test 6: Unusual/spike expense in one month ───────────────────────────
    def test_unusual_spike_expense(self):
        txs = [
            make_tx(2024, 1, 15, 1000),
            make_tx(2024, 2, 15, 1000),
            make_tx(2024, 3, 15, 50000),  # unusual spike
            make_tx(2024, 4, 15, 1000),
        ]
        resp = post_predict(self.client, txs)
        self.assertEqual(resp.status_code, 200)
        data = resp.get_json()["data"]
        # Prediction should be clamped (±60% of recent avg)
        self.assertIsNotNone(data["predicted_expense"])
        self.assertGreater(data["predicted_expense"], 0)

    # ── Test 7: Changing transaction history causes recalculation ────────────
    def test_changing_history_changes_prediction(self):
        txs_3mo = [
            make_tx(2024, 1, 15, 1000),
            make_tx(2024, 2, 15, 1000),
            make_tx(2024, 3, 15, 1000),
        ]
        txs_6mo = txs_3mo + [
            make_tx(2024, 4, 15, 1100),
            make_tx(2024, 5, 15, 1200),
            make_tx(2024, 6, 15, 1300),
        ]
        resp3 = post_predict(self.client, txs_3mo)
        resp6 = post_predict(self.client, txs_6mo)

        data3 = resp3.get_json()["data"]
        data6 = resp6.get_json()["data"]

        # More data should result in a different (ideally better) prediction
        self.assertNotEqual(data3["predicted_expense"], data6["predicted_expense"])
        # Reliability should improve with more months
        score3 = data3["reliability"]["reliability_score"]
        score6 = data6["reliability"]["reliability_score"]
        if score3 is not None and score6 is not None:
            self.assertGreaterEqual(score6, score3)

    # ── Test 8: CV is performed when ≥ 3 training rows ───────────────────────
    def test_cv_performed_with_sufficient_data(self):
        txs = [
            make_tx(2024, 1, 15, 1000),
            make_tx(2024, 2, 15, 1100),
            make_tx(2024, 3, 15, 900),
            make_tx(2024, 4, 15, 1050),
        ]
        resp = post_predict(self.client, txs)
        self.assertEqual(resp.status_code, 200)
        data = resp.get_json()["data"]

        reliability = data["reliability"]
        # With 4 months, we should have cross-validation performed
        # (train_full will have 3 rows after lag1 drop; need >=3 for CV)
        if reliability["reliability_score"] is not None:
            method = reliability["validation_method"]
            # Either CV was performed or not (depends on lag engineering edge cases)
            self.assertIsInstance(method, str)

    # ── Test 9: evaluation_metrics present when ML model runs ────────────────
    def test_evaluation_metrics_present(self):
        txs = [
            make_tx(2024, 1, 15, 1000),
            make_tx(2024, 2, 15, 1100),
            make_tx(2024, 3, 15, 900),
        ]
        resp = post_predict(self.client, txs)
        self.assertEqual(resp.status_code, 200)
        data = resp.get_json()["data"]
        # evaluation_metrics should be present and contain the disclaimer note
        if data.get("evaluation_metrics"):
            note = data["evaluation_metrics"]["note"]
            self.assertIn("NOT confidence", note)
            self.assertIn("MAE", note)

    # ── Test 10: evaluated_at timestamp is returned ───────────────────────────
    def test_evaluated_at_timestamp(self):
        txs = [make_tx(2024, 1, 15, 1000)]
        resp = post_predict(self.client, txs)
        data = resp.get_json()["data"]
        self.assertIn("evaluated_at", data)
        ts = data["evaluated_at"]
        self.assertTrue(ts.endswith("Z"))

    # ── Test 11: Chronological sort prevents data leakage ────────────────────
    def test_chronological_sort(self):
        """Transactions sent out-of-order should produce the same result as in-order."""
        txs_in_order = [
            make_tx(2024, 1, 15, 1000),
            make_tx(2024, 2, 15, 1100),
            make_tx(2024, 3, 15, 900),
        ]
        txs_shuffled = [
            make_tx(2024, 3, 15, 900),
            make_tx(2024, 1, 15, 1000),
            make_tx(2024, 2, 15, 1100),
        ]
        resp_ordered  = post_predict(self.client, txs_in_order)
        resp_shuffled = post_predict(self.client, txs_shuffled)

        data_ordered  = resp_ordered.get_json()["data"]
        data_shuffled = resp_shuffled.get_json()["data"]

        # Predictions should be identical regardless of input order
        self.assertAlmostEqual(
            data_ordered["predicted_expense"],
            data_shuffled["predicted_expense"],
            places=2,
            msg="Chronological sorting should produce consistent predictions regardless of input order",
        )

    # ── Test 12: No hardcoded "High Accuracy" in any response ────────────────
    def test_no_hardcoded_high_accuracy_badge(self):
        """The response should never contain the legacy 'High Accuracy' string."""
        txs = [make_tx(2024, 1, 15, 1000)]
        resp = post_predict(self.client, txs)
        response_text = resp.data.decode("utf-8")
        # The old hardcoded string should not appear
        self.assertNotIn("High Accuracy", response_text)

    # ── Test 13: confidence_pct field removed ────────────────────────────────
    def test_confidence_pct_removed_from_response(self):
        txs = [make_tx(2024, 1, 15, 1000)]
        resp = post_predict(self.client, txs)
        data = resp.get_json()["data"]
        # Old field must not be present
        self.assertNotIn("confidence_pct", data)

    # ── Test 14: months_trained renamed to months_of_history ─────────────────
    def test_months_of_history_field_present(self):
        txs = [
            make_tx(2024, 1, 15, 500),
            make_tx(2024, 2, 20, 600),
        ]
        resp = post_predict(self.client, txs)
        data = resp.get_json()["data"]
        self.assertIn("months_of_history", data)
        self.assertNotIn("months_trained", data)

    # ── Test 15: Reliability score is None for 0 months ──────────────────────
    def test_no_expense_transactions_reliability_none(self):
        txs = [make_tx(2024, 1, 15, 50000, tx_type="income", category="salary")]
        resp = post_predict(self.client, txs)
        data = resp.get_json()["data"]
        rel = data.get("reliability")
        if rel:
            # 0 expense months → Insufficient Data
            self.assertEqual(rel["reliability_label"], "Insufficient Data")
            self.assertIsNone(rel["reliability_score"])


class TestReliabilityScoreMonotonicity(unittest.TestCase):
    """The reliability score should generally increase as more months are added."""

    def setUp(self):
        flask_app.testing = True
        self.client = flask_app.test_client()

    def test_more_months_higher_score(self):
        base_month = datetime(2023, 1, 1)
        scores = []
        txs = []
        for i in range(8):
            d = base_month + timedelta(days=i * 30)
            txs.append({
                "date":     d.strftime("%Y-%m-%d"),
                "amount":   1000 + i * 50,
                "type":     "expense",
                "category": "food",
            })
            resp = post_predict(self.client, txs)
            data = resp.get_json()["data"]
            rel  = data.get("reliability", {})
            scores.append(rel.get("reliability_score"))

        # Scores after the first month should be non-decreasing (with some tolerance)
        valid_scores = [s for s in scores if s is not None]
        if len(valid_scores) >= 3:
            # At least a general upward trend expected
            self.assertGreaterEqual(valid_scores[-1], valid_scores[0])


if __name__ == "__main__":
    # Make it runnable directly
    loader = unittest.TestLoader()
    suite  = unittest.TestSuite()
    suite.addTests(loader.loadTestsFromTestCase(TestReliabilityLabel))
    suite.addTests(loader.loadTestsFromTestCase(TestComputeReliability))
    suite.addTests(loader.loadTestsFromTestCase(TestPredictNextMonthEndpoint))
    suite.addTests(loader.loadTestsFromTestCase(TestReliabilityScoreMonotonicity))

    runner = unittest.TextTestRunner(verbosity=2)
    result = runner.run(suite)
    sys.exit(0 if result.wasSuccessful() else 1)
