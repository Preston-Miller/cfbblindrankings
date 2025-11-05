import "dotenv/config";
import fetch from "node-fetch";
import { createClient } from "@supabase/supabase-js";

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_KEY;
const CFBD_API_KEY = process.env.CFBD_API_KEY;

const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

async function populateTeams() {
  try {
    // Fetch all FBS teams from CFBD
    const res = await fetch("https://api.collegefootballdata.com/teams/fbs", {
      headers: { "Authorization": `Bearer ${CFBD_API_KEY}` },
    });

    if (!res.ok) throw new Error(`CFBD API error: ${res.status}`);
    const teams = await res.json();

    // Transform to match your DB schema
    const formattedTeams = teams.map(t => ({
      cfbd_team_id: t.id,
      team_name: t.school,
      conference: t.conference || null,
      logo_url: t.logos?.[0] || null,
    }));

    // Upsert prevents duplicates
    const { error } = await supabase
      .from("teams")
      .upsert(formattedTeams, { onConflict: "cfbd_team_id" });

    if (error) throw error;

    console.log(`✅ Successfully inserted or updated ${formattedTeams.length} teams.`);
  } catch (err) {
    console.error("❌ Failed to populate teams:", err.message);
  }
}

populateTeams();