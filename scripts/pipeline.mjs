#!/usr/bin/env node
/**
 * Local staging & release pipeline for Wheel-For-DBD.
 * Works directly via `node scripts/pipeline.mjs <command>` on Windows/macOS/Linux
 * without depending on PowerShell ExecutionPolicy.
 */

import { spawn, spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import readline from 'node:readline/promises'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const MAIN_BRANCH = 'main'
const TEST_BRANCH = 'test'

const USE_COLOR = process.stdout.isTTY && !process.env.NO_COLOR
const c = {
  reset: USE_COLOR ? '\x1b[0m' : '',
  bold: USE_COLOR ? '\x1b[1m' : '',
  dim: USE_COLOR ? '\x1b[2m' : '',
  red: USE_COLOR ? '\x1b[31m' : '',
  green: USE_COLOR ? '\x1b[32m' : '',
  yellow: USE_COLOR ? '\x1b[33m' : '',
  cyan: USE_COLOR ? '\x1b[36m' : '',
}

const info = (msg) => console.log(`${c.cyan}[pipeline]${c.reset} ${msg}`)
const ok = (msg) => console.log(`${c.green}[ok]${c.reset} ${msg}`)
const warn = (msg) => console.log(`${c.yellow}[warn]${c.reset} ${msg}`)
const fail = (msg) => console.error(`${c.red}[error]${c.reset} ${msg}`)

function git(args, { allowFail = false, capture = true, trim = true } = {}) {
  const res = spawnSync('git', args, {
    cwd: ROOT,
    encoding: 'utf8',
    stdio: capture ? 'pipe' : 'inherit',
  })

  if (res.error) {
    if (allowFail) return { ok: false, status: 1, stdout: '', stderr: res.error.message }
    fail(`Не удалось запустить git: ${res.error.message}`)
    process.exit(1)
  }

  const success = res.status === 0
  if (!success && !allowFail) {
    const details = (res.stderr || res.stdout || '').trim()
    fail(`Команда "git ${args.join(' ')}" завершилась с кодом ${res.status}${details ? `\n${details}` : ''}`)
    process.exit(res.status || 1)
  }

  const rawStdout = res.stdout || ''
  const rawStderr = res.stderr || ''
  return {
    ok: success,
    status: res.status ?? 1,
    stdout: trim ? rawStdout.trim() : rawStdout.trimEnd(),
    stderr: trim ? rawStderr.trim() : rawStderr.trimEnd(),
  }
}

function resolveBin(relPath) {
  const fullPath = path.join(ROOT, relPath)
  if (!existsSync(fullPath)) {
    fail(`Не найден ${relPath}. Сначала установите зависимости: npm.cmd install`)
    process.exit(1)
  }
  return fullPath
}

function runNodeBin(relPath, args, { allowFail = false } = {}) {
  const binPath = resolveBin(relPath)
  const res = spawnSync(process.execPath, [binPath, ...args], {
    cwd: ROOT,
    stdio: 'inherit',
  })
  if (res.error) {
    if (allowFail) return { ok: false, status: 1 }
    fail(`Ошибка запуска ${relPath}: ${res.error.message}`)
    process.exit(1)
  }
  const success = res.status === 0
  if (!success && !allowFail) {
    process.exit(res.status || 1)
  }
  return { ok: success, status: res.status ?? 1 }
}

function spawnNodeBin(relPath, args) {
  const binPath = resolveBin(relPath)
  const child = spawn(process.execPath, [binPath, ...args], {
    cwd: ROOT,
    stdio: 'inherit',
  })

  const forwardSignal = (sig) => {
    if (!child.killed) child.kill(sig)
  }
  process.on('SIGINT', () => forwardSignal('SIGINT'))
  process.on('SIGTERM', () => forwardSignal('SIGTERM'))

  child.on('exit', (code, signal) => {
    if (signal) process.exit(1)
    process.exit(code ?? 0)
  })
}

function getCurrentBranch() {
  return git(['branch', '--show-current']).stdout
}

function branchExists(name) {
  return git(['show-ref', '--verify', '--quiet', `refs/heads/${name}`], { allowFail: true }).ok
}

function remoteBranchExists(name) {
  return git(['show-ref', '--verify', '--quiet', `refs/remotes/origin/${name}`], { allowFail: true }).ok
}

function getDirtyLines() {
  const out = git(['status', '--porcelain'], { trim: false }).stdout
  return out ? out.split(/\r?\n/).filter(Boolean) : []
}

function revCount(range) {
  const res = git(['rev-list', '--count', range], { allowFail: true })
  return res.ok ? Number.parseInt(res.stdout, 10) : null
}

function logOneline(range) {
  const res = git(['log', '--oneline', range], { allowFail: true })
  return res.ok && res.stdout ? res.stdout.split(/\r?\n/) : []
}

function parseArgs(argv) {
  const command = argv[0] || 'help'
  const flags = new Set()
  const values = {}

  for (let i = 1; i < argv.length; i += 1) {
    const token = argv[i]
    if (token === '--port' || token === '--host') {
      const next = argv[i + 1]
      if (!next || next.startsWith('-')) {
        fail(`Флаг ${token} требует значение`)
        process.exit(1)
      }
      values[token.slice(2)] = next
      i += 1
    } else if (token.startsWith('--port=')) {
      values.port = token.slice('--port='.length)
    } else if (token.startsWith('--host=')) {
      values.host = token.slice('--host='.length)
    } else if (token.startsWith('-')) {
      flags.add(token)
    } else {
      fail(`Неизвестный аргумент: ${token}`)
      process.exit(1)
    }
  }

  return { command, flags, values }
}

async function confirmAction(question) {
  if (!process.stdin.isTTY) {
    fail('Интерактивное подтверждение недоступно (не TTY). Передайте флаг --yes для подтверждения.')
    return false
  }
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout })
  try {
    const answer = (await rl.question(`${c.yellow}${question}${c.reset} `)).trim().toLowerCase()
    return ['y', 'yes', 'д', 'да'].includes(answer)
  } finally {
    rl.close()
  }
}

