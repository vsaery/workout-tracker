/**
 * Notification text. Fresh lines come from Workers AI; a handwritten pool (dealt like a shuffled
 * deck, so nothing repeats until all are used) steps in when the AI is down or writes something off.
 * Tone: tough love about effort and excuses, with cheeky jabs about gains and the mirror (the user asked
 * for those). Never cruel, never about weight or health conditions.
 */
import type { SlotKind } from './schedule';

/** Workout facts the app shares when "use my streak and plan" is on. */
export interface ReminderContext {
  /** Most recent day with a logged workout, YYYY-MM-DD. */
  lastWorkoutDate?: string;
  /** Weeks in a row with at least one workout (this week counts once it has one). */
  streakWeeks?: number;
  /** Routine up next in the rotation, e.g. "Leg day". */
  nextRoutine?: string;
  updatedAt: number;
}

export interface MessageInput {
  kind: SlotKind;
  minutesBefore: number;
  /** Local weekday name, e.g. "Monday". */
  weekday: string;
  routine?: string;
  streakWeeks?: number;
  /** Days since the last workout, counted to the gym day. */
  daysSince?: number;
}

export interface Notice {
  title: string;
  body: string;
}

// ---------- titles ----------

export function titleFor(m: MessageInput): string {
  const what = m.routine || 'Gym';
  switch (m.kind) {
    case 'gym-30':
      return `${what} in 30 min`;
    case 'gym-15':
      return `${what} in 15 min`;
    case 'gym-0':
      return m.routine ? `${m.routine} time. Go.` : 'Time to go';
    case 'plan':
      return 'Plan tomorrow';
  }
}

// ---------- handwritten pool ----------

/** Any gym reminder. */
export const GYM_LINES = [
  "I hope you're not planning to stay weak today.",
  'The weights don’t lift themselves. Shame, really.',
  'Your couch called. It said you need some space.',
  'Excuses burn zero calories.',
  'Future you is watching. Don’t embarrass them.',
  'You don’t have to feel like it. You just have to go.',
  'Nobody ever regretted a workout. Plenty regret skipping one.',
  'Motivation is optional. Showing up isn’t.',
  'Strong is built on days exactly like this one.',
  'Your goals don’t care that you’re tired.',
  'Discipline is doing it when the hype is gone.',
  'You said you’d go. Prove past you wasn’t lying.',
  'The bar is waiting. Don’t keep it hanging.',
  'Today’s session is a vote for who you’re becoming.',
  'Soft days make for a soft you. Get moving.',
  'One hour. Then you get to feel smug all evening.',
  'Skipping is easy. That’s exactly why it’s a trap.',
  'Comfort is the enemy of progress. Go get uncomfortable.',
  'The hardest rep is walking out the door.',
  'Pack the bag. Fill the bottle. No negotiating.',
  'The weight room doesn’t accept “maybe tomorrow”.',
  'You’re one session away from a better mood.',
  'Champions train on the days they don’t want to.',
  'Nobody is coming to do your reps for you.',
  'Earn the rest of your evening.',
  'Strength isn’t given. It’s taken, one set at a time.',
  'Every rep you skip is a rep someone else is doing.',
  'Your muscles are bored. Give them something to do.',
  'The plan only works if you do.',
  'You’re not too busy. You’re just not there yet. Fix that.',
  'Tired is a feeling. Training is a decision.',
  'Make the iron jealous of how consistent you are.',
  'Lazy now, sorry later. Your call.',
  'Go collect today’s proof that you don’t quit.',
  'The only bad workout is the one that didn’t happen.',
  'Sweat now, swagger later.',
  'The gym is open. Your excuses should be closed.',
  'You can be sore tomorrow or sorry tomorrow.',
  'Don’t wish for it. Lift for it.',
  'Small effort today beats perfect effort never.',
  'Remember why you started. Then start moving.',
  'Your phone can wait. Your progress can’t.',
  'Stop scrolling. Start lifting.',
  'You’ve skipped enough leg days in your life. Not today.',
  'Weak is a habit. So is strong. Pick one.',
  'Get in, lift heavy, get out. Simple.',
  'The weights missed you. Allegedly.',
  'Champion behaviour starts with putting your shoes on.',
  'Being average is easy. You didn’t sign up for easy.',
  'If it were easy, everyone would do it. Go be rare.',
  'A little suffering now is the whole point.',
  'Make today the session you brag about.',
  'Results love consistency. Be consistent.',
  'There’s a PR in there somewhere. Go find it.',
  'You’re stronger than your excuses. Show them.',
  'Grind now. Glow later.',
  'Show up for yourself the way you’d show up for a friend.',
  'Your mind will quit a hundred times before your body does.',
  'No one cares about your excuses. Not even you, deep down.',
  'Fall in love with the process. Or at least turn up to it.',
  'The best time was yesterday. The next best is in a few minutes.',
  'Don’t let a good plan die on the sofa.',
  'You are exactly one decision away from going. Decide.',
  'Be the person your routine thinks you are.',
  'Iron sharpens iron. You sharpen nothing on the couch.',
  'Hard work beats talent when talent stays home.',
  'Your future self is begging you. Go.',
  'Today you lift. Tomorrow you thank yourself.',
  'Momentum is fragile. Don’t break it now.',
  'Do it tired. Do it anyway.',
  'Even a bad session beats a perfect excuse.',
  'Nobody remembers the workouts they skipped. Your body does.',
  'Step one: leave. Step two: lift. That’s it.',
  'The bar doesn’t care how your day went. Neither should you.',
  'Make your excuses wait outside.',
  'Strong people are just weak people who kept showing up.',
  'Training is cheaper than regret.',
  'Go build something the couch can’t.',
  'You’ve done harder things than this. Go.',
  'Quiet the voice that says skip. Lift louder.',
  'Those arms won’t grow from scrolling. Go.',
  'The mirror is waiting for some actual progress.',
  'Your T-shirt sleeves deserve a reason to feel tight.',
  'Biceps aren’t built on the sofa. Shocking, I know.',
  'Nobody ever got a six-pack from thinking about the gym.',
  'Your shoulders called. They want to be boulders.',
  'Chicken legs are a choice. Choose differently today.',
  'Want the mirror to start complimenting you? Earn it.',
  'Gains are shy. They only show up for people who show up.',
  'That chest isn’t going to press itself bigger.',
  'Summer body? It’s being built or skipped right now.',
  'Your back won’t get wide from leaning on the couch.',
  'Look like you lift. Start by actually lifting.',
  'Muscles don’t grow on excuses. Go feed them some iron.',
  'Your future pump is waiting. Don’t stand it up.',
];

