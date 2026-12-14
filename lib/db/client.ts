/**
 * Подключение к Postgres (Supabase) через postgres-js + Drizzle.
 *
 * Строка подключения: DATABASE_URL (Supabase → Settings → Database → Connection string,
 * режим Session/Pooler, с паролем БД). Соединение кэшируется на глобальном объекте,
 * чтобы в dev/HMR и в serverless не плодить пулы (как раньше делал connectToDatabase для Mongo).
 */
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from './schema';

const DATABASE_URL = process.env.DATABASE_URL;

/**
 * Размер пула НА ОДИН инстанс функции. Кэш на globalThis спасает от повторных
 * пулов внутри инстанса, но инстансов у Vercel при всплеске трафика десятки, и
 * пул у каждого свой. Дефолты postgres-js (max: 10, idle_timeout: null) означают,
 * что каждая прогретая лямбда бессрочно удерживает до 10 клиентских сокетов
 * Supavisor. Открытая карточка меню = ~94 карточки товара × запрос бейджей акции,
 * то есть сотни параллельных вызовов; на этом упирались в лимит пулера, и запросы
 * падали разом во ВСЕХ роутах («Failed query: select ...»), пока инстансы не
 * остынут (инцидент 28.07.2026, /api/orders + /api/promotions/analytics).
 * max_lifetime не задаём: дефолт (30–60 мин со случайным разбросом) уже разводит
 * переподключения по времени.
 */
const POOL_MAX = parseInt(process.env.DB_POOL_MAX || '', 10) || 5;
/** Отпускать простаивающий сокет, а не держать его до смерти инстанса. */
const IDLE_TIMEOUT_SECONDS = 15;
/** Максимальное время жизни сокета (5 мин), чтобы вовремя ротировать соединения в Fluid Compute. */
const MAX_LIFETIME_SECONDS = 300;
/** TCP keepalive для быстрого обнаружения оборванных соединений после freeze/thaw контейнера. */
const KEEP_ALIVE_SECONDS = 15;
/** Дефолтные 30 с — дольше, чем живёт сам запрос: лучше упасть быстро. */
const CONNECT_TIMEOUT_SECONDS = 8;
/**
 * Жёсткий таймаут одного SQL-запроса на уровне клиента (мс).
 * Если сокет завис (после заморозки Vercel Fluid Compute или потери пакета в Supavisor),
 * запрос завершается с ошибкой через 12 с вместо 300-секундного Vercel Runtime Timeout,
 * а пул соединений пересоздаётся автоматически.
 */
const QUERY_TIMEOUT_MS = parseInt(process.env.DB_QUERY_TIMEOUT_MS || '', 10) || 12_000;

declare global {
  // eslint-disable-next-line no-var
  var __pgClient: ReturnType<typeof postgres> | undefined;
  // eslint-disable-next-line no-var
  var __drizzleDb: ReturnType<typeof drizzle<typeof schema>> | undefined;
}

function resetPoolIfCurrent(deadClient: ReturnType<typeof postgres>) {
  if (global.__pgClient === deadClient) {
    global.__pgClient = undefined;
    global.__drizzleDb = undefined;
    deadClient.end({ timeout: 0 }).catch(() => {
      /* ignore teardown errors on wedged socket */
    });
  }
}

function attachQueryWatchdog(client: ReturnType<typeof postgres>) {
  const origUnsafe = client.unsafe.bind(client);
  client.unsafe = ((queryStr: string, args?: any[], opts?: any) => {
    const q: any =
      args === undefined
        ? origUnsafe(queryStr)
        : opts === undefined
          ? origUnsafe(queryStr, args)
          : origUnsafe(queryStr, args, opts);

    if (q && typeof q.handle === 'function' && typeof q.reject === 'function') {
      let timer: ReturnType<typeof setTimeout> | null = null;
      const clear = () => {
        if (timer !== null) {
          clearTimeout(timer);
          timer = null;
        }
      };
      const origResolve = q.resolve;
      const origReject = q.reject;
      const origHandle = q.handle.bind(q);

      q.resolve = (val: unknown) => {
        clear();
        return origResolve(val);
      };
      q.reject = (err: unknown) => {
        clear();
        return origReject(err);
      };
      q.handle = () => {
        if (timer === null && !q.executed) {
          timer = setTimeout(() => {
            timer = null;
            console.error(
              `[db] Query timed out after ${QUERY_TIMEOUT_MS}ms — resetting Postgres pool`
            );
            resetPoolIfCurrent(client);
            origReject(
              Object.assign(
                new Error(`Database query timed out after ${QUERY_TIMEOUT_MS}ms`),
                { code: 'ETIMEDOUT' }
              )
            );
          }, QUERY_TIMEOUT_MS);
          if (typeof (timer as any).unref === 'function') {
            (timer as any).unref();
          }
        }
        return origHandle();
      };
    }

    return q;
  }) as typeof client.unsafe;
}

function getClient() {
  if (!global.__pgClient) {
    if (!DATABASE_URL) {
      throw new Error(
        'DATABASE_URL не задан. Укажи строку подключения Supabase (Pooler) в .env'
      );
    }
    // prepare: false + max_pipeline: 0 — обязательны для Supavisor Transaction Pooler (:6543):
    // дефолтный max_pipeline: 100 в postgres-js отправляет параллельные запросы пайплайном
    // в один сокет Supavisor, из-за чего Supavisor перестаёт отвечать и весь пул зависает на 300 с.
    // fetch_types: false — убирает лишний SELECT из pg_catalog.pg_type при каждом новом коннекте.
    const client = postgres(DATABASE_URL, {
      prepare: false,
      max_pipeline: 0,
      fetch_types: false,
      max: POOL_MAX,
      idle_timeout: IDLE_TIMEOUT_SECONDS,
      max_lifetime: MAX_LIFETIME_SECONDS,
      keep_alive: KEEP_ALIVE_SECONDS,
      connect_timeout: CONNECT_TIMEOUT_SECONDS,
    } as Parameters<typeof postgres>[1]);
    attachQueryWatchdog(client);
    global.__pgClient = client;
  }
  return global.__pgClient;
}

function getDb() {
  if (!global.__drizzleDb) {
    global.__drizzleDb = drizzle(getClient(), { schema });
  }
  return global.__drizzleDb;
}

/**
 * Ленивый прокси: подключение к БД создаётся при первом реальном обращении к `db`,
 * а не при импорте модуля. Это позволяет Next.js собирать роуты на этапе билда
 * без DATABASE_URL — ошибка возникнет только при фактическом запросе в рантайме.
 */
export const db = new Proxy({} as ReturnType<typeof drizzle<typeof schema>>, {
  get(_target, prop, receiver) {
    const real = getDb();
    const value = Reflect.get(real as object, prop, receiver);
    return typeof value === 'function' ? value.bind(real) : value;
  },
});

export { schema };
export default db;
