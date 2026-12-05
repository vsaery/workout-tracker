import type { SeedExercise } from './calc';

/** Starter names for autocomplete. The user's own names take over as they log. */
export const SEED_EXERCISES: SeedExercise[] = [
  // Warm-up
  { name: 'Arm circles', section: 'warmup' },
  { name: 'Leg swings', section: 'warmup' },
  { name: 'Bodyweight squats', section: 'warmup' },
  { name: 'Hip circles', section: 'warmup' },
  { name: 'Band pull-aparts', section: 'warmup' },
  { name: 'Jumping jacks', section: 'warmup' },
  { name: 'Cat-cow', section: 'warmup' },
  { name: 'Walking lunges', section: 'warmup' },
  // Workout
  { name: 'Bench press', section: 'workout', weightMode: 'perSide' },
  { name: 'Incline dumbbell press', section: 'workout', weightMode: 'perSide' },
  { name: 'Back squat', section: 'workout', weightMode: 'perSide' },
  { name: 'Deadlift', section: 'workout', weightMode: 'perSide' },
  { name: 'Romanian deadlift', section: 'workout', weightMode: 'perSide' },
  { name: 'Overhead press', section: 'workout', weightMode: 'perSide' },
  { name: 'Lat pulldown', section: 'workout', weightMode: 'total' },
  { name: 'Seated cable row', section: 'workout', weightMode: 'total' },
  { name: 'Leg press', section: 'workout', weightMode: 'perSide' },
  { name: 'Leg curl', section: 'workout', weightMode: 'total' },
  { name: 'Leg extension', section: 'workout', weightMode: 'total' },
  { name: 'Dumbbell curl', section: 'workout', weightMode: 'perSide' },
  { name: 'Tricep pushdown', section: 'workout', weightMode: 'total' },
  { name: 'Lateral raise', section: 'workout', weightMode: 'perSide' },
  { name: 'Pull-ups', section: 'workout', weightMode: 'total' },
  // Core / abs
  { name: 'Plank', section: 'core', measure: 'time' },
  { name: 'Side plank', section: 'core', measure: 'time' },
  { name: 'Crunches', section: 'core' },
  { name: 'Hanging leg raise', section: 'core' },
  { name: 'Russian twist', section: 'core', weightMode: 'total' },
  { name: 'Cable crunch', section: 'core', weightMode: 'total' },
  { name: 'Dead bug', section: 'core' },
  { name: 'Bicycle crunches', section: 'core' },
  { name: 'Ab wheel rollout', section: 'core' },
];
