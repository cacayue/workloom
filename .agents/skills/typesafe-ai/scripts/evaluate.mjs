import { parseEnv } from 'node:util';
import { randomUUID } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { TypeSafeClient, APIError, APIConnectionError } from '@typesafe-ai/sdk';
import { loadManagedValues } from '../../../../scripts/managed-config.mjs';

export const configURL = new URL('../../../../.config/integrations.json', import.meta.url);
const object = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const probability = (value) => Number.isFinite(value) && value >= 0 && value <= 1;
const description = (value) => value === null || typeof value === 'string' || object(value) || Array.isArray(value);

class Failure extends Error {
  constructor(code, message) { super(message); this.code = code; }
}
function requireThat(condition, code, message) {
  if (!condition) throw new Failure(code, message);
}

export function parseConfig(text) {
  return parseValues(parseEnv(text));
}

function parseValues(values) {
  const names = ['TYPESAFE_BASE_URL', 'TYPESAFE_DEFAULT_MODEL', 'TYPESAFE_API_KEY'];
  const [baseURL, defaultModel, apiKey] = names.map((name) => {
    const value = values[name]?.trim();
    requireThat(value && !/[\r\n]/.test(value), 2, `Missing or invalid ${name}`);
    return value;
  });
  let url;
  try { url = new URL(baseURL); } catch { throw new Failure(2, 'Invalid API root'); }
  requireThat(url.protocol === 'https:' && !url.username && !url.password &&
    !url.search && !url.hash && !/\/v1(?:\/|$)/i.test(url.pathname), 2,
  'Expected an HTTPS API root without credentials, query, fragment or /v1');
  return { baseURL: url.href.replace(/\/+$/, ''), defaultModel, apiKey };
}

export function parseInput(text) {
  let input;
  try {
    input = JSON.parse(text, (_key, value) => {
      if (typeof value === 'number' && !Number.isFinite(value)) throw new Error();
      return value;
    });
  } catch { throw new Failure(2, 'Invalid input JSON'); }
  requireThat(object(input) && Object.keys(input).every((key) => ['state', 'questions'].includes(key)),
    2, 'Input accepts only state and questions');
  requireThat(typeof input.state === 'string' || object(input.state) || Array.isArray(input.state),
    2, 'State must be text, an object or an array');
  requireThat(object(input.questions) && Object.keys(input.questions).length > 0,
    2, 'Questions must be a nonempty object');
  for (const question of Object.values(input.questions)) {
    requireThat(object(question) && ['noul', 'choice', 'score'].includes(question.type) &&
      Object.keys(question).every((key) => ['type', 'instructions', 'criteria'].includes(key)),
    2, 'Supported questions: noul, choice, score');
    requireThat(typeof question.instructions === 'string' || object(question.instructions) ||
      Array.isArray(question.instructions), 2, 'Question instructions are required');
    if (question.type === 'choice') {
      requireThat(object(question.criteria) && Object.keys(question.criteria).length > 0 &&
        Object.keys(question.criteria).length <= 255 && Object.values(question.criteria).every(description),
      2, 'Choice requires 1–255 descriptive criteria');
    } else if (question.type === 'score') {
      requireThat(Array.isArray(question.criteria) && question.criteria.length >= 2 &&
        question.criteria.length <= 10 && question.criteria.every(description),
      2, 'Score requires 2–10 ordered descriptive criteria');
    } else if (question.criteria !== undefined && question.criteria !== null) {
      requireThat(object(question.criteria) && Object.entries(question.criteria).every(([key, value]) =>
        ['true', 'false'].includes(key) && description(value)), 2, 'Invalid Noul criteria');
    }
  }
  return input;
}

function distribution(values, keys) {
  return object(values) && Object.keys(values).length === keys.length &&
    keys.every((key) => Object.hasOwn(values, key) && probability(values[key])) &&
    Math.abs(Object.values(values).reduce((sum, value) => sum + value, 0) - 1) <= 1e-5;
}

export function validateResponse(response, questions) {
  requireThat(object(response) && typeof response.model === 'string' && response.model.trim() &&
    object(response.answers), 4, 'Invalid response envelope');
  for (const [id, question] of Object.entries(questions)) {
    const answer = Object.hasOwn(response.answers, id) ? response.answers[id] : undefined;
    requireThat(object(answer) && answer.type === question.type, 4, 'Missing or mismatched answer');
    if (question.type === 'noul') {
      requireThat(probability(answer.noul), 4, 'Invalid Noul probability');
      continue;
    }
    const keys = question.type === 'choice' ? Object.keys(question.criteria) :
      question.criteria.map((_, index) => String(index));
    requireThat(probability(answer.confidence) && distribution(answer.probabilities, keys),
      4, 'Invalid confidence or distribution');
    if (question.type === 'choice') {
      requireThat(keys.includes(answer.choice), 4, 'Choice is outside the candidate set');
    } else {
      requireThat(Number.isFinite(answer.score) && answer.score >= 0 && answer.score <= keys.length - 1 &&
        object(answer.legend) && Object.keys(answer.legend).length === keys.length &&
        keys.every((key) => Object.hasOwn(answer.legend, key) && description(answer.legend[key])),
      4, 'Invalid Score or legend');
    }
  }
  return { model: response.model, answers: response.answers, usage: response.usage ?? null };
}

export async function evaluate(input, config, fetch = globalThis.fetch) {
  const client = new TypeSafeClient({
    ...config, timeout: 30_000, retry: { maxRetries: 0 }, logLevel: 'off',
    // Keep credentials and request content on the configured endpoint.
    fetch: (url, init) => fetch(url, { ...init, redirect: 'error' }),
  });
  const response = await client.systemOne({
    state: input.state, questions: input.questions, model: config.defaultModel,
  });
  return validateResponse(response, input.questions);
}

export function errorResult(error, requestId) {
  if (error instanceof Failure) {
    return { code: error.code, request_id: requestId, error: error.message };
  }
  if (error instanceof APIError || error instanceof APIConnectionError) {
    return { code: 3, request_id: requestId, error: 'Upstream request failed',
      ...(Number.isInteger(error.status) ? { status: error.status } : {}) };
  }
  return { code: 2, request_id: requestId, error: 'Execution failed; check input, .config/integrations.json and installed dependencies' };
}

async function main() {
  const requestId = randomUUID();
  try {
    requireThat(process.argv.length === 2, 2, 'Use stdin JSON; command arguments are not supported');
    const config = parseValues(await loadManagedValues(
      fileURLToPath(new URL('../../../../', import.meta.url)), 'integrations', 'local', 'variables',
      ['TYPESAFE_BASE_URL', 'TYPESAFE_DEFAULT_MODEL', 'TYPESAFE_API_KEY']));
    let text = '';
    let bytes = 0;
    process.stdin.setEncoding('utf8');
    for await (const chunk of process.stdin) {
      bytes += Buffer.byteLength(chunk);
      requireThat(bytes <= 32 * 1024 * 1024, 2, 'Input exceeds 32 MiB');
      text += chunk;
    }
    const result = await evaluate(parseInput(text), config);
    console.log(JSON.stringify({ request_id: requestId, ...result }));
  } catch (error) {
    const result = errorResult(error, requestId);
    console.error(JSON.stringify(result));
    process.exitCode = result.code;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
