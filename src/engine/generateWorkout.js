const split = ["lower", "upper", "lower", "upper"];

const focusByDay = {
  lower: ["glutes", "hamstrings", "quads", "core"],
  // Back is the primary upper-body priority. Biceps and triceps are trained
  // through compound pulls and presses rather than competing with back for
  // dedicated slots in a short default session.
  upper: ["back", "chest", "shoulders", "core"],
};

const dayNames = { lower: "Lower Body + Core", upper: "Upper Body + Core" };

// Gymbro allocates more exercise slots to larger / higher-volume muscle groups.
// This is deliberately anatomy/programming-based, not gender-based.
const muscleVolumeWeight = {
  glutes: 2,
  quads: 2,
  hamstrings: 1.5,
  back: 2,
  chest: 1.5,
  shoulders: 1,
  triceps: 0.9,
  biceps: 0.8,
  core: 0.8,
};

function getMuscleTargets(focus, totalExercises) {
  if (!focus.length) return {};
  if (focus.length === 1) return { [focus[0]]: totalExercises };

  const weights = focus.map((muscle) => muscleVolumeWeight[muscle] || 1);
  const totalWeight = weights.reduce((sum, weight) => sum + weight, 0);
  const raw = weights.map((weight) => (weight / totalWeight) * totalExercises);
  const targets = raw.map((value) => Math.max(1, Math.floor(value)));
  let assigned = targets.reduce((sum, value) => sum + value, 0);

  // Distribute rounding leftovers to the muscles with the largest fractional
  // share, so the final total always equals the requested exercise count.
  const order = raw
    .map((value, index) => ({ index, fraction: value - Math.floor(value) }))
    .sort((a, b) => b.fraction - a.fraction);

  for (let i = 0; assigned < totalExercises; i += 1) {
    targets[order[i % order.length].index] += 1;
    assigned += 1;
  }

  while (assigned > totalExercises) {
    const removable = targets
      .map((value, index) => ({ value, index }))
      .filter((item) => item.value > 1)
      .sort((a, b) => b.value - a.value)[0];
    if (!removable) break;
    targets[removable.index] -= 1;
    assigned -= 1;
  }

  return Object.fromEntries(focus.map((muscle, index) => [muscle, targets[index]]));
}

function matchesEquipment(exercise, equipment, unavailableEquipment = []) {
  if (exercise.equipment.some((item) => unavailableEquipment.includes(item))) return false;
  return exercise.equipment.some((item) => equipment.includes(item));
}

function scoreExercise(exercise, focus, recentIds, energy = "normal", intensity = "moderate", shuffle = false, behavior = {}) {
  let score = 0;
  if (exercise.muscles.some((muscle) => focus.includes(muscle))) score += 5;
  if (exercise.muscles.includes("core")) score += 2;
  if (energy === "low" && ["hinge","squat","vertical-push","machine-press"].includes(exercise.pattern)) score -= 3;
  if (energy === "high" && ["raise","raise-2","rear-delt","front-raise"].includes(exercise.pattern)) score += 1;
  if (!recentIds.includes(exercise.id)) score += 4;
  else score -= 6;

  // Learn from what the user actually does. Exercises that are repeatedly
  // planned but skipped become progressively less likely to appear, without
  // ever being permanently banned.
  const stats = behavior[exercise.id];
  if (stats?.planned) {
    const skipPenalty = Math.min(12, stats.skipped * 2);
    const completionBonus = Math.min(2, stats.completed * 0.35);
    score -= skipPenalty;
    score += completionBonus;
  }
  // Shuffle should feel meaningfully different rather than simply selecting the
  // next item in a fixed ranking. The jitter is deliberately small so programming
  // quality still dominates randomness.
  if (shuffle) score += Math.random() * 5;
  return score;
}

function buildCandidates({ library, equipment, unavailableEquipment, unavailableExerciseIds = [], equipmentModes, focus, recentIds, energy, intensity, excludeIds, shuffle, behavior }) {
  return library
    // Treat the first listed muscle as the exercise's primary target.
    // Secondary involvement alone must not make an exercise eligible for a
    // selected-muscle workout (e.g. a chest press that also uses the core).
    .filter((exercise) => exercise.muscles?.length && focus.includes(exercise.muscles[0]))
    .filter((exercise) => !unavailableExerciseIds.includes(exercise.id))
    .filter((exercise) => matchesEquipment(exercise, equipment, unavailableEquipment))
    .filter((exercise) => {
      if (equipmentModes.includes("equipment") && exercise.equipment.some((item) => item !== "bodyweight")) return true;
      if (equipmentModes.includes("dumbbells") && exercise.equipment.includes("dumbbells")) return true;
      if (equipmentModes.includes("bodyweight") && exercise.equipment.includes("bodyweight")) return true;
      return false;
    })
    .filter((exercise) => !excludeIds.includes(exercise.id))
    .map((exercise) => ({
      exercise,
      score: scoreExercise(exercise, focus, recentIds, energy, intensity, shuffle, behavior),
    }))
    .sort((a, b) => b.score - a.score);
}

