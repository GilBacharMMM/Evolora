#!/usr/bin/env node
// Runs Evolora's automatic tests with one command (system-design 8.1).
//
//   node tools/run-tests.mjs            the quick checks: no site needed, about a minute
//   node tools/run-tests.mjs --e2e      also every end-to-end test on the test site (deploy first)
//
// The quick checks also run on GitHub after every push (.github/workflows/checks.yml):
// - the rules of the checking service (functions: npm test), including the shared lesson rules (D-133);
// - the website's browser and sign-out rules (web: npm test) and its type check;
// - the lesson check on every lesson in lessons/.
// The end-to-end tests need the loading program's password on this computer and change data on the
// test site (each cleans up after itself). Tests that send real email are left out unless
// --with-email is given. They never run on any other site (tools/lib/connect.mjs).
// Exit code: 0 when everything passed, 1 otherwise.

import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const args = process.argv.slice(2)
const results = []

function run(label, command, commandArgs, cwd = ROOT) {
  const started = Date.now()
  const r = spawnSync(command, commandArgs, { cwd, encoding: 'utf8', shell: process.platform === 'win32' && command === 'npm', maxBuffer: 64 * 1024 * 1024 })
  const ok = r.status === 0
  const seconds = Math.round((Date.now() - started) / 1000)
  results.push({ label, ok })
  console.log(`${ok ? 'pass' : 'FAIL'}  ${label} (${seconds} s)`)
  if (!ok) console.log(`${r.stdout || ''}${r.stderr || ''}`.split('\n').slice(-40).join('\n'))
}

const lessonDirs = fs
  .readdirSync(path.join(ROOT, 'lessons'), { withFileTypes: true })
  .filter((d) => d.isDirectory() && !['drafts', 'teacher-kit'].includes(d.name))
  .map((d) => path.join('lessons', d.name))

run('checking service rules (functions)', 'npm', ['test'], path.join(ROOT, 'functions'))
run('website rules (web)', 'npm', ['test'], path.join(ROOT, 'web'))
run('website type check (web)', process.execPath, [path.join(ROOT, 'web/node_modules/typescript/bin/tsc'), '-b'], path.join(ROOT, 'web'))
run(`lesson check (${lessonDirs.length} lessons)`, process.execPath, ['tools/check-lesson.mjs', ...lessonDirs])

if (args.includes('--e2e')) {
  const emailTests = ['test-code-alerts.mjs', 'test-teacher-email.mjs']
  const tests = fs
    .readdirSync(path.join(ROOT, 'tools'))
    .filter((f) => /^test-.*\.mjs$/.test(f))
    .filter((f) => args.includes('--with-email') || !emailTests.includes(f))
    .sort()
  for (const t of tests) run(`end-to-end: ${t}`, process.execPath, [path.join('tools', t)])
}

const failed = results.filter((r) => !r.ok)
console.log(`\n${results.length - failed.length} of ${results.length} test groups passed.${failed.length ? ` Failed: ${failed.map((f) => f.label).join(', ')}` : ''}`)
process.exit(failed.length ? 1 : 0)