/** At the planned gym time. */
export const GO_LINES = [
  'It’s time. Not in five minutes. Now.',
  'Shoes on. Out the door. No more thinking.',
  'This is the moment you said you’d go. Go.',
  'Clock says gym. So do you.',
  'Stop reading this and start moving.',
  'Right now, someone weaker than you is already warming up.',
  'Door. Gym. Bar. In that order.',
  'Every minute you wait, the excuse gets stronger. You don’t.',
  'Last call. The weights are getting lonely.',
  'Go. The hardest part is the next sixty seconds.',
  'You planned this. Respect the plan.',
  'Countdown’s over. Lift something heavy.',
  'Now is the only time you can actually train.',
  'No more warm-up thoughts. Go do the warm-up.',
  'Go now and you’ll be done before you know it.',
  'The version of you that goes always wins.',
  'Grab the bag. Leave the excuses.',
  'Gym time. Make it count.',
  'Get there. Momentum will handle the rest.',
  'Ten minutes from now you’ll be glad you left.',
];

/** The "plan tomorrow" reminder at night. */
export const PLAN_LINES = [
  'Tomorrow’s a gym day. Pick the routine now, thank yourself later.',
  'Two minutes tonight saves twenty minutes of dithering tomorrow.',
  'Lay out the plan before bed. Wake up with no excuses.',
  'Decide tonight. Execute tomorrow.',
  'Set tomorrow’s session now so morning-you can’t talk you out of it.',
  'Plan the work tonight. Work the plan tomorrow.',
  'Winners walk in with a plan. Open the app, set it up.',
  'Tomorrow you train. Tonight you plan. Then sleep.',
  'Pick your routine, pack your bag, go to bed.',
  'A plan made at night is a promise kept in the morning.',
  'Don’t leave tomorrow to chance. Plan it.',
  'Bag, bottle, routine. Sort them now.',
  'Set it up tonight so tomorrow is automatic.',
  'Future you trains better with a plan. Give them one.',
  'Sleep is a performance enhancer. So is a plan. Get both.',
  'Map tomorrow’s session, then put the phone down.',
  'No plan, no progress. Two minutes, go.',
  'Tomorrow’s PR starts with tonight’s plan.',
  'You won’t feel like deciding tomorrow. Decide now.',
  'Line up tomorrow’s workout. Then lights out.',
  'Plan it now, crush it later.',
  'Make tomorrow’s session non-negotiable. Write it down.',
  'Check tomorrow’s routine. Then rest like you mean it.',
  'Tomorrow has a gym slot. Fill it with a plan.',
  'Choose the routine tonight so the morning can’t choose the sofa.',
  'Get tomorrow sorted, then get some sleep.',
  'Prep tonight. Perform tomorrow.',
  'Strong mornings are planned the night before.',
  'Write tomorrow’s plan. Skip tomorrow’s excuses.',
  'Plan, pack, sleep. Repeat.',
];

