import { buildResumes } from "../../../resumeService.js";

const DEFAULT_TOP_N = Number(process.env.RESUME_TOP_N) || 3;

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const topN = Number(searchParams.get("topN")) || DEFAULT_TOP_N;
    const data = await buildResumes({ topN });

    return Response.json({
      topN,
      generatedAt: new Date().toISOString(),
      results: data,
    });
  } catch (err) {
    console.error("❌ Failed to build resumes:", err);
    return Response.json(
      { error: err.message || "Unknown error" },
      { status: 500 }
    );
  }
}