function requireCleanTree(actionName) {
  const dirty = getDirtyLines()
  if (dirty.length === 0) return
  fail(`Нельзя выполнить "${actionName}": в рабочем дереве есть незакоммиченные изменения (${dirty.length}):`)
  dirty.slice(0, 15).forEach((line) => console.log(`  ${line}`))
  if (dirty.length > 15) console.log(`  ... и ещё ${dirty.length - 15}`)
  console.log('')
  info('Сначала закоммитьте нужные файлы на текущей ветке (или отложите через git stash).')
  process.exit(1)
}

function cmdHelp() {
  console.log(`${c.bold}Wheel-For-DBD — Локальный пайплайн разработки и выкладки${c.reset}

Использование:
  node scripts/pipeline.mjs <команда> [флаги]

Команды:
  ${c.cyan}status${c.reset}        Показать текущую ветку, незакоммиченные файлы и разницу между test / main / origin
  ${c.cyan}start${c.reset}         Переключиться на ветку ${TEST_BRANCH} и подтянуть актуальный ${MAIN_BRANCH}
  ${c.cyan}check${c.reset}         Проверить ESLint и собрать проект (vite build — обязательный гейт)
  ${c.cyan}dev${c.reset}           Запустить локальный dev-сервер с HMR на ветке ${TEST_BRANCH} (http://localhost:5173)
  ${c.cyan}preview${c.reset}       Собрать prod-бандл и открыть локальный предпросмотр (http://localhost:4173)
  ${c.cyan}release${c.reset}       Выкатить ${TEST_BRANCH} -> ${MAIN_BRANCH} + push origin/${MAIN_BRANCH} и вернуться на ${TEST_BRANCH}
  ${c.cyan}prod${c.reset}          Быстрая выкладка сразу на прод (origin/${MAIN_BRANCH}) + синхронизация ${TEST_BRANCH}

Флаги:
  --port <N>    Порт для dev / preview (по умолчанию 5173 / 4173)
  --host <H>    Хост для dev / preview (по умолчанию localhost)
  --open        Автоматически открыть браузер при запуске dev / preview
  --skip-build  Для preview: пропустить повторную сборку dist/
  --strict-lint Сделать замечания ESLint блокирующими
  --dry-run     Для release / prod: показать план действий без изменений git
  --no-push     Для release / prod: обновить ветки локально, не пушить на GitHub
  --allow-main  Для dev: разрешить запуск dev-сервера на ветке ${MAIN_BRANCH}
  --stay-on-main Для prod: остаться на ${MAIN_BRANCH} после выкладки (по умолчанию возврат на ${TEST_BRANCH})
  --yes, -y     Для release / prod: без интерактивного вопроса [y/N]
`)
}