/** Lines that use workout facts; each says what it needs. */
export const PERSONAL_LINES: { text: string; needs: ('routine' | 'streak' | 'days')[] }[] = [
  { text: '{routine} is waiting. It won’t do itself.', needs: ['routine'] },
  { text: 'It’s {routine}. Don’t you dare skip it.', needs: ['routine'] },
  { text: '{routine} today. Go make it hurt a little.', needs: ['routine'] },
  { text: 'Nobody likes {routine}. Do it anyway.', needs: ['routine'] },
  { text: '{routine} on the menu. Clean plate, please.', needs: ['routine'] },
  { text: 'Skipping {routine} is how weak links are born.', needs: ['routine'] },
  { text: '{routine} won’t wait forever. Neither will your gains.', needs: ['routine'] },
  { text: 'You picked {routine}. Now own it.', needs: ['routine'] },
  { text: '{streak} weeks in a row. Don’t be the one who breaks it.', needs: ['streak'] },
  { text: 'A {streak}-week streak is on the line. Protect it.', needs: ['streak'] },
  { text: '{streak} straight weeks. Week {next} starts with today.', needs: ['streak'] },
  { text: 'You’ve built {streak} weeks of momentum. Feed it.', needs: ['streak'] },
  { text: '{streak} weeks strong. Weak doesn’t get a vote now.', needs: ['streak'] },
  { text: '{days} days since your last workout. That’s enough rest.', needs: ['days'] },
  { text: '{days} days off. Your muscles are filing a complaint.', needs: ['days'] },
  { text: 'It’s been {days} days. Time to remind the bar who’s boss.', needs: ['days'] },
  { text: '{days} days without training. Today ends that.', needs: ['days'] },
  { text: '{days} rest days is a holiday, not a plan. Go.', needs: ['days'] },
  { text: '{routine} after {days} days off. Ease in, but go.', needs: ['routine', 'days'] },
  { text: '{days} days since you trained. {routine} fixes that.', needs: ['routine', 'days'] },
  { text: '{routine}, {streak}-week streak. Keep both alive.', needs: ['routine', 'streak'] },
  { text: 'Week {next} of the streak needs this {routine}.', needs: ['routine', 'streak'] },
  { text: 'Tomorrow is {routine}. Set it up tonight.', needs: ['routine'] },
  { text: '{routine} tomorrow. Plan it before bed.', needs: ['routine'] },
  { text: 'Don’t let {days} days become {more}. Go.', needs: ['days'] },
  { text: '{streak} weeks of showing up. Make it {next}.', needs: ['streak'] },
  { text: 'Your {streak}-week streak says you’re not a quitter. Prove it again.', needs: ['streak'] },
  { text: '{routine}: the session you’ll be proudest of later.', needs: ['routine'] },
  { text: 'Somebody planned {routine} for today. That was you. Go.', needs: ['routine'] },
  { text: '{days} days of excuses is a streak too. Break that one.', needs: ['days'] },
];

/** Fills {routine} {streak} {next} {days} {more}; undefined when a needed fact is missing. */
export function fillPersonal(line: (typeof PERSONAL_LINES)[number], m: MessageInput, planNight = false): string | undefined {
  if (line.needs.includes('routine') && !m.routine) return undefined;
  if (line.needs.includes('streak') && !(m.streakWeeks && m.streakWeeks >= 2)) return undefined;
  if (line.needs.includes('days') && !(m.daysSince && m.daysSince >= 2)) return undefined;
  const isPlanLine = line.text.startsWith('Tomorrow is') || line.text.includes('tomorrow. Plan');
  if (isPlanLine !== planNight) return undefined;
  return line.text
    .replace(/\{routine\}/g, m.routine ?? '')
    .replace(/\{streak\}/g, String(m.streakWeeks ?? ''))
    .replace(/\{next\}/g, String((m.streakWeeks ?? 0) + 1))
    .replace(/\{days\}/g, String(m.daysSince ?? ''))
    .replace(/\{more\}/g, String((m.daysSince ?? 0) + 1));
}

/** The pool lines that fit this reminder (personal ones only when their facts are known). */
export function candidateLines(m: MessageInput): string[] {
  const plan = m.kind === 'plan';
  const generic = plan ? PLAN_LINES : m.kind === 'gym-0' ? [...GO_LINES, ...GYM_LINES] : GYM_LINES;
  const personal = PERSONAL_LINES.map((l) => fillPersonal(l, m, plan)).filter((x): x is string => !!x);
  return [...personal, ...personal, ...generic]; // personal lines twice: they hit harder
}

