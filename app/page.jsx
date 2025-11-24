'use client';

import { useState, useEffect, useCallback } from 'react';
import './globals.css';

const TEAM_LIMIT = Infinity;
const STORAGE_KEY = "blindRankingsCFBState/v2";

export default function Home() {
  const [revealTeams, setRevealTeams] = useState(false);
  const [latestResults, setLatestResults] = useState([]);
  const [availableTeams, setAvailableTeams] = useState([]);
  const [rankedTeams, setRankedTeams] = useState(Array(25).fill(null));
  const [sortMode, setSortMode] = useState('fpi');
  const [showCheatSheet, setShowCheatSheet] = useState(false);
  const [selectedTeam, setSelectedTeam] = useState(null);
  const [totalTeamLimit, setTotalTeamLimit] = useState(TEAM_LIMIT);

  // Load data on mount
  useEffect(() => {
    loadResumes();
  }, []);

  // Restore state from localStorage
  useEffect(() => {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved && latestResults.length > 0) {
      try {
        const state = JSON.parse(saved);
        if (state.ranked && Array.isArray(state.ranked) && state.ranked.length === 25) {
          setRevealTeams(state.revealTeams || false);
          setSortMode(state.sortMode || 'fpi');
          
          const idMap = {};
          latestResults.forEach(team => {
            idMap[team.teamId] = team;
          });

          const restoredRanked = state.ranked.map(id => id ? idMap[id] : null);
          const restoredAvailable = state.available
            .map(id => idMap[id])
            .filter(Boolean);

          setRankedTeams(restoredRanked);
          setAvailableTeams(restoredAvailable);
        }
      } catch (err) {
        console.error('Failed to restore state:', err);
      }
    }
  }, [latestResults]);

  // Save state to localStorage
  useEffect(() => {
    if (latestResults.length > 0) {
      const state = {
        revealTeams,
        ranked: rankedTeams.map(team => team?.teamId ?? null),
        available: availableTeams.map(team => team.teamId),
        totalTeamLimit,
        sortMode,
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    }
  }, [revealTeams, rankedTeams, availableTeams, totalTeamLimit, sortMode, latestResults]);

  async function loadResumes() {
    try {
      const response = await fetch('/api/resumes?topN=3');
      if (!response.ok) throw new Error('Failed to fetch resumes');
      const data = await response.json();
      setLatestResults(data.results || []);
      setTotalTeamLimit(Math.min(TEAM_LIMIT, data.results.length));
      
      const saved = localStorage.getItem(STORAGE_KEY);
      if (!saved) {
        setAvailableTeams(data.results.slice(0, Math.min(TEAM_LIMIT, data.results.length)));
        setRankedTeams(Array(25).fill(null));
      }
    } catch (error) {
      console.error(error);
    }
  }

  function getConferenceLabel(conference, isRevealed, teamName = null) {
    if (isRevealed) {
      return conference || "Independent";
    }
    
    if (teamName && teamName.toLowerCase().includes("notre dame")) {
      return "Power 4";
    }
    
    if (!conference) {
      return "Independent";
    }
    
    const power4Conferences = [
      "big ten", "big 10", "big 12", 
      "acc", "atlantic coast", 
      "sec", "southeastern"
    ];
    const conferenceLower = conference.toLowerCase();
    
    if (power4Conferences.some(p4 => conferenceLower.includes(p4))) {
      return "Power 4";
    }
    
    return "Group of 5";
  }

  function getSortComparator(mode) {
    switch (mode) {
      case "record":
        return (a, b) => (b.wins - b.losses) - (a.wins - a.losses) || b.wins - a.wins;
      case "fpi":
        return (a, b) => (a.fpi ?? Infinity) - (b.fpi ?? Infinity);
      case "sor":
        return (a, b) => (a.strengthOfRecord ?? Infinity) - (b.strengthOfRecord ?? Infinity);
      default:
        return (a, b) => (a.fpi ?? Infinity) - (b.fpi ?? Infinity);
    }
  }

  const sortedAvailableTeams = [...availableTeams].sort(getSortComparator(sortMode));

  function parsePayload(payload) {
    if (!payload || !payload.includes(":")) return { type: null, value: null };
    const [type, value] = payload.split(":");
    return { type, value };
  }

  function handleDrop(payload, slotIndex) {
    const { type, value } = parsePayload(payload);
    if (!type) return;

    let incomingTeam = null;
    let sourceSlot = null;
    let newAvailable = [...availableTeams];
    let newRanked = [...rankedTeams];

    if (type === "available") {
      const teamIdx = newAvailable.findIndex(t => String(t.teamId) === String(value));
      if (teamIdx === -1) return;
      [incomingTeam] = newAvailable.splice(teamIdx, 1);
    } else if (type === "slot") {
      sourceSlot = Number(value);
      if (Number.isNaN(sourceSlot) || !newRanked[sourceSlot]) return;
      if (sourceSlot === slotIndex) return;
      incomingTeam = newRanked[sourceSlot];
      newRanked[sourceSlot] = null;
    } else {
      return;
    }

    const displaced = newRanked[slotIndex];
    newRanked[slotIndex] = incomingTeam;

    if (displaced) {
      if (sourceSlot !== null) {
        newRanked[sourceSlot] = displaced;
      } else {
        newAvailable.push(displaced);
      }
    }

    setAvailableTeams(newAvailable);
    setRankedTeams(newRanked);
  }

  function handleReturnToAvailable(payload) {
    const { type, value } = parsePayload(payload);
    if (type !== "slot") return;

    const sourceSlot = Number(value);
    if (Number.isNaN(sourceSlot) || !rankedTeams[sourceSlot]) return;

    const team = rankedTeams[sourceSlot];
    const newRanked = [...rankedTeams];
    newRanked[sourceSlot] = null;
    setRankedTeams(newRanked);
    setAvailableTeams([team, ...availableTeams]);
  }

  return (
    <div className="app-shell">
      <header className="hero">
        <h1>CFB Blind Resume Rankings</h1>
        <p>
          Drag and drop teams purely by resume data. Reveal identities only when you're ready to see
          who earned each slot.
        </p>
      </header>

      <section className="controls">
        <div className="controls-left">
          <div className="sort-container">
            <span className="sort-hint">Order teams by:</span>
            <select 
              className="sort-select"
              value={sortMode}
              onChange={(e) => setSortMode(e.target.value)}
            >
              <option value="fpi">FPI</option>
              <option value="record">Record</option>
              <option value="sor">SOR</option>
            </select>
          </div>
          <button 
            className="primary-btn"
            onClick={() => setRevealTeams(!revealTeams)}
          >
            {revealTeams ? "Hide Teams" : "Reveal Teams"}
          </button>
        </div>
        <button 
          className="cheat-sheet-toggle"
          onClick={() => setShowCheatSheet(!showCheatSheet)}
        >
          Stat Descriptions
        </button>
      </section>

      {showCheatSheet && (
        <div className={`cheat-sheet-panel ${showCheatSheet ? 'visible' : ''}`}>
          <div style={{ color: '#0f172a', lineHeight: '1.6', fontSize: '0.9rem' }}>
            <p style={{ margin: '0 0 12px' }}>
              <strong>FPI (Football Power Index)</strong><br />
              ESPN's predictive power rating. Measures how strong a team is overall. Lower rank = stronger team.
            </p>
            <p style={{ margin: '0 0 12px' }}>
              <strong>SOR (Strength of Record)</strong><br />
              Rates how impressive a team's record is compared to what an average top-25 team would be expected to do against the same schedule. Lower = a more accomplished résumé.
            </p>
            <p style={{ margin: '0 0 12px' }}>
              <strong>SOS (Strength of Schedule)</strong><br />
              Measures how difficult the team's schedule has been or will be. Lower = a tougher schedule.
            </p>
            <p style={{ margin: '0 0 12px' }}>
              <strong>SP+</strong><br />
              Bill Connelly's tempo- and opponent-adjusted efficiency rating. Evaluates offense, defense, and special teams. Lower rank = more efficient team performance.
            </p>
            <p style={{ margin: '0' }}>
              <strong>Best Wins / Worst Losses</strong><br />
              Grades the quality of a team's wins and losses using opponent FPI. Higher-rated opponents make wins more valuable; losing to weak teams hurts more.
            </p>
          </div>
        </div>
      )}

      <div className="board">
        <div className="column column-scroll" style={{ minHeight: '600px' }}>
          <h2>
            Available Teams
            <small> ({availableTeams.length} teams)</small>
          </h2>
          <p style={{ fontSize: '0.8rem', color: '#475569', margin: '0 0 8px 0', fontWeight: 'normal' }}>
            Drag teams to ranking slots • Click a team's card to see all stats
          </p>
          <div 
            className="list"
            onDragOver={(e) => {
              e.preventDefault();
              e.currentTarget.classList.add('drag-over');
            }}
            onDragLeave={(e) => {
              e.currentTarget.classList.remove('drag-over');
            }}
            onDrop={(e) => {
              e.preventDefault();
              e.currentTarget.classList.remove('drag-over');
              const payload = e.dataTransfer?.getData("text/plain");
              if (payload) {
                handleReturnToAvailable(payload);
              }
            }}
          >
            {sortedAvailableTeams.map(team => (
              <TeamCard
                key={team.teamId}
                team={team}
                revealTeams={revealTeams}
                getConferenceLabel={getConferenceLabel}
                onClick={() => setSelectedTeam(team)}
              />
            ))}
          </div>
        </div>

        <div className="column" style={{ minHeight: '600px' }}>
          <h2>
            Top 25 Rankings
            <button 
              style={{ fontSize: '0.8rem' }}
              onClick={() => {
                setRankedTeams(Array(25).fill(null));
                setAvailableTeams(latestResults.slice(0, totalTeamLimit));
              }}
            >
              Clear
            </button>
          </h2>
          <div className="grid">
            {Array.from({ length: 25 }, (_, idx) => (
              <RankingSlot
                key={idx}
                index={idx}
                team={rankedTeams[idx]}
                revealTeams={revealTeams}
                getConferenceLabel={getConferenceLabel}
                onClick={() => rankedTeams[idx] && setSelectedTeam(rankedTeams[idx])}
                onDrop={(payload) => handleDrop(payload, idx)}
              />
            ))}
          </div>
        </div>
      </div>

      {selectedTeam && (
        <TeamModal
          team={selectedTeam}
          revealTeams={revealTeams}
          getConferenceLabel={getConferenceLabel}
          latestResults={latestResults}
          onClose={() => setSelectedTeam(null)}
        />
      )}
    </div>
  );
}