function cmdStatus() {
  const branch = getCurrentBranch() || '(detached HEAD)'
  const dirty = getDirtyLines()
  const hasMain = branchExists(MAIN_BRANCH)
  const hasTest = branchExists(TEST_BRANCH)
  const hasOriginMain = remoteBranchExists(MAIN_BRANCH)
  const hasOriginTest = remoteBranchExists(TEST_BRANCH)

  console.log(`${c.bold}=== Статус пайплайна Wheel-For-DBD ===${c.reset}`)
  const branchLabel =
    branch === TEST_BRANCH
      ? `${c.green}${branch}${c.reset} (тестовая ветка)`
      : branch === MAIN_BRANCH
        ? `${c.yellow}${branch}${c.reset} (прод-ветка!)`
        : `${c.cyan}${branch}${c.reset}`
  console.log(`Текущая ветка:  ${branchLabel}`)

  if (dirty.length === 0) {
    console.log(`Рабочее дерево: ${c.green}чистое${c.reset}`)
  } else {
    console.log(`Рабочее дерево: ${c.yellow}изменено файлов: ${dirty.length}${c.reset}`)
    dirty.slice(0, 15).forEach((line) => console.log(`  ${line}`))
    if (dirty.length > 15) console.log(`  ... и ещё ${dirty.length - 15}`)
  }

  console.log('')
  if (hasMain && hasTest) {
    const testAhead = revCount(`${MAIN_BRANCH}..${TEST_BRANCH}`)
    const testBehind = revCount(`${TEST_BRANCH}..${MAIN_BRANCH}`)
    console.log(`test vs main:   +${testAhead} ahead / -${testBehind} behind`)
  } else {
    warn(`Ветки: main=${hasMain ? 'есть' : 'нет'}, test=${hasTest ? 'есть' : 'нет'}`)
  }

  if (hasMain && hasOriginMain) {
    const mainAhead = revCount(`origin/${MAIN_BRANCH}..${MAIN_BRANCH}`)
    const mainBehind = revCount(`${MAIN_BRANCH}..origin/${MAIN_BRANCH}`)
    console.log(`main vs origin: +${mainAhead} ahead (не в проде) / -${mainBehind} behind`)
  }

  if (hasTest && hasOriginTest) {
    const testOriginAhead = revCount(`origin/${TEST_BRANCH}..${TEST_BRANCH}`)
    const testOriginBehind = revCount(`${TEST_BRANCH}..origin/${TEST_BRANCH}`)
    console.log(`test vs origin: +${testOriginAhead} ahead / -${testOriginBehind} behind`)
  } else if (hasTest) {
    console.log(`test vs origin: ${c.dim}ветка origin/${TEST_BRANCH} ещё не создана${c.reset}`)
  }

  console.log('')
  if (branch === MAIN_BRANCH) {
    info('Для обычной разработки переключитесь на test: node scripts/pipeline.mjs start')
  } else if (dirty.length > 0) {
    info('Посмотреть изменения локально: node scripts/pipeline.mjs preview (или dev)')
  } else {
    info('Готово к превью (preview) или выкладке в main (release).')
  }
}

function cmdCheck(flags) {
  const strictLint = flags.has('--strict-lint')
  info('Шаг 1/2: Проверка ESLint...')
  const lintRes = runNodeBin('node_modules/eslint/bin/eslint.js', ['.'], { allowFail: true })
  if (lintRes.ok) {
    ok('ESLint прошёл без ошибок.')
  } else if (strictLint) {
    fail('ESLint обнаружил ошибки (активен --strict-lint).')
    process.exit(lintRes.status || 1)
  } else {
    warn('ESLint сообщил о замечаниях выше (не блокирует без --strict-lint).')
  }

  console.log('')
  info('Шаг 2/2: Production-сборка (vite build)...')
  runNodeBin('node_modules/vite/bin/vite.js', ['build'])
  ok('Production-сборка dist/ прошла успешно.')
}

