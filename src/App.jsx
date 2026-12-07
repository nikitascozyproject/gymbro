import { Fragment, useEffect, useMemo, useState } from "react";
import { Check, ChevronRight, Clock3, Dumbbell, Flame, History, Play, RotateCcw, Settings2, Sparkles, Target, Trophy, X, SlidersHorizontal, Shuffle } from "lucide-react";
import { defaultProfile, exerciseLibrary } from "./data/workouts";
import { generateWorkout } from "./engine/generateWorkout";
import { getSessionGuide } from "./data/sessionGuides";

const STORAGE_KEY = "gymbro-state-v1";
const ONBOARDED_KEY = "gymbro-onboarded";
const MUSCLES = ["glutes", "quads", "hamstrings", "back", "shoulders", "chest", "biceps", "triceps", "core"];
const EXERCISE_COUNTS = [2, 3, 4, 5, 6, 7];
const MUSCLE_PAIRINGS = {
  shoulders: ["back", "triceps", "chest"],
  chest: ["triceps", "shoulders"],
  back: ["biceps", "shoulders"],
  biceps: ["back", "shoulders"],
  triceps: ["chest", "shoulders"],
  glutes: ["hamstrings", "quads", "core"],
  quads: ["glutes", "hamstrings", "core"],
  hamstrings: ["glutes", "core"],
  core: ["glutes", "quads", "back"],
};
const MUSCLE_LABELS = Object.fromEntries(MUSCLES.map(m => [m, m[0].toUpperCase() + m.slice(1)]));

function getDateKey(date = new Date()) {
  const local = new Date(date);
  return `${local.getFullYear()}-${String(local.getMonth() + 1).padStart(2, "0")}-${String(local.getDate()).padStart(2, "0")}`;
}

// Migrate older saved profiles by filling in new defaults without overwriting
// the user's existing choices. Validate collections before the UI uses them.
function normalizeProfile(profile) {
  const saved = profile && typeof profile === "object" && !Array.isArray(profile) ? profile : {};
  return {
    ...defaultProfile,
    ...saved,
    equipment: Array.isArray(saved.equipment) ? saved.equipment : [...defaultProfile.equipment],
    unavailableEquipment: Array.isArray(saved.unavailableEquipment) ? saved.unavailableEquipment : [],
    unavailableExerciseIds: Array.isArray(saved.unavailableExerciseIds) ? saved.unavailableExerciseIds : [],
    exerciseLoads: saved.exerciseLoads && typeof saved.exerciseLoads === "object" && !Array.isArray(saved.exerciseLoads)
      ? saved.exerciseLoads
      : {},
  };
}

function loadState() {
  const empty = {
    profile: defaultProfile,
    history: [],
    todayPlan: null,
    todayCustomization: null,
    activeDate: getDateKey(),
    completed: [],
    dayClosed: false,
  };

  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY)) || empty;
    const today = getDateKey();
    const hasDateState = Boolean(saved.activeDate);
    const activeDate = saved.activeDate || today;
    const history = Array.isArray(saved.history) ? saved.history : [];
    const completed = Array.isArray(saved.completed) ? saved.completed : [];
    const dayClosed = Boolean(saved.dayClosed);

    // Older Gymbro versions did not store the workout date. Treat that saved
    // plan as stale once the new day-aware version loads.
    if (!hasDateState && saved.todayPlan) {
      return {
        ...empty,
        profile: normalizeProfile(saved.profile),
        history,
        activeDate: today,
        dayClosed: false,
      };
    }

    // If the user comes back on a new calendar day, preserve whatever they
    // actually completed yesterday before generating a fresh day.
    if (activeDate !== today) {
      const completedIds = saved.todayPlan ? completed.filter(id =>
        saved.todayPlan.exercises?.some(exercise => exercise.id === id)
      ) : [];
      if (completedIds.length) {
        history.push({
          date: activeDate,
          type: saved.todayPlan.type,
          title: saved.todayPlan.title,
          exerciseIds: completedIds,
          plannedExerciseIds: saved.todayPlan.exercises.map(exercise => exercise.id),
          completedCount: completedIds.length,
          plannedCount: saved.todayPlan.exercises.length,
          status: completedIds.length === saved.todayPlan.exercises.length ? "completed" : "partial",
        });
      }
      return {
        ...empty,
        profile: normalizeProfile(saved.profile),
        history,
        activeDate: today,
      };
    }

    return {
      ...empty,
      ...saved,
      history,
      completed,
      activeDate,
    };
  } catch {
    return empty;
  }
}

function SessionGuide({ focus, goal, variationKey }) {
  const { warmup } = getSessionGuide(focus, goal, variationKey);

  return <section className="session-guide warmup-guide">
      <div className="session-guide-head">
        <div>
          <span className="section-label">SUGGESTED WARM-UP · OPTIONAL</span>
          <h2>{warmup.title}</h2>
          <p>{warmup.description}</p>
        </div>
        <div className="guide-badge"><Clock3 size={15}/><span>5–10 min</span></div>
      </div>

      <div className="cardio-options">
        {warmup.cardioOptions.map(option => <div
          key={option.name}
          className="cardio-option cardio-option-static"
        >
          <div><strong>{option.name}</strong><span>{option.detail}</span></div>
          <span className="cardio-choice-label">Your choice</span>
        </div>)}
      </div>

      <p className="guide-note"><Sparkles size={13}/>{warmup.cardioNote}</p>

      <div className="guide-movements">
        {warmup.movements.filter(movement => movement.name !== "Easy cardio").map((movement,index) => <div className="guide-movement" key={movement.name}>
          <span>{String(index + 1).padStart(2,"0")}</span>
          <div><strong>{movement.name}</strong><small>{movement.detail}</small>{movement.instruction&&<p className="guide-instruction">{movement.instruction}</p>}</div>
        </div>)}
      </div>
      <p className="warmup-quick-note">That’s it. Keep it easy, then get into your first working set.</p>
    </section>;
}