// Team Card Component
function TeamCard({ team, revealTeams, getConferenceLabel, onClick }) {
  const displayName = revealTeams ? team.teamName : `Team ${team.teamId}`;
  const displayConference = getConferenceLabel(team.conference, revealTeams, team.teamName);

  return (
    <div 
      className={`team-card ${revealTeams ? 'revealed' : ''}`}
      onClick={onClick}
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData("text/plain", `available:${team.teamId}`);
        e.dataTransfer.effectAllowed = "move";
      }}
    >
      {team.logoUrl && revealTeams && (
        <img 
          src={team.logoUrl} 
          alt={team.teamName} 
          className="team-logo"
          onError={(e) => e.target.style.display = 'none'}
        />
      )}
      <header>
        <h3>{displayName}</h3>
        <span className="record">{team.wins}-{team.losses}</span>
      </header>
      <div className="resume-snippet">{displayConference}</div>
      <div className="metric-badges">
        <span className="badge">FPI: {typeof team.fpi === "number" ? team.fpi : "N/A"}</span>
        <span className="badge">SOR: {typeof team.strengthOfRecord === "number" ? team.strengthOfRecord : "N/A"}</span>
      </div>
    </div>
  );
}

// Ranking Slot Component
function RankingSlot({ index, team, revealTeams, getConferenceLabel, onClick, onDrop }) {
  const [dragOver, setDragOver] = useState(false);

  if (!team) {
    return (
      <div 
        className={`slot ${dragOver ? 'drag-over' : ''}`}
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          const payload = e.dataTransfer?.getData("text/plain");
          if (payload) {
            onDrop(payload);
          }
        }}
      >
        <div className="slot-header">
          <span>#{index + 1}</span>
          <span>Empty</span>
        </div>
      </div>
    );
  }

  const displayName = revealTeams ? team.teamName : `Team ${team.teamId}`;
  const displayConference = getConferenceLabel(team.conference, revealTeams, team.teamName);
  const logoHtml = team.logoUrl && revealTeams;

  return (
    <div 
      className={`slot filled ${revealTeams ? 'revealed' : ''} ${dragOver ? 'drag-over' : ''}`}
      onClick={onClick}
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData("text/plain", `slot:${index}`);
        e.dataTransfer.effectAllowed = "move";
      }}
      onDragOver={(e) => {
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragOver(false);
        const payload = e.dataTransfer?.getData("text/plain");
        if (payload) {
          onDrop(payload);
        }
      }}
    >
      <div className="slot-header">
        <span>#{index + 1}</span>
        <span>{team.wins}-{team.losses}</span>
      </div>
      {logoHtml && (
        <img 
          src={team.logoUrl} 
          alt={team.teamName} 
          className="team-logo"
          onError={(e) => e.target.style.display = 'none'}
        />
      )}
      <div className="slot-content">
        <strong>{displayName}</strong>
        <div>{displayConference}</div>
        <div className="metric-badges">
          <span className="badge">FPI: {typeof team.fpi === "number" ? team.fpi : "N/A"}</span>
          <span className="badge">SOR: {typeof team.strengthOfRecord === "number" ? team.strengthOfRecord : "N/A"}</span>
        </div>
      </div>
    </div>
  );
}