function cmdStart() {
  requireCleanTree('start')
  info('Обновляем ссылки origin (git fetch)...')
  const fetched = git(['fetch', 'origin'], { allowFail: true })
  if (!fetched.ok) {
    warn('Не удалось выполнить git fetch origin (возможно, нет сети) — продолжаем локально.')
  }

  if (!branchExists(TEST_BRANCH)) {
    info(`Создаём ветку ${TEST_BRANCH} от ${MAIN_BRANCH}...`)
    git(['checkout', '-b', TEST_BRANCH, MAIN_BRANCH], { capture: false })
    ok(`Ветка ${TEST_BRANCH} создана и активна.`)
    return
  }

  const current = getCurrentBranch()
  if (current !== TEST_BRANCH) {
    info(`Переключаемся на ${TEST_BRANCH}...`)
    git(['checkout', TEST_BRANCH], { capture: false })
  }

  if (branchExists(MAIN_BRANCH)) {
    const behind = revCount(`${TEST_BRANCH}..${MAIN_BRANCH}`)
    if (behind > 0) {
      info(`Подтягиваем ${behind} коммит(ов) из ${MAIN_BRANCH} в ${TEST_BRANCH}...`)
      const merged = git(['merge', MAIN_BRANCH], { allowFail: true, capture: false })
      if (!merged.ok) {
        fail('Конфликт при слиянии main -> test. Разрешите конфликты вручную и завершите коммит.')
        process.exit(1)
      }
      ok(`Ветка ${TEST_BRANCH} синхронизирована с ${MAIN_BRANCH}.`)
    } else {
      ok(`Ветка ${TEST_BRANCH} уже содержит все коммиты из ${MAIN_BRANCH}.`)
    }
  }
}

function cmdDev(flags, values) {
  const branch = getCurrentBranch()
  if (branch === MAIN_BRANCH && !flags.has('--allow-main')) {
    warn(`Сейчас активна прод-ветка "${MAIN_BRANCH}".`)
    info(`Переключитесь на "${TEST_BRANCH}" (node scripts/pipeline.mjs start) или передайте --allow-main.`)
    process.exit(1)
  }

  const host = values.host || 'localhost'
  const port = values.port || '5173'
  const viteArgs = ['--host', host, '--port', port]
  if (flags.has('--open')) viteArgs.push('--open')

  console.log('')
  console.log(`${c.bold}=== Локальный DEV-сервер (HMR) ===${c.reset}`)
  console.log(`Ветка:  ${c.green}${branch || '(detached)'}${c.reset}`)
  console.log(`Адрес:  ${c.cyan}http://${host}:${port}${c.reset}`)
  console.log(`Стоп:   Ctrl+C`)
  console.log('')

  spawnNodeBin('node_modules/vite/bin/vite.js', viteArgs)
}

function cmdPreview(flags, values) {
  const branch = getCurrentBranch()
  if (!flags.has('--skip-build')) {
    cmdCheck(flags)
  } else {
    warn('Пропуск сборки (--skip-build): будет показан текущий dist/.')
  }

  const host = values.host || 'localhost'
  const port = values.port || '4173'
  const viteArgs = ['preview', '--host', host, '--port', port]
  if (flags.has('--open')) viteArgs.push('--open')

  console.log('')
  console.log(`${c.bold}=== Локальный ПРЕВЬЮ production-сборки ===${c.reset}`)
  console.log(`Ветка:   ${branch === TEST_BRANCH ? c.green : c.yellow}${branch || '(detached)'}${c.reset}`)
  console.log(`Адрес:   ${c.cyan}http://${host}:${port}${c.reset}`)
  console.log(`Выкладка после проверки: ${c.bold}node scripts/pipeline.mjs release${c.reset}`)
  console.log(`Стоп:    Ctrl+C`)
  console.log('')

  spawnNodeBin('node_modules/vite/bin/vite.js', viteArgs)
}