function SessionCooldown({ focus, goal }) {
  const { cooldown } = getSessionGuide(focus, goal);

  return <>
    <section className="session-guide cooldown-guide">
      <div className="session-guide-head">
        <div>
          <span className="section-label">SUGGESTED COOLDOWN · OPTIONAL</span>
          <h2>{cooldown.title}</h2>
          <p>{cooldown.description}</p>
        </div>
        <div className="guide-badge"><Clock3 size={15}/><span>3–5 min</span></div>
      </div>
      <div className="guide-movements cooldown-movements">
        {cooldown.movements.map((movement,index) => <div className="guide-movement" key={movement.name}>
          <span>{String(index + 1).padStart(2,"0")}</span>
          <div><strong>{movement.name}</strong><small>{movement.detail}</small>{movement.instruction&&<p className="guide-instruction">{movement.instruction}</p>}</div>
        </div>)}
      </div>
      <p className="warmup-quick-note">Hold each stretch gently, breathe normally, and stop if you feel pain.</p>
    </section>
  </>;
}

function ExerciseCard({ exercise, index, completed, onToggle, onPlay, onShuffle, onNoEquipment, weight, onWeightChange, unavailableEquipment = [], unavailableExerciseIds = [] }) {
  return <article className={`exercise-card ${completed ? "is-complete" : ""}`}>
    <div className="exercise-number">{String(index + 1).padStart(2,"0")}</div><div className="exercise-main">
      <div className="exercise-heading"><div><h3>{exercise.name}</h3><p>{exercise.muscles.join(" · ")}</p></div><div className="exercise-actions"><button className="icon-button shuffle-exercise-button" onClick={()=>onShuffle(exercise)} aria-label={`Try another ${exercise.name} exercise`} title="Try another exercise"><Shuffle size={16}/></button><button className="icon-button play-demo-button" onClick={()=>onPlay(exercise)} aria-label={`Watch ${exercise.name} demonstration`} title="Watch demonstration"><Play size={16} fill="currentColor"/></button></div></div>
      <div className="exercise-meta"><span>{exercise.sets} sets</span><span>{exercise.reps}</span><span>{exercise.rest} rest</span></div>
      <div className="exercise-card-footer"><button className={`equipment-feedback-button ${exercise.equipment.some(item => (unavailableEquipment || []).includes(item)) || (unavailableExerciseIds || []).includes(exercise.id) ? "is-noted" : ""}`} onClick={()=>onNoEquipment(exercise)} aria-pressed={Boolean((unavailableExerciseIds || []).includes(exercise.id))}><Dumbbell size={14}/> {(unavailableExerciseIds || []).includes(exercise.id) ? "Equipment noted" : "I don’t have this equipment"}</button><button className={`complete-button ${completed ? "done" : ""}`} onClick={onToggle}>{completed && <Check size={17}/>} {completed ? "Completed" : "Mark complete"}</button></div>
    </div></article>;
}

function ExerciseDemo({ exercise, onClose }) {
  const demo = exercise.demo || {};
  const youtubeUrl = demo.youtubeId
    ? `https://www.youtube.com/watch?v=${demo.youtubeId}`
    : `https://www.youtube.com/results?search_query=${encodeURIComponent(exercise.name + " proper form tutorial demonstration")}`;
  // Andrew Kwong (DeltaBolic) has short-form demonstrations for many common
  // movements. Search his channel for the exact exercise instead of guessing
  // a Shorts ID when we have not verified a specific matching video.
  const andrewShortsUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent("Andrew Kwong DeltaBolic " + exercise.name + " Shorts form")}`;

  return <div className="demo-overlay" onClick={onClose}>
    <section className="demo-card" onClick={e=>e.stopPropagation()}>
      <div className="demo-head">
        <div>
          <span className="section-label">EXERCISE DEMO</span>
          <h2>{exercise.name}</h2>
        </div>
        <button className="icon-button" onClick={onClose} aria-label="Close demonstration"><X size={17}/></button>
      </div>

      {demo.youtubeId ? (
        <div className="demo-video">
          <iframe
            src={`https://www.youtube.com/embed/${demo.youtubeId}?rel=0`}
            title={`${exercise.name} demonstration`}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            allowFullScreen
          />
        </div>
      ) : (
        <div className="demo-fallback">
          <div className="demo-fallback-icon"><Play size={22} fill="currentColor"/></div>
          <strong>Find a form tutorial</strong>
          <p>This movement does not have a hand-picked video yet. Open a pre-filled search for form tutorials, compare demonstrations, and choose one that clearly shows the full movement.</p>
          <a href={youtubeUrl} target="_blank" rel="noreferrer" className="primary-button">Find a demonstration on YouTube <ChevronRight size={16}/></a>
          <p className="demo-verification-note">A specific video hasn’t been verified for this exercise yet, so Gymbro won’t pretend this is a hand-picked demo.</p>
        </div>
      )}

      <div className="demo-details">
        <div>
          <span className="section-label">TODAY'S PRESCRIPTION</span>
          <div className="demo-meta"><span>{exercise.sets} sets</span><span>{exercise.reps}</span><span>{exercise.rest} rest</span></div>
        </div>
        <a className="demo-youtube-link" href={youtubeUrl} target="_blank" rel="noreferrer">Open in YouTube <ChevronRight size={14}/></a>
      </div>
    </section>
  </div>;
}

