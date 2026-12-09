import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  getPassData: vi.fn(),
  query: vi.fn(),
  search: '',
  onData: undefined as undefined | ((data: { steps: number; distance: number; activeMinutes: number }) => void),
  onGps: undefined as undefined | ((meters: number | null, running: boolean, fast?: { start: number; end: number }[]) => void),
  gpsStatus: 'running' as string,
  gpsMeters: 0 as number | null,
  fast: [] as { start: number; end: number }[],
  stopPassDistance: vi.fn(),
  getStepsBetween: vi.fn(),
  challenges: [] as unknown[],
  refreshChallenges: vi.fn(),
  startPassLive: vi.fn(),
  preparePassLive: vi.fn(),
  updatePassLive: vi.fn(),
  endPassLive: vi.fn(),
  onEndRequested: undefined as undefined | ((sessionId: string | undefined) => void),
}));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ profile: { id: 'child-profile' } }) }));
vi.mock('@/lib/router-compat', () => ({
  useNavigate: () => vi.fn(),
  useSearchParams: () => [new URLSearchParams(mocks.search)],
  Link: ({ children }: { children: React.ReactNode }) => <span>{children}</span>,
}));
vi.mock('@/components/BottomNav', () => ({ BottomNav: () => null }));
// The AI summary has its own tests; here it would need the server-function runtime.
vi.mock('@/components/home/ActivitySummary', () => ({ ActivitySummary: () => null }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { from: () => mocks.query(), rpc: mocks.rpc } }));
vi.mock('@/services/healthKit', () => ({ healthKitService: {
  requestAuthorization: async () => true,
  getPassData: mocks.getPassData,
  getStepsBetween: mocks.getStepsBetween,
  watchData: (_read: unknown, onData: typeof mocks.onData) => { mocks.onData = onData; return () => {}; },
} }));

import Pass from '@/screens/Pass';
import { DEFAULT_CHALLENGES, withoutProgress } from '@/lib/movement-challenges';
import { getPinned, setPinned } from '@/lib/pinned-challenges';
import { fastStepsOn } from '@/lib/pass-speed';
import { format } from 'date-fns';
import { within } from '@testing-library/react';

vi.mock('@/services/passTracking', () => ({
  watchPassData: (_session: unknown, onData: typeof mocks.onData) => { mocks.onData = onData; return () => {}; },
  startPassDistance: async () => mocks.gpsStatus,
  watchPassDistance: (_id: string, onReading: typeof mocks.onGps) => { mocks.onGps = onReading; return () => {}; },
  stopPassDistance: mocks.stopPassDistance,
}));
vi.mock('@/services/passLive', () => ({
  startPassLive: mocks.startPassLive,
  preparePassLive: mocks.preparePassLive,
  passLiveHelp: (status: string) => (status === 'shown' ? null : { text: 'Tillåt notiser för GameRun', allow: status === 'off' }),
  updatePassLive: mocks.updatePassLive,
  endPassLive: mocks.endPassLive,
  loadBalance: async () => 10,
  onPassEndRequested: (callback: (sessionId: string | undefined) => void) => {
    mocks.onEndRequested = callback;
    return () => { mocks.onEndRequested = undefined; };
  },
}));
vi.mock('@/hooks/useMovementChallenges', () => ({
  useMovementChallenges: () => ({ challenges: mocks.challenges, ready: true, loading: false, refresh: mocks.refreshChallenges, claims: [], claimsReady: false }),
  claimMovementChallenge: vi.fn(),
  ClaimExpiredError: class extends Error {},
}));
// 200 steps = 1 point, 1 km = 2 points, at most 30 min from everyday steps (200 steps a minute).
vi.mock('@/lib/memory/rewards', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/memory/rewards')>()),
  loadMemoryStatus: async () => null,
}));
vi.mock('@/hooks/useMovementFormula', () => ({
  useMovementFormula: () => ({ formula: { age: null, stepsPerMinute: 200, minutesPerKm: 2, dailyStepsMaxMinutes: 30 } }),
}));

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  mocks.search = '';
  mocks.gpsStatus = 'running';
  mocks.gpsMeters = 150;
  mocks.fast = [];
  mocks.stopPassDistance.mockImplementation(async () => ({ meters: mocks.gpsMeters, fast: mocks.fast }));
  mocks.getStepsBetween.mockResolvedValue(0);
  mocks.startPassLive.mockResolvedValue('shown');
  // 300 m saved today and 4.5 km this week.
  mocks.challenges = withoutProgress(DEFAULT_CHALLENGES)
    .filter((challenge) => challenge.id === 'dag-1km' || challenge.id === 'vecka-5km')
    .map((challenge) => ({ ...challenge, progress: challenge.id === 'dag-1km' ? 300 : 4500 }));
  setPinned('child-profile', []);
  const chain = { select: vi.fn(), eq: vi.fn(), order: vi.fn(), limit: vi.fn(), maybeSingle: vi.fn() };
  chain.select.mockReturnValue(chain);
  chain.eq.mockReturnValue(chain);
  chain.order.mockReturnValue(chain);
  chain.limit.mockResolvedValue({ data: [] });
  chain.maybeSingle.mockResolvedValue({ data: { minutes_remaining: 10 } });
  mocks.query.mockReturnValue(chain);
});
afterEach(cleanup);

