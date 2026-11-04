import "dotenv/config";
import fetch from "node-fetch";
import { createClient } from "@supabase/supabase-js";

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_KEY;
const CFBD_API_KEY = process.env.CFBD_API_KEY;
const SEASON = Number(process.env.CFB_SEASON) || 2025;

const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

function normalizeName(name) {
  return name
    .replace(/\s+/g, " ")
    .replace("St.", "State")
    .replace("&", "and")
    .trim()
    .toLowerCase();
}

async function fetchJSON(url) {
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${CFBD_API_KEY}` },
  });
  if (!res.ok) throw new Error(`CFBD API error (${url}): ${res.status}`);
  return res.json();
}

async function populateTeamStats() {
  try {
    console.log("📡 Fetching CFBD records...");
    const records = await fetchJSON(`https://api.collegefootballdata.com/records?year=${SEASON}`);

    console.log("📡 Fetching SP+ ratings...");
    const spData = await fetchJSON(`https://api.collegefootballdata.com/ratings/sp?year=${SEASON}`);

    console.log("📡 Fetching FPI ratings...");
    const fpiData = await fetchJSON(`https://api.collegefootballdata.com/ratings/fpi?year=${SEASON}`);

    console.log("📡 Fetching SRS ratings...");
    const srsData = await fetchJSON(`https://api.collegefootballdata.com/ratings/srs?year=${SEASON}`);

    // Fetch existing teams
    const { data: teams, error: teamError } = await supabase
      .from("teams")
      .select("id, team_name");
    if (teamError) throw new Error(`Supabase team fetch error: ${teamError.message}`);

    const teamMap = {};
    teams.forEach(t => (teamMap[normalizeName(t.team_name)] = t.id));

    // Merge all metrics for each team
    const formattedStats = records
      .filter(r => teamMap[normalizeName(r.team)])
      .map(r => {
        const normalized = normalizeName(r.team);

        const sp = spData.find(d => normalizeName(d.team) === normalized) || {};
        const fpi = fpiData.find(d => normalizeName(d.team) === normalized) || {};
        const srs = srsData.find(d => normalizeName(d.team) === normalized) || {};

        return {
          team_id: teamMap[normalized],
          wins: r.total.wins,
          losses: r.total.losses,
          sp_plus: sp.ranking ?? null,
          fpi: fpi.resumeRanks?.fpi ?? null,
          strength_of_schedule: fpi.resumeRanks?.strengthOfSchedule ?? null,
          strength_of_record: fpi.resumeRanks?.strengthOfRecord ?? null,
          srs: srs.rating ?? null,
        };
      });

    console.log(`🧩 Prepared ${formattedStats.length} team stats entries.`);

    // Upsert (refresh) table
    const { error: insertError } = await supabase
      .from("team_stats")
      .upsert(formattedStats, { onConflict: ["team_id"] });

    if (insertError) throw insertError;

    console.log(`✅ Successfully inserted/updated ${formattedStats.length} team stats.`);
  } catch (err) {
    console.error("❌ Failed to populate team stats:", err.message);
  }
}

populateTeamStats();