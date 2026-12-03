/**
 * routes/ml.ts
 * Proxy route that forwards ML requests to the Python Flask ML service.
 * The ML service runs on port 5001.
 */
import { Router, Request, Response } from "express";
import multer from "multer";
import http from "http";
import https from "https";
import { Readable } from "stream";

const router = Router();
const upload = multer({ storage: multer.memoryStorage() });

const ML_SERVICE_HOST = "127.0.0.1";
const ML_SERVICE_PORT = 5001;

// ── Helper: proxy a JSON request to the Python ML service ──────────────────
function proxyJson(
  method: string,
  path: string,
  body: object | null,
  res: Response
) {
  const bodyStr = body ? JSON.stringify(body) : "";
  const options: http.RequestOptions = {
    hostname: ML_SERVICE_HOST,
    port: ML_SERVICE_PORT,
    path,
    method,
    headers: {
      "Content-Type": "application/json",
      "Content-Length": Buffer.byteLength(bodyStr),
    },
  };

  const proxyReq = http.request(options, (proxyRes) => {
    let data = "";
    proxyRes.setEncoding("utf8");
    proxyRes.on("data", (chunk) => (data += chunk));
    proxyRes.on("end", () => {
      try {
        const parsed = JSON.parse(data);
        res.status(proxyRes.statusCode || 200).json(parsed);
      } catch {
        res.status(500).json({ status: "error", message: "Invalid response from ML service." });
      }
    });
  });

  proxyReq.on("error", (err: any) => {
    if (err.code === "ECONNREFUSED") {
      res.status(503).json({
        status: "error",
        message:
          "ML service is not running. Please start it with: python ml_service/app.py",
      });
    } else {
      res.status(500).json({ status: "error", message: `ML service error: ${err.message}` });
    }
  });

  if (bodyStr) proxyReq.write(bodyStr);
  proxyReq.end();
}

// ── Helper: proxy a multipart/form-data (file upload) to the ML service ────
function proxyMultipart(
  boundary: string,
  fileBuffer: Buffer,
  filename: string,
  res: Response
) {
  // Build raw multipart body
  const CRLF = "\r\n";
  const partHeader =
    `--${boundary}${CRLF}` +
    `Content-Disposition: form-data; name="file"; filename="${filename}"${CRLF}` +
    `Content-Type: text/csv${CRLF}` +
    `${CRLF}`;
  const partFooter = `${CRLF}--${boundary}--${CRLF}`;

  const headerBuf = Buffer.from(partHeader, "utf8");
  const footerBuf = Buffer.from(partFooter, "utf8");
  const totalLength = headerBuf.length + fileBuffer.length + footerBuf.length;

  const options: http.RequestOptions = {
    hostname: ML_SERVICE_HOST,
    port: ML_SERVICE_PORT,
    path: "/ml/upload-dataset",
    method: "POST",
    headers: {
      "Content-Type": `multipart/form-data; boundary=${boundary}`,
      "Content-Length": totalLength,
    },
  };

  const proxyReq = http.request(options, (proxyRes) => {
    let data = "";
    proxyRes.setEncoding("utf8");
    proxyRes.on("data", (chunk) => (data += chunk));
    proxyRes.on("end", () => {
      try {
        const parsed = JSON.parse(data);
        res.status(proxyRes.statusCode || 200).json(parsed);
      } catch {
        res.status(500).json({ status: "error", message: "Invalid response from ML service." });
      }
    });
  });

  proxyReq.on("error", (err: any) => {
    if (err.code === "ECONNREFUSED") {
      res.status(503).json({
        status: "error",
        message:
          "ML service is not running. Please start it with: python ml_service/app.py",
      });
    } else {
      res.status(500).json({ status: "error", message: `ML service error: ${err.message}` });
    }
  });

  proxyReq.write(headerBuf);
  proxyReq.write(fileBuffer);
  proxyReq.write(footerBuf);
  proxyReq.end();
}

// ── POST /api/ml/upload-dataset ────────────────────────────────────────────
router.post(
  "/upload-dataset",
  upload.single("file"),
  (req: Request, res: Response) => {
    const file = (req as any).file;
    if (!file) {
      return res.status(400).json({ status: "error", message: "No file uploaded." });
    }
    const boundary = `----FinFlowBoundary${Date.now()}`;
    proxyMultipart(boundary, file.buffer, file.originalname, res);
  }
);

// ── POST /api/ml/train ─────────────────────────────────────────────────────
router.post("/train", (req: Request, res: Response) => {
  proxyJson("POST", "/ml/train", req.body, res);
});

// ── GET /api/ml/results ────────────────────────────────────────────────────
router.get("/results", (req: Request, res: Response) => {
  proxyJson("GET", "/ml/results", null, res);
});

// ── POST /api/ml/predict ───────────────────────────────────────────────────
router.post("/predict", (req: Request, res: Response) => {
  proxyJson("POST", "/ml/predict", req.body, res);
});

// ── GET /api/ml/health ─────────────────────────────────────────────────────
router.get("/health", (req: Request, res: Response) => {
  proxyJson("GET", "/ml/health", null, res);
});

// ── POST /api/ml/smart-predict-proxy ──────────────────────────────────────
// Forwards transaction data to the Python ML service's next-month predictor.
router.post("/smart-predict-proxy", (req: Request, res: Response) => {
  proxyJson("POST", "/ml/predict-next-month", req.body, res);
});

// ── POST /api/ml/load-kaggle-sample ────────────────────────────────────────
// Loads test_dataset.csv from project workspace directly into Python ML store
router.post("/load-kaggle-sample", (req: Request, res: Response) => {
  proxyJson("POST", "/ml/load-kaggle-sample", null, res);
});

export default router;