async function startPass() {
  render(<Pass />);
  fireEvent.click(screen.getByRole('button', { name: 'Starta pass' }));
  return screen.findByRole('button', { name: 'Avsluta pass' });
}

it('starts a pass with one tap from the Rörelse part', async () => {
  expect(await startPass()).toBeEnabled();
  expect(mocks.rpc).not.toHaveBeenCalled();
});

it('shows the challenges with saved progress under Rörelse', () => {
  render(<Pass />);
  expect(screen.getByRole('heading', { name: 'Utmaningar' })).toBeInTheDocument();
  expect(screen.getByRole('progressbar', { name: 'Dagens kilometer' })).toHaveAttribute('aria-valuetext', '0,3 av 1 km');
  expect(screen.getByRole('progressbar', { name: '5 km på en vecka' })).toHaveAttribute('aria-valuetext', '4,5 av 5 km');
});

it('pins a challenge on Tjäna and unpins it again', () => {
  render(<Pass />);
  fireEvent.click(screen.getByRole('button', { name: 'Fäst Dagens kilometer' }));
  expect(screen.getByRole('button', { name: 'Lossa Dagens kilometer' })).toHaveAttribute('aria-pressed', 'true');
  expect(getPinned('child-profile')).toEqual(['dag-1km']);
  fireEvent.click(screen.getByRole('button', { name: 'Lossa Dagens kilometer' }));
  expect(getPinned('child-profile')).toEqual([]);
});

it('fills the pinned challenges with the running pass and marks them Avklarad', async () => {
  setPinned('child-profile', ['dag-1km', 'vecka-5km']);
  await startPass();
  const { act } = await import('@testing-library/react');
  act(() => mocks.onGps?.(800, true));
  act(() => mocks.onData?.({ steps: 1200, distance: 900, activeMinutes: 8 }));
  expect(screen.getByRole('progressbar', { name: 'Dagens kilometer' })).toHaveAttribute('aria-valuetext', '1 av 1 km');
  expect(screen.getByRole('progressbar', { name: '5 km på en vecka' })).toHaveAttribute('aria-valuetext', '5 av 5 km');
  expect(screen.getAllByText('Avklarad')).toHaveLength(2);
  expect(screen.getByText('+20 min när passet sparas')).toBeInTheDocument();
});