function WorkoutCustomizer({ focus, count, savedCustomization, onApply, onClose }) {
  const saved = savedCustomization || {};
  const [selected, setSelected] = useState(saved.muscles?.length ? saved.muscles : focus.map(x => x.toLowerCase()));
  const recommendedTime = selected.length >= 3 ? "60+" : selected.length === 2 ? "45" : "30";
  const recommendedExercises = Math.min(7, Math.max(2, selected.length * 2));
  const [timeAvailable, setTimeAvailable] = useState(saved.timeAvailable || recommendedTime);
  const [showMore, setShowMore] = useState(false);
  const [energy, setEnergy] = useState(saved.energy || "normal");
  const [intensity, setIntensity] = useState(saved.intensity || "moderate");
  const [equipmentModes, setEquipmentModes] = useState(saved.equipmentModes || ["equipment"]);
  const [workoutStyle, setWorkoutStyle] = useState(saved.workoutStyle || "standard");

  const toggleMuscle = muscle => setSelected(current => current.includes(muscle) ? current.filter(item => item !== muscle) : [...current, muscle]);
  useEffect(() => {
    if (selected.length >= 3 && timeAvailable !== "60+") setTimeAvailable("60+");
    else if (selected.length === 2 && timeAvailable === "20") setTimeAvailable("45");
    else if (selected.length === 1 && timeAvailable === "60+") setTimeAvailable("30");
  }, [selected.length]);

  const countForTime = time => Math.min(7, Math.max(recommendedExercises, ({ "20": 2, "30": 4, "45": 5, "60+": 7 }[time] || count)));
  const suggestedMuscles = [...new Set(selected.flatMap(m => MUSCLE_PAIRINGS[m] || []))].filter(m => !selected.includes(m)).slice(0, 3);

  return <div className="customizer-overlay" onClick={onClose}><section className="customizer-card simple-customizer" onClick={e=>e.stopPropagation()}>
    <div className="customizer-head"><div><span className="section-label">TODAY'S SESSION</span><h2>What are we doing today?</h2></div><button className="icon-button" onClick={onClose} aria-label="Close"><X size={17}/></button></div>
    <p className="customizer-intro">Tell Gymbro what you want. We'll handle the programming.</p>

    <label>Muscle groups</label>
    <div className="muscle-grid">{MUSCLES.map(muscle => <button key={muscle} className={`muscle-choice ${selected.includes(muscle) ? "selected" : ""} ${suggestedMuscles.includes(muscle) && !selected.includes(muscle) ? "suggested" : ""}`} onClick={()=>toggleMuscle(muscle)}><span>{MUSCLE_LABELS[muscle]}</span>{selected.includes(muscle) && <Check size={15}/>}</button>)}</div>

    <label>Workout format</label>
    <div className="segmented workout-style-choice">
      <button className={workoutStyle === "standard" ? "selected" : ""} onClick={()=>setWorkoutStyle("standard")}>Standard</button>
      <button className={workoutStyle === "circuit" ? "selected" : ""} onClick={()=>setWorkoutStyle("circuit")}>Circuit</button>
    </div>
    {workoutStyle === "circuit" && <p className="customizer-note">Circuit format gives you 2 different exercises for every selected muscle group, arranged into 2 rounds. Complete each movement in Round 1, then repeat the sequence in Round 2.</p>}

    <label>How much time do you have?</label>
    <div className="time-choice-grid">{["20","30","45","60+"].map(value => <button key={value} className={`${timeAvailable===value ? "selected" : ""} ${recommendedTime===value ? "recommended" : ""}`} onClick={()=>setTimeAvailable(value)}><strong>{value}</strong><span>min</span></button>)}</div>
    {selected.length > 1 && <p className="smart-time-note"><Sparkles size={13}/> {selected.length >= 3 ? "Three or more muscle groups need a longer session. Gymbro suggests 60+ minutes." : "Two muscle groups need enough volume. Gymbro suggests 45 minutes."}</p>}

    <button className={`more-options ${showMore ? "open" : ""}`} onClick={()=>setShowMore(!showMore)}>{showMore ? "Hide extra options" : "More options"} <ChevronRight size={15}/></button>

    {showMore && <div className="more-options-panel">
      <div><label>Energy</label><div className="segmented">{[["low","Low"],["normal","Normal"],["high","High"]].map(([value,label])=><button key={value} className={energy===value?"selected":""} onClick={()=>setEnergy(value)}>{label}</button>)}</div></div>
      <div><label>Intensity</label><div className="segmented">{[["easy","Easy"],["moderate","Moderate"],["hard","Hard"]].map(([value,label])=><button key={value} className={intensity===value?"selected":""} onClick={()=>setIntensity(value)}>{label}</button>)}</div></div>
      <div><label>How do you want to train?</label><div className="segmented equipment-mode">{[
        ["equipment","Gym equipment"],
        ["bodyweight","No equipment"],
        ["dumbbells","Dumbbells"]
      ].map(([value,label])=><button key={value} className={equipmentModes.includes(value)?"selected":""} onClick={()=>setEquipmentModes(current => current.includes(value) ? current.filter(item => item !== value) : [...current, value])}>{label}</button>)}</div><p className="customizer-note">Choose one or more. Gymbro will use the equipment options you selected for the muscles you're training.</p></div>
    </div>}

    <div className="customizer-summary"><span>{selected.length ? selected.map(x=>x[0].toUpperCase()+x.slice(1)).join(" + ") : "Choose a muscle group"}</span><span>{workoutStyle === "circuit" ? selected.length * 2 + " exercises · 2 rounds" : countForTime(timeAvailable) + " exercises"} · {timeAvailable} min</span></div>
    <button className="primary-button" disabled={!selected.length} onClick={()=>onApply(selected, workoutStyle === "circuit" ? selected.length * 2 : countForTime(timeAvailable), {timeAvailable, energy, intensity, equipmentModes, workoutStyle})}>Build today's workout <ChevronRight size={17}/></button>
  </section></div>;
}
function Setup({ profile, onSave, onClose }) {
  const [goal,setGoal]=useState(profile.goal), [days,setDays]=useState(profile.trainingDays), [length,setLength]=useState(profile.sessionLength), [level,setLevel]=useState(profile.trainingLevel || "beginner");
  return <div className="setup-overlay"><section className="setup-card">
    <div className="setup-top"><div className="setup-brand"><span className="brand-mark">G</span><strong>gymbro</strong></div><button className="setup-close" onClick={onClose} aria-label="Close setup"><X size={18}/></button></div>
    <span className="section-label">LET'S SET YOU UP</span><h1>Your workouts should fit <em>you.</em></h1>
    <p className="setup-intro">Gymbro uses these basics to decide what you should train and how much work to give you.</p>
    <label>Primary goal</label><div className="choice-grid">{[["fat-loss","Fat loss"],["strength","Get stronger"],["fitness","General fitness"]].map(([v,l])=><button key={v} className={goal===v?"choice selected":"choice"} onClick={()=>setGoal(v)}>{l}</button>)}</div>
    <label>Training days / week</label><div className="segmented">{[3,4,5].map(v=><button key={v} className={days===v?"selected":""} onClick={()=>setDays(v)}>{v}</button>)}</div>
    <label>Training experience</label><div className="level-choice-grid">{[["beginner","Beginner","New to structured training, returning after a break, or still learning technique. Often the first 0–6 months."],["intermediate","Intermediate","Usually 6–24 months of consistent training, with reliable technique and experience adjusting loads."],["advanced","Advanced","Often 2+ years of consistent, structured training with strong technique and experience managing recovery."]].map(([value,title,description])=><button type="button" key={value} className={level===value?"level-choice selected":"level-choice"} onClick={()=>setLevel(value)}><strong>{title}</strong><span>{description}</span></button>)}</div><p className="profile-note">These are guidelines, not strict cut-offs. Choose the level that matches your technique and consistency.</p><label>Typical session</label><div className="segmented">{[30,45,50,60].map(v=><button key={v} className={length===v?"selected":""} onClick={()=>setLength(v)}>{v} min</button>)}</div>
    <button className="primary-button" onClick={()=>onSave({...profile,goal,trainingDays:days,sessionLength:length,trainingLevel:level})}>Build my Gymbro <ChevronRight size={17}/></button><button className="setup-skip" onClick={onClose}>Skip for now</button>
  </section></div>;
}

