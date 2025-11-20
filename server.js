import "dotenv/config";
import express from "express";
import cors from "cors";
import path from "path";
import { fileURLToPath } from "url";

import { buildResumes } from "./resumeService.js";

const DEFAULT_TOP_N = Number(process.env.RESUME_TOP_N) || 3;
const PORT = Number(process.env.PORT) || 4000;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

app.get("/api/resumes", async (req, res) => {
  try {
    const topN = Number(req.query.topN) || DEFAULT_TOP_N;
    const data = await buildResumes({ topN });

    res.json({
      topN,
      generatedAt: new Date().toISOString(),
      results: data,
    });
  } catch (err) {
    console.error("❌ Failed to build resumes:", err);
    res.status(500).json({ error: err.message || "Unknown error" });
  }
});

app.use((req, res, next) => {
  if (req.method === "GET" && !req.path.startsWith("/api")) {
    return res.sendFile(path.join(__dirname, "public/index.html"));
  }
  next();
});

app.listen(PORT, () => {
  console.log(`🚀 Blind Resume server running on http://localhost:${PORT}`);
});

