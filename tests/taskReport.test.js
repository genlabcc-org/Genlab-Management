import test from 'node:test'
import assert from 'node:assert/strict'
import { employeeTaskReport } from '../src/utils/taskReport.js'

const me = { id: 'e1', name: 'Asha' }
const other = { id: 'e2', name: 'Bala' }
const at = (iso) => new Date(`${iso}T15:00:00`).getTime()
const run = (tasks) => employeeTaskReport(tasks, me, { employees: [me, other], today: '2026-12-22' })
const task = (id, extra) => ({ id, title: id, assigneeIds: ['e1'], status: 'todo', ...extra })

test('has only my own tasks, shared ones included, and no calendar events', () => {
  const rows = run([
    task('mine'),
    task('shared', { assigneeIds: ['e2', 'e1'] }),
    task('old-style', { assigneeIds: undefined, assigneeName: 'asha' }),
    task('theirs', { assigneeIds: ['e2'] }),
    task('unassigned', { assigneeIds: [] }),
    task('event', { kind: 'event' }),
  ])
  assert.deepEqual(rows.map((r) => r.id).sort(), ['mine', 'old-style', 'shared'])
  assert.deepEqual(employeeTaskReport([task('mine')], null, { today: '2026-12-22' }), [])
})

test('puts each task in one total, and due today is not overdue yet', () => {
  const rows = run([
    task('done', { status: 'done', done: true, dueDate: '2026-12-01' }),
    task('dropped', { status: 'dropped', dueDate: '2026-12-01' }),
    task('late', { status: 'in-progress', dueDate: '2026-12-21' }),
    task('today', { dueDate: '2026-12-22' }),
    task('no-date', { status: 'on-hold' }),
  ])
  assert.deepEqual(
    rows.map((r) => [r.id, r.group]),
    [
      ['late', 'overdue'],
      ['today', 'pending'],
      ['no-date', 'pending'],
      ['done', 'done'],
      ['dropped', 'dropped'],
    ],
  )
})

test('counts days late, and leaves it unknown without both dates', () => {
  const done = (id, dueDate, completed) =>
    task(id, { status: 'done', done: true, dueDate, completedAt: completed && at(completed) })
  const late = Object.fromEntries(
    run([
      done('early', '2026-12-10', '2026-12-08'),
      done('same-day', '2026-12-10', '2026-12-10'),
      done('two-late', '2026-11-30', '2026-12-02'),
      done('no-due', '', '2026-12-10'),
      done('no-completed', '2026-12-10', null),
    ]).map((r) => [r.id, r.daysLate]),
  )
  assert.deepEqual(late, {
    early: 0,
    'same-day': 0,
    'two-late': 2,
    'no-due': null,
    'no-completed': null,
  })
})

test('uses the due month, or the created month without a due date', () => {
  const rows = run([
    task('a', { dueDate: '2027-01-05', createdAt: at('2026-12-01') }),
    task('b', { createdAt: at('2026-11-30') }),
  ])
  assert.deepEqual(rows.map((r) => [r.id, r.month]), [['a', '2027-01'], ['b', '2026-11']])
})
