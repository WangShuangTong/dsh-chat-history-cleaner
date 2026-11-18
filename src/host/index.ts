/**
 * Host entry for dsh-chat-history-cleaner. Generates the page token, injects
 * the browser configuration, and mounts the token-authenticated history routes
 * on the Host web server. Everything else lives in `operations.ts` and
 * `routes.ts`.
 * @module dsh-chat-history-cleaner
 */

import { randomUUID } from 'node:crypto'
import { normalizeConfig } from '../config.ts'
import type {
  HostContextLike,
  Logger,
  ProfileContextLike,
  SessionControllerLike,
  SessionPersistenceLike,
  SessionStoreLike,
  WebServerLike,
  WorkspaceRegistryLike,
} from '../dsh.ts'
import { BASE_PATH, CONFIG_GLOBAL, WIRE_VERSION, type InjectedConfig } from '../shared/types.ts'
import { errorMessage, HistoryOperations } from './operations.ts'
import { registerHistoryRoutes } from './routes.ts'

/** Browser plugin name shown by diagnostics. */
export const name = 'dsh-chat-history-cleaner'

const LOG_PREFIX = '[dsh-chat-history-cleaner]'

function createLogger(): Logger {
  return {
    info(message: string): void {
      console.log(`${LOG_PREFIX} ${message}`)
    },
    warn(message: string): void {
      console.warn(`${LOG_PREFIX} ${message}`)
    },
  }
}

/**
 * Install the Host half. Never throws into the Loader: a failure here must not
 * prevent DSH from starting.
 * @param ctx - Host plugin context.
 * @param rawConfig - Loader row configuration.
 */
export function apply(ctx: HostContextLike, rawConfig?: unknown): void {
  const logger = createLogger()
  try {
    setup(ctx, rawConfig, logger)
  } catch (error) {
    logger.warn(`host plugin failed: ${errorMessage(error)}`)
  }
}

function setup(ctx: HostContextLike, rawConfig: unknown, logger: Logger): void {
  const config = normalizeConfig(rawConfig, message => logger.warn(message))
  const token = randomUUID()
  const injected: InjectedConfig = {
    version: WIRE_VERSION,
    token,
    basePath: BASE_PATH,
    toastMs: config.toastMs,
    debug: config.debug,
  }

  ctx.effect(
    () => ctx.on('webserver/index-inject', (table) => {
      table.push({ kind: 'global', name: CONFIG_GLOBAL, value: injected })
    }),
    'dsh-chat-history-cleaner: page config',
  )

  ctx.inject(['webServer'], (scope) => {
    const server = scope.get('webServer') as WebServerLike | undefined
    if (server === undefined) {
      logger.warn('web server is unavailable; history routes were not mounted')
      return
    }
    const ops = new HistoryOperations({
      persistence: () => scope.get('sessionPersistence') as SessionPersistenceLike | undefined,
      sessionController: () => scope.get('sessionController') as SessionControllerLike | undefined,
      sessions: () => scope.get('sessions') as SessionStoreLike | undefined,
      workspaceRegistry: () => scope.get('workspaceRegistry') as WorkspaceRegistryLike | undefined,
      profileContext: () => scope.get('profileContext') as ProfileContextLike | undefined,
      config,
      logger,
    })
    const dispose = registerHistoryRoutes(server, {
      ops,
      token,
      basePath: BASE_PATH,
      logger,
    })
    scope.effect(() => () => dispose(), 'dsh-chat-history-cleaner: routes')
    logger.info(`host ready (routes=${BASE_PATH}, trash=${config.trashDir ?? '<home>/trash/chat-history'})`)
  })
}
