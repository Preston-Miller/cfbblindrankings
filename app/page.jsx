'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import './globals.css';
import { renderRankingsImage } from './shareImage';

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
  const [comparisonTeams, setComparisonTeams] = useState([]);
  const [compareMode, setCompareMode] = useState(false);
  const [showComparisonModal, setShowComparisonModal] = useState(false);
  const [showBracket, setShowBracket] = useState(false);
  const [showSharePrompt, setShowSharePrompt] = useState(false);
  const revealTimerRef = useRef(null);
  // Tap-to-place for touch screens: holds a drag payload ("available:<id>" or "slot:<idx>")
  const [placing, setPlacing] = useState(null);
  // Narrow screens show the board as the main view and the team list as a sheet
  const [isCompact, setIsCompact] = useState(false);
  const [showTeamSheet, setShowTeamSheet] = useState(false);
  const [sheetTargetSlot, setSheetTargetSlot] = useState(null);
  // Long-press drag between slots on touch screens (native drag and drop is unreliable there)
  const [touchDrag, setTouchDrag] = useState(null);
  const pressRef = useRef(null);
  const touchDragRef = useRef(null);
  const suppressClickRef = useRef(false);

  const rankedCount = rankedTeams.filter(Boolean).length;

  // Load data on mount
  useEffect(() => {
    loadResumes();
  }, []);

  useEffect(() => {
    const query = window.matchMedia("(max-width: 960px)");
    const update = () => setIsCompact(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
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

  function handleCompareTeam(team) {
    if (!team || !compareMode) return;
    
    setComparisonTeams(prev => {
      // If team is already in comparison, remove it
      if (prev.some(t => t.teamId === team.teamId)) {
        return prev.filter(t => t.teamId !== team.teamId);
      }
      // If we have 4 teams, replace the first one
      if (prev.length >= 4) {
        return [prev[1], prev[2], prev[3], team];
      }
      // Otherwise add the team
      const newTeams = [...prev, team];
      // If we now have 4 teams, exit compare mode and open modal
      if (newTeams.length === 4) {
        setTimeout(() => {
          setCompareMode(false);
          setShowComparisonModal(true);
        }, 100);
      }
      return newTeams;
    });
  }

  function handleTeamClick(team) {
    if (compareMode) {
      handleCompareTeam(team);
    } else {
      setSelectedTeam(team);
    }
  }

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

  function startPlacing(payload) {
    setPlacing(prev => (prev === payload ? null : payload));
    if (payload.startsWith("available:")) {
      document.querySelector(".grid")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  function handleSlotTouchStart(idx, e) {
    if (!isCompact || !rankedTeams[idx] || placing) return;
    const touch = e.touches[0];
    const press = { idx, x: touch.clientX, y: touch.clientY };
    press.timer = setTimeout(() => {
      pressRef.current = null;
      navigator.vibrate?.(15);
      touchDragRef.current = { from: idx, x: press.x, y: press.y, over: idx };
      setTouchDrag(touchDragRef.current);
    }, 300);
    pressRef.current = press;
  }

  function handleSlotTouchMove(e) {
    const press = pressRef.current;
    if (!press) return;
    const touch = e.touches[0];
    if (Math.hypot(touch.clientX - press.x, touch.clientY - press.y) > 10) {
      clearTimeout(press.timer);
      pressRef.current = null;
    } else {
      press.x = touch.clientX;
      press.y = touch.clientY;
    }
  }

  function handleSlotTouchEnd() {
    if (pressRef.current) {
      clearTimeout(pressRef.current.timer);
      pressRef.current = null;
    }
  }

  const isTouchDragging = touchDrag !== null;
  useEffect(() => {
    if (!isTouchDragging) return;

    function slotIndexAt(x, y) {
      const el = document.elementFromPoint(x, y)?.closest("[data-slot-index]");
      return el ? Number(el.dataset.slotIndex) : null;
    }

    function onMove(e) {
      e.preventDefault();
      const touch = e.touches[0];
      const edge = 70;
      if (touch.clientY < edge) window.scrollBy(0, -12);
      else if (touch.clientY > window.innerHeight - edge) window.scrollBy(0, 12);
      touchDragRef.current = {
        ...touchDragRef.current,
        x: touch.clientX,
        y: touch.clientY,
        over: slotIndexAt(touch.clientX, touch.clientY),
      };
      setTouchDrag(touchDragRef.current);
    }

    function onEnd() {
      suppressClickRef.current = true;
      setTimeout(() => { suppressClickRef.current = false; }, 400);
      const drag = touchDragRef.current;
      touchDragRef.current = null;
      setTouchDrag(null);
      if (drag && drag.over !== null && drag.over !== drag.from) {
        handleDrop(`slot:${drag.from}`, drag.over);
      }
    }

    document.addEventListener("touchmove", onMove, { passive: false });
    document.addEventListener("touchend", onEnd);
    document.addEventListener("touchcancel", onEnd);
    return () => {
      document.removeEventListener("touchmove", onMove);
      document.removeEventListener("touchend", onEnd);
      document.removeEventListener("touchcancel", onEnd);
    };
  }, [isTouchDragging]);

  function handleSlotClick(idx) {
    if (suppressClickRef.current) return;
    if (placing) {
      handleDrop(placing, idx);
      setPlacing(null);
    } else if (rankedTeams[idx]) {
      handleTeamClick(rankedTeams[idx]);
    } else if (isCompact) {
      openTeamSheet(idx);
    }
  }

  function openTeamSheet(targetSlot = null) {
    setPlacing(null);
    setSheetTargetSlot(targetSlot);
    setShowTeamSheet(true);
  }

  function placeFromSheet(team) {
    const payload = `available:${team.teamId}`;
    if (sheetTargetSlot !== null) {
      handleDrop(payload, sheetTargetSlot);
    } else {
      startPlacing(payload);
    }
    setShowTeamSheet(false);
    setSheetTargetSlot(null);
  }

  function getPlacingTeam() {
    const { type, value } = parsePayload(placing);
    if (type === "available") return availableTeams.find(t => String(t.teamId) === value);
    if (type === "slot") return rankedTeams[Number(value)];
    return null;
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
        <h1>{isCompact ? "CFB Blind Rankings" : "CFB Blind Resume Rankings"}</h1>
        {isCompact ? (
          <div className="app-bar-actions">
            {revealTeams && (
              <button
                className="icon-btn"
                aria-label="Share your Top 25"
                title="Share your Top 25"
                disabled={rankedCount === 0}
                onClick={() => setShowSharePrompt(true)}
              >
                <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M12 3v12" />
                  <path d="M7 8l5-5 5 5" />
                  <path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7" />
                </svg>
              </button>
            )}
            <button
              className="icon-btn"
              aria-label="Stat Descriptions"
              title="Stat Descriptions"
              onClick={() => setShowCheatSheet(true)}
            >
              ?
            </button>
          </div>
        ) : (
          <p>
            Drag and drop teams purely by resume data. Reveal identities only when you're ready to see
            who earned each slot.
          </p>
        )}
      </header>

      <section className={`controls ${revealTeams ? 'revealed' : ''}`}>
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
            className="primary-btn reveal-btn"
            onClick={() => {
              const nextReveal = !revealTeams;
              setRevealTeams(nextReveal);
              clearTimeout(revealTimerRef.current);
              if (nextReveal && rankedCount > 0) {
                revealTimerRef.current = setTimeout(() => setShowSharePrompt(true), 3000);
              } else {
                setShowSharePrompt(false);
              }
            }}
          >
            {revealTeams ? "Hide Teams" : "Reveal Teams"}
          </button>
          {revealTeams && (
            <button
              className="primary-btn bracket-btn"
              disabled={rankedCount < 12}
              title={rankedCount < 12 ? `Rank at least 12 teams to build a bracket (${rankedCount}/12)` : undefined}
              onClick={() => setShowBracket(true)}
            >
              See Bracket
            </button>
          )}

        </div>
        {!isCompact && (
          <button 
            className="cheat-sheet-toggle"
            onClick={() => setShowCheatSheet(!showCheatSheet)}
          >
            Stat Descriptions
          </button>
        )}
      </section>

      {showCheatSheet && (
        <div className="modal-backdrop" onClick={() => setShowCheatSheet(false)}>
          <div className="modal stat-guide-modal" onClick={(e) => e.stopPropagation()}>
            <header>
              <h2>Stat Descriptions</h2>
              <button className="modal-close" onClick={() => setShowCheatSheet(false)}>&times;</button>
            </header>
            <div style={{ color: '#0f172a', lineHeight: '1.6', fontSize: '0.9rem' }}>
              <p style={{ margin: '0 0 12px' }}>
                <strong>FPI (Football Power Index)</strong><br />
                ESPN's predictive power rating. Measures how strong a team is overall. Lower rank = stronger team.
              </p>
              <p style={{ margin: '0 0 12px' }}>
                <strong>SOR (Strength of Record)</strong><br />
                Rates how impressive a team's record is compared to what an average top-25 team would be expected to do against the same schedule. Lower = a more accomplished resume.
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
                Grades the quality of a team's wins and losses using the opponent's record (win percentage). Wins over teams with better records rank higher; losses to teams with worse records hurt more.
              </p>
            </div>
          </div>
        </div>
      )}

      {compareMode && (
        <div style={{ 
          background: 'rgba(200, 146, 17, 0.1)', 
          border: '1px solid rgba(200, 146, 17, 0.3)', 
          borderRadius: '8px', 
          padding: '12px', 
          marginBottom: '16px',
          textAlign: 'center',
          fontSize: '0.9rem',
          color: '#130c0e',
          fontWeight: '600'
        }}>
          Compare Mode: Click on up to 4 teams to compare them ({comparisonTeams.length}/4 selected)
        </div>
      )}

      <div className="board">
        {!isCompact && (
        <div className="column column-scroll" style={{ minHeight: '600px' }}>
          <h2>
            Available Teams
            <small> ({availableTeams.length} teams)</small>
          </h2>
          <p style={{ fontSize: '0.8rem', color: '#475569', margin: '0 0 8px 0', fontWeight: 'normal' }}>
            <span className="hint-pointer">Drag teams to ranking slots • Click a team's card to see all stats</span>
            <span className="hint-touch">Tap Rank, then tap a slot • Tap a team's card to see all stats</span>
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
                onClick={() => handleTeamClick(team)}
                onPlace={() => startPlacing(`available:${team.teamId}`)}
                isPlacing={placing === `available:${team.teamId}`}
                isInComparison={comparisonTeams.some(t => t.teamId === team.teamId)}
              />
            ))}
          </div>
        </div>
        )}

        <div className="column" style={{ minHeight: isCompact ? 0 : '600px' }}>
          <h2>
            {isCompact ? "Top 25" : "Top 25 Rankings"}
            <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
              <button 
                style={{ fontSize: '0.8rem' }}
                className={`board-action ${compareMode ? 'active' : ''}`}
                onClick={() => {
                  setCompareMode(!compareMode);
                  if (compareMode) {
                    setComparisonTeams([]);
                    setShowComparisonModal(false);
                  }
                }}
              >
                {compareMode
                  ? (isCompact ? 'Cancel' : 'Cancel Compare')
                  : (isCompact ? 'Compare' : 'Compare Teams')}
              </button>
              <button 
                style={{ fontSize: '0.8rem' }}
                className="board-action quiet"
                onClick={() => {
                  setRankedTeams(Array(25).fill(null));
                  setAvailableTeams(latestResults.slice(0, totalTeamLimit));
                  setPlacing(null);
                }}
              >
                Clear
              </button>
            </div>
          </h2>
          <div className={`grid ${placing ? 'placing' : ''}`}>
            {Array.from({ length: 25 }, (_, idx) => (
              <RankingSlot
                key={idx}
                index={idx}
                team={rankedTeams[idx]}
                revealTeams={revealTeams}
                getConferenceLabel={getConferenceLabel}
                onClick={() => handleSlotClick(idx)}
                onDrop={(payload) => handleDrop(payload, idx)}
                onMove={() => startPlacing(`slot:${idx}`)}
                onRemove={() => {
                  handleReturnToAvailable(`slot:${idx}`);
                  setPlacing(null);
                }}
                isPlacing={placing === `slot:${idx}`}
                onTouchStart={(e) => handleSlotTouchStart(idx, e)}
                onTouchMove={handleSlotTouchMove}
                onTouchEnd={handleSlotTouchEnd}
                isTouchSource={touchDrag?.from === idx}
                isTouchOver={touchDrag !== null && touchDrag.over === idx && touchDrag.from !== idx}
                nativeDrag={!isCompact}
                isInComparison={rankedTeams[idx] ? comparisonTeams.some(t => t.teamId === rankedTeams[idx].teamId) : false}
              />
            ))}
          </div>
        </div>
      </div>

      {touchDrag && rankedTeams[touchDrag.from] && (
        <div className="touch-drag-ghost" style={{ left: touchDrag.x, top: touchDrag.y }}>
          {revealTeams && rankedTeams[touchDrag.from].logoUrl && (
            <img src={rankedTeams[touchDrag.from].logoUrl} alt="" className="touch-drag-logo" />
          )}
          <span>
            {revealTeams ? rankedTeams[touchDrag.from].teamName : `Team ${rankedTeams[touchDrag.from].teamId}`}
          </span>
        </div>
      )}

      {placing && getPlacingTeam() && (
        <div className="placing-bar">
          <span>
            Tap a slot to place{" "}
            <strong>{revealTeams ? getPlacingTeam().teamName : `Team ${getPlacingTeam().teamId}`}</strong>
          </span>
          <button onClick={() => setPlacing(null)}>Cancel</button>
        </div>
      )}

      {isCompact && !placing && !showTeamSheet && (
        <button className="teams-fab" onClick={() => openTeamSheet()}>
          Teams ({availableTeams.length})
        </button>
      )}

      {isCompact && showTeamSheet && (
        <TeamSheet
          teams={sortedAvailableTeams}
          sortMode={sortMode}
          onSortChange={setSortMode}
          targetSlot={sheetTargetSlot}
          revealTeams={revealTeams}
          getConferenceLabel={getConferenceLabel}
          compareMode={compareMode}
          comparisonTeams={comparisonTeams}
          onCompare={handleCompareTeam}
          onShowStats={setSelectedTeam}
          onClose={() => {
            setShowTeamSheet(false);
            setSheetTargetSlot(null);
          }}
        />
      )}

      {selectedTeam && (
        <TeamModal
          team={selectedTeam}
          revealTeams={revealTeams}
          getConferenceLabel={getConferenceLabel}
          latestResults={latestResults}
          onClose={() => setSelectedTeam(null)}
          placeLabel={sheetTargetSlot !== null ? `Place at #${sheetTargetSlot + 1}` : "Place"}
          onPlace={showTeamSheet && availableTeams.some(t => t.teamId === selectedTeam.teamId)
            ? () => {
                placeFromSheet(selectedTeam);
                setSelectedTeam(null);
              }
            : null}
          {...(isCompact && rankedTeams.some(t => t?.teamId === selectedTeam.teamId) && (() => {
            const idx = rankedTeams.findIndex(t => t?.teamId === selectedTeam.teamId);
            return {
              onMove: () => {
                startPlacing(`slot:${idx}`);
                setSelectedTeam(null);
              },
              onRemove: () => {
                handleReturnToAvailable(`slot:${idx}`);
                setSelectedTeam(null);
              },
            };
          })())}
        />
      )}

      {showSharePrompt && revealTeams && (
        <SharePrompt
          rankedTeams={rankedTeams}
          onClose={() => setShowSharePrompt(false)}
        />
      )}

      {showBracket && revealTeams && (
        <BracketModal
          rankedTeams={rankedTeams}
          onClose={() => setShowBracket(false)}
        />
      )}

      {comparisonTeams.length >= 2 && showComparisonModal && (
        <ComparisonModal
          teams={comparisonTeams}
          revealTeams={revealTeams}
          getConferenceLabel={getConferenceLabel}
          latestResults={latestResults}
          onClose={() => {
            setShowComparisonModal(false);
            setComparisonTeams([]);
            setCompareMode(false);
          }}
        />
      )}
      {comparisonTeams.length >= 2 && !showComparisonModal && (
        <div style={{
          position: 'fixed',
          bottom: '20px',
          right: '20px',
          background: '#c89211',
          color: '#fff',
          padding: '12px 24px',
          borderRadius: '8px',
          boxShadow: '0 4px 12px rgba(0, 0, 0, 0.3)',
          cursor: 'pointer',
          zIndex: 999,
          fontWeight: '600',
          transition: 'transform 0.2s ease'
        }}
        onClick={() => setShowComparisonModal(true)}
        onMouseEnter={(e) => e.currentTarget.style.transform = 'scale(1.05)'}
        onMouseLeave={(e) => e.currentTarget.style.transform = 'scale(1)'}
        >
          View Comparison ({comparisonTeams.length} teams)
        </div>
      )}
    </div>
  );
}

// Team Card Component
function TeamCard({ team, revealTeams, getConferenceLabel, onClick, onPlace, isPlacing, isInComparison, children }) {
  const displayName = revealTeams ? team.teamName : `Team ${team.teamId}`;
  const displayConference = getConferenceLabel(team.conference, revealTeams, team.teamName);

  return (
    <div
      className={`team-card ${revealTeams ? 'revealed' : ''} ${isInComparison ? 'compare-selected' : ''} ${isPlacing ? 'placing-source' : ''}`}
      onClick={onClick}
      draggable={!!onPlace}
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
      {onPlace && (
        <button
          className="place-btn"
          onClick={(e) => {
            e.stopPropagation();
            onPlace();
          }}
        >
          {isPlacing ? "Cancel" : "Rank"}
        </button>
      )}
      {children}
    </div>
  );
}

// Team Sheet Component (team list popup on narrow screens)
function TeamSheet({ teams, sortMode, onSortChange, targetSlot, revealTeams, getConferenceLabel, compareMode, comparisonTeams, onCompare, onShowStats, onClose }) {
  return (
    <div className="modal-backdrop sheet-backdrop" onClick={onClose}>
      <div className="team-sheet" onClick={(e) => e.stopPropagation()}>
        <header>
          <h2>
            {targetSlot !== null ? `Pick a team for #${targetSlot + 1}` : "Available Teams"}
            <small> ({teams.length})</small>
          </h2>
          <button className="modal-close" onClick={onClose}>&times;</button>
        </header>
        <div className="sheet-toolbar">
          <span className="sort-hint">Order by:</span>
          <select className="sort-select" value={sortMode} onChange={(e) => onSortChange(e.target.value)}>
            <option value="fpi">FPI</option>
            <option value="record">Record</option>
            <option value="sor">SOR</option>
          </select>
        </div>
        <p className="sheet-hint">
          {compareMode ? "Tap teams to add them to the comparison" : "Tap a team to see its stats and place it"}
        </p>
        <div className="list sheet-list">
          {teams.map(team => (
            <TeamCard
              key={team.teamId}
              team={team}
              revealTeams={revealTeams}
              getConferenceLabel={getConferenceLabel}
              onClick={() => compareMode ? onCompare(team) : onShowStats(team)}
              isInComparison={comparisonTeams.some(t => t.teamId === team.teamId)}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

// Ranking Slot Component
function RankingSlot({ index, team, revealTeams, getConferenceLabel, onClick, onDrop, onMove, onRemove, isPlacing, isInComparison, onTouchStart, onTouchMove, onTouchEnd, isTouchSource, isTouchOver, nativeDrag }) {
  const [dragOver, setDragOver] = useState(false);

  if (!team) {
    return (
      <div
        className={`slot ${dragOver || isTouchOver ? 'drag-over' : ''}`}
        data-slot-index={index}
        onClick={onClick}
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
      className={`slot filled ${revealTeams ? 'revealed' : ''} ${dragOver || isTouchOver ? 'drag-over' : ''} ${isInComparison ? 'compare-selected' : ''} ${isPlacing ? 'placing-source' : ''} ${isTouchSource ? 'touch-source' : ''}`}
      data-slot-index={index}
      onClick={onClick}
      onTouchStart={onTouchStart}
      onTouchMove={onTouchMove}
      onTouchEnd={onTouchEnd}
      onContextMenu={(e) => !nativeDrag && e.preventDefault()}
      draggable={nativeDrag}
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
      <div className="slot-actions">
        <button
          className="place-btn"
          onClick={(e) => {
            e.stopPropagation();
            onMove();
          }}
        >
          {isPlacing ? "Cancel" : "Move"}
        </button>
        <button
          className="place-btn secondary"
          onClick={(e) => {
            e.stopPropagation();
            onRemove();
          }}
        >
          Remove
        </button>
      </div>
    </div>
  );
}

// Team Modal Component (simplified for now)
function TeamModal({ team, revealTeams, getConferenceLabel, latestResults, onClose, onPlace, placeLabel, onMove, onRemove }) {
  const displayName = revealTeams ? team.teamName : `Team ${team.teamId}`;
  const displayConference = getConferenceLabel(team.conference, revealTeams, team.teamName);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <header>
          <h2>{displayName}</h2>
          <div className="modal-header-actions">
            {onPlace && (
              <button className="sheet-place-btn" onClick={onPlace}>{placeLabel}</button>
            )}
            {onMove && (
              <button className="sheet-place-btn" onClick={onMove}>Move</button>
            )}
            {onRemove && (
              <button className="sheet-place-btn secondary" onClick={onRemove}>Remove</button>
            )}
            <button className="modal-close" onClick={onClose}>&times;</button>
          </div>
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
  const score = `${item.teamPoints ?? "?"}-${item.opponentPoints ?? "?"}`;
  const week = item.week ?? "?";
  const opponentId = item.opponentId;
  const opponentTeam = opponentId ? latestResults.find(t => t.teamId === opponentId) : null;
  const oppRecord = opponentTeam ? `${opponentTeam.wins}-${opponentTeam.losses}` : "N/A";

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
          <span>Opp Record: {oppRecord}</span>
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

// Comparison Modal Component
function ComparisonModal({ teams, revealTeams, getConferenceLabel, latestResults, onClose }) {
  if (teams.length < 2) return null;

  function renderTeamComparison(team) {
    const displayName = revealTeams ? team.teamName : `Team ${team.teamId}`;
    const displayConference = getConferenceLabel(team.conference, revealTeams, team.teamName);

    return (
      <div className="comparison-team" key={team.teamId}>
        <h3 className="comparison-team-title">
          {team.logoUrl && revealTeams && (
            <img 
              src={team.logoUrl} 
              alt={team.teamName} 
              className="comparison-team-logo"
              onError={(e) => e.target.style.display = 'none'}
            />
          )}
          {displayName}
        </h3>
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
    );
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal comparison-modal" onClick={(e) => e.stopPropagation()}>
        <header>
          <h2>Team Comparison ({teams.length} teams)</h2>
          <button className="modal-close" onClick={onClose}>&times;</button>
        </header>
        <div className="comparison-container-grid">
          {teams.map(team => renderTeamComparison(team))}
        </div>
      </div>
    </div>
  );
}

// Builds a 12-team CFP field from the user's rankings: the five highest-ranked
// conference "champions" (best-ranked team per conference) get auto bids, the
// next seven best teams are at-large, and seeding follows ranking order.
function buildBracket(rankedTeams) {
  const ranked = rankedTeams.filter(Boolean);
  const seenConferences = new Set();
  const champions = [];

  ranked.forEach(team => {
    const conference = team.conference;
    if (!conference || conference === "FBS Independents" || seenConferences.has(conference)) return;
    seenConferences.add(conference);
    champions.push(team);
  });

  const autoBidIds = new Set(champions.slice(0, 5).map(t => t.teamId));
  const atLarge = ranked
    .filter(t => !autoBidIds.has(t.teamId))
    .slice(0, 12 - autoBidIds.size);
  const atLargeIds = new Set(atLarge.map(t => t.teamId));

  const field = ranked.filter(t => autoBidIds.has(t.teamId) || atLargeIds.has(t.teamId));
  const fieldIds = new Set(field.map(t => t.teamId));

  const seeds = field.map((team, idx) => ({
    team,
    seed: idx + 1,
    rank: rankedTeams.indexOf(team) + 1,
    autoBid: autoBidIds.has(team.teamId),
  }));

  const bumped = ranked
    .slice(0, 12)
    .filter(t => !fieldIds.has(t.teamId))
    .map(team => ({ team, rank: rankedTeams.indexOf(team) + 1 }));

  return { seeds, bumped };
}

// Bracket Modal Component
function BracketModal({ rankedTeams, onClose }) {
  const { seeds, bumped } = buildBracket(rankedTeams);
  const bySeed = seed => seeds[seed - 1];

  // Ordered top to bottom so each pair of quarterfinals feeds one semifinal
  const firstRound = [[8, 9], [5, 12], [7, 10], [6, 11]];
  const quarterfinals = [1, 4, 2, 3];

  function renderEntry(entry) {
    if (!entry) return <div className="bracket-team placeholder">TBD</div>;
    const { team, seed, rank, autoBid } = entry;
    return (
      <div className="bracket-team">
        <span className="bracket-seed">{seed}</span>
        {team.logoUrl && (
          <img
            src={team.logoUrl}
            alt={team.teamName}
            className="bracket-logo"
            onError={(e) => e.target.style.display = 'none'}
          />
        )}
        <span className="bracket-name">{team.teamName}</span>
        {autoBid && <span className="bracket-aq" title="Automatic bid (projected conference champion)">AQ</span>}
        <span className="bracket-rank">#{rank}</span>
      </div>
    );
  }

  function renderPlaceholder(label) {
    return <div className="bracket-team placeholder">{label}</div>;
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal bracket-modal" onClick={(e) => e.stopPropagation()}>
        <header>
          <h2>Projected 12-Team Playoff</h2>
          <button className="modal-close" onClick={onClose}>&times;</button>
        </header>
        <p className="bracket-note">
          Highest-ranked team in each conference is treated as its champion. The top five champions
          earn automatic bids (AQ); seeds follow your rankings. Seeds 1–4 get first-round byes.
        </p>

        <div className="bracket">
          <div className="bracket-round">
            <h4>First Round</h4>
            {firstRound.map(([high, low]) => (
              <div className="bracket-game" key={high}>
                {renderEntry(bySeed(high))}
                {renderEntry(bySeed(low))}
              </div>
            ))}
          </div>

          <div className="bracket-round">
            <h4>Quarterfinals</h4>
            {quarterfinals.map((seed, idx) => {
              const [high, low] = firstRound[idx];
              return (
                <div className="bracket-game" key={seed}>
                  {renderEntry(bySeed(seed))}
                  {renderPlaceholder(`Winner ${high}/${low}`)}
                </div>
              );
            })}
          </div>

          <div className="bracket-round">
            <h4>Semifinals</h4>
            <div className="bracket-game">
              {renderPlaceholder("Winner QF 1/8/9")}
              {renderPlaceholder("Winner QF 4/5/12")}
            </div>
            <div className="bracket-game">
              {renderPlaceholder("Winner QF 2/7/10")}
              {renderPlaceholder("Winner QF 3/6/11")}
            </div>
          </div>

          <div className="bracket-round">
            <h4>Championship</h4>
            <div className="bracket-game">
              {renderPlaceholder("Semifinal winner")}
              {renderPlaceholder("Semifinal winner")}
            </div>
          </div>
        </div>

        {bumped.length > 0 && (
          <p className="bracket-note">
            Bumped by auto bids:{" "}
            {bumped.map(({ team, rank }) => `${team.teamName} (#${rank})`).join(", ")}
          </p>
        )}
      </div>
    </div>
  );
}

// Share Prompt Component (shown a few seconds after revealing teams)
function SharePrompt({ rankedTeams, onClose }) {
  const [image, setImage] = useState(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let previewUrl = null;
    let cancelled = false;
    renderRankingsImage(rankedTeams)
      .then(blob => {
        if (cancelled) return;
        previewUrl = URL.createObjectURL(blob);
        setImage({ blob, previewUrl });
      })
      .catch(err => {
        console.error("Failed to render share image:", err);
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [rankedTeams]);

  async function handleShare() {
    const file = new File([image.blob], "my-cfb-top-25.png", { type: "image/png" });
    try {
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: "My CFB Top 25",
          text: `My CFB Top 25. Make yours at ${window.location.origin}`,
        });
      } else {
        const link = document.createElement("a");
        link.href = image.previewUrl;
        link.download = file.name;
        link.click();
      }
      onClose();
    } catch (err) {
      if (err.name !== "AbortError") console.error("Failed to share rankings:", err);
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal share-modal" onClick={(e) => e.stopPropagation()}>
        <header>
          <h2>Share your Top 25</h2>
          <button className="modal-close" onClick={onClose}>&times;</button>
        </header>
        <div className="share-preview">
          {image && <img src={image.previewUrl} alt="Your Top 25 rankings" />}
          {!image && !failed && <span>Creating your image…</span>}
          {failed && <span>Couldn't create the image. Try again in a moment.</span>}
        </div>
        <div className="share-actions">
          <button className="primary-btn" disabled={!image} onClick={handleShare}>Share</button>
          <button className="sheet-place-btn secondary" onClick={onClose}>Not now</button>
        </div>
      </div>
    </div>
  );
}
