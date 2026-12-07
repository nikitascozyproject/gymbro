import test from "node:test";
import assert from "node:assert/strict";
import { generateWorkout } from "../src/engine/generateWorkout.js";
import { exerciseLibrary, defaultProfile } from "../src/data/workouts.js";

const base = {
  library: exerciseLibrary,
  equipment: defaultProfile.equipment,
  unavailableEquipment: [],
  unavailableExerciseIds: [],
  history: [],
  focusOverride: ["quads"],
  exerciseCount: 5,
  constraints: { timeAvailable: "45", energy: "normal", intensity: "moderate", equipmentModes: ["equipment"] },
};

test("generator returns unique exercises within the selected duration", () => {
  const result = generateWorkout(base);
  const ids = result.exercises.map((exercise) => exercise.id);
  assert.ok(ids.length > 0, "a supported focus should produce exercises");
  assert.ok(ids.length <= 5, "45-minute sessions must not exceed five exercises");
  assert.equal(new Set(ids).size, ids.length, "a workout must not contain duplicate exercise IDs");
});

test("generator never selects an explicitly unavailable exercise", () => {
  const blocked = exerciseLibrary.find((exercise) => exercise.muscles[0] === "quads");
  assert.ok(blocked);
  const result = generateWorkout({ ...base, unavailableExerciseIds: [blocked.id] });
  assert.ok(!result.exercises.some((exercise) => exercise.id === blocked.id));
});

test("generator respects equipment exclusions", () => {
  const result = generateWorkout({
    ...base,
    focusOverride: ["hamstrings"],
    unavailableEquipment: ["leg-curl"],
  });
  assert.ok(result.exercises.every((exercise) => !exercise.equipment.includes("leg-curl")));
});

test("single-exercise shuffle returns at most one eligible replacement", () => {
  const blockedIds = base.library
    .filter((exercise) => exercise.muscles[0] === "quads")
    .slice(0, 3)
    .map((exercise) => exercise.id);
  const result = generateWorkout({
    ...base,
    excludeIds: blockedIds,
    shuffle: true,
    singleExerciseShuffle: true,
  });
  assert.ok(result.exercises.length <= 1);
  assert.ok(result.exercises.every((exercise) => !blockedIds.includes(exercise.id)));
});

test("lower-body sessions include varied movement families when eligible", () => {
  const result = generateWorkout({
    ...base,
    focusOverride: ["glutes", "quads", "hamstrings"],
    exerciseCount: 5,
    constraints: { ...base.constraints, equipmentModes: ["equipment", "bodyweight"] },
  });
  const patterns = new Set(result.exercises.map((exercise) => exercise.pattern));
  assert.ok(patterns.size >= Math.min(3, result.exercises.length), "lower-body programming should avoid clustering into one pattern");
});

test("empty or unsupported focus fails safely with an empty exercise list", () => {
  const result = generateWorkout({ ...base, focusOverride: ["not-a-real-muscle"] });
  assert.deepEqual(result.exercises, []);
});

test("custom multi-muscle sessions never silently omit a requested muscle", () => {
  const shoulderOnlyLibrary = exerciseLibrary.filter((exercise) =>
    exercise.muscles[0] === "shoulders"
  );
  const result = generateWorkout({
    ...base,
    library: shoulderOnlyLibrary,
    focusOverride: ["shoulders", "biceps"],
    exerciseCount: 4,
    constraints: { ...base.constraints, timeAvailable: "45" },
  });
  assert.deepEqual(result.exercises, []);
  assert.deepEqual(result.unavailableFocus, ["biceps"]);
});

test("a supported shoulders-and-biceps session includes both muscle groups", () => {
  const result = generateWorkout({
    ...base,
    focusOverride: ["shoulders", "biceps"],
    exerciseCount: 4,
    constraints: { ...base.constraints, timeAvailable: "45" },
  });
  assert.ok(result.exercises.length >= 2);
  assert.ok(result.focus.includes("Shoulders"));
  assert.ok(result.focus.includes("Biceps"));
});

test("circuit mode creates two exercises per selected muscle in two rounds", () => {
  const result = generateWorkout({
    ...base,
    focusOverride: ["back", "core"],
    exerciseCount: 4,
    constraints: { ...base.constraints, workoutStyle: "circuit" },
  });
  assert.equal(result.circuit, true);
  assert.equal(result.circuitRounds, 2);
  assert.equal(result.exercises.length, 4);
  assert.deepEqual(result.exercises.map((exercise) => exercise.circuitRound), [1, 1, 2, 2]);
  for (const muscle of ["back", "core"]) {
    assert.equal(result.exercises.filter((exercise) => exercise.circuitMuscle === muscle).length, 2);
  }
});

test("circuit mode refuses to build if a selected muscle has fewer than two eligible exercises", () => {
  const limitedLibrary = exerciseLibrary.filter((exercise) => exercise.muscles[0] === "shoulders").slice(0, 1);
  const result = generateWorkout({
    ...base,
    library: limitedLibrary,
    focusOverride: ["shoulders"],
    exerciseCount: 2,
    constraints: { ...base.constraints, workoutStyle: "circuit" },
  });
  assert.deepEqual(result.exercises, []);
  assert.deepEqual(result.unavailableFocus, ["shoulders"]);
});
