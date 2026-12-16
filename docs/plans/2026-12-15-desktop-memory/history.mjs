// Diagnostic data only. Caller owns the fresh, stopped profile created for this run.
import { execFileSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { createRequire } from 'node:module'
import { openSqliteDatabaseScoped } from '../../../apps/server/src/persistence/sqlite.ts'
const { Effect } = createRequire(new URL('../../../apps/server/package.json', import.meta.url))('effect')

export function populate(dbPath, root, migrationsFolder) {
  const git = (args) =>
    execFileSync('git', args, { encoding: 'utf8', env: { HOME: root, PATH: '/usr/bin:/bin', TMPDIR: root } })
  return Effect.runPromise(
    Effect.scoped(
      Effect.gen(function* () {
        const db = (yield* openSqliteDatabaseScoped({ dbPath, migrationsFolder })).$client
        db.exec('BEGIN IMMEDIATE')
        if (db.prepare('SELECT 1 FROM projects UNION ALL SELECT 1 FROM threads LIMIT 1').get())
          throw Error('Expected a fresh profile')
        const thread = db.prepare(
          'INSERT INTO threads(id,project_id,worktree_id,title,created_at,updated_at) VALUES(?,?,?,?,?,?)',
        )
        const input = db.prepare(
          "INSERT INTO thread_inputs(id,thread_id,source_kind,delivery_mode,status,created_at,updated_at,position,prompt,attachments_json) VALUES(?,?,'user','auto','dispatched',?,?,?,?,'[]')",
        )
        const run = db.prepare(
          "INSERT INTO runs(input_id,id,thread_id,status,first_context_json,created_at,started_at,finished_at) VALUES(?,?,?,'succeeded',?,?,?,?)",
        )
        for (const project of ['Alpha', 'Beta']) {
          const cwd = join(root, project)
          mkdirSync(cwd)
          git(['init', '-q', '-b', 'main', cwd])
          git([
            '-C',
            cwd,
            '-c',
            'user.name=Bench',
            '-c',
            'user.email=bench@example.invalid',
            'commit',
            '-q',
            '--allow-empty',
            '-m',
            'base',
          ])
          const head = git(['-C', cwd, 'rev-parse', 'HEAD']).trim()
          const slot = project + '-slot'
          db.prepare(
            "INSERT INTO projects(id,name,workspace_root,repository_identity,status) VALUES(?,?,?,?,'active')",
          ).run(project, project, cwd, join(cwd, '.git'))
          db.prepare('INSERT INTO worktree_slots(id,project_id,checkout_path,readonly) VALUES(?,?,?,0)').run(
            slot,
            project,
            cwd,
          )
          const context = JSON.stringify({
            projectId: project,
            worktreeId: slot,
            checkout: { root: cwd, branch: 'main', head },
            selection: { instanceId: 'codex', model: 'test' },
            policy: { cwd, runtimeMode: 'auto', interactionMode: 'default' },
          })
          for (let i = 0; i < 500; i++) {
            const id = project + '-' + String(i).padStart(3, '0')
            const last = Date.UTC(2026, 11, 1) - i * 3600000
            const count = id === 'Alpha-000' ? 1000 : 1
            const time = (j) => new Date(last - (count - j) * 1000).toISOString()
            thread.run(id, project, slot, id, time(1), time(count))
            for (let j = 1; j <= count; j++) {
              const key = id + '/' + j
              const prompt =
                key + '\n## Review\n' + 'Compare the two branches. '.repeat(16) + '\n```diff\n- old\n+ new\n```'
              input.run(key, id, time(j), time(j), j, prompt)
              run.run(key, 'run-' + key, id, context, time(j), time(j), time(j))
            }
          }
        }
        db.exec('COMMIT')
      }),
    ),
  )
}