// Team Modal Component (simplified for now)
function TeamModal({ team, revealTeams, getConferenceLabel, latestResults, onClose }) {
  const displayName = revealTeams ? team.teamName : `Team ${team.teamId}`;
  const displayConference = getConferenceLabel(team.conference, revealTeams, team.teamName);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <header>
          <h2>{displayName}</h2>
          <button className="modal-close" onClick={onClose}>&times;</button>
        </header>
        <div className="modal-grid">
          <div className="modal-card">
            <strong>Conference</strong>
            <div>{displayConference}</div>
          </div>
          <div className="modal-card">
            <strong>Record</strong>
            <div>{team.wins}-{team.losses}</div>
          </div>
          <div className="modal-card">
            <strong>FPI</strong>
            <div>{team.fpi ?? "N/A"}</div>
          </div>
          <div className="modal-card">
            <strong>Strength of Record</strong>
            <div>{team.strengthOfRecord ?? "N/A"}</div>
          </div>
          <div className="modal-card">
            <strong>Strength of Schedule</strong>
            <div>{team.strengthOfSchedule ?? "N/A"}</div>
          </div>
          <div className="modal-card">
            <strong>SP+</strong>
            <div>{team.spPlus ?? "N/A"}</div>
          </div>
        </div>
        <div className="wins-losses">
          <section>
            <h4>Best Wins</h4>
            <ul className="result-list">
              {team.bestWins?.map((win, idx) => (
                <WinLossItem key={idx} item={win} isWin={true} revealTeams={revealTeams} latestResults={latestResults} getConferenceLabel={getConferenceLabel} />
              )) || <li>N/A</li>}
            </ul>
          </section>
          <section>
            <h4>Worst Losses</h4>
            <ul className="result-list">
              {team.worstLosses?.map((loss, idx) => (
                <WinLossItem key={idx} item={loss} isWin={false} revealTeams={revealTeams} latestResults={latestResults} getConferenceLabel={getConferenceLabel} />
              )) || <li>N/A</li>}
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
}

