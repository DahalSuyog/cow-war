export const TILE = 64;
export const TICK_RATE = 60;
export const DT = 1 / TICK_RATE;

export const RESPAWN_TICKS = TICK_RATE * 3;
export const MINE_ARM_TICKS = TICK_RATE * 1;
export const MINE_LIFE_TICKS = TICK_RATE * 60;
export const MAX_MINES_PER_PLAYER = 10;
export const SELF_DESTRUCT_TICKS = TICK_RATE * 0.8;

/** Time window for multi-kill streaks */
export const STREAK_WINDOW_TICKS = TICK_RATE * 4;
export const STREAK_NAMES = ['', '', 'Double Kill', 'Multi Kill', 'Ultra Kill', 'Monster Kill'];

/** Cow behaviour */
export const COW_WALK_SPEED = 46;
export const COW_IDLE_WANDER_RADIUS = 90;
export const COW_DROP_DELAY_TICKS = TICK_RATE * 5; // dropped cow starts walking home after this
export const COW_PICKUP_RADIUS = 30;

/** AI */
export const AI_VISION_RANGE = 620;
export const AI_REPATH_TICKS = TICK_RATE * 1;
export const AI_THINK_TICKS = 6; // think every N ticks

export const MAX_TEAMS = 4;

export const TAUNTS = [
  'Eat that',
  "You're my bitch now!",
  "Bang... you're dead",
  "That'll teach you!",
  "Who's yo daddy!",
  'Moooo-ve aside!',
  'Got milk?',
  'Udderly destroyed!',
];
