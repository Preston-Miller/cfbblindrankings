import "dotenv/config";
import { createClient } from "@supabase/supabase-js";

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_KEY;

if (!SUPABASE_URL || !SUPABASE_KEY) {
  console.error("❌ Missing SUPABASE_URL or SUPABASE_KEY.");
  process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

async function fetchTeamsWithStats() {
  const { data, error } = await supabase
    .from("team_stats")
    .select(`
      team_id,
      wins,
      losses,
      fpi,
      sp_plus,
      srs,
      strength_of_schedule,
      strength_of_record,
      teams:team_id ( id, team_name, conference, logo_url )
    `);

  if (error) {
    throw new Error(`Failed to fetch team stats: ${error.message}`);
  }

  return data.map(row => ({
    teamId: row.team_id,
    teamName: row.teams?.team_name || "Unknown Team",
    conference: row.teams?.conference || null,
    logoUrl: row.teams?.logo_url || null,
    wins: row.wins,
    losses: row.losses,
    fpi: row.fpi,
    spPlus: row.sp_plus,
    srs: row.srs,
    strengthOfSchedule: row.strength_of_schedule,
    strengthOfRecord: row.strength_of_record,
  }));
}

async function fetchGames(season) {
  const { data, error } = await supabase
    .from("games")
    .select("*")
    .eq("season", season)
    .eq("completed", true);

  if (error) {
    throw new Error(`Failed to fetch games: ${error.message}`);
  }

  return data;
}

function buildOpponentFpiMap(teamStats) {
  return teamStats.reduce((acc, team) => {
    acc[team.teamId] = {
      fpi: team.fpi,
      wins: team.wins,
      losses: team.losses,
      teamName: team.teamName,
      conference: team.conference,
    };
    return acc;
  }, {});
}

function summarizeResume(team, games, opponentStats, topN) {
  const resumeGames = [];

  games.forEach(game => {
    const isHome = game.home_team_id === team.teamId;
    const isAway = game.away_team_id === team.teamId;
    if (!isHome && !isAway) return;

    const teamPoints = isHome ? game.home_points : game.away_points;
    const opponentPoints = isHome ? game.away_points : game.home_points;
    const opponentId = isHome ? game.away_team_id : game.home_team_id;
    const opponentInfo = opponentStats[opponentId] || {};
    const opponentGames = (opponentInfo.wins ?? 0) + (opponentInfo.losses ?? 0);
    const opponentWinPct = opponentGames > 0 ? opponentInfo.wins / opponentGames : null;
    const didWin = typeof teamPoints === "number" && typeof opponentPoints === "number"
      ? teamPoints > opponentPoints
      : null;

    resumeGames.push({
      cfbdGameId: game.cfbd_game_id,
      opponentId,
      opponentName: opponentInfo.teamName || "Unknown",
      opponentConference: opponentInfo.conference || null,
      opponentFpi: opponentInfo.fpi,
      opponentWins: opponentInfo.wins ?? null,
      opponentLosses: opponentInfo.losses ?? null,
      opponentWinPct,
      location: game.neutral_site ? "neutral" : isHome ? "home" : "away",
      teamPoints,
      opponentPoints,
      didWin,
      week: game.week,
      startDate: game.start_date,
    });
  });

  const hasRecord = g => typeof g.opponentWinPct === "number";
  const wins = resumeGames.filter(g => g.didWin === true && hasRecord(g));
  const losses = resumeGames.filter(g => g.didWin === false && hasRecord(g));
  const nullWins = resumeGames.filter(g => g.didWin === true && !hasRecord(g));
  const nullLosses = resumeGames.filter(g => g.didWin === false && !hasRecord(g));

  // Rank by opponent win percentage; break ties on total wins, then FPI
  const byOpponentRecord = (a, b) =>
    b.opponentWinPct - a.opponentWinPct ||
    b.opponentWins - a.opponentWins ||
    (a.opponentFpi ?? Infinity) - (b.opponentFpi ?? Infinity);

  wins.sort(byOpponentRecord);
  losses.sort((a, b) => byOpponentRecord(b, a));

  const bestWins = [
    ...wins.slice(0, topN),
    ...nullWins.slice(0, Math.max(0, topN - wins.length)),
  ];

  const worstLosses = [
    ...losses.slice(0, topN),
    ...nullLosses.slice(0, Math.max(0, topN - losses.length)),
  ];

  return {
    ...team,
    bestWins,
    worstLosses,
  };
}

const TARGET_SEASON = Number(process.env.CFB_SEASON) || new Date().getUTCFullYear();

export async function buildResumes({ topN = 3, limit = null }) {
  const [teamStats, games] = await Promise.all([
    fetchTeamsWithStats(),
    fetchGames(TARGET_SEASON),
  ]);

  const opponentStatsMap = buildOpponentFpiMap(teamStats);
  const resumes = teamStats.map(team => summarizeResume(team, games, opponentStatsMap, topN));

  const ranked = resumes
    .filter(t => typeof t.fpi === "number")
    .sort((a, b) => a.fpi - b.fpi);

  const sliced = typeof limit === "number" && limit > 0 ? ranked.slice(0, limit) : ranked;

  return sliced
    .map(team => ({
      ...team,
      fpi: typeof team.fpi === "number" ? Math.round(team.fpi) : team.fpi,
      bestWins: team.bestWins.map(game => ({
        ...game,
        opponentFpi: typeof game.opponentFpi === "number" ? Math.round(game.opponentFpi) : game.opponentFpi,
      })),
      worstLosses: team.worstLosses.map(game => ({
        ...game,
        opponentFpi: typeof game.opponentFpi === "number" ? Math.round(game.opponentFpi) : game.opponentFpi,
      })),
    }));
}