async function cmdRelease(flags) {
  const dryRun = flags.has('--dry-run')
  const noPush = flags.has('--no-push')
  const autoYes = flags.has('--yes') || flags.has('-y')

  requireCleanTree('release')

  if (!branchExists(TEST_BRANCH) || !branchExists(MAIN_BRANCH)) {
    fail(`Обе ветки (${TEST_BRANCH} и ${MAIN_BRANCH}) должны существовать.`)
    process.exit(1)
  }

  const originalBranch = getCurrentBranch()
  if (originalBranch !== TEST_BRANCH) {
    info(`Переключаемся на ${TEST_BRANCH} для проверки сборки перед релизом...`)
    if (!dryRun) {
      git(['checkout', TEST_BRANCH], { capture: false })
    }
  }

  const commitsTestToMain = logOneline(`${MAIN_BRANCH}..${TEST_BRANCH}`)
  const hasOriginMain = remoteBranchExists(MAIN_BRANCH)
  const commitsUnpushedOnMain = hasOriginMain ? logOneline(`origin/${MAIN_BRANCH}..${MAIN_BRANCH}`) : []

  if (commitsTestToMain.length === 0 && (noPush || commitsUnpushedOnMain.length === 0)) {
    ok(`Нечего выкатывать: ${TEST_BRANCH}, ${MAIN_BRANCH} и origin/${MAIN_BRANCH} уже синхронизированы.`)
    return
  }

  console.log('')
  console.log(`${c.bold}=== План выкладки в ${MAIN_BRANCH} (прод) ===${c.reset}`)
  if (commitsTestToMain.length > 0) {
    console.log(`Новые коммиты из ${TEST_BRANCH} -> ${MAIN_BRANCH} (${commitsTestToMain.length}):`)
    commitsTestToMain.forEach((line) => console.log(`  + ${line}`))
  }
  if (!noPush && commitsUnpushedOnMain.length > 0) {
    console.log(`Уже в локальном ${MAIN_BRANCH}, но ещё не на origin/${MAIN_BRANCH} (${commitsUnpushedOnMain.length}):`)
    commitsUnpushedOnMain.forEach((line) => console.log(`  * ${line}`))
  }
  console.log('')

  cmdCheck(flags)
  console.log('')

  if (dryRun) {
    info('[dry-run] Будут выполнены шаги:')
    console.log(`  1. git checkout ${MAIN_BRANCH}`)
    if (commitsTestToMain.length > 0) console.log(`  2. git merge ${TEST_BRANCH}`)
    if (!noPush) {
      console.log(`  3. git push origin ${MAIN_BRANCH}`)
      console.log(`  4. git push -u origin ${TEST_BRANCH}`)
    }
    console.log(`  5. git checkout ${TEST_BRANCH}`)
    ok('[dry-run] Проверка пройдена, изменения в git не вносились.')
    return
  }

  if (!autoYes) {
    const confirmed = await confirmAction(`Выкатить эти изменения в ${MAIN_BRANCH}${noPush ? ' (локально, без push)' : ' и запушить на прод (origin/main)'}? [y/N]`)
    if (!confirmed) {
      warn('Выкладка отменена пользователем.')
      return
    }
  }

  info(`Переключаемся на ${MAIN_BRANCH}...`)
  git(['checkout', MAIN_BRANCH], { capture: false })

  if (commitsTestToMain.length > 0) {
    info(`Вливаем ${TEST_BRANCH} -> ${MAIN_BRANCH}...`)
    const merged = git(['merge', TEST_BRANCH], { allowFail: true, capture: false })
    if (!merged.ok) {
      fail('Конфликт слияния test -> main! Выкладка остановлена, push НЕ выполнен.')
      process.exit(1)
    }
  }

  if (!noPush) {
    info(`Пушим origin/${MAIN_BRANCH} (прод)...`)
    git(['push', 'origin', MAIN_BRANCH], { capture: false })

    info(`Синхронизируем origin/${TEST_BRANCH}...`)
    git(['push', '-u', 'origin', TEST_BRANCH], { capture: false })
  }

  info(`Возвращаемся на рабочую ветку ${TEST_BRANCH}...`)
  git(['checkout', TEST_BRANCH], { capture: false })

  ok(`Выкладка завершена! ${noPush ? 'Ветка main обновлена локально.' : 'Продакшен (origin/main) обновлён.'} Активная ветка: ${TEST_BRANCH}.`)
}