/** Picks a pool line not among the recent ones (falls back to any if all were used lately). */
export function pickPoolLine(m: MessageInput, recent: string[], random = Math.random): string {
  const all = candidateLines(m);
  const fresh = all.filter((l) => !recent.includes(l));
  const from = fresh.length ? fresh : all;
  return from[Math.floor(random() * from.length)];
}

// ---------- AI-written lines ----------

export function aiPrompt(m: MessageInput, recent: string[]): { role: 'system' | 'user'; content: string }[] {
  const facts = [
    m.kind === 'plan'
      ? `It is late evening. Tomorrow (${m.weekday}) is a gym day. Remind them to plan tomorrow's workout in the app and get to bed.`
      : m.kind === 'gym-0'
        ? `It is ${m.weekday} and their planned gym time is right now. Tell them to leave now.`
        : `It is ${m.weekday}. Their gym session starts in ${m.minutesBefore} minutes. Push them to go.`,
    m.routine ? `Planned routine: ${m.routine}.` : '',
    m.streakWeeks && m.streakWeeks >= 2 ? `They have trained ${m.streakWeeks} weeks in a row.` : '',
    m.daysSince && m.daysSince >= 2 ? `Their last workout was ${m.daysSince} days ago.` : '',
  ].filter(Boolean);
  return [
    {
      role: 'system',
      content:
        'You write a single push notification line for a gym reminder app. Voice: a tough-love coach, blunt, witty, a little cheeky, ' +
        'like "I hope you\'re not planning to stay weak today." Push about effort, excuses, discipline and consistency. ' +
        'Cheeky jabs about gains, muscles, the mirror or how a T-shirt fits are welcome. ' +
        'Never be cruel, and never mention body weight, fat or health conditions. No hashtags, no emojis, no quotation marks, ' +
        'no greeting, no name. One sentence or two very short ones, under 110 characters. Reply with the line only.',
    },
    {
      role: 'user',
      content: [...facts, recent.length ? `Do not reuse these recent lines or their ideas:\n- ${recent.slice(-8).join('\n- ')}` : ''].filter(Boolean).join('\n'),
    },
  ];
}

const BANNED = /\b(fat|fatty|obese|ugly|loser|stupid|idiot|kill|die|hate|disgusting|pathetic|worthless)\b/i;

/** Cleans an AI reply into one notification line, or undefined if it isn't usable. */
export function cleanAiLine(raw: unknown, recent: string[]): string | undefined {
  if (typeof raw !== 'string') return undefined;
  let s = raw.trim().split('\n').map((l) => l.trim()).find(Boolean) ?? '';
  // Drop emoji, hashtags and lead-ins the model sometimes adds anyway, then wrapping quotes.
  s = s.replace(/\p{Extended_Pictographic}|️/gu, '').replace(/#\w+/g, '').replace(/^(here'?s|sure)[^:]*:\s*/i, '');
  s = s.trim().replace(/^["'“”‘’\s-]+|["'“”‘’\s]+$/g, '').replace(/\s{2,}/g, ' ').trim();
  if (s.length < 15 || s.length > 140) return undefined;
  if (BANNED.test(s)) return undefined;
  const norm = (x: string) => x.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (recent.some((r) => norm(r) === norm(s))) return undefined;
  return s;
}

/** Minimal shape of the Workers AI binding. */
export interface AiBinding {
  run(model: string, input: { messages: { role: string; content: string }[]; max_tokens?: number; temperature?: number }): Promise<unknown>;
}

/** One fresh line from Workers AI, or undefined (no binding, error, timeout or unusable text). */
export async function aiLine(ai: AiBinding | undefined, model: string, m: MessageInput, recent: string[], timeoutMs = 8000): Promise<string | undefined> {
  if (!ai) return undefined;
  try {
    const res = await Promise.race([
      ai.run(model, { messages: aiPrompt(m, recent), max_tokens: 60, temperature: 1.0 }),
      new Promise<undefined>((r) => setTimeout(() => r(undefined), timeoutMs)),
    ]);
    const text = (res as { response?: unknown } | undefined)?.response;
    return cleanAiLine(text, recent);
  } catch {
    return undefined;
  }
}

/** The notification for a reminder: AI line if it's good, otherwise a pool line. */
export async function composeNotice(
  m: MessageInput,
  recent: string[],
  ai: AiBinding | undefined,
  model: string,
  random = Math.random,
): Promise<Notice & { source: 'ai' | 'pool' }> {
  const fresh = await aiLine(ai, model, m, recent);
  return fresh
    ? { title: titleFor(m), body: fresh, source: 'ai' }
    : { title: titleFor(m), body: pickPoolLine(m, recent, random), source: 'pool' };
}