function selectCircuitExercises(candidates, focus) {
  const byMuscle = new Map();
  const unavailableFocus = [];
  for (const muscle of focus) {
    const options = candidates.filter(({ exercise }) => exercise.muscles[0] === muscle);
    if (options.length < 2) {
      unavailableFocus.push(muscle);
      continue;
    }

    const chosen = [];
    const usedPatterns = new Set();
    for (const { exercise } of options) {
      if (chosen.some((item) => item.id === exercise.id)) continue;
      if (usedPatterns.has(exercise.pattern) && chosen.length === 0) continue;
      chosen.push(exercise);
      usedPatterns.add(exercise.pattern);
      if (chosen.length === 2) break;
    }
    // Repeated movement patterns are allowed when the eligible pool is small,
    // but the two exercise IDs must always be different.
    if (chosen.length < 2) {
      for (const { exercise } of options) {
        if (!chosen.some((item) => item.id === exercise.id)) chosen.push(exercise);
        if (chosen.length === 2) break;
      }
    }
    if (chosen.length < 2) {
      unavailableFocus.push(muscle);
      continue;
    }
    byMuscle.set(muscle, chosen);
  }

  if (unavailableFocus.length) return { exercises: [], unavailableFocus };

  // Round one visits every selected muscle, then round two repeats the circuit.
  const exercises = [];
  for (let round = 0; round < 2; round += 1) {
    for (const muscle of focus) {
      exercises.push({ ...byMuscle.get(muscle)[round], circuitRound: round + 1, circuitMuscle: muscle });
    }
  }
  return { exercises, unavailableFocus: [] };
}

function selectExercises(candidates, focus, maxExercises) {
  const selected = [];
  const usedPatterns = new Set();
  const targets = getMuscleTargets(focus, maxExercises);
  const lowerFocus = focus.some(muscle => ["glutes", "quads", "hamstrings"].includes(muscle));

  // Build lower-body sessions around distinct movement families first, rather
  // than letting several similar glute accessories crowd out basic leg lifts.
  if (lowerFocus && maxExercises >= 3) {
    const families = [
      { name: "squat", matches: ex => ["squat", "leg-press", "knee-dominant", "isometric-squat"].includes(ex.pattern) },
      { name: "unilateral-knee", matches: ex => ["lunge", "lunge-diagonal", "split-squat", "step-up", "step-down"].includes(ex.pattern) },
      { name: "hinge", matches: ex => ["hinge", "hinge-unilateral", "hip-hinge"].includes(ex.pattern) },
      { name: "hamstring-curl", matches: ex => ex.pattern === "knee-flexion" && ex.muscles.includes("hamstrings") },
    ];
    for (const family of families) {
      if (selected.length >= maxExercises) break;
      const candidate = candidates.find(({ exercise }) =>
        family.matches(exercise) &&
        exercise.muscles.some(muscle => focus.includes(muscle)) &&
        !selected.some(item => item.id === exercise.id)
      );
      if (candidate) {
        selected.push(candidate.exercise);
        usedPatterns.add(candidate.exercise.pattern);
      }
    }
  }

  // Larger muscle groups receive more slots, but the preselected movement
  // families ensure lower-body sessions aren't dominated by one exercise type.
  focus.forEach((muscle) => {
    const target = targets[muscle] || 1;
    const muscleCandidates = candidates.filter(({ exercise }) =>
      exercise.muscles.includes(muscle) && !selected.some((item) => item.id === exercise.id)
    );

    for (const { exercise } of muscleCandidates) {
      if (selected.length >= maxExercises) break;
      if (selected.filter((item) => item.muscles.includes(muscle)).length >= target) break;
      if (usedPatterns.has(exercise.pattern) && selected.length < Math.min(3, maxExercises)) continue;
      selected.push(exercise);
      usedPatterns.add(exercise.pattern);
    }
  });

  for (const { exercise } of candidates) {
    if (selected.length >= maxExercises) break;
    if (selected.some((item) => item.id === exercise.id)) continue;
    if (usedPatterns.has(exercise.pattern) && selected.length < Math.min(3, maxExercises)) continue;
    if (!exercise.muscles.some((muscle) => focus.includes(muscle))) continue;
    selected.push(exercise);
    usedPatterns.add(exercise.pattern);
  }

  return selected.slice(0, maxExercises);
}

