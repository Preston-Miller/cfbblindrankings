import "dotenv/config";
import { buildResumes } from "./resumeService.js";

const TOP_N_RESULTS = Number(process.env.RESUME_TOP_N) || 3;

function printGameList(title, games) {
  console.log(`   ${title}`);
  if (!games.length) {
    console.log("     - N/A");
    return;
  }
  games.forEach((game, idx) => {
    console.log(
      `     ${idx + 1}. vs ${game.opponentName} (${game.location}) | Opp FPI: ${game.opponentFpi ?? "N/A"} | Score: ${game.teamPoints}-${game.opponentPoints}`,
    );
  });
}

async function calculateResumes() {
  try {
    console.log("📊 Building resumes...");
    const ranked = await buildResumes({
      topN: TOP_N_RESULTS,
    });

    ranked.forEach((team, index) => {
      console.log(
        `${index + 1}. ${team.teamName} (${team.wins}-${team.losses}) | FPI: ${typeof team.fpi === "number" ? team.fpi : "N/A"}`,
      );
      printGameList("⭐ Best wins:", team.bestWins);
      printGameList("⚠️ Worst losses:", team.worstLosses);
    });

    return ranked;
  } catch (err) {
    console.error("❌ Failed to calculate resumes:", err.message);
    process.exitCode = 1;
  }
}

calculateResumes();