function ProfilePanel({ profile, onClose, onSave }) {
  const [goal,setGoal]=useState(profile.goal), [days,setDays]=useState(profile.trainingDays), [length,setLength]=useState(profile.sessionLength), [level,setLevel]=useState(profile.trainingLevel || "beginner"), [unavailable,setUnavailable]=useState(profile.unavailableEquipment || []);
  return <div className="panel-overlay" onClick={onClose}><aside className="profile-panel" onClick={e=>e.stopPropagation()}>
    <div className="panel-head"><div><span className="section-label">PROFILE</span><h2>Your setup</h2></div><button className="icon-button" onClick={onClose}><X size={17}/></button></div>
    <label>Workout goal</label><div className="choice-grid profile-goals">{[["fat-loss","Fat loss"],["strength","Get stronger"],["fitness","General fitness"]].map(([v,l])=><button key={v} className={goal===v?"choice selected":"choice"} onClick={()=>setGoal(v)}>{l}</button>)}</div><label>Training days</label><div className="segmented">{[3,4,5].map(v=><button key={v} className={days===v?"selected":""} onClick={()=>setDays(v)}>{v}</button>)}</div>
    <label>Training level</label><div className="level-choice-grid profile-levels">{[["beginner","Beginner","New or returning to structured training; prioritise technique."],["intermediate","Intermediate","Consistent training and reliable technique; can adjust working loads."],["advanced","Advanced","Years of structured training and confident programming/recovery."]].map(([value,title,description])=><button type="button" key={value} className={level===value?"level-choice selected":"level-choice"} onClick={()=>setLevel(value)}><strong>{title}</strong><span>{description}</span></button>)}</div><label>Unavailable equipment</label><p className="profile-note">Gymbro will avoid exercises requiring equipment you mark as unavailable.</p><div className="unavailable-equipment-list">{[["cable","Cable machine"],["machine","Weight machines"],["barbell","Barbell"],["dumbbells","Dumbbells"],["bench","Bench"],["leg-extension","Leg extension machine"],["leg-curl","Leg curl machine"]].map(([value,label])=><label key={value} className="equipment-toggle"><input type="checkbox" checked={unavailable.includes(value)} onChange={event=>setUnavailable(current=>event.target.checked?[...new Set([...current,value])]:current.filter(item=>item!==value))}/>{label}</label>)}</div><label>Session length</label><div className="segmented">{[30,45,50,60].map(v=><button key={v} className={length===v?"selected":""} onClick={()=>setLength(v)}>{v}m</button>)}</div>
    <button className="primary-button" onClick={()=>onSave({...profile,goal,trainingDays:days,sessionLength:length,trainingLevel:level,unavailableEquipment:unavailable})}>Save changes</button>
  </aside></div>;
}


const SESSION_DIRECTORY_MUSCLES = ["glutes","quads","hamstrings","back","shoulders","chest","biceps","triceps","core"];