export function generateWorkout({
  library,
  equipment,
  unavailableEquipment = [],
  unavailableExerciseIds = [],
  trainingDays = 4,
  history = [],
  focusOverride = null,
  exerciseCount = 5,
  constraints = {},
  excludeIds = [],
  shuffle = false,
  singleExerciseShuffle = false,
}) {
  const recentIds = history.slice(-8).flatMap((session) => session.exerciseIds || []);
  const behavior = history.reduce((stats, session) => {
    const planned = session.plannedExerciseIds || [];
    const done = new Set(session.exerciseIds || []);
    planned.forEach(id => {
      stats[id] ||= { planned: 0, completed: 0, skipped: 0 };
      stats[id].planned += 1;
      if (done.has(id)) stats[id].completed += 1;
      else stats[id].skipped += 1;
    });
    return stats;
  }, {});
  const dayIndex = history.length % Math.max(1, Math.min(trainingDays, split.length));
  const type = focusOverride?.length ? "custom" : split[dayIndex % split.length];
  const focus = focusOverride?.length ? focusOverride : focusByDay[type];
  const {
    timeAvailable = "45",
    energy = "normal",
    intensity = "moderate",
    equipmentModes = ["equipment"],
  } = constraints;
  const timeCaps = { "20": 3, "30": 4, "45": 5, "60+": 7 };
  // A custom session needs enough exercises to give every selected muscle
  // meaningful attention. More muscle groups = more programming volume.
  const minimumExercisesForFocus = focusOverride?.length
    ? Math.min(7, Math.max(exerciseCount, focusOverride.length * 2))
    : exerciseCount;
  const circuitMode = constraints.workoutStyle === "circuit" && !singleExerciseShuffle;
  const maxExercises = singleExerciseShuffle
    ? 1
    : circuitMode
      ? focus.length * 2
      : Math.min(
        minimumExercisesForFocus,
        timeCaps[timeAvailable] || minimumExercisesForFocus
      );

  let candidates = buildCandidates({
    library, equipment, unavailableEquipment, unavailableExerciseIds, equipmentModes, focus, recentIds, energy, intensity, excludeIds, shuffle, behavior,
  });

  let selected;
  let circuitUnavailableFocus = [];
  if (shuffle && maxExercises === 1) {
    // A single-exercise shuffle must stay inside the muscle being replaced.
    // The directory is broad, but the substitution pool is deliberately narrow.
    const focusedCandidates = candidates.filter(({ exercise }) =>
      exercise.muscles.some((muscle) => focus.includes(muscle))
    );

    if (focusedCandidates.length) {
      // Explore the strongest part of the focused pool rather than repeatedly
      // returning the same top-ranked alternative.
      const poolSize = Math.min(8, focusedCandidates.length);
      const pick = Math.floor(Math.random() * poolSize);
      selected = [focusedCandidates[pick].exercise];
    } else {
      selected = [];
    }
  } else if (circuitMode) {
    const circuit = selectCircuitExercises(candidates, focus);
    selected = circuit.exercises;
    circuitUnavailableFocus = circuit.unavailableFocus;
  } else {
    selected = selectExercises(candidates, focus, maxExercises);
  }

  // If a very small muscle-specific pool cannot produce the requested number
  // of alternatives, keep the same focus and relax the "different exercise"
  // rule only for the final slots rather than returning an undersized workout.
  if (selected.length < maxExercises && excludeIds.length && !singleExerciseShuffle) {
    const fallbackCandidates = buildCandidates({
      library,
      equipment,
      unavailableEquipment,
      unavailableExerciseIds,
      equipmentModes,
      focus,
      recentIds,
      energy,
      intensity,
      excludeIds: [],
      shuffle,
      behavior,
    }).filter(({ exercise }) => !selected.some((item) => item.id === exercise.id));
    selected = selectExercises(
      [...selected.map((exercise) => ({ exercise, score: 999 })), ...fallbackCandidates],
      focus,
      maxExercises
    );
  }

  // A custom multi-muscle session is not valid if the generator cannot
  // include at least one movement that trains every requested muscle.
  // Returning a partial plan makes the UI claim to cover muscles it omitted.
  const missingFocus = circuitMode
    ? circuitUnavailableFocus
    : focus.filter((muscle) => !selected.some((exercise) => exercise.muscles.includes(muscle)));
  if (missingFocus.length) selected = [];

  return {
    circuit: circuitMode,
    circuitRounds: circuitMode ? 2 : 0,
    unavailableFocus: missingFocus,
    recommendedExerciseCount: focusOverride?.length
      ? Math.min(7, Math.max(2, focusOverride.length * 2))
      : maxExercises,
    recommendedTime: focusOverride?.length
      ? (focusOverride.length >= 3 ? "60+" : focusOverride.length === 2 ? "45" : "30")
      : timeAvailable,
    id: `${type}-${history.length + 1}-${shuffle ? Date.now() : "base"}`,
    type,
    title: focusOverride?.length
      ? focusOverride.map((x) => x[0].toUpperCase() + x.slice(1)).join(" + ") + " Workout"
      : dayNames[type],
    subtitle: focusOverride?.length
      ? `A ${selected.length}-exercise session · ${energy} energy · ${intensity} intensity`
      : type === "lower"
        ? "Glutes, legs & a strong core"
        : "Back, shoulders & a strong core",
    duration: timeAvailable === "60+" ? "45–60 min" : `${timeAvailable} min`,
    focus: focus
      .filter((muscle) => selected.some((exercise) => exercise.muscles.includes(muscle)))
      .map((x) => x[0].toUpperCase() + x.slice(1)),
    exercises: selected,
  };
}