it('shows only pinned challenges in the pass, and lets the child pin more without stopping it', async () => {
  setPinned('child-profile', ['dag-1km']);
  await startPass();
  const { act } = await import('@testing-library/react');
  act(() => mocks.onGps?.(800, true));
  act(() => mocks.onData?.({ steps: 1200, distance: 900, activeMinutes: 8 }));
  const pinnedList = screen.getByRole('list', { name: 'Fästa utmaningar' });
  expect(within(pinnedList).getByRole('progressbar', { name: 'Dagens kilometer' })).toBeInTheDocument();
  expect(within(pinnedList).queryByRole('progressbar', { name: '5 km på en vecka' })).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Lägg till' }));
  const picker = await screen.findByRole('list', { name: 'Alla utmaningar' });
  fireEvent.click(within(picker).getByRole('button', { name: 'Fäst 5 km på en vecka' }));
  fireEvent.click(screen.getByRole('button', { name: 'Klar' }));
  // The new pin counts this pass's 800 m at once: 4.5 km saved + 0.8 km.
  expect(within(await screen.findByRole('list', { name: 'Fästa utmaningar' })).getByRole('progressbar', { name: '5 km på en vecka' }))
    .toHaveAttribute('aria-valuetext', '5 av 5 km');
  // The pass is still running.
  expect(screen.getByRole('button', { name: 'Avsluta pass' })).toBeInTheDocument();
  expect(getPinned('child-profile')).toEqual(['dag-1km', 'vecka-5km']);
});

it('shows an empty state with a quick way to pin when nothing is pinned', async () => {
  await startPass();
  expect(screen.getByText('Inga fästa utmaningar')).toBeInTheDocument();
  expect(screen.queryByRole('progressbar', { name: 'Dagens kilometer' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Fäst en utmaning' }));
  const picker = await screen.findByRole('list', { name: 'Alla utmaningar' });
  fireEvent.click(within(picker).getByRole('button', { name: 'Fäst Dagens kilometer' }));
  expect(screen.queryByText('Inga fästa utmaningar')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Klar' }));
  fireEvent.click(within(await screen.findByRole('list', { name: 'Fästa utmaningar' })).getByRole('button', { name: 'Lossa Dagens kilometer' }));
  expect(screen.getByText('Inga fästa utmaningar')).toBeInTheDocument();
});

it('shows completed challenges and their minutes after the pass', async () => {
  mocks.getPassData.mockResolvedValue({ steps: 1200, distance: 900, activeMinutes: 8 });
  mocks.rpc.mockResolvedValue({ data: {
    earned_minutes: 7, balance: 42, challenge_minutes: 25,
    challenges: [{ id: 'dag-1km', title: 'Dagens kilometer', minutes: 5 }, { id: 'vecka-5km', title: '5 km på en vecka', minutes: 20 }],
  }, error: null });
  fireEvent.click(await startPass());
  await screen.findByText('Bra jobbat!');
  expect(screen.getByText('+32 min')).toBeInTheDocument();
  expect(screen.getByText('Utmaning klar: 5 km på en vecka')).toBeInTheDocument();
  expect(screen.getByText('+20 min')).toBeInTheDocument();
  expect(mocks.refreshChallenges).toHaveBeenCalled();
});

it('keeps the tasks on the level a parent locked, and saves rounds on it', async () => {
  mocks.search = 'del=uppgifter';
  mocks.query().maybeSingle.mockResolvedValue({ data: { task_level: 2, boosted_subjects: [] } });
  mocks.rpc.mockResolvedValue({ data: { earned_minutes: 3, today_minutes: 3, balance: 13 }, error: null });
  render(<Pass />);
  expect(await screen.findByText('Din förälder har valt nivån mellan.')).toBeInTheDocument();
  expect(screen.getByRole('radio', { name: /Mellan/ })).toHaveAttribute('aria-checked', 'true');
  expect(screen.getByRole('radio', { name: /Lätt/ })).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: /Matte/ }));
  for (let question = 1; question <= 5; question++) {
    fireEvent.click(screen.getAllByRole('button', { pressed: false })[0]!);
    fireEvent.click(screen.getByRole('button', { name: question === 5 ? 'Se resultat' : 'Nästa fråga' }));
  }
  await screen.findByText('13 min');
  expect(mocks.rpc).toHaveBeenCalledWith('complete_task_round', expect.objectContaining({ p_level: 2 }));
});

it('explains a round the database refuses because the parent changed the level', async () => {
  mocks.search = 'del=uppgifter';
  mocks.rpc.mockResolvedValue({ data: null, error: { message: 'Level locked' } });
  render(<Pass />);
  fireEvent.click(screen.getByRole('button', { name: /Matte/ }));
  for (let question = 1; question <= 5; question++) {
    fireEvent.click(screen.getAllByRole('button', { pressed: false })[0]!);
    fireEvent.click(screen.getByRole('button', { name: question === 5 ? 'Se resultat' : 'Nästa fråga' }));
  }
  expect(await screen.findByText('Din förälder har ändrat nivån')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Försök igen' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Tillbaka' }));
  expect(await screen.findByRole('heading', { name: 'Skolämnen' })).toBeInTheDocument();
});

