import "dotenv/config";
import fetch from "node-fetch";
import { createClient } from "@supabase/supabase-js";

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_KEY;
const CFBD_API_KEY = process.env.CFBD_API_KEY;
const DEFAULT_SEASON = Number(process.env.CFB_SEASON) || 2025;

if (!SUPABASE_URL || !SUPABASE_KEY || !CFBD_API_KEY) {
  console.error("❌ Missing required environment variables.");
  process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

async function fetchJSON(url) {
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${CFBD_API_KEY}` },
  });
  if (!res.ok) throw new Error(`CFBD API error (${url}): ${res.status}`);
  return res.json();
}

async function populateGames() {
  try {
    const season = DEFAULT_SEASON;
    console.log(`📡 Fetching games for ${season}...`);
    const games = await fetchJSON(`https://api.collegefootballdata.com/games?year=${season}`);

    const { data: teams, error: teamError } = await supabase
      .from("teams")
      .select("id, cfbd_team_id");

    if (teamError) {
      throw new Error(`Supabase team fetch error: ${teamError.message}`);
    }

    const cfbdIdToTeamId = teams.reduce((acc, team) => {
      acc[team.cfbd_team_id] = team.id;
      return acc;
    }, {});

    const formattedGames = games
      .filter(game => game.completed && cfbdIdToTeamId[game.homeId] && cfbdIdToTeamId[game.awayId])
      .map(game => ({
        cfbd_game_id: game.id,
        season: game.season,
        week: game.week,
        season_type: game.seasonType || null,
        start_date: game.startDate || null,
        start_time_tbd: Boolean(game.startTimeTBD),
        completed: Boolean(game.completed),
        neutral_site: Boolean(game.neutralSite),
        conference_game: Boolean(game.conferenceGame),
        attendance: game.attendance ?? null,
        venue_id: game.venueId ?? null,
        venue: game.venue ?? null,
        home_team_id: cfbdIdToTeamId[game.homeId],
        away_team_id: cfbdIdToTeamId[game.awayId],
        home_points: game.homePoints ?? null,
        away_points: game.awayPoints ?? null,
        home_line_scores: game.homeLineScores ?? [],
        away_line_scores: game.awayLineScores ?? [],
        home_postgame_win_probability: game.homePostgameWinProbability ?? null,
        home_pregame_elo: game.homePregameElo ?? null,
        home_postgame_elo: game.homePostgameElo ?? null,
        away_postgame_win_probability: game.awayPostgameWinProbability ?? null,
        away_pregame_elo: game.awayPregameElo ?? null,
        away_postgame_elo: game.awayPostgameElo ?? null,
        excitement_index: game.excitementIndex ?? null,
        highlights: game.highlights ?? null,
        notes: game.notes ?? null,
      }));

    console.log(`🧩 Prepared ${formattedGames.length} completed games.`);

    if (!formattedGames.length) {
      console.log("ℹ️ No completed games to upsert.");
      return;
    }

    const { error: insertError } = await supabase
      .from("games")
      .upsert(formattedGames, { onConflict: "cfbd_game_id" });

    if (insertError) {
      throw new Error(`Supabase upsert error: ${insertError.message}`);
    }

    console.log(`✅ Successfully inserted/updated ${formattedGames.length} games.`);
  } catch (err) {
    console.error("❌ Failed to populate games:", err.message);
  }
}

populateGames();

