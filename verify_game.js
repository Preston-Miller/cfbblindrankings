import "dotenv/config";
import { createClient } from "@supabase/supabase-js";

const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_KEY);

async function verifyGame(cfbdGameId) {
  const { data: game, error } = await supabase
    .from("games")
    .select(`
      *,
      home_team:home_team_id ( team_name, cfbd_team_id ),
      away_team:away_team_id ( team_name, cfbd_team_id )
    `)
    .eq("cfbd_game_id", cfbdGameId)
    .single();

  if (error) throw error;
  console.log("Game:", game.cfbd_game_id, game.season, `Week ${game.week}`);
  console.log("Home:", game.home_team.team_name, game.home_points);
  console.log("Away:", game.away_team.team_name, game.away_points);
  console.log("Completed:", game.completed);
}

verifyGame(401757300); // replace with a cfbd_game_id from your table