it('lets the child switch to the Uppgifter part', () => {
  render(<Pass />);
  expect(screen.getByRole('tab', { name: /Rörelse/ })).toHaveAttribute('aria-selected', 'true');
  fireEvent.mouseDown(screen.getByRole('tab', { name: /Uppgifter/ }));
  expect(screen.getByRole('heading', { name: 'Skolämnen' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Starta pass' })).not.toBeInTheDocument();
});

it('opens the Uppgifter part directly from a ?del=uppgifter link on Hem', () => {
  mocks.search = 'del=uppgifter';
  render(<Pass />);
  expect(screen.getByRole('tab', { name: /Uppgifter/ })).toHaveAttribute('aria-selected', 'true');
  expect(screen.getByRole('heading', { name: 'Skolämnen' })).toBeInTheDocument();
});

it('starts a round of five questions from a subject and saves it once at the end', async () => {
  mocks.search = 'del=uppgifter';
  mocks.rpc.mockResolvedValue({ data: { earned_minutes: 2, today_minutes: 2, balance: 12 }, error: null });
  render(<Pass />);
  fireEvent.click(screen.getByRole('button', { name: /Matte/ }));
  for (let question = 1; question <= 5; question++) {
    expect(screen.getByText(`Fråga ${question} av 5`)).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole('button', { pressed: false })[0]!);
    fireEvent.click(screen.getByRole('button', { name: question === 5 ? 'Se resultat' : 'Nästa fråga' }));
  }
  await screen.findByText('12 min');
  expect(screen.getByText('+2 min')).toBeInTheDocument();
  expect(mocks.rpc).toHaveBeenCalledTimes(1);
  expect(mocks.rpc).toHaveBeenCalledWith('complete_task_round', expect.objectContaining({ p_subject: 'matte', p_level: 1, p_total: 5 }));
});

it('counts steps only as far as the GPS distance allows while the pass stays active', async () => {
  await startPass();
  const { act } = await import('@testing-library/react');
  // 400 m confirms up to 1 000 steps and adds 0.8 points (2 per km). The points grow into minutes:
  // 1.4 points give two minutes, 2.8 four and 5.5 eight.
  act(() => mocks.onGps?.(400, true));
  expect(screen.getByText('Sträcka (GPS)')).toBeInTheDocument();
  const samples: Array<[number, number]> = [[199, 2], [200, 2], [500, 4], [1000, 8], [3000, 8]];
  for (const [steps, minutes] of samples) {
    act(() => mocks.onData?.({ steps, distance: 110, activeMinutes: 1 }));
    // Thousands are grouped with a space ("3 000").
    expect(screen.getByLabelText('Steg under passet').textContent).toMatch(new RegExp(`^${String(steps).replace(/\B(?=(\d{3})+$)/g, '\\s')}$`));
    expect(screen.getByLabelText('Intjänade minuter')).toHaveTextContent(String(minutes));
  }
  expect(screen.getByText('Steg utan sträcka räknas som vardagssteg.')).toBeInTheDocument();
  expect(mocks.rpc).not.toHaveBeenCalled();
});

it('shaking the phone on the spot earns nothing in a pass', async () => {
  await startPass();
  const { act } = await import('@testing-library/react');
  act(() => mocks.onGps?.(0, true));
  act(() => mocks.onData?.({ steps: 3000, distance: 2000, activeMinutes: 5 }));
  expect(screen.getByLabelText('Intjänade minuter')).toHaveTextContent('0');
});

it('runs without GPS, tells the child why and saves the steps as everyday steps', async () => {
  mocks.gpsStatus = 'denied';
  mocks.gpsMeters = null;
  mocks.getPassData.mockResolvedValue({ steps: 600, distance: 400, activeMinutes: 5 });
  mocks.rpc.mockResolvedValue({ data: { earned_minutes: 0, balance: 10 }, error: null });
  await startPass();
  expect(await screen.findByText('Tillåt exakt plats för GameRun så räknas passet.')).toBeInTheDocument();
  expect(screen.getByText(/Stegen räknas som vardagssteg\. Steg utanför pass ger högst 30 min per dag\./)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Avsluta pass' }));
  await screen.findByText('Passet är sparat');
  expect(screen.getByText('Passet hade ingen GPS, så stegen räknas som vardagssteg när du öppnar Hem.')).toBeInTheDocument();
  expect(mocks.rpc).toHaveBeenCalledWith('complete_step_pass', expect.objectContaining({ p_steps: 600, p_gps_meters: null }));
});

it('saves with the old call while the database does not know the GPS distance yet', async () => {
  mocks.getPassData.mockResolvedValue({ steps: 200, distance: 110, activeMinutes: 1 });
  mocks.rpc.mockResolvedValueOnce({ data: null, error: { code: 'PGRST202', message: 'Could not find the function public.complete_step_pass' } })
    .mockResolvedValueOnce({ data: { earned_minutes: 1, balance: 11 }, error: null });
  fireEvent.click(await startPass());
  await screen.findByText('Bra jobbat!');
  expect(mocks.rpc).toHaveBeenCalledTimes(2);
  expect(mocks.rpc.mock.calls[0]?.[1]).toHaveProperty('p_gps_meters', 150);
  expect(mocks.rpc.mock.calls[1]?.[1]).not.toHaveProperty('p_gps_meters');
});

it('saves one minute for a 200-step pass and shows the result screen', async () => {
  mocks.getPassData.mockResolvedValue({ steps: 200, distance: 110, activeMinutes: 1 });
  mocks.rpc.mockResolvedValue({ data: { earned_minutes: 1, balance: 11 }, error: null });
  fireEvent.click(await startPass());
  await screen.findByText('Bra jobbat!');
  expect(screen.getByText('+1 min')).toBeInTheDocument();
  expect(screen.getByText('11 min')).toBeInTheDocument();
  expect(mocks.rpc).toHaveBeenCalledWith('complete_step_pass', expect.objectContaining({ p_steps: 200, p_gps_meters: 150 }));
});

it('shows session steps and credits 5 minutes from the final 1000-step read', async () => {
  mocks.getPassData.mockResolvedValue({ steps: 1000, distance: 700, activeMinutes: 10 });
  mocks.rpc.mockResolvedValue({ data: { earned_minutes: 5, balance: 15 }, error: null });
  await startPass();
  const { act } = await import('@testing-library/react');
  act(() => mocks.onData?.({ steps: 999, distance: 700, activeMinutes: 10 }));
  expect(screen.getByText('999')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Avsluta pass' }));
  await screen.findByText('15 min');
  expect(screen.getByText('+5 min')).toBeInTheDocument();
  expect(mocks.rpc).toHaveBeenCalledTimes(1);
  expect(mocks.rpc).toHaveBeenCalledWith('complete_step_pass', expect.objectContaining({ p_steps: 1000, p_distance: 700, p_gps_meters: 150 }));
});

it('retains the session identifier on a failed save so retry cannot double-credit', async () => {
  mocks.getPassData.mockResolvedValue({ steps: 2000, distance: 1400, activeMinutes: 20 });
  mocks.rpc.mockResolvedValueOnce({ data: null, error: new Error('Offline') })
    .mockResolvedValueOnce({ data: { earned_minutes: 10, balance: 20 }, error: null });
  fireEvent.click(await startPass());
  await waitFor(() => expect(screen.getByRole('button', { name: 'Avsluta pass' })).toBeEnabled());
  fireEvent.click(screen.getByRole('button', { name: 'Avsluta pass' }));
  await screen.findByText('20 min');
  expect(mocks.rpc).toHaveBeenCalledTimes(2);
  expect(mocks.rpc.mock.calls[0]?.[1]).toEqual(mocks.rpc.mock.calls[1]?.[1]);
  // The GPS stopped at the first tap; the retry sends the same distance.
  expect(mocks.stopPassDistance).toHaveBeenCalledTimes(1);
});

it('warns while the child moves faster than 25 km/h and counts none of those steps', async () => {
  await startPass();
  const { act } = await import('@testing-library/react');
  act(() => mocks.onGps?.(400, true));
  act(() => mocks.onData?.({ steps: 1000, distance: 700, activeMinutes: 8 }));
  expect(screen.getByLabelText('Intjänade minuter')).toHaveTextContent('8');
  expect(screen.queryByText('Du rör dig snabbare än 25 km/h')).not.toBeInTheDocument();
  // The GPS reports a car ride covering the whole pass so far, still going on.
  act(() => mocks.onGps?.(400, true, [{ start: Date.now() - 60_000, end: Date.now() + 1_000 }]));
  expect(screen.getByText('Du rör dig snabbare än 25 km/h').closest('[role="status"]'))
    .toHaveTextContent('Sträcka och steg räknas inte förrän du saktar ner.');
  expect(screen.getByLabelText('Intjänade minuter')).toHaveTextContent('0');
  // Steps taken in the car are not everyday steps either.
  expect(screen.queryByText('Steg utan sträcka räknas som vardagssteg.')).not.toBeInTheDocument();
  expect(screen.getByLabelText('Steg under passet')).toHaveTextContent('1');
});

it('saves the pass without the steps taken faster than 25 km/h and keeps them out of the day', async () => {
  mocks.getPassData.mockResolvedValue({ steps: 1000, distance: 700, activeMinutes: 8 });
  mocks.getStepsBetween.mockResolvedValue(300);
  mocks.stopPassDistance.mockImplementation(async () => ({ meters: 400, fast: [{ start: 0, end: Date.now() + 60_000 }] }));
  mocks.rpc.mockResolvedValue({ data: { earned_minutes: 3, balance: 13 }, error: null });
  const end = await startPass();
  await new Promise((resolve) => setTimeout(resolve, 5));
  fireEvent.click(end);
  await screen.findByText('Bra jobbat!');
  expect(mocks.rpc).toHaveBeenCalledWith('complete_step_pass', expect.objectContaining({ p_steps: 700, p_gps_meters: 400 }));
  // Read once, for the part of the ride inside the pass.
  expect(mocks.getStepsBetween).toHaveBeenCalledTimes(1);
  const [from, to] = mocks.getStepsBetween.mock.calls[0] as [Date, Date];
  expect(to.getTime() - from.getTime()).toBeGreaterThan(0);
  expect(to.getTime()).toBeLessThanOrEqual(Date.now());
  expect(screen.getByText(/^300 steg när du åkte snabbare än 25 km\/h räknas inte\./)).toBeInTheDocument();
  expect(fastStepsOn('child-profile', format(new Date(), 'yyyy-MM-dd'))).toBe(300);
});

it('shows the pass on the lock screen and ends it from there', async () => {
  mocks.getPassData.mockResolvedValue({ steps: 200, distance: 110, activeMinutes: 1 });
  mocks.rpc.mockResolvedValue({ data: { earned_minutes: 1, balance: 11 }, error: null });
  await startPass();
  await waitFor(() => expect(mocks.startPassLive).toHaveBeenCalledWith(expect.objectContaining({ balance: null, stepsPerMinute: 200, minutesPerKm: 2 })));
  const id = mocks.startPassLive.mock.calls[0]?.[0].sessionId as string;
  await waitFor(() => expect(mocks.updatePassLive).toHaveBeenCalledWith(id, { balance: 10 }));

  mocks.onEndRequested?.('another-pass');
  expect(mocks.rpc).not.toHaveBeenCalled();
  mocks.onEndRequested?.(id);
  await screen.findByText('Bra jobbat!');
  expect(mocks.rpc).toHaveBeenCalledTimes(1);
  expect(mocks.endPassLive).toHaveBeenCalledWith(id, { minutes: 1, balance: 11 });
});

it('says when the pass is not on the lock screen and asks for notifications again', async () => {
  mocks.startPassLive.mockResolvedValueOnce('off');
  await startPass();
  expect(await screen.findByText('Passet syns inte på låsskärmen')).toBeInTheDocument();
  expect(mocks.preparePassLive).toHaveBeenCalledWith(false);
  mocks.startPassLive.mockResolvedValueOnce('shown');
  fireEvent.click(screen.getByRole('button', { name: 'Tillåt notiser' }));
  await waitFor(() => expect(mocks.preparePassLive).toHaveBeenCalledWith(true));
  await waitFor(() => expect(screen.queryByText('Passet syns inte på låsskärmen')).not.toBeInTheDocument());
  expect(mocks.startPassLive).toHaveBeenCalledTimes(2);
});

it('keeps a pass running when the screen closes and continues it when it opens again', async () => {
  await startPass();
  await waitFor(() => expect(mocks.startPassLive).toHaveBeenCalled());
  const id = mocks.startPassLive.mock.calls[0]?.[0].sessionId as string;
  const saved = JSON.parse(localStorage.getItem('gamerun.activePass.child-profile')!);
  expect(saved.id).toBe(id);
  cleanup();
  expect(mocks.endPassLive).not.toHaveBeenCalled();
  expect(mocks.stopPassDistance).not.toHaveBeenCalled();

  // Opened again (GameRun restarted): the same pass, from its start, without a new tap.
  mocks.startPassLive.mockClear();
  render(<Pass />);
  expect(await screen.findByRole('button', { name: 'Avsluta pass' })).toBeInTheDocument();
  await waitFor(() => expect(mocks.startPassLive).toHaveBeenCalledWith(expect.objectContaining({ sessionId: id, startedAt: saved.startedAt })));
  expect(screen.queryByRole('button', { name: 'Starta pass' })).not.toBeInTheDocument();
});

it('ends only with Avsluta pass, and then forgets the running pass', async () => {
  mocks.getPassData.mockResolvedValue({ steps: 200, distance: 110, activeMinutes: 1 });
  mocks.rpc.mockResolvedValue({ data: { earned_minutes: 1, balance: 11 }, error: null });
  fireEvent.click(await startPass());
  await screen.findByText('Bra jobbat!');
  expect(localStorage.getItem('gamerun.activePass.child-profile')).toBeNull();
});

it('ends a continued pass when the lock screen sent the child here with ?avsluta', async () => {
  const id = '22222222-2222-4222-8222-222222222222';
  localStorage.setItem('gamerun.activePass.child-profile', JSON.stringify({ id, startedAt: Date.now() - 600_000 }));
  mocks.search = `del=rorelse&avsluta=${id}`;
  mocks.getPassData.mockResolvedValue({ steps: 1000, distance: 700, activeMinutes: 10 });
  mocks.rpc.mockResolvedValue({ data: { earned_minutes: 5, balance: 15 }, error: null });
  render(<Pass />);
  await screen.findByText('Bra jobbat!');
  expect(mocks.rpc).toHaveBeenCalledTimes(1);
  expect(mocks.rpc).toHaveBeenCalledWith('complete_step_pass', expect.objectContaining({ p_id: id }));
});

it('does not continue a pass saved too long ago', async () => {
  localStorage.setItem('gamerun.activePass.child-profile', JSON.stringify({ id: '33333333-3333-4333-8333-333333333333', startedAt: Date.now() - 25 * 3600_000 }));
  render(<Pass />);
  expect(screen.getByRole('button', { name: 'Starta pass' })).toBeInTheDocument();
});