function SessionMovementDirectory({ onClose }) {
  const [kind, setKind] = useState("warmup");
  const [query, setQuery] = useState("");
  const [muscleFilter, setMuscleFilter] = useState("all");
  const entries = useMemo(() => {
    const unique = new Map();
    SESSION_DIRECTORY_MUSCLES.forEach(muscle => {
      const guide = getSessionGuide([muscle], "fitness");
      const movements = kind === "warmup" ? guide.warmup.movements : guide.cooldown.movements;
      movements.forEach(movement => {
        const key = movement.name.toLowerCase();
        if (!unique.has(key)) unique.set(key, { ...movement, muscles: [] });
        const item = unique.get(key);
        if (!item.muscles.includes(muscle)) item.muscles.push(muscle);
      });
    });
    return [...unique.values()].sort((a,b) => a.name.localeCompare(b.name));
  }, [kind]);
  const filtered = entries.filter(item => {
    const matchesQuery = (item.name + " " + item.detail + " " + (item.instruction || "") + " " + item.muscles.join(" ")).toLowerCase().includes(query.toLowerCase());
    return matchesQuery && (muscleFilter === "all" || item.muscles.includes(muscleFilter));
  });
  const searchUrl = item => item.url || `https://www.youtube.com/results?search_query=${encodeURIComponent(item.name + (kind === "warmup" ? " warm up mobility exercise demonstration" : " stretch cooldown demonstration"))}`;

  return <div className="session-directory-overlay" onClick={onClose}>
    <section className="session-directory" onClick={e=>e.stopPropagation()} role="dialog" aria-modal="true" aria-label="Warm-up and cooldown directory">
      <div className="session-directory-head">
        <div><span className="section-label">MOVEMENT LIBRARY</span><h2>Prepare. Train. Recover.</h2><p>Find a movement by name or the muscles it supports.</p></div>
        <button className="icon-button" onClick={onClose} aria-label="Close directory"><X size={18}/></button>
      </div>
      <div className="session-directory-tabs">
        <button className={kind === "warmup" ? "selected" : ""} onClick={()=>{setKind("warmup");setMuscleFilter("all");}}>Warm-up <span>Prepare to train</span></button>
        <button className={kind === "cooldown" ? "selected" : ""} onClick={()=>{setKind("cooldown");setMuscleFilter("all");}}>Cooldown <span>Stretch and recover</span></button>
      </div>
      <div className="session-directory-controls">
        <input value={query} onChange={e=>setQuery(e.target.value)} placeholder={`Search ${kind === "warmup" ? "warm-up movements" : "stretches"}…`} aria-label="Search movement directory"/>
        <select value={muscleFilter} onChange={e=>setMuscleFilter(e.target.value)} aria-label="Filter by muscle group">
          <option value="all">All muscle groups</option>
          {SESSION_DIRECTORY_MUSCLES.map(muscle=><option key={muscle} value={muscle}>{MUSCLE_LABELS[muscle]}</option>)}
        </select>
      </div>
      <div className="session-directory-count">{filtered.length} {kind === "warmup" ? "warm-up movements" : "cooldown movements"}</div>
      <div className="session-directory-grid">
        {filtered.map(item=><article className="session-directory-item" key={item.name}>
          <div className="session-directory-item-top"><span className="directory-index">{String(filtered.indexOf(item)+1).padStart(2,"0")}</span><span className="directory-type">{kind === "warmup" ? "PREPARE" : "RECOVER"}</span></div>
          <h3>{item.name}</h3><p className="directory-detail">{item.detail}</p>
          {item.instruction && <p className="directory-instruction">{item.instruction}</p>}
          <div className="directory-muscles">{item.muscles.map(muscle=><span key={muscle}>{MUSCLE_LABELS[muscle]}</span>)}</div>
          <a className="directory-demo-link" href={searchUrl(item)} target="_blank" rel="noreferrer">Watch a demonstration <ChevronRight size={14}/></a>
        </article>)}
        {!filtered.length && <div className="session-directory-empty">No movements match that search. Try another name or choose “All muscle groups”.</div>}
      </div>
      <p className="session-directory-note">Keep warm-ups easy and dynamic. Cooldown stretches should feel gentle, never painful.</p>
    </section>
  </div>;
}

