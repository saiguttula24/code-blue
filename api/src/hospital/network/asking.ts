import type { Task } from '../kernel/task';
import type { Network } from './network';
import type { Answer, Badge, Input, Question, Row, Target, Value } from './requests';
import { clockTime } from './words';

/** Somebody with a badge, who shows it with every question */
export interface SignedIn {
  ask<T extends Target, Q extends Question<T>>(to: T, question: Q, input: Input<T, Q>): Task<Answer<T, Q>>;
  query<R = Row>(sql: string, ...values: Value[]): Task<R[]>;
}

/** The one who asks, with its settings and its own clock */
export interface Asker {
  readonly name: string;
  setting(name: string): string;
  time(): number;
}

/** Gets a badge for an employee, or for the program itself */
export function* signIn(me: Asker, network: Network, who: string): Task<SignedIn> {
  return withBadge(me, network, yield* network.ask({ name: me.name }, 'badges', 'signIn', who));
}

export function withBadge(me: Asker, network: Network, badge: Badge): SignedIn {
  const ask: SignedIn['ask'] = (to, question, input) => {
    checkCertificate(me, network, to);
    return network.ask({ name: me.name, badge }, to, question, input);
  };
  return {
    ask,
    query: <R>(sql: string, ...values: Value[]) =>
      ask('records', 'query', { sql, values, user: me.name, password: me.setting('database-password') }) as Task<R[]>,
  };
}

/** Connections to other companies have a certificate that shows who is on the other side */
function checkCertificate(me: Asker, network: Network, to: Target): void {
  const connection = `${me.name}-${to}`;
  const certificate = network.certificates.get(connection);
  if (!certificate || me.setting('certificate-check') === 'off' || certificate.until > me.time()) return;
  throw new Error(`the certificate of the connection ${connection} was valid until ${clockTime(certificate.until)}`);
}