// Win/Loss Item Component
function WinLossItem({ item, isWin, revealTeams, latestResults, getConferenceLabel }) {
  const [expanded, setExpanded] = useState(false);
  const opponent = revealTeams ? item.opponentName || "Unknown" : "Opponent Hidden";
  const location = item.location === "home" ? "Home" : item.location === "away" ? "Away" : "Neutral";
  const oppFpi = typeof item.opponentFpi === "number" ? item.opponentFpi : "N/A";
  const score = `${item.teamPoints ?? "?"}-${item.opponentPoints ?? "?"}`;
  const week = item.week ?? "?";
  const opponentId = item.opponentId;
  const opponentTeam = opponentId ? latestResults.find(t => t.teamId === opponentId) : null;

  return (
    <li className="result-line">
      <span className={`result-badge ${isWin ? 'win' : 'loss'}`}>
        {isWin ? "W" : "L"}
      </span>
      <div className="result-body">
        <div className="result-main">
          {opponent} • {location}
          {opponentId && (
            <button 
              className={`expand-btn ${expanded ? 'expanded' : ''}`}
              onClick={(e) => {
                e.stopPropagation();
                setExpanded(!expanded);
              }}
            />
          )}
        </div>
        <div className="result-meta">
          <span>Opp FPI: {oppFpi}</span>
          <span>Score: {score}</span>
          <span>Week {week}</span>
        </div>
        {expanded && opponentTeam && (
          <div className="opponent-stats-expanded">
            <div style={{ fontWeight: 600, color: '#130c0e', marginBottom: '6px', fontSize: '0.8rem' }}>
              {revealTeams ? opponentTeam.teamName : `Team ${opponentTeam.teamId}`} Stats
            </div>
            <div className="opponent-stats-grid">
              <div className="opponent-stat-item">
                <strong>Conference</strong>
                <div>{getConferenceLabel(opponentTeam.conference, revealTeams, opponentTeam.teamName)}</div>
              </div>
              <div className="opponent-stat-item">
                <strong>Record</strong>
                <div>{opponentTeam.wins}-{opponentTeam.losses}</div>
              </div>
              <div className="opponent-stat-item">
                <strong>FPI</strong>
                <div>{opponentTeam.fpi ?? "N/A"}</div>
              </div>
              <div className="opponent-stat-item">
                <strong>SOR</strong>
                <div>{opponentTeam.strengthOfRecord ?? "N/A"}</div>
              </div>
              <div className="opponent-stat-item">
                <strong>SOS</strong>
                <div>{opponentTeam.strengthOfSchedule ?? "N/A"}</div>
              </div>
              <div className="opponent-stat-item">
                <strong>SP+</strong>
                <div>{opponentTeam.spPlus ?? "N/A"}</div>
              </div>
            </div>
          </div>
        )}
      </div>
    </li>
  );
}