async function cmdProd(flags) {
  const dryRun = flags.has('--dry-run')
  const noPush = flags.has('--no-push')
  const autoYes = flags.has('--yes') || flags.has('-y')
  const stayOnMain = flags.has('--stay-on-main')

  requireCleanTree('prod')

  const current = getCurrentBranch()
  if (current === TEST_BRANCH) {
    info(`Вы на ветке ${TEST_BRANCH}: выполняется быстрая выкладка ${TEST_BRANCH} -> ${MAIN_BRANCH} (прод)...`)
    await cmdRelease(flags)
    return
  }

  if (current !== MAIN_BRANCH) {
    fail(`Команда prod запускается с веток "${MAIN_BRANCH}" или "${TEST_BRANCH}" (сейчас: "${current}").`)
    process.exit(1)
  }

  const hasOriginMain = remoteBranchExists(MAIN_BRANCH)
  const unpushed = hasOriginMain ? logOneline(`origin/${MAIN_BRANCH}..${MAIN_BRANCH}`) : []
  const hasTest = branchExists(TEST_BRANCH)

  console.log('')
  console.log(`${c.bold}=== Быстрая выкладка сразу на прод (${MAIN_BRANCH}) ===${c.reset}`)
  if (unpushed.length > 0) {
    console.log(`Коммиты к отправке в origin/${MAIN_BRANCH} (${unpushed.length}):`)
    unpushed.forEach((line) => console.log(`  + ${line}`))
  } else {
    warn(`Локальный ${MAIN_BRANCH} не опережает origin/${MAIN_BRANCH}.`)
  }
  console.log('')

  cmdCheck(flags)
  console.log('')

  if (dryRun) {
    info('[dry-run] Будут выполнены шаги:')
    if (!noPush) console.log(`  1. git push origin ${MAIN_BRANCH}`)
    if (hasTest) {
      console.log(`  2. git checkout ${TEST_BRANCH} && git merge ${MAIN_BRANCH}`)
      if (!noPush) console.log(`  3. git push -u origin ${TEST_BRANCH}`)
      if (stayOnMain) console.log(`  4. git checkout ${MAIN_BRANCH}`)
    }
    ok('[dry-run] Проверка пройдена, изменения в git не вносились.')
    return
  }

  if (!autoYes) {
    const confirmed = await confirmAction(`Отправить ${MAIN_BRANCH} сразу на прод${noPush ? ' (локально)' : ' (origin/main)'} и синхронизировать ${TEST_BRANCH}? [y/N]`)
    if (!confirmed) {
      warn('Выкладка отменена пользователем.')
      return
    }
  }

  if (!noPush) {
    info(`Пушим origin/${MAIN_BRANCH}...`)
    git(['push', 'origin', MAIN_BRANCH], { capture: false })
  }

  if (hasTest) {
    info(`Синхронизируем ${TEST_BRANCH} с ${MAIN_BRANCH}...`)
    git(['checkout', TEST_BRANCH], { capture: false })
    const merged = git(['merge', MAIN_BRANCH], { allowFail: true, capture: false })
    if (!merged.ok) {
      fail('Не удалось автоматически влить main -> test (есть расхождения). Разрешите конфликт на test вручную.')
      process.exit(1)
    }
    if (!noPush) {
      git(['push', '-u', 'origin', TEST_BRANCH], { capture: false })
    }
    if (stayOnMain) {
      git(['checkout', MAIN_BRANCH], { capture: false })
    }
  }

  ok(`Прод обновлён! Текущая ветка: ${getCurrentBranch()}.`)
}

async function main() {
  const { command, flags, values } = parseArgs(process.argv.slice(2))

  switch (command) {
    case 'help':
    case '-h':
    case '--help':
      cmdHelp()
      break
    case 'status':
      cmdStatus()
      break
    case 'start':
      cmdStart()
      break
    case 'check':
      cmdCheck(flags)
      break
    case 'dev':
      cmdDev(flags, values)
      break
    case 'preview':
      cmdPreview(flags, values)
      break
    case 'release':
      await cmdRelease(flags)
      break
    case 'prod':
      await cmdProd(flags)
      break
    default:
      fail(`Неизвестная команда: ${command}`)
      cmdHelp()
      process.exit(1)
  }
}

main().catch((err) => {
  fail(err?.message || String(err))
  process.exit(1)
})