export default function App() {
  const [state,setState]=useState(loadState), [completed,setCompleted]=useState(()=>loadState().completed || []), [showAll,setShowAll]=useState(false), [showProfile,setShowProfile]=useState(false), [showCustomizer,setShowCustomizer]=useState(false), [showSessionDirectory,setShowSessionDirectory]=useState(false), [demoExercise,setDemoExercise]=useState(null), [postWorkoutFocus,setPostWorkoutFocus]=useState(()=>{try{return JSON.parse(localStorage.getItem("gymbro-post-workout-focus")||"null")}catch{return null}}), [sessionStage,setSessionStage]=useState(()=>localStorage.getItem("gymbro-session-stage") || "warmup");
  const [todayPlan,setTodayPlan]=useState(()=>loadState().todayPlan || null);
  const [showSetup,setShowSetup]=useState(()=>!localStorage.getItem(ONBOARDED_KEY));
  const activeDate = state.activeDate || getDateKey();
  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      ...state,
      todayPlan,
      completed,
      activeDate,
    }));
  }, [state, todayPlan, completed, activeDate]);
  const defaultWorkout=useMemo(()=>generateWorkout({library:exerciseLibrary,equipment:state.profile.equipment,unavailableEquipment:state.profile.unavailableEquipment || [],trainingDays:state.profile.trainingDays,history:state.history,sessionLength:state.profile.sessionLength}),[state.profile,state.history]);
  // A previously saved empty plan is invalid. Fall back to a fresh generated
  // session instead of rendering a zero-movement workout.
  const savedCustomFocus = state.todayCustomization?.muscles || [];
  const savedPlanCoversFocus = savedCustomFocus.every((muscle) =>
    todayPlan?.exercises?.some((exercise) => exercise.muscles?.includes(muscle))
  );
  const workout=Array.isArray(todayPlan?.exercises) &&
    todayPlan.exercises.length > 0 &&
    (!savedCustomFocus.length || savedPlanCoversFocus)
      ? todayPlan
      : defaultWorkout;
  const progress=workout.exercises.length
    ? Math.min(100, Math.round((completed.length/workout.exercises.length)*100))
    : 0;
  const status=progress===100?"Workout complete":progress>0?"You're in":"Ready when you are";
  const visible=showAll?workout.exercises:workout.exercises.slice(0,3);
  const toggle=id=>setCompleted(c=>c.includes(id)?c.filter(x=>x!==id):[...c,id]);
  const shuffleExercise=(exercise)=>{
  const constraints = state.todayCustomization || {
    timeAvailable: workout.exercises.length <= 3 ? "20" : workout.exercises.length <= 4 ? "30" : workout.exercises.length <= 6 ? "45" : "60+",
    energy:"normal",
    intensity:"moderate",
    equipmentModes:["equipment"],
  };
  const currentIds = workout.exercises.map(item => item.id);
  const muscle = exercise.muscles?.[0] || state.todayCustomization?.muscles?.[0] || "back";
  const shuffleHistory = state.shuffleHistory || {};
  const recentAlternatives = shuffleHistory[muscle] || [];
  const blockedIds = [...new Set([...currentIds, ...recentAlternatives, exercise.id])];
  const getAlternative = (excludeIds) => generateWorkout({
    library:exerciseLibrary,
    equipment:state.profile.equipment,unavailableEquipment:state.profile.unavailableEquipment || [],
    trainingDays:state.profile.trainingDays,
    history:state.history,
    // Keep replacements in the same primary muscle group.
    focusOverride: [muscle],
    exerciseCount:1,
    constraints,
    excludeIds,
    shuffle:true,
    singleExerciseShuffle:true,
  }).exercises[0];

  // First avoid the current workout and recent shuffle history. If that pool
  // is exhausted, allow an older alternative to return, but never offer an
  // exercise that is already elsewhere in the current workout.
  let replacement = getAlternative(blockedIds);
  if (!replacement) replacement = getAlternative(currentIds);
  if(!replacement || replacement.id === exercise.id || blockedIds.includes(replacement.id)) {
    window.alert("Gymbro couldn't find another unused exercise for this muscle with your current equipment. Try changing your equipment options.");
    return;
  }
  const nextPlan = {
    ...workout,
    id:`${workout.id}-exercise-shuffle-${Date.now()}`,
    exercises:workout.exercises.map(item => item === exercise ? replacement : item),
  };
  const nextHistory = {...shuffleHistory,[muscle]:[...recentAlternatives, exercise.id, replacement.id].filter((id,index,items)=>items.indexOf(id)===index).slice(-10)};
  setTodayPlan(nextPlan);
  setState(c=>({...c,todayPlan:nextPlan,shuffleHistory:nextHistory}));
  setCompleted(c=>c.filter(id=>id!==exercise.id));
};

  const shuffleWorkout=()=>{
  const focus = state.todayCustomization?.muscles?.length
    ? state.todayCustomization.muscles
    : [...new Set(workout.exercises.flatMap(item=>item.muscles))];
  const constraints = state.todayCustomization || {
    timeAvailable: workout.exercises.length <= 3 ? "20" : workout.exercises.length <= 4 ? "30" : workout.exercises.length <= 6 ? "45" : "60+",
    energy:"normal",
    intensity:"moderate",
    equipmentModes:["equipment"],
  };
  const shuffled = generateWorkout({
    library:exerciseLibrary,
    equipment:state.profile.equipment,unavailableEquipment:state.profile.unavailableEquipment || [],
    trainingDays:state.profile.trainingDays,
    history:state.history,
    focusOverride:focus,
    exerciseCount:workout.exercises.length,
    constraints,
    excludeIds:workout.exercises.map(item=>item.id),
    shuffle:true,
  });
  if(shuffled.exercises.length){
    const nextPlan = {...shuffled, title:workout.title, focus:workout.focus, id:`${workout.id}-shuffle-${Date.now()}`};
    setTodayPlan(nextPlan);
    setState(c=>({...c,todayPlan:nextPlan}));
    setCompleted([]);
    setShowAll(false);
  }
};
  const applyCustomization=(muscles,count,constraints)=>{
  const custom=generateWorkout({library:exerciseLibrary,equipment:state.profile.equipment,unavailableEquipment:state.profile.unavailableEquipment || [],unavailableExerciseIds:state.profile.unavailableExerciseIds || [],trainingDays:state.profile.trainingDays,history:state.history,focusOverride:muscles,exerciseCount:count,constraints});
  if (!custom.exercises.length || custom.unavailableFocus?.length) {
    const unavailable = custom.unavailableFocus?.length
      ? custom.unavailableFocus.map(muscle => muscle[0].toUpperCase() + muscle.slice(1)).join(", ")
      : "one or more selected muscle groups";
    window.alert(`Gymbro needs two eligible exercises for every muscle in a circuit. It couldn't find two for: ${unavailable}. Try enabling more equipment options or selecting fewer muscle groups.`);
    return;
  }
  setTodayPlan(custom);
  setState(c=>({...c,todayPlan:custom,todayCustomization:{muscles,timeAvailable:constraints.timeAvailable,energy:constraints.energy,intensity:constraints.intensity,equipmentModes:constraints.equipmentModes,workoutStyle:constraints.workoutStyle || "standard"}}));
  setCompleted([]);
  setShowAll(false);
  setShowCustomizer(false);
};
  const logToday = (status = "completed") => {
    if (!completed.length) return;
    const finishedFocus = { focus: (state.todayCustomization?.muscles?.length ? state.todayCustomization.muscles : workout.focus).map(x => x.toLowerCase()), goal: state.profile.goal };

    const nextHistory = [...state.history, {
      date: activeDate,
      type: workout.type,
      title: workout.title,
      exerciseIds: [...completed],
      plannedExerciseIds: workout.exercises.map(x => x.id),
      completedCount: completed.length,
      plannedCount: workout.exercises.length,
      status,
    }];

    // Finishing a workout immediately advances the session. The calendar is
    // only used for dating history; it does not lock the user into one session
    // per day.
    const nextWorkout = generateWorkout({
      library: exerciseLibrary,
      equipment: state.profile.equipment,
      unavailableEquipment: state.profile.unavailableEquipment || [],
      trainingDays: state.profile.trainingDays,
      history: nextHistory,
      sessionLength: state.profile.sessionLength,
    });

    setState(c => ({
      ...c,
      history: nextHistory,
      todayPlan: nextWorkout,
      todayCustomization: null,
    }));
    setTodayPlan(nextWorkout);
    setCompleted([]);
    setShowAll(false);
    setPostWorkoutFocus(finishedFocus);
    localStorage.setItem("gymbro-post-workout-focus", JSON.stringify(finishedFocus));
    setSessionStage("cooldown");
    localStorage.setItem("gymbro-session-stage", "cooldown");
  };

  const finish = () => {
    if (progress !== 100) return;
    logToday("completed");
  };

  const finishForToday = () => {
    if (!completed.length) return;
    logToday("completed");
  };
  const saveProfile=profile=>{setState(c=>({...c,profile:{...c.profile,...profile}}));setShowProfile(false);};
  const reportMissingEquipment = exercise => {
    const currentIds=workout.exercises.map(item=>item.id);
    const unavailableExerciseIds=[...new Set([...(state.profile.unavailableExerciseIds||[]),exercise.id])];
    const choices=(exercise.equipment||[]).filter(item=>item!=="bodyweight");
    // If the movement uses a single piece of equipment, remember that equipment
    // globally. If it requires several, remember this exact exercise without
    // guessing which item the user lacks or showing a popup.
    const unavailableEquipment=choices.length===1
      ? [...new Set([...(state.profile.unavailableEquipment||[]),choices[0]])]
      : [...(state.profile.unavailableEquipment||[])];
    const updatedProfile={...state.profile,unavailableEquipment,unavailableExerciseIds};
    const alternatives=generateWorkout({
      library:exerciseLibrary,
      equipment:updatedProfile.equipment,
      unavailableEquipment,
      unavailableExerciseIds,
      trainingDays:updatedProfile.trainingDays,
      history:state.history,
      focusOverride:[exercise.muscles?.[0]||workout.focus?.[0]?.toLowerCase()||"glutes"],
      exerciseCount:1,
      constraints:state.todayCustomization||{},
      excludeIds:currentIds,
      shuffle:true,
      singleExerciseShuffle:true,
    });
    const replacement=alternatives.exercises?.[0];
    const nextPlan=replacement
      ? {...workout,exercises:workout.exercises.map(item=>item.id===exercise.id?replacement:item)}
      : workout;
    setState(c=>({...c,profile:updatedProfile,todayPlan:nextPlan}));
    setTodayPlan(nextPlan);
    setCompleted(c=>replacement?c.filter(id=>id!==exercise.id):c);
  };
  const updateExerciseWeight=(exerciseId,value)=>setState(c=>({...c,profile:{...c.profile,exerciseLoads:{...(c.profile.exerciseLoads||{}),[exerciseId]:value}}}));
  return <div className="app-shell">
    <header className="topbar"><a className="brand" href="#today"><span className="brand-mark">G</span><span>gymbro</span></a><nav><a className="active" href="#today">Today</a><a href="#history">History</a><a href="#library" onClick={e=>{e.preventDefault();setShowSessionDirectory(true)}}>Warm-up & cooldown</a><a href="#profile" onClick={e=>{e.preventDefault();setShowProfile(true)}}>Profile</a></nav><button className="profile-button" onClick={()=>setShowProfile(true)}>N</button></header>
    <main>
      <section className="hero" id="today"><div className="hero-copy"><div className="eyebrow"><Sparkles size={14}/> YOUR DAILY WORKOUT</div><h1>{status}.</h1><p>One focused session. No overthinking. Just show up and move.</p></div><div className="progress-ring" style={{"--progress":`${progress*3.6}deg`}}><strong>{progress}%</strong><span>done</span></div></section>
      <section className="workout-overview"><div><span className="section-label">TODAY · {new Date().toLocaleDateString("en-IN",{weekday:"long",month:"short",day:"numeric"}).toUpperCase()}</span><h2>{workout.title}</h2><p>{workout.subtitle}</p></div><div className="overview-right"><div className="overview-stats"><span><Clock3 size={16}/> {workout.duration}</span><span><Dumbbell size={16}/> {workout.exercises.length} exercises</span><span><Target size={16}/> {workout.focus.join(" · ")}</span></div><button className="customize-button shuffle-workout-button" onClick={shuffleWorkout} title="Shuffle the entire workout"><Shuffle size={15}/> Shuffle workout</button><button className="customize-button" onClick={()=>setShowCustomizer(true)}><SlidersHorizontal size={15}/> Change today’s workout</button></div></section>
      {<section className="session-stage warmup-stage">
        <SessionGuide focus={(state.todayCustomization?.muscles?.length ? state.todayCustomization.muscles : workout.focus).map(x => x.toLowerCase())} goal={state.profile.goal} variationKey={workout.id} />
        <button className="primary-button stage-action" onClick={()=>{setSessionStage("workout");localStorage.setItem("gymbro-session-stage","workout");}}>Mark warm-up as completed <Check size={16}/></button>
      </section>}
      {(sessionStage === "workout" || sessionStage === "cooldown") && <>
        <section className="workout-section-heading" aria-label="Workout section">
          <div><span className="section-label">02 · STRENGTH SESSION</span><h2>Your workout</h2><p>Move through the exercises at your pace. Mark each one complete as you go.</p></div>
          <span className="workout-section-count">{workout.circuit ? "2-round circuit · " : ""}{workout.exercises.length} movements</span>
        </section>
        {workout.circuit && <p className="customizer-note circuit-instructions">Complete all movements in Round 1 in order, rest, then repeat the same sequence for Round 2.</p>}
        <section className="exercise-list">{visible.map((exercise,index)=><Fragment key={exercise.id}>{workout.circuit && (index === 0 || exercise.circuitRound !== visible[index-1]?.circuitRound) && <div className="circuit-round-label">ROUND {exercise.circuitRound}</div>}<ExerciseCard exercise={exercise} index={index} completed={completed.includes(exercise.id)} onToggle={()=>toggle(exercise.id)} onShuffle={shuffleExercise} onPlay={setDemoExercise} onNoEquipment={reportMissingEquipment} weight={state.profile.exerciseLoads?.[exercise.id] ?? ""} onWeightChange={value=>updateExerciseWeight(exercise.id,value)} unavailableEquipment={state.profile.unavailableEquipment || []} unavailableExerciseIds={state.profile.unavailableExerciseIds || []}/></Fragment>)}</section>
        <div className="list-actions"><button className="secondary-button" onClick={()=>setShowAll(!showAll)}>{showAll?"Show less":"See full workout"} <ChevronRight size={17}/></button>{completed.length>0&&<button className="quiet-button" onClick={()=>setCompleted([])}><RotateCcw size={15}/> Reset</button>}
        <button className="primary-button compact finish-workout-button" onClick={finishForToday} disabled={!completed.length}>Finish my workout <Check size={16}/></button></div>
        <section className="next-card"><div className="next-icon"><Flame size={21}/></div><div><span className="section-label">THE ENGINE</span><h3>Your next workout changes based on what you actually do.</h3><p>Gymbro rotates movement patterns and avoids recently completed exercises when it builds your next session.</p></div><Settings2 className="next-arrow" size={20}/></section>
      </>}
      {sessionStage === "cooldown" && postWorkoutFocus && <section className="post-workout-section" id="cooldown"><div className="post-workout-heading"><span className="section-label">WORKOUT FINISHED</span><h2>Take a moment to cool down.</h2><p>Your session is logged. These optional stretches are for the muscles you just trained.</p></div><SessionCooldown focus={postWorkoutFocus.focus} goal={postWorkoutFocus.goal} /><button className="primary-button post-workout-continue" onClick={()=>{setPostWorkoutFocus(null);localStorage.removeItem("gymbro-post-workout-focus");setSessionStage("warmup");localStorage.setItem("gymbro-session-stage","warmup");}}>Start next workout <ChevronRight size={16}/></button></section>}
      {<><section className="stats-strip" id="history"><div><Trophy size={18}/><strong>{state.history.length}</strong><span>workouts logged</span></div><div><Flame size={18}/><strong>{(() => { const dates=[...new Set(state.history.map(x=>x.date))].sort().reverse(); let n=0,d=new Date(); for(const date of dates){if(date!==getDateKey(d)) break;n++;d.setDate(d.getDate()-1);} return n; })()}</strong><span>day streak</span></div><div><History size={18}/><strong>{state.history.length?"Active":"New"}</strong><span>training history</span></div></section>
      <section className="history-panel"><div className="history-panel-head"><span className="section-label">TRAINING HISTORY</span><h2>What you actually did.</h2></div>{state.history.length ? [...state.history].reverse().map((session,index)=><article className="history-item" key={`${session.date}-${index}`}><div className="history-date"><strong>{new Date(`${session.date}T12:00:00`).toLocaleDateString("en-IN",{weekday:"short",month:"short",day:"numeric"})}</strong><span>{session.status === "completed" ? "Completed" : "Partial"}</span></div><div className="history-main"><h3>{session.title || (session.type === "upper" ? "Upper Body + Core" : session.type === "lower" ? "Lower Body + Core" : "Custom Workout")}</h3><p>{session.completedCount} of {session.plannedCount} exercises completed</p><div className="history-exercises">{(session.exerciseIds || []).map(id => exerciseLibrary.find(ex => ex.id === id)?.name).filter(Boolean).map(name=><span key={name}>{name}</span>)}</div></div></article>) : <p className="history-empty">Your completed and partial sessions will appear here.</p>}</section></>}
    </main>
    <footer><span>gymbro · built for consistency</span><span>v0.3</span></footer>
    {showSetup&&<Setup profile={state.profile} onSave={profile=>{saveProfile(profile);localStorage.setItem(ONBOARDED_KEY,"1");setShowSetup(false)}} onClose={()=>{localStorage.setItem(ONBOARDED_KEY,"1");setShowSetup(false)}}/>}
    {showProfile&&<ProfilePanel profile={state.profile} onClose={()=>setShowProfile(false)} onSave={saveProfile}/>}
    {showCustomizer&&<WorkoutCustomizer focus={workout.focus} count={workout.exercises.length} savedCustomization={state.todayCustomization} onApply={applyCustomization} onClose={()=>setShowCustomizer(false)}/>}
    {demoExercise&&<ExerciseDemo exercise={demoExercise} onClose={()=>setDemoExercise(null)}/>}{showSessionDirectory&&<SessionMovementDirectory onClose={()=>setShowSessionDirectory(false)}/>}
  </div>;
}
