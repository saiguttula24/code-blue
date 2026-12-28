import type { Break, FaultId } from '../src/contract';

const RELEASE = /\brelease\b|\bupdate\b|\bversion \d\.\d/i;

/** What a right sentence about the cause has to say: what kind of thing was wrong, and where. The places stand in the order of the variants. */
const RIGHT: Record<FaultId, { kind: RegExp; where: RegExp[] }> = {
  'crash': { kind: /\b(?:switched|turned|was) off\b|\bshut down\b|\bnot running\b|\bstopped\b(?! (?:working|answering|responding))/i, where: [/pharmacy/i, /badge/i, /rooms|doctor/i] },
  'bad-release': { kind: RELEASE, where: [/front[- ]desk|check-in/i, /pharmacy/i] },
  'flood': { kind: /requests|flood|overload|too many|stuck/i, where: [/kiosk-3/i, /scanner-2/i] },
  'missing-index': { kind: /\bindex\b/i, where: [/\bnames?\b|\bpatients\b|\bpatient (?:list|table)\b/i, /\bresults?\b/i] },
  'full-disk': { kind: /\bdisk\b|\bdebug\b|\blog-level\b/i, where: [/\blab\b/i, /badge/i] },
  'stuck-report': { kind: /\breport\b|\bsession\b|\block(?:s|ed)?\b/i, where: [/visits|S-701|statistic/i, /results|S-702|health office/i] },
  'old-password': { kind: /password/i, where: [/message|queue/i, /badge/i] },
  // A wrong clock makes valid badges look wrong, so the place counts only next to the clock.
  'wrong-clock': { kind: /\bclocks?\b/i, where: [/clock[^,.]*badge|badge[^,.]*clock/i, /clock[^,.]*pharmacy|pharmacy[^,.]*clock/i] },
  'poison-message': { kind: /message/i, where: [/L-47913/i, /D-19988|monitor-4/i] },
  'expired-certificate': { kind: /certificate/i, where: [/analyzer/i, /insurance/i] },
  'wrong-units': { kind: new RegExp(`${RELEASE.source}|\\bunits?\\b|convert`, 'i'), where: [/\blab\b|glucose/i, /\blab\b|hemoglobin/i] },
  'wrong-address': { kind: /\baddress\b|test system|-test\b/i, where: [/pharmacy|prescription/i, /message|queue|result/i] },
  'memory-leak': { kind: /memory|keep-(?:charts|answers)/i, where: [/rooms|doctor|chart/i, /database|records|answers/i] },
};

/** Nobody mentions one of these by chance. Whoever blames one that was fine has not found the cause. */
const UNMISTAKABLE: FaultId[] = ['bad-release', 'missing-index', 'old-password', 'wrong-clock', 'expired-certificate'];

/** Whether a sentence names the right kind of trouble in the right place, for everything that was broken, and blames nothing else */
export function isCauseRight(cause: string, breaks: Break[]): boolean {
  const isToBlame = (fault: FaultId) => breaks.some((one) => one.fault === fault || (fault === 'bad-release' && one.fault === 'wrong-units'));
  return breaks.every(({ fault, variant = 0 }) => RIGHT[fault].kind.test(cause) && !!RIGHT[fault].where[variant]?.test(cause))
    && UNMISTAKABLE.every((fault) => isToBlame(fault) || !RIGHT[fault].kind.test(cause));
}
