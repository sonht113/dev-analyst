// Real React Hook Form, yup, Ant Design, React, jsdom and Vitest.
import { afterAll, beforeAll, expect, it } from 'vitest';
import {
  draftFor,
  expectedOf,
  faults,
  prepareForms,
  refund,
  removeForms,
} from '../helpers/form-runs.js';

beforeAll(prepareForms);
afterAll(removeForms);

it('fills in, submits and validates an Ant Design modal below a route folder', async () => {
  const { plan, target } = await draftFor(refund);
  expect(target.renderForm).toMatchObject({
    entry: 'default',
    callbacks: ['onConfirm', 'onCancel'],
    submit: { callback: 'onConfirm', copies: [{ text: 'Send refund' }] },
    providers: {},
  });
  expect(target.renderForm?.fields.map(({ name, control }) => name + ':' + control)).toEqual([
    'reason:select',
    'detail:text',
    'amount:number',
    'day:date',
    'method:radio',
    'notify:check',
  ]);
  const values = { reason: 'Damaged goods', detail: 'Sample', amount: 1, day: '2026-01-20' };
  const saved = {
    reason: 'damaged',
    detail: 'Sample',
    amount: 1,
    day: '(any)',
    method: 'card',
    notify: true,
  };
  const required = ['Choose a reason.', 'Enter an amount.', 'Choose a day.'];
  expect(expectedOf(plan)).toEqual([
    ['base', values, { submitted: ['Sample orderId', saved], errors: [] }],
    ['empty', {}, { submitted: false, errors: required }],
    ['boundary', { ...values, amount: 0 }, { submitted: false, errors: ['Refund at least 1.'] }],
    [
      'branch',
      { reason: 'Another reason', amount: 1, day: '2026-01-20' },
      { submitted: false, errors: ['Describe the other reason.'] },
    ],
    [
      'branch',
      { ...values, method: 'Cash' },
      { submitted: ['Sample orderId', { ...saved, method: 'cash' }], errors: [] },
    ],
    [
      'branch',
      { ...values, notify: false },
      { submitted: ['Sample orderId', { ...saved, notify: false }], errors: [] },
    ],
  ]);
  expect(
    await faults(refund, [
      [".required('Enter an amount.')", ''],
      ['is: Reason.Other', 'is: Reason.Damaged'],
      ['onConfirm(orderId, values,', "onConfirm(orderId, { ...values, reason: '' },"],
      ['onOk={submit}', 'onOk={() => onConfirm(orderId, initial(), () => {})}'],
      ['field.onChange(event.target.checked)', 'field.onChange(true)'],
      [
        'label="Pay on" value={field.value} onChange={field.onChange}',
        'label="Pay on" value={field.value} onChange={() => {}}',
      ],
    ]),
  ).toEqual([
    ['R2'],
    expect.arrayContaining(['R4']),
    ['R1', 'R5', 'R6'],
    expect.arrayContaining(['R2']),
    ['R6'],
    expect.arrayContaining(['R1']),
  ]);
}, 180000);